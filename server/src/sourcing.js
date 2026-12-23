import { createHash } from 'node:crypto';
import { normalizeStockUnit } from '../../shared/parts.js';
import { config } from './config.js';
import { event, first, recordInventoryRevision, rows, transaction } from './database.js';
import { ensure } from './errors.js';
import { canFillOffer, classify, distanceKm, isLateReadiness, matchCandidates, normalize, offerStatus, relevant, technicallyEligible, usableOffer } from './matching.js';
import { validateSpecs } from './validation.js';
import { requestChronology } from './request-chronology.js';

const hour = 3600000;
const afterHours = hours => new Date(Date.now() + hours * hour);
export const openStates = ['OPEN', 'AWAITING_CONFIRMATION'];
const holdStates = ['RESERVED', 'READY'];

const offerFields = `o.*, i.manufacturer, i.part_number, i.unit, i.revision, i.is_shared, i.availability,
  i.stock_quantity, i.reserved_quantity, i.specs, i.category, i.manufacturer_key, i.part_key, org.latitude, org.longitude,
  i.stock_quantity - i.reserved_quantity AS available_quantity, org.name AS supplier,
  responder.name AS responder_name, verifier.name AS verifier_name`;
const offerJoins = `JOIN inventory_items i ON i.id = o.inventory_id
  JOIN organizations org ON org.id = i.organization_id
  LEFT JOIN users responder ON responder.id = o.responded_by
  LEFT JOIN users verifier ON verifier.id = o.verified_by`;

function presentOffer(offer, request, supplierView = false) {
  const unit = normalizeStockUnit(offer.unit);
  const state = offerStatus(offer, offer);
  const { revision, is_shared, availability, inventory_revision, available_quantity, stock_quantity,
    reserved_quantity, specs, category, manufacturer_key, part_key, latitude, longitude, ...safeOffer } = offer;
  const shownQuantity = supplierView || (!offer.shelf_check_id && is_shared) ? available_quantity
    : offer.shelf_check_id && state === 'CONFIRMED' ? Math.min(available_quantity, offer.confirmed_quantity) : null;
  const canFill = !supplierView && canFillOffer(request, offer, offer);
  const late = state === 'CONFIRMED' && isLateReadiness(offer.available_from, request.required_by);
  return {
    ...safeOffer, unit, state, available_quantity: shownQuantity,
    can_fill: canFill, on_time_full: canFill && !late,
    actionable: openStates.includes(request.state) && unit === 'pcs' && state === 'PENDING',
    late_readiness: late,
    availability: state === 'DENIED' ? 'UNAVAILABLE' : state === 'PENDING' ? 'UNVERIFIED' : state
  };
}

export async function requestHasUsableOffer(db, request) {
  const offers = await rows(db, `SELECT ${offerFields} FROM supplier_offers o ${offerJoins}
    WHERE o.request_id = ? AND o.state = 'CONFIRMED' AND o.expires_at > UTC_TIMESTAMP(3)`, [request.id]);
  return offers.some(offer => usableOffer(request, offer, offer));
}

export async function closePendingReplies(db, requestId) {
  await rows(db, `UPDATE supplier_offers SET state = 'EXPIRED',
    closed_at = CASE WHEN expires_at > UTC_TIMESTAMP(3) THEN UTC_TIMESTAMP(3) ELSE closed_at END
    WHERE request_id = ? AND state = 'PENDING'`, [requestId]);
  await rows(db, `UPDATE shelf_checks SET state = CASE WHEN expires_at > UTC_TIMESTAMP(3) THEN 'CLOSED' ELSE 'EXPIRED' END,
    closed_at = CASE WHEN expires_at > UTC_TIMESTAMP(3) THEN UTC_TIMESTAMP(3) ELSE closed_at END
    WHERE request_id = ? AND state = 'PENDING'`, [requestId]);
}

export async function ownedRequest(db, user, id, lock = false) {
  const result = lock
    ? await first(db, 'SELECT * FROM spare_part_requests WHERE id = ? AND organization_id = ? FOR UPDATE', [id, user.organization_id])
    : await first(db, `SELECT r.*, org.latitude, org.longitude FROM spare_part_requests r
      JOIN organizations org ON org.id = r.organization_id WHERE r.id = ? AND r.organization_id = ?`, [id, user.organization_id]);
  ensure(result, 404, 'Emergency request was not found.');
  return result;
}

