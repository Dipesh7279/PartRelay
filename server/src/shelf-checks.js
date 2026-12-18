import { config } from './config.js';
import { event, first, rows, transaction } from './database.js';
import { ensure } from './errors.js';
import { addInventory } from './inventory.js';
import { classify, distanceKm } from './matching.js';
import {
  openStates, ownedRequest, reconcileOfferedStock, recordStockDeclaration, requestHasUsableOffer
} from './sourcing.js';

const limit = 3;
const stateOf = check => check.state === 'PENDING' && check.expires_at <= new Date() ? 'EXPIRED' : check.state;

async function invitationBlock(db, request, count) {
  if (!openStates.includes(request.state)) return 'This request is no longer sourcing parts.';
  if (!request.manufacturer_key || !request.part_key) return 'A manufacturer and exact part number are required.';
  if (request.required_by <= new Date()) return 'The request deadline has passed.';
  if (count >= limit) return 'All three shelf check invitations have been used.';
  if (await requestHasUsableOffer(db, request)) return 'A full offer is already confirmed for handoff by the deadline.';
  return null;
}

export async function factoryShelfChecks(db, user, id) {
  const request = await ownedRequest(db, user, id);
  const checks = await rows(db, `SELECT c.id, c.supplier_organization_id, c.state, c.expires_at, org.name AS supplier
    FROM shelf_checks c JOIN organizations org ON org.id = c.supplier_organization_id WHERE c.request_id = ? ORDER BY c.id DESC`, [id]);
  const blocked = await invitationBlock(db, request, checks.length);
  const candidates = blocked ? [] : await rows(db, `SELECT org.id, org.name, org.latitude, org.longitude, org.capability_categories, org.working_hours
    FROM organizations org WHERE org.cluster = ? AND org.id <> ? AND org.shelf_checks_enabled
      AND EXISTS (SELECT 1 FROM users u WHERE u.organization_id = org.id AND u.role = 'SUPPLIER' AND u.active)
      AND NOT EXISTS (SELECT 1 FROM shelf_checks c WHERE c.request_id = ? AND c.supplier_organization_id = org.id)`,
  [user.cluster, user.organization_id, id]);
  return {
    checks: checks.map(check => ({ ...check, state: stateOf(check) })),
    candidates: candidates.map(org => ({ id: org.id, name: org.name, km: Math.round(distanceKm(request, org) * 10) / 10,
      capabilityCategories: org.capability_categories ?? [], workingHours: org.working_hours,
      categoryMatch: org.capability_categories?.includes(request.category) ?? false }))
      .sort((a, b) => Number(b.categoryMatch) - Number(a.categoryMatch) || a.km - b.km || a.id - b.id),
    remaining: limit - checks.length,
    blocked
  };
}

export function inviteShelfCheck(db, user, id, supplierId) {
  return transaction(db, async connection => {
    const request = await ownedRequest(connection, user, id, true);
    const existing = await rows(connection, 'SELECT supplier_organization_id FROM shelf_checks WHERE request_id = ?', [id]);
    ensure(!existing.some(item => item.supplier_organization_id === supplierId), 409, 'This supplier already received a shelf check for this request.');
    const blocked = await invitationBlock(connection, request, existing.length);
    ensure(!blocked, 409, blocked);
    const supplier = await first(connection, `SELECT org.id, org.name FROM organizations org
      WHERE org.id = ? AND org.cluster = ? AND org.id <> ? AND org.shelf_checks_enabled
        AND EXISTS (SELECT 1 FROM users u WHERE u.organization_id = org.id AND u.role = 'SUPPLIER' AND u.active) FOR UPDATE`,
    [supplierId, user.cluster, user.organization_id]);
    ensure(supplier, 404, 'No opted-in supplier in this cluster matches that selection.');
    const result = await rows(connection, 'INSERT INTO shelf_checks (request_id, supplier_organization_id, invited_by, expires_at) VALUES (?, ?, ?, ?)',
      [id, supplier.id, user.id, request.required_by]);
    await rows(connection, "UPDATE spare_part_requests SET state = 'AWAITING_CONFIRMATION' WHERE id = ?", [id]);
    await event(connection, user, 'SHELF_CHECK_INVITED', `Asked ${supplier.name} to check the shelf for the exact part.`, id);
    await event(connection, user, 'ALERT_DISPATCH_SIMULATED',
      `In-app shelf check created for ${supplier.name}. External SMS/WhatsApp delivery is simulated.`, id);
    return { id: result.insertId };
  });
}

