import { rows } from './database.js';
import { normalizeStockUnit } from '../../shared/parts.js';
import { elapsedMinutes as minutes, requestAttempts } from './request-chronology.js';

const average = numbers => {
  const values = numbers.filter(value => value !== null);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
};

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function episodesFor(requests) {
  const episodes = new Map();
  for (const request of requests) {
    const episode = episodes.get(request.root_id) ?? { usableAt: null, receiptAt: null };
    if (request.usable_at && (!episode.usableAt || request.usable_at < episode.usableAt)) episode.usableAt = request.usable_at;
    if (request.receipt_at) episode.receiptAt = request.receipt_at;
    episodes.set(request.root_id, episode);
  }
  return episodes;
}

export async function impact(db, user) {
  const [requests, offers, checks] = await Promise.all([
    rows(db, `${requestAttempts}
      SELECT r.id, r.description, r.part_number, r.state, r.created_at, r.receipt_at, r.restart_at,
      a.root_id, a.root_created_at, a.attempt_number,
      r.baseline_hours, r.downtime_hourly_cost,
      (SELECT MIN(e.created_at) FROM activity_events e WHERE e.request_id = r.id AND e.event_type = 'STOCK_CONFIRMED') AS confirmed_at,
      (SELECT MIN(e.created_at) FROM activity_events e WHERE e.request_id = r.id AND e.event_type = 'FIRST_USABLE_OFFER') AS usable_at,
      (SELECT MIN(o.responded_at) FROM supplier_offers o WHERE o.request_id = r.id AND o.shelf_check_id IS NULL) AS listed_reply_at,
      (SELECT MIN(c.responded_at) FROM shelf_checks c WHERE c.request_id = r.id) AS shelf_reply_at,
      (SELECT MIN(e.created_at) FROM activity_events e WHERE e.request_id = r.id AND e.event_type = 'STOCK_RESERVED') AS reserved_at,
      (SELECT MIN(e.created_at) FROM activity_events e WHERE e.request_id = r.id AND e.event_type = 'RESERVATION_DISPATCHED') AS handoff_at,
      (SELECT p.dispatched_at FROM reservations p WHERE p.request_id = r.id AND p.state = 'RECEIVED' ORDER BY p.id DESC LIMIT 1) AS successful_handoff_at
      FROM request_attempts a JOIN spare_part_requests r ON r.id = a.id ORDER BY r.created_at DESC, r.id DESC`,
    [user.organization_id, user.organization_id]),
    rows(db, `SELECT o.state, o.expires_at, o.responded_at, o.closed_at, o.inventory_revision, o.shelf_check_id,
        i.revision, i.is_shared, i.availability, i.unit, change_log.changed_at
      FROM supplier_offers o JOIN spare_part_requests r ON r.id = o.request_id
      JOIN inventory_items i ON i.id = o.inventory_id
      LEFT JOIN inventory_revision_changes change_log ON change_log.inventory_id = i.id AND change_log.previous_revision = o.inventory_revision
      WHERE r.organization_id = ?`, [user.organization_id]),
    rows(db, `SELECT c.state, c.expires_at, c.responded_at, c.closed_at FROM shelf_checks c JOIN spare_part_requests r
      ON r.id = c.request_id WHERE r.organization_id = ?`, [user.organization_id])
  ]);
  const episodes = episodesFor(requests);
  const measured = requests.map(request => {
    const receiptMinutes = minutes(request.created_at, request.receipt_at);
    const originalReceiptMinutes = minutes(request.root_created_at, episodes.get(request.root_id).receiptAt);
    const replies = [request.listed_reply_at, request.shelf_reply_at].filter(Boolean);
    const firstReplyAt = replies.length ? new Date(Math.min(...replies)) : null;
    const hasEstimate = receiptMinutes !== null && request.baseline_hours !== null && request.downtime_hourly_cost !== null;
    return {
      ...request, confirmationMinutes: minutes(request.created_at, request.confirmed_at),
      firstReplyMinutes: minutes(request.created_at, firstReplyAt), usableOfferMinutes: minutes(request.created_at, request.usable_at),
      reservationMinutes: minutes(request.created_at, request.reserved_at),
      handoffMinutes: minutes(request.created_at, request.handoff_at), receiptMinutes, originalReceiptMinutes,
      restartMinutes: minutes(request.root_created_at, request.restart_at),
      receiptToRestartMinutes: request.receipt_at ? minutes(request.receipt_at, request.restart_at) : null,
      handoffToReceiptMinutes: request.successful_handoff_at ? minutes(request.successful_handoff_at, request.receipt_at) : null,
      estimatedAvoidedCost: hasEstimate ? Math.max(0, request.baseline_hours - originalReceiptMinutes / 60) * request.downtime_hourly_cost : null
    };
  });
  const outcomes = { outreachCount: checks.length, respondedCount: 0, declinedCount: 0,
    unansweredTimeoutCount: 0, pendingCount: 0, closedCount: 0, ineligibleCount: 0 };
  const now = Date.now();
  for (const offer of offers) {
    const listingChanged = offer.inventory_revision !== offer.revision || (!offer.is_shared && !offer.shelf_check_id) || offer.availability === 'UNAVAILABLE';
    const withdrawnBeforeExpiry = Boolean(offer.closed_at) || normalizeStockUnit(offer.unit) !== 'pcs' ||
      (listingChanged && (!offer.changed_at || offer.changed_at < offer.expires_at));
    if (withdrawnBeforeExpiry && offer.state !== 'DENIED') outcomes.ineligibleCount++;
    if (offer.shelf_check_id) continue;
    outcomes.outreachCount++;
    if (offer.responded_at) {
      outcomes.respondedCount++;
      if (offer.state === 'DENIED') outcomes.declinedCount++;
    } else if (withdrawnBeforeExpiry) outcomes.closedCount++;
    else if (offer.expires_at <= now) outcomes.unansweredTimeoutCount++;
    else outcomes.pendingCount++;
  }
  for (const check of checks) {
    if (check.responded_at) {
      outcomes.respondedCount++;
      if (check.state === 'UNAVAILABLE') outcomes.declinedCount++;
    } else if (check.closed_at || check.state === 'CLOSED') outcomes.closedCount++;
    else if (check.state === 'EXPIRED' || check.expires_at <= now) outcomes.unansweredTimeoutCount++;
    else outcomes.pendingCount++;
  }
  const completed = outcomes.respondedCount + outcomes.unansweredTimeoutCount;
  const usableSamples = [];
  const receiptSamples = [];
  for (const request of requests.filter(item => item.attempt_number === 1)) {
    const episode = episodes.get(request.root_id);
    if (episode.usableAt) usableSamples.push(minutes(request.root_created_at, episode.usableAt));
    if (episode.receiptAt) receiptSamples.push(minutes(request.root_created_at, episode.receiptAt));
  }
  return {
    resolved: measured.filter(request => request.state === 'FULFILLED').length,
    restarted: measured.filter(request => request.restart_at).length,
    ...outcomes,
    completedResponseRate: completed ? outcomes.respondedCount / completed : null,
    pilot: {
      requestCount: episodes.size,
      usableOfferSamples: usableSamples.length,
      receiptSamples: receiptSamples.length,
      medianUsableOfferMinutes: median(usableSamples),
      medianReceiptMinutes: median(receiptSamples),
      unresolvedCount: episodes.size - receiptSamples.length
    },
    averageConfirmationMinutes: average(measured.map(request => request.confirmationMinutes)),
    averageFirstReplyMinutes: average(measured.map(request => request.firstReplyMinutes)),
    averageUsableOfferMinutes: average(measured.map(request => request.usableOfferMinutes)),
    averageReservationMinutes: average(measured.map(request => request.reservationMinutes)),
    averageHandoffMinutes: average(measured.map(request => request.handoffMinutes)),
    averageReceiptMinutes: average(measured.map(request => request.receiptMinutes)),
    requests: measured
  };
}