export async function createRequest(db, user, data) {
  return transaction(db, async connection => {
    const specs = validateSpecs(data.category, data.specs);
    const result = await rows(connection, `INSERT INTO spare_part_requests
      (organization_id, created_by, manufacturer, manufacturer_key, part_number, part_key, category, description, specs,
       quantity, urgency, required_by, downtime_hourly_cost, baseline_hours)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [user.organization_id, user.id, data.manufacturer, normalize(data.manufacturer), data.partNumber, normalize(data.partNumber),
      data.category, data.description, JSON.stringify(specs), data.quantity, data.urgency, data.requiredBy,
      data.downtimeHourlyCost, data.baselineHours]);
    await event(connection, user, 'REQUEST_CREATED', 'Emergency request opened.', result.insertId);
    return { id: result.insertId };
  });
}

export async function cancelRequest(db, user, id) {
  return transaction(db, async connection => {
    const request = await ownedRequest(connection, user, id, true);
    ensure(openStates.includes(request.state), 409, 'Cancel any active hold before closing this request.');
    await rows(connection, "UPDATE spare_part_requests SET state = 'CANCELLED' WHERE id = ?", [id]);
    await closePendingReplies(connection, id);
    await event(connection, user, 'REQUEST_CANCELLED', 'Emergency request cancelled.', id);
    return { state: 'CANCELLED' };
  });
}

export const listRequests = (db, user) => rows(db, `SELECT r.id, r.manufacturer, r.part_number, r.category, r.description, r.urgency,
  r.quantity, r.state, r.required_by, r.created_at, r.receipt_at, r.restart_at,
  (SELECT COUNT(*) FROM supplier_offers o JOIN inventory_items i ON i.id = o.inventory_id
    WHERE o.request_id = r.id AND r.state IN ('OPEN', 'AWAITING_CONFIRMATION')
    AND LOWER(TRIM(i.unit)) IN ('pc', 'pcs', 'piece', 'pieces', 'ea', 'each')
    AND o.state = 'PENDING' AND o.expires_at > UTC_TIMESTAMP(3)
    AND o.inventory_revision = i.revision AND i.is_shared AND i.availability = 'ACTIVE')
  + (SELECT COUNT(*) FROM shelf_checks c WHERE c.request_id = r.id AND r.state IN ('OPEN', 'AWAITING_CONFIRMATION')
     AND c.state = 'PENDING' AND c.expires_at > UTC_TIMESTAMP(3)) AS pending_count
  FROM spare_part_requests r WHERE r.organization_id = ? ORDER BY r.created_at DESC, r.id DESC`, [user.organization_id]);

export async function requestDetail(db, user, id) {
  const request = await ownedRequest(db, user, id);
  const [offers, reservations, activity, chronology] = await Promise.all([
    rows(db, `SELECT ${offerFields} FROM supplier_offers o ${offerJoins} WHERE o.request_id = ? ORDER BY o.id DESC`, [id]),
    rows(db, `SELECT p.id, p.state, p.quantity, p.handoff_method, p.created_at, p.expires_at, p.updated_at, p.offer_id,
      p.issue_reason, p.returned_quantity, p.reconciliation_note, p.cancelled_by_role, p.cancellation_reason, p.handoff_reference, p.receipt_evidence,
      i.part_number, i.location, org.name AS supplier, org.cluster
      FROM reservations p JOIN inventory_items i ON i.id = p.inventory_id JOIN organizations org ON org.id = i.organization_id
      WHERE p.request_id = ? ORDER BY p.id DESC`, [id]),
    rows(db, `SELECT e.id, e.event_type,
      CASE WHEN e.event_type = 'STOCK_RECONCILED' THEN 'Supplier reconciled the shelf record before declaring stock.' ELSE e.message END AS message,
      e.created_at, u.name AS actor
      FROM activity_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.request_id = ? ORDER BY e.created_at DESC, e.id DESC`, [id]),
    requestChronology(db, request)
  ]);
  const rankedOffers = offers.map(offer => ({ ...presentOffer(offer, request), km: distanceKm(request, offer) }))
    .sort((a, b) => Number(b.on_time_full) - Number(a.on_time_full) || Number(b.can_fill) - Number(a.can_fill)
      || (+new Date(a.available_from ?? 0) - +new Date(b.available_from ?? 0)) || a.km - b.km || a.inventory_id - b.inventory_id)
    .map(({ km, ...offer }) => ({ ...offer, distance_km: Math.round(km * 10) / 10 }));
  return { request, offers: rankedOffers, reservations, activity, chronology };
}

export async function discover(db, user, id) {
  const request = await ownedRequest(db, user, id);
  const [items, offers] = await Promise.all([
    rows(db, `SELECT i.*, org.name AS supplier, org.cluster, org.latitude, org.longitude
      FROM inventory_items i JOIN organizations org ON org.id = i.organization_id
      WHERE i.is_shared AND i.organization_id != ? AND (i.category = ? OR i.part_key = ?)`,
    [user.organization_id, request.category, request.part_key]),
    rows(db, 'SELECT * FROM supplier_offers WHERE request_id = ? AND shelf_check_id IS NULL ORDER BY id', [id])
  ]);
  return matchCandidates(request, items, offers, { freshnessHours: config.FRESHNESS_HOURS });
}

export async function askSupplier(db, user, requestId, data) {
  return transaction(db, async connection => {
    const request = await ownedRequest(connection, user, requestId, true);
    ensure(openStates.includes(request.state), 409, 'This request is no longer sourcing parts.');
    const item = await first(connection, 'SELECT * FROM inventory_items WHERE id = ? AND is_shared AND organization_id != ? FOR UPDATE', [data.inventoryId, user.organization_id]);
    ensure(item && relevant(request, item), 404, 'Shared matching inventory was not found.');
    ensure(normalizeStockUnit(item.unit) === 'pcs', 409, 'This request requires a listing counted in pieces.');
    ensure(item.availability === 'ACTIVE', 409, 'This stock listing is unavailable.');
    const { group } = classify(request, item);
    ensure(group !== 'C', 409, 'This item conflicts with the requested specifications.');
    ensure(group !== 'B' || data.verificationNote?.length >= 8, 409, 'Document technical verification before asking for physical confirmation.');
    const existing = await first(connection, `SELECT * FROM supplier_offers
      WHERE request_id = ? AND inventory_id = ? AND shelf_check_id IS NULL ORDER BY id DESC LIMIT 1`, [requestId, item.id]);
    ensure(!existing || !['PENDING', 'CONFIRMED'].includes(offerStatus(existing, item)), 409, 'An active confirmation already exists.');
    const verified = group === 'B';
    const result = await rows(connection, `INSERT INTO supplier_offers
      (request_id, inventory_id, inventory_revision, expires_at, verified_by, verified_at, verification_note)
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [requestId, item.id, item.revision, afterHours(config.CONFIRMATION_HOURS),
      verified ? user.id : null, verified ? new Date() : null, verified ? data.verificationNote : null]);
    await rows(connection, "UPDATE spare_part_requests SET state = 'AWAITING_CONFIRMATION' WHERE id = ?", [requestId]);
    if (verified) await event(connection, user, 'TECHNICAL_VERIFICATION', `Technical verification recorded for ${item.part_number}.`, requestId);
    await event(connection, user, 'CONFIRMATION_REQUESTED', `Stock confirmation requested for ${item.part_number}.`, requestId);
    const supplierOrg = await first(connection, 'SELECT name FROM organizations WHERE id = ?', [item.organization_id]);
    await event(connection, user, 'ALERT_DISPATCH_SIMULATED',
      `In-app confirmation created for ${supplierOrg?.name ?? 'supplier'}. External SMS/WhatsApp delivery is simulated.`, requestId);
    return { id: result.insertId };
  });
}

