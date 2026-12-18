import { event, first, rows, transaction } from './database.js';
import { ensure } from './errors.js';
import { attemptState, retryAllowed } from './request-chronology.js';
import { closePendingReplies, ownedRequest } from './sourcing.js';

export function followUpRequest(db, user, requestId, requiredBy) {
  return transaction(db, async connection => {
    const original = await ownedRequest(connection, user, requestId, true);
    // The original request lock serializes attempts and retries against reservations and supplier replies.
    const successor = await first(connection, 'SELECT id, required_by FROM spare_part_requests WHERE supersedes_request_id = ?', [requestId]);
    if (successor) {
      ensure(+successor.required_by === +requiredBy, 409, 'This request already has a follow-up with a different deadline.');
      return { id: successor.id, replayed: true };
    }
    ensure(requiredBy > new Date(), 400, 'Choose a new deadline in the future.');
    const facts = await attemptState(connection, requestId);
    ensure(retryAllowed(original, facts), 409, 'Follow up after the deadline, a supplier cancellation, or a reconciled handoff. Release any active reservation first.');
    const created = await rows(connection, `INSERT INTO spare_part_requests (
      organization_id, created_by, supersedes_request_id, manufacturer, manufacturer_key, part_number, part_key,
      category, description, specs, quantity, urgency, required_by, downtime_hourly_cost, baseline_hours
    ) SELECT organization_id, ?, id, manufacturer, manufacturer_key, part_number, part_key,
      category, description, specs, quantity, urgency, ?, downtime_hourly_cost, baseline_hours
    FROM spare_part_requests WHERE id = ?`, [user.id, requiredBy, requestId]);
    await rows(connection, "UPDATE spare_part_requests SET state = 'CANCELLED' WHERE id = ?", [requestId]);
    await closePendingReplies(connection, requestId);
    await event(connection, user, 'REQUEST_SUPERSEDED', `Sourcing moved to follow-up PR-${created.insertId}.`, requestId);
    await event(connection, user, 'REQUEST_FOLLOW_UP_OPENED', `Follow-up to PR-${requestId} opened with a new deadline.`, created.insertId);
    return { id: created.insertId, replayed: false };
  });
}
