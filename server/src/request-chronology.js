import { first } from './database.js';

export const requestAttempts = `WITH RECURSIVE request_attempts AS (
  SELECT id, id AS root_id, created_at AS root_created_at, 1 AS attempt_number
  FROM spare_part_requests WHERE organization_id = ? AND supersedes_request_id IS NULL
  UNION ALL
  SELECT r.id, a.root_id, a.root_created_at, a.attempt_number + 1
  FROM spare_part_requests r JOIN request_attempts a ON r.supersedes_request_id = a.id
  WHERE r.organization_id = ?
)`;

const attemptFacts = `EXISTS (SELECT 1 FROM reservations p WHERE p.request_id = r.id AND p.state = 'RECONCILED') AS reconciled,
  EXISTS (SELECT 1 FROM reservations p WHERE p.request_id = r.id AND p.state = 'CANCELLED' AND p.cancelled_by_role = 'SUPPLIER') AS supplier_cancelled,
  EXISTS (SELECT 1 FROM reservations p WHERE p.request_id = r.id AND p.state IN ('RESERVED','READY','DISPATCHED','DISPUTED')) AS active_hold`;

export const elapsedMinutes = (start, end) => end ? Math.max(0, (new Date(end) - new Date(start)) / 60000) : null;

export const attemptState = (db, requestId) => first(db,
  `SELECT ${attemptFacts} FROM spare_part_requests r WHERE r.id = ?`, [requestId]);

export function retryAllowed(request, facts, now = new Date()) {
  return ['OPEN', 'AWAITING_CONFIRMATION'].includes(request.state)
    && !facts.active_hold && (request.required_by <= now || Boolean(facts.reconciled) || Boolean(facts.supplier_cancelled));
}

export async function requestChronology(db, request) {
  const facts = await first(db, `${requestAttempts}
    SELECT a.root_id, a.root_created_at, a.attempt_number, r.supersedes_request_id AS previous_id, successor.id AS next_id,
      (SELECT MAX(member.receipt_at) FROM request_attempts chain JOIN spare_part_requests member ON member.id = chain.id
        WHERE chain.root_id = a.root_id) AS chain_receipt_at,
      ${attemptFacts}
    FROM request_attempts a JOIN spare_part_requests r ON r.id = a.id
    LEFT JOIN spare_part_requests successor ON successor.supersedes_request_id = r.id AND successor.organization_id = r.organization_id
    WHERE r.id = ?`, [request.organization_id, request.organization_id, request.id]);
  return {
    rootId: facts.root_id, attemptNumber: facts.attempt_number, previousId: facts.previous_id, nextId: facts.next_id,
    attemptReceiptMinutes: elapsedMinutes(request.created_at, request.receipt_at),
    originalReceiptMinutes: elapsedMinutes(facts.root_created_at, facts.chain_receipt_at),
    canFollowUp: !facts.next_id && retryAllowed(request, facts)
  };
}