export async function supplierOffers(db, user) {
  const offers = await rows(db, `SELECT ${offerFields}, r.quantity AS requested_quantity, r.urgency, r.required_by,
    r.description AS request_description, r.specs AS request_specs, r.category AS request_category,
    r.manufacturer AS requested_manufacturer, r.part_number AS requested_part_number,
    r.state AS request_state, buyer.name AS buyer
    FROM supplier_offers o ${offerJoins} JOIN spare_part_requests r ON r.id = o.request_id
    JOIN organizations buyer ON buyer.id = r.organization_id WHERE i.organization_id = ? AND o.shelf_check_id IS NULL
    ORDER BY (o.state = 'PENDING' AND o.expires_at > UTC_TIMESTAMP(3) AND o.inventory_revision = i.revision
      AND i.is_shared AND i.availability = 'ACTIVE' AND i.unit = 'pcs' AND r.state IN (?, ?)) DESC,
      o.requested_at DESC, o.id DESC`, [user.organization_id, ...openStates]);
  return offers.map(offer => presentOffer(offer, { state: offer.request_state, required_by: offer.required_by }, true));
}

export async function reconcileOfferedStock(db, user, request, item, data, verifiedSpecs = item.specs) {
  ensure(normalizeStockUnit(item.unit) === 'pcs', 409, 'This request requires a listing counted in pieces.');
  const counted = data.countedUnreservedQuantity;
  const recordedUnreserved = item.stock_quantity - item.reserved_quantity;
  ensure(data.quantity <= (counted ?? recordedUnreserved), 409, counted === undefined
    ? 'The offer exceeds the unreserved ledger count. Enter the unreserved pieces you counted on the shelf.'
    : 'The offer exceeds the unreserved pieces you counted on the shelf.');
  const countChanged = counted !== undefined && counted !== recordedUnreserved;
  const completedSpecs = Object.keys(verifiedSpecs).filter(key => item.specs[key] !== verifiedSpecs[key]);
  if (!countChanged && !completedSpecs.length) return item;
  const correctedTotal = item.reserved_quantity + (counted ?? recordedUnreserved);
  ensure(correctedTotal <= 1000000, 409, 'The corrected inventory total exceeds the stock limit.');
  await recordInventoryRevision(db, item);
  await rows(db, `UPDATE inventory_items SET stock_quantity = ?, specs = ?, revision = revision + 1,
    updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [correctedTotal, JSON.stringify(verifiedSpecs), item.id]);
  if (countChanged) {
    await event(db, user, 'STOCK_RECONCILED_PRIVATE',
      `Listing #${item.id}: shelf count corrected from ${recordedUnreserved} to ${counted} unreserved pieces. ${item.reserved_quantity} held pieces preserved.`);
    await event(db, user, 'STOCK_RECONCILED', 'Supplier reconciled the shelf record before declaring stock.', request.id);
  }
  if (completedSpecs.length) {
    await event(db, user, 'INVENTORY_SPECS_VERIFIED', `Listing #${item.id}: shelf-verified missing specifications: ${completedSpecs.join(', ')}.`);
    await event(db, user, 'SHELF_SPECS_VERIFIED', 'Supplier verified missing requested specifications against the physical part.', request.id);
  }
  return { ...item, specs: verifiedSpecs, stock_quantity: correctedTotal, revision: item.revision + 1 };
}