export async function shelfCheckSettings(db, user, settings) {
  if (settings !== undefined) {
    await transaction(db, async connection => {
      const current = await first(connection, 'SELECT capability_categories, working_hours FROM organizations WHERE id = ? FOR UPDATE', [user.organization_id]);
      await rows(connection, 'UPDATE organizations SET shelf_checks_enabled = ?, capability_categories = ?, working_hours = ? WHERE id = ?',
        [settings.enabled, JSON.stringify(settings.capabilityCategories ?? current.capability_categories ?? []),
          settings.workingHours === undefined ? current.working_hours : settings.workingHours, user.organization_id]);
    });
  }
  const org = await first(db, 'SELECT shelf_checks_enabled, capability_categories, working_hours FROM organizations WHERE id = ?', [user.organization_id]);
  return { enabled: Boolean(org.shelf_checks_enabled), capabilityCategories: org.capability_categories ?? [], workingHours: org.working_hours };
}

export async function supplierShelfChecks(db, user) {
  const checks = await rows(db, `SELECT c.id, c.state, c.expires_at, r.manufacturer, r.part_number, r.specs, r.category,
      r.quantity, r.required_by, r.urgency, r.id AS request_id, org.name AS requester, i.id AS listing_id,
      i.specs AS listing_specs, i.category AS listing_category, i.manufacturer_key AS listing_manufacturer_key,
      i.part_key AS listing_part_key, r.manufacturer_key, r.part_key
    FROM shelf_checks c JOIN spare_part_requests r ON r.id = c.request_id JOIN organizations org ON org.id = r.organization_id
    LEFT JOIN inventory_items i ON i.organization_id = c.supplier_organization_id
      AND i.manufacturer_key = r.manufacturer_key AND i.part_key = r.part_key AND i.unit = 'pcs'
      AND i.availability = 'ACTIVE'
    WHERE c.supplier_organization_id = ? ORDER BY (c.state = 'PENDING' AND c.expires_at > UTC_TIMESTAMP(3)) DESC,
      FIELD(r.urgency, 'CRITICAL','HIGH','STANDARD'), r.required_by, c.id DESC`, [user.organization_id]);
  return checks.map(check => {
    const { listing_specs, listing_category, listing_manufacturer_key, listing_part_key, manufacturer_key, part_key, ...safe } = check;
    const technical = check.listing_id ? classify({ ...check, manufacturer_key, part_key }, {
      category: listing_category, specs: listing_specs, manufacturer_key: listing_manufacturer_key, part_key: listing_part_key
    }) : null;
    return { ...safe, state: stateOf(check), missing_specs: technical?.missing ?? [], conflicting_specs: technical?.conflicts ?? [] };
  });
}