export async function recordStockDeclaration(db, user, request, item, offer) {
  await rows(db, 'UPDATE inventory_items SET verified_at = UTC_TIMESTAMP(3) WHERE id = ?', [item.id]);
  await event(db, user, 'STOCK_CONFIRMED', `Supplier declared ${offer.confirmed_quantity} pieces of ${item.part_number} available.`, request.id);
  if (usableOffer(request, item, offer, offer.responded_at)) {
    // The caller holds the request row, so a later confirmation cannot replace the first event.
    const prior = await first(db, "SELECT id FROM activity_events WHERE request_id = ? AND event_type = 'FIRST_USABLE_OFFER' LIMIT 1", [request.id]);
    if (!prior) await event(db, user, 'FIRST_USABLE_OFFER', 'First full offer confirmed ready for handoff by the deadline.', request.id);
  }
}

export async function respondToOffer(db, user, offerId, data) {
  return transaction(db, async connection => {
    const link = await first(connection, `SELECT o.request_id FROM supplier_offers o JOIN inventory_items i ON i.id = o.inventory_id
      WHERE o.id = ? AND i.organization_id = ? AND o.shelf_check_id IS NULL`, [offerId, user.organization_id]);
    ensure(link, 404, 'Confirmation request was not found.');
    const request = await first(connection, 'SELECT * FROM spare_part_requests WHERE id = ? FOR UPDATE', [link.request_id]);
    const offer = await first(connection, 'SELECT * FROM supplier_offers WHERE id = ? FOR UPDATE', [offerId]);
    const item = await first(connection, 'SELECT * FROM inventory_items WHERE id = ? FOR UPDATE', [offer.inventory_id]);
    ensure(openStates.includes(request.state), 409, 'This emergency request is no longer accepting confirmations.');
    ensure(offerStatus(offer, item) === 'PENDING', 409, 'This confirmation is no longer pending. Ask the factory to refresh it.');
    if (data.decision === 'DENIED') {
      await rows(connection, "UPDATE supplier_offers SET state = 'DENIED', responded_by = ?, responded_at = UTC_TIMESTAMP(3), supplier_note = ? WHERE id = ?",
        [user.id, data.note, offerId]);
      await event(connection, user, 'CONFIRMATION_DENIED', `Supplier reported ${item.part_number} unavailable.`, request.id);
      return { state: 'DENIED' };
    }
    ensure(!data.estimatedArrival || data.estimatedArrival >= data.availableFrom, 400, 'Estimated arrival cannot precede handoff readiness.');
    const stock = await reconcileOfferedStock(connection, user, request, item, data);
    const respondedAt = new Date();
    const expiresAt = afterHours(config.CONFIRMATION_HOURS);
    await rows(connection, `UPDATE supplier_offers SET state = 'CONFIRMED', responded_by = ?, responded_at = ?,
      inventory_revision = ?, expires_at = ?, confirmed_quantity = ?, item_condition = ?, available_from = ?, handoff_method = ?, unit_price = ?,
      supplier_note = ?, estimated_arrival_at = ? WHERE id = ?`,
    [user.id, respondedAt, stock.revision, expiresAt, data.quantity, data.condition, data.availableFrom, data.handoffMethod,
      data.unitPrice, data.note, data.estimatedArrival, offerId]);
    await recordStockDeclaration(connection, user, request, stock, {
      ...offer, state: 'CONFIRMED', inventory_revision: stock.revision, expires_at: expiresAt,
      confirmed_quantity: data.quantity, available_from: data.availableFrom, responded_at: respondedAt
    });
    return { state: 'CONFIRMED' };
  });
}

export async function reserve(db, user, requestId, data) {
  return transaction(db, async connection => {
    const request = await ownedRequest(connection, user, requestId, true);
    // The request row serializes retries. Locking a missing reservation here would also lock an index gap shared by other requests.
    const prior = await first(connection, 'SELECT * FROM reservations WHERE request_id = ? AND idempotency_key = ?', [requestId, data.idempotencyKey]);
    if (prior) {
      ensure(prior.offer_id === data.offerId && prior.quantity === data.quantity && prior.handoff_method === data.handoffMethod,
        409, 'This submission key already belongs to a different reservation.');
      return { id: prior.id, state: prior.state, replayed: true };
    }
    ensure(openStates.includes(request.state), 409, 'This request already has a reservation or is closed.');
    ensure(request.quantity === data.quantity, 400, 'Reserve the full requested quantity in one reservation.');
    const offer = await first(connection, 'SELECT * FROM supplier_offers WHERE id = ? AND request_id = ? FOR UPDATE', [data.offerId, requestId]);
    ensure(offer, 404, 'Offer was not found for this request.');
    const item = await first(connection, 'SELECT * FROM inventory_items WHERE id = ? FOR UPDATE', [offer.inventory_id]);
    ensure(item.organization_id !== user.organization_id && offerStatus(offer, item) === 'CONFIRMED', 409, 'A current supplier confirmation is required.');
    ensure(normalizeStockUnit(item.unit) === 'pcs', 409, 'This request requires a listing counted in pieces.');
    ensure(technicallyEligible(request, item, offer),
      409, 'This part requires documented technical verification.');
    ensure(offer.confirmed_quantity >= data.quantity, 409, 'The supplier confirmed fewer units than requested.');
    ensure(offer.handoff_method === 'EITHER' || offer.handoff_method === data.handoffMethod, 409, 'Choose a handoff method offered by the supplier.');
    ensure(item.stock_quantity - item.reserved_quantity >= data.quantity, 409, 'Stock is no longer sufficient. Choose another confirmed offer.');
    const late = isLateReadiness(offer.available_from, request.required_by);
    ensure(!late || data.acceptLateReadiness, 409, 'Acknowledge that this offer is ready for handoff after the required time.');
    const expiry = new Date(Math.max(Date.now(), new Date(offer.available_from).getTime()) + config.RESERVATION_HOURS * hour);
    const result = await rows(connection, `INSERT INTO reservations (request_id, offer_id, inventory_id, created_by,
      idempotency_key, quantity, handoff_method, state, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'RESERVED', ?)`,
    [requestId, offer.id, item.id, user.id, data.idempotencyKey, data.quantity, data.handoffMethod, expiry]);
    await rows(connection, 'UPDATE inventory_items SET reserved_quantity = reserved_quantity + ? WHERE id = ?', [data.quantity, item.id]);
    await rows(connection, "UPDATE spare_part_requests SET state = 'SOURCING_IN_PROGRESS' WHERE id = ?", [requestId]);
    await closePendingReplies(connection, requestId);
    await event(connection, user, 'STOCK_RESERVED', `${data.quantity} pieces of ${item.part_number} reserved.`, requestId);
    if (late) await event(connection, user, 'LATE_READINESS_ACCEPTED', 'Factory accepted handoff readiness after the required time.', requestId);
    return { id: result.insertId, state: 'RESERVED', replayed: false };
  });
}