async function checkedStock(db, user, request, data) {
  if (data.stock.source === 'EXISTING') {
    const item = await first(db, 'SELECT * FROM inventory_items WHERE id = ? AND organization_id = ? FOR UPDATE',
      [data.stock.inventoryId, user.organization_id]);
    ensure(item, 404, 'This piece listing could not be found in your stock.');
    ensure(item.availability === 'ACTIVE' && item.manufacturer_key === request.manufacturer_key
      && item.part_key === request.part_key && item.category === request.category, 409,
      'Choose an active listing with the exact manufacturer, part identifier and category.');
    const technical = classify(request, item);
    ensure(!technical.conflicts.length, 409, 'The listing conflicts with a required specification. Verify and correct the listing in Inventory before replying.');
    const verifiedSpecs = { ...item.specs };
    for (const [key, value] of Object.entries(request.specs)) {
      if (verifiedSpecs[key] == null || verifiedSpecs[key] === '') verifiedSpecs[key] = value;
    }
    ensure(classify(request, { ...item, specs: verifiedSpecs }).group === 'A', 409, 'Verify all requested specifications against the physical stock.');
    return reconcileOfferedStock(db, user, request, item, data, verifiedSpecs);
  }
  const counted = data.countedUnreservedQuantity ?? data.quantity;
  ensure(counted >= data.quantity, 409, 'The offer exceeds the unreserved pieces you counted on the shelf.');
  const existing = await first(db, `SELECT id, availability FROM inventory_items WHERE organization_id = ?
    AND manufacturer_key = ? AND part_key = ? AND unit = 'pcs'`, [user.organization_id, request.manufacturer_key, request.part_key]);
  ensure(existing?.availability !== 'UNAVAILABLE', 409,
    'The exact piece listing is marked unavailable. If stock is on the shelf, mark the listing active in Inventory and refresh this shelf check.');
  ensure(!existing, 409, 'An exact piece listing already exists. Refresh and select it.');
  const id = await addInventory(db, user, {
    manufacturer: request.manufacturer, partNumber: request.part_number, category: request.category,
    description: `Shelf-checked ${request.part_number}`, specs: request.specs, unit: 'pcs', stockQuantity: counted,
    condition: data.condition, unitPrice: data.unitPrice, location: data.stock.location, shared: false
  });
  return first(db, 'SELECT * FROM inventory_items WHERE id = ?', [id]);
}

export function replyToShelfCheck(db, user, id, data) {
  return transaction(db, async connection => {
    const link = await first(connection, 'SELECT request_id FROM shelf_checks WHERE id = ? AND supplier_organization_id = ?', [id, user.organization_id]);
    ensure(link, 404, 'Shelf check was not found.');
    const request = await first(connection, 'SELECT * FROM spare_part_requests WHERE id = ? FOR UPDATE', [link.request_id]);
    const check = await first(connection, 'SELECT * FROM shelf_checks WHERE id = ? FOR UPDATE', [id]);
    ensure(openStates.includes(request.state) && stateOf(check) === 'PENDING', 409, 'This shelf check is no longer accepting replies.');
    if (data.decision === 'UNAVAILABLE') {
      await rows(connection, "UPDATE shelf_checks SET state = 'UNAVAILABLE', responded_at = UTC_TIMESTAMP(3) WHERE id = ?", [id]);
      await event(connection, user, 'SHELF_CHECK_UNAVAILABLE', 'Supplier checked the shelf and could not fill the request.', request.id);
      return { state: 'UNAVAILABLE' };
    }
    ensure(data.quantity >= request.quantity, 409, 'Confirm enough pieces to fill the whole request.');
    ensure(!data.estimatedArrival || data.estimatedArrival >= data.availableFrom, 400, 'Estimated arrival cannot precede handoff readiness.');
    const item = await checkedStock(connection, user, request, data);
    const respondedAt = new Date();
    ensure(respondedAt < check.expires_at, 409, 'The shelf check deadline has passed.');
    const expiresAt = new Date(+respondedAt + config.CONFIRMATION_HOURS * 3600000);
    await rows(connection, `INSERT INTO supplier_offers (request_id, inventory_id, inventory_revision, shelf_check_id, state,
      requested_at, expires_at, responded_by, responded_at, confirmed_quantity, item_condition, available_from, handoff_method, unit_price, supplier_note, estimated_arrival_at)
      VALUES (?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      request.id, item.id, item.revision, id, check.created_at, expiresAt, user.id, respondedAt,
      data.quantity, data.condition, data.availableFrom, data.handoffMethod, data.unitPrice, data.note, data.estimatedArrival
    ]);
    await rows(connection, "UPDATE shelf_checks SET state = 'FOUND', responded_at = ? WHERE id = ?", [respondedAt, id]);
    await recordStockDeclaration(connection, user, request, item, {
      state: 'CONFIRMED', shelf_check_id: id, inventory_revision: item.revision, expires_at: expiresAt,
      confirmed_quantity: data.quantity, available_from: data.availableFrom, responded_at: respondedAt
    });
    return { state: 'FOUND' };
  });
}