export const supplierReservations = (db, user) => rows(db, `SELECT p.id, p.request_id, p.quantity, p.state, p.expires_at,
  p.handoff_method, p.created_at, p.updated_at, p.issue_reason, p.returned_quantity, p.reconciliation_note, p.cancelled_by_role, p.cancellation_reason, p.handoff_reference, p.receipt_evidence,
  i.part_number, i.location, buyer.name AS buyer, r.urgency
  FROM reservations p JOIN inventory_items i ON i.id = p.inventory_id JOIN spare_part_requests r ON r.id = p.request_id
  JOIN organizations buyer ON buyer.id = r.organization_id WHERE i.organization_id = ?
  ORDER BY (p.state IN ('RESERVED', 'READY', 'DISPATCHED', 'DISPUTED')) DESC, p.created_at DESC, p.id DESC`, [user.organization_id]);

const transitions = {
  READY: { states: ['RESERVED'], role: 'SUPPLIER', message: 'Supplier marked the part ready for handoff.' },
  DISPATCHED: { states: ['READY'], role: 'SUPPLIER', message: 'Supplier recorded collection or dispatch.' },
  RECEIVED: { states: ['DISPATCHED', 'DISPUTED'], role: 'FACTORY', message: 'Factory confirmed part receipt.' },
  DISPUTED: { states: ['DISPATCHED'] },
  RECONCILED: { states: ['DISPUTED'], role: 'SUPPLIER' },
  CANCELLED: { states: holdStates, message: 'Reservation cancelled and reserved stock released.' },
  EXPIRED: { states: holdStates, message: 'Reservation expired and reserved stock released.' }
};

function transitionPayload(action, details) {
  if (action === 'DISPATCHED') return { handoffReference: details.handoffReference ?? null };
  if (action === 'RECEIVED') return { receiptEvidence: details.receiptEvidence ?? null };
  if (action === 'DISPUTED') return { reason: details.reason };
  if (action === 'RECONCILED') return { returnedQuantity: details.returnedQuantity, reason: details.reason };
  if (action === 'CANCELLED') return { reason: details.reason ?? null };
  return {};
}

function payloadHash(payload) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function transitionAlreadyApplied(reservation, action, payload, role) {
  if (action === 'READY') return ['READY', 'DISPATCHED', 'DISPUTED', 'RECEIVED', 'RECONCILED'].includes(reservation.state);
  if (action === 'DISPATCHED') return Boolean(reservation.dispatched_at)
    && reservation.handoff_reference === payload.handoffReference;
  if (action === 'RECEIVED') return reservation.state === 'RECEIVED'
    && reservation.receipt_evidence === payload.receiptEvidence;
  if (action === 'DISPUTED') return ['DISPUTED', 'RECONCILED'].includes(reservation.state)
    && reservation.issue_reason === payload.reason;
  if (action === 'RECONCILED') return reservation.state === 'RECONCILED'
    && reservation.returned_quantity === payload.returnedQuantity
    && reservation.reconciliation_note === payload.reason;
  if (action === 'CANCELLED') return reservation.state === 'CANCELLED'
    && reservation.cancelled_by_role === role
    && reservation.cancellation_reason === payload.reason;
  return action === 'EXPIRED' && reservation.state === 'EXPIRED';
}

async function replayTransition(db, reservation, action, user, payload) {
  const prior = await first(db, `SELECT actor_role, payload_hash FROM reservation_transition_replays
    WHERE reservation_id = ? AND action = ? FOR UPDATE`, [reservation.id, action]);
  const role = user?.role ?? 'SYSTEM';
  const hash = payloadHash(payload);
  if (prior) {
    ensure(prior.actor_role === role && prior.payload_hash === hash, 409,
      'This reservation transition was already submitted with different details.');
    return { state: reservation.state, replayed: true };
  }
  if (!transitionAlreadyApplied(reservation, action, payload, role)) return null;
  await rows(db, `INSERT INTO reservation_transition_replays
    (reservation_id, action, actor_role, payload_hash) VALUES (?, ?, ?, ?)`,
  [reservation.id, action, role, hash]);
  return { state: reservation.state, replayed: true };
}

export async function changeReservation(db, user, reservationId, action, details = {}) {
  const rule = transitions[action];
  ensure(rule && (!rule.role || user?.role === rule.role) && (action === 'EXPIRED' ? !user : user), 403, 'This role cannot perform that action.');
  return transaction(db, async connection => {
    const link = await first(connection, `SELECT p.request_id, p.inventory_id, r.organization_id AS factory_id,
      i.organization_id AS supplier_id FROM reservations p JOIN spare_part_requests r ON r.id = p.request_id
      JOIN inventory_items i ON i.id = p.inventory_id WHERE p.id = ?`, [reservationId]);
    ensure(link && (!user || (user.role === 'FACTORY' ? link.factory_id : link.supplier_id) === user.organization_id),
      404, 'Reservation was not found.');
    const request = await first(connection, 'SELECT * FROM spare_part_requests WHERE id = ? FOR UPDATE', [link.request_id]);
    const item = await first(connection, 'SELECT * FROM inventory_items WHERE id = ? FOR UPDATE', [link.inventory_id]);
    const reservation = await first(connection, 'SELECT * FROM reservations WHERE id = ? FOR UPDATE', [reservationId]);
    const payload = transitionPayload(action, details);
    const replay = await replayTransition(connection, reservation, action, user, payload);
    if (replay) return replay;
    if (action === 'EXPIRED' && (!rule.states.includes(reservation.state) || new Date(reservation.expires_at) > new Date())) return null;
    ensure(rule.states.includes(reservation.state), 409, `Cannot move a ${reservation.state.toLowerCase()} reservation to ${action.toLowerCase()}.`);
    ensure(request.state === 'SOURCING_IN_PROGRESS', 409, 'The emergency request is no longer in progress.');
    if (action === 'READY' || action === 'DISPATCHED') ensure(new Date(reservation.expires_at) > new Date(), 409, 'This hold has expired. Cancel it or run reservation cleanup.');
    if (action === 'RECONCILED') ensure(Number.isInteger(details.returnedQuantity) && details.returnedQuantity >= 0 && details.returnedQuantity <= reservation.quantity,
      409, 'Returned pieces must be between zero and the held quantity.');
    await rows(connection, 'UPDATE reservations SET state = ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?', [action, reservationId]);
    let message = rule.message;
    if (action === 'DISPATCHED') {
      await rows(connection, 'UPDATE reservations SET dispatched_at = UTC_TIMESTAMP(3), handoff_reference = ? WHERE id = ?', [details.handoffReference ?? null, reservationId]);
      if (details.handoffReference) message += ` Reference: ${details.handoffReference}`;
    } else if (action === 'DISPUTED') {
      await rows(connection, 'UPDATE reservations SET issue_reason = ? WHERE id = ?', [details.reason, reservationId]);
      message = `Handoff issue reported. Stock remains held. ${details.reason}`;
    } else if (action === 'RECONCILED') {
      const unrecovered = reservation.quantity - details.returnedQuantity;
      if (unrecovered) await recordInventoryRevision(connection, item);
      await rows(connection, `UPDATE inventory_items SET reserved_quantity = reserved_quantity - ?, stock_quantity = stock_quantity - ?,
        revision = revision + ?, updated_at = UTC_TIMESTAMP(3) WHERE id = ?`,
      [reservation.quantity, unrecovered, Number(unrecovered > 0), item.id]);
      await rows(connection, 'UPDATE reservations SET returned_quantity = ?, reconciliation_note = ? WHERE id = ?',
        [details.returnedQuantity, details.reason, reservationId]);
      await rows(connection, "UPDATE supplier_offers SET state = 'EXPIRED', closed_at = UTC_TIMESTAMP(3) WHERE id = ?", [reservation.offer_id]);
      await rows(connection, "UPDATE spare_part_requests SET state = 'OPEN' WHERE id = ?", [request.id]);
      await closePendingReplies(connection, request.id);
      message = `Handoff reconciled: ${details.returnedQuantity} returned, ${unrecovered} unrecovered. Sourcing reopened. ${details.reason}`;
    } else if (action === 'CANCELLED' || action === 'EXPIRED') {
      await rows(connection, 'UPDATE inventory_items SET reserved_quantity = reserved_quantity - ? WHERE id = ?', [reservation.quantity, item.id]);
      await rows(connection, "UPDATE spare_part_requests SET state = 'OPEN' WHERE id = ?", [request.id]);
      if (action === 'CANCELLED') {
        await rows(connection, 'UPDATE reservations SET cancelled_by_role = ?, cancellation_reason = ? WHERE id = ?',
          [user.role, details.reason ?? null, reservationId]);
        if (user.role === 'SUPPLIER') {
          await rows(connection, "UPDATE supplier_offers SET state = 'EXPIRED', closed_at = UTC_TIMESTAMP(3) WHERE id = ?", [reservation.offer_id]);
          message = 'Supplier cancelled the reservation. Stock released and fresh confirmation required.';
        }
        if (details.reason) message += ` Reason: ${details.reason}`;
      }
      await closePendingReplies(connection, request.id);
    } else if (action === 'RECEIVED') {
      await rows(connection, `UPDATE inventory_items SET reserved_quantity = reserved_quantity - ?, stock_quantity = stock_quantity - ?,
        updated_at = UTC_TIMESTAMP(3) WHERE id = ?`, [reservation.quantity, reservation.quantity, item.id]);
      await rows(connection, "UPDATE spare_part_requests SET state = 'FULFILLED', receipt_at = UTC_TIMESTAMP(3) WHERE id = ?", [request.id]);
      await rows(connection, 'UPDATE reservations SET receipt_evidence = ? WHERE id = ?', [details.receiptEvidence ?? null, reservationId]);
      await closePendingReplies(connection, request.id);
      if (details.receiptEvidence) message += ` Receipt note: ${details.receiptEvidence}`;
    }
    await rows(connection, `INSERT INTO reservation_transition_replays
      (reservation_id, action, actor_role, payload_hash) VALUES (?, ?, ?, ?)`,
    [reservationId, action, user?.role ?? 'SYSTEM', payloadHash(payload)]);
    await event(connection, user ?? { id: null, organization_id: link.factory_id }, `RESERVATION_${action}`, message, request.id);
    return { state: action };
  });
}

export async function expireHolds(db) {
  await rows(db, `UPDATE supplier_offers SET state = 'EXPIRED'
    WHERE state = 'PENDING' AND expires_at <= UTC_TIMESTAMP(3)`);
  await rows(db, `UPDATE shelf_checks SET state = 'EXPIRED'
    WHERE state = 'PENDING' AND expires_at <= UTC_TIMESTAMP(3)`);
  const items = await rows(db, "SELECT id FROM reservations WHERE state IN ('RESERVED', 'READY') AND expires_at <= UTC_TIMESTAMP(3) ORDER BY id");
  let expired = 0;
  for (const item of items) {
    const result = await changeReservation(db, null, item.id, 'EXPIRED');
    if (result && !result.replayed) expired++;
  }
  return { expired };
}

export async function recordRestart(db, user, requestId) {
  return transaction(db, async connection => {
    const request = await ownedRequest(connection, user, requestId, true);
    ensure(request.state === 'FULFILLED', 409, 'Confirm part receipt before recording production restart.');
    if (request.restart_at) return { restartAt: request.restart_at, replayed: true };
    const restartAt = new Date();
    await rows(connection, 'UPDATE spare_part_requests SET restart_at = ? WHERE id = ?', [restartAt, requestId]);
    await event(connection, user, 'PRODUCTION_RESTARTED', 'Factory separately recorded production restart.', requestId);
    return { restartAt };
  });
}

