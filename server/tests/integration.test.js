import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import supertest from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { connect, first, rows } from '../src/database.js';
import { expireHolds } from '../src/sourcing.js';
import { clearDemo, migrate } from '../db.js';
import { demoPassword, seedDemo } from '../seeds/demo.js';
import { mixedCsv, mixedXlsx, offerDeclaration, testRequest } from './fixtures.js';

const db = connect(config.TEST_DB_NAME);
const app = createApp(db, { log: false, serveClient: false });
const request = supertest(app);
let factory;
let supplier;
let otherSupplier;
let otherFactory;

async function login(email) {
  const agent = supertest.agent(app);
  await agent.post('/api/auth/login').send({ email: `${email}@partrelay.demo`, password: demoPassword }).expect(200);
  return agent;
}

before(async () => {
  await migrate(db);
  await clearDemo(db, { test: true });
  await seedDemo(db);
  [factory, supplier, otherSupplier, otherFactory] = await Promise.all(['factory', 'supplier', 'stale', 'factory2'].map(login));
});
after(() => db.end());

async function make(agent = factory, data = {}) {
  return (await agent.post('/api/requests').send(testRequest(data)).expect(201)).body.id;
}
async function ask(id, inventoryId = 3, agent = factory, verificationNote = null) {
  return (await agent.post(`/api/requests/${id}/confirmations`).send({ inventoryId, verificationNote }).expect(201)).body.id;
}
async function declare(id, quantity, agent = supplier) {
  await agent.patch(`/api/supplier/confirmations/${id}`).send(offerDeclaration(quantity)).expect(200);
}
const reserve = (agent, requestId, offerId, key, extra = {}) => agent.post(`/api/requests/${requestId}/reservations`)
  .send({ offerId, quantity: 4, handoffMethod: 'PICKUP', idempotencyKey: key, ...extra });
const transition = (agent, reservationId, action, details = {}) => agent.patch(`/api/reservations/${reservationId}`).send({ action, ...details });

test('migrations, seeded authentication, private resources and allowed request origins', async () => {
  const engine = await first(db, "SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inventory_items'");
  assert.equal(engine.ENGINE, 'InnoDB');
  const id = await make();
  await request.get('/api/requests').expect(401);
  await request.post('/api/auth/login').set('Origin', 'https://other.invalid').send({}).expect(403);
  await factory.get('/api/inventory').expect(403);
  await supplier.get(`/api/requests/${id}`).expect(403);
  await otherFactory.get(`/api/requests/${id}`).expect(404);
  await otherFactory.get(`/api/requests/${id}/matches`).expect(404);
  await otherSupplier.patch('/api/inventory/3').send({
    stockQuantity: 12, condition: 'NEW', location: 'Butibori', availability: 'ACTIVE', shared: true
  }).expect(404);
  const discovered = (await factory.get(`/api/requests/${id}/matches`).expect(200)).body;
  assert.equal(discovered.find(item => item.id === 3).group, 'A');
  assert.equal(discovered.find(item => item.id === 1).group, 'C');
  assert.equal(discovered.some(item => item.id === 7), false);
  assert.equal(discovered.some(item => 'location' in item || 'unitPrice' in item || 'reserved_quantity' in item), false);
});

test('valid CSV and XLSX rows import unverified; existing, duplicate and invalid rows are preserved or rejected', async () => {
  for (const [filename, data, statuses] of [
    ['part.csv', mixedCsv('ITCSV'), ['VALID', 'DUPLICATE', 'INVALID', 'INVALID']],
    ['part.xlsx', await mixedXlsx('ITXLSX'), ['VALID', 'DUPLICATE', 'INVALID', 'INVALID', 'INVALID']]
  ]) {
    const preview = await supplier.post('/api/inventory/import/preview').attach('file', data, filename).expect(200);
    assert.deepEqual(preview.body.rows.map(row => row.status), statuses);
    const committed = await supplier.post('/api/inventory/import/commit').attach('file', data, filename).expect(200);
    assert.equal(committed.body.imported, 1);
    const again = await supplier.post('/api/inventory/import/commit').attach('file', data, filename).expect(200);
    assert.equal(again.body.imported, 0);
  }
  const imported = await rows(db, "SELECT stock_quantity, reserved_quantity, verified_at FROM inventory_items WHERE manufacturer = 'BenchLab'");
  assert.equal(imported.length, 2);
  assert(imported.every(item => item.stock_quantity === 8 && item.reserved_quantity === 0 && item.verified_at === null));
});

test('offer ownership, known incompatibility and a documented uncertain match are enforced', async () => {
  const id = await make();
  await factory.post(`/api/requests/${id}/confirmations`).send({ inventoryId: 1 }).expect(409);
  await factory.post(`/api/requests/${id}/confirmations`).send({ inventoryId: 8 }).expect(409);
  const uncertain = await ask(id, 8, factory, 'Checked manufacturer drawing and catalog dimensions against the assembly.');
  const offer = await first(db, 'SELECT verified_by, verified_at, verification_note FROM supplier_offers WHERE id = ?', [uncertain]);
  assert.equal(offer.verified_by, 1);
  assert(offer.verified_at instanceof Date);
  assert.match(offer.verification_note, /catalog dimensions/);
  const offerId = await ask(id);
  await otherSupplier.patch(`/api/supplier/confirmations/${offerId}`).send(offerDeclaration()).expect(404);
  await factory.patch(`/api/supplier/confirmations/${offerId}`).send(offerDeclaration()).expect(403);
});

test('expired, denied, unresponsive and insufficient supplier offers cannot authorize reservation', async () => {
  const id = await make();
  const firstOffer = await ask(id);
  await reserve(factory, id, firstOffer, 'pending-offer-key').expect(409);
  await declare(firstOffer, 3);
  await reserve(factory, id, firstOffer, 'short-offer-key').expect(409);
  await rows(db, 'UPDATE supplier_offers SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id = ?', [firstOffer]);
  assert.equal((await factory.get(`/api/requests/${id}`).expect(200)).body.offers[0].state, 'EXPIRED');
  await reserve(factory, id, firstOffer, 'expired-offer-key').expect(409);
  const alternative = await ask(id, 2);
  await otherSupplier.patch(`/api/supplier/confirmations/${alternative}`).send({ decision: 'DENIED', note: 'Shelf count zero.' }).expect(200);
  await reserve(factory, id, alternative, 'denied-offer-key-1').expect(409);
  const retry = await ask(id);
  await declare(retry, 4);
  const reserved = await reserve(factory, id, retry, 'alternative-live-offer').expect(201);
  await transition(factory, reserved.body.id, 'CANCELLED').expect(200);
});

test('concurrent reservations for four units with five available allow one allocation; repeated submissions create one row', async () => {
  await rows(db, 'UPDATE inventory_items SET stock_quantity = 5 WHERE id = 3');
  const [a, b] = await Promise.all([make(), make(otherFactory)]);
  const [aOffer, bOffer] = await Promise.all([ask(a), ask(b, 3, otherFactory)]);
  await Promise.all([declare(aOffer, 4), declare(bOffer, 4)]);
  const attempts = await Promise.all([reserve(factory, a, aOffer, 'concurrent-factory-a'), reserve(otherFactory, b, bOffer, 'concurrent-factory-b')]);
  assert.deepEqual(attempts.map(reply => reply.status).sort(), [201, 409]);
  const winnerIndex = attempts.findIndex(reply => reply.status === 201);
  const winner = attempts[winnerIndex].body;
  const loser = attempts[1 - winnerIndex];
  assert.match(loser.body.error, /stock is no longer sufficient/i);
  const [agent, item, offer, key] = winnerIndex === 0 ? [factory, a, aOffer, 'concurrent-factory-a']
    : [otherFactory, b, bOffer, 'concurrent-factory-b'];
  const replay = await reserve(agent, item, offer, key).expect(200);
  assert.deepEqual(replay.body, { id: winner.id, state: 'RESERVED', replayed: true });
  assert.deepEqual(await first(db, 'SELECT stock_quantity, reserved_quantity FROM inventory_items WHERE id = 3'),
    { stock_quantity: 5, reserved_quantity: 4 });
  const count = await first(db, 'SELECT COUNT(*) AS count FROM reservations WHERE request_id IN (?, ?)', [a, b]);
  assert.equal(count.count, 1);
  const cancel = await Promise.all([transition(agent, winner.id, 'CANCELLED'), transition(supplier, winner.id, 'CANCELLED')]);
  assert.deepEqual(cancel.map(reply => reply.status).sort(), [200, 409]);
  const cancelledBy = cancel[0].status === 200 ? agent : supplier;
  const otherRole = cancel[0].status === 200 ? supplier : agent;
  assert.equal((await transition(cancelledBy, winner.id, 'CANCELLED').expect(200)).body.replayed, true);
  await transition(otherRole, winner.id, 'CANCELLED').expect(409);
  assert.deepEqual(await first(db, 'SELECT stock_quantity, reserved_quantity FROM inventory_items WHERE id = 3'),
    { stock_quantity: 5, reserved_quantity: 0 });
  await rows(db, 'UPDATE inventory_items SET stock_quantity = 12 WHERE id = 3');
});

test('reservation state machine enforces roles, records receipt and restart separately, and updates measurements', async () => {
  const id = await make();
  const offer = await ask(id);
  await declare(offer, 4);
  const attempts = await Promise.all([reserve(factory, id, offer, 'same-request-key-1234'), reserve(factory, id, offer, 'same-request-key-1234')]);
  assert.deepEqual(attempts.map(reply => reply.status).sort(), [200, 201]);
  assert.equal(attempts[0].body.id, attempts[1].body.id);
  const held = attempts[0].body.id;
  await transition(otherSupplier, held, 'READY').expect(404);
  await transition(factory, held, 'READY').expect(403);
  await transition(supplier, held, 'DISPATCHED').expect(409);
  await transition(factory, held, 'RECEIVED').expect(409);
  await factory.post(`/api/requests/${id}/restart`).expect(409);
  const readyReplies = await Promise.all([transition(supplier, held, 'READY'), transition(supplier, held, 'READY')]);
  assert(readyReplies.every(reply => reply.status === 200));
  assert.equal(readyReplies.filter(reply => reply.body.replayed).length, 1);
  const dispatch = { handoffReference: 'DEMO-DN-1' };
  const dispatchReplies = await Promise.all([
    transition(supplier, held, 'DISPATCHED', dispatch), transition(supplier, held, 'DISPATCHED', dispatch)
  ]);
  assert(dispatchReplies.every(reply => reply.status === 200));
  assert.equal(dispatchReplies.filter(reply => reply.body.replayed).length, 1);
  await transition(supplier, held, 'DISPATCHED', { handoffReference: 'DIFFERENT-REF' }).expect(409);
  await rows(db, 'UPDATE reservations SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id = ?', [held]);
  await expireHolds(db);
  await transition(factory, held, 'CANCELLED').expect(409);
  const receipt = { receiptEvidence: 'Delivery note verified, all four received.' };
  const receiptReplies = await Promise.all([
    transition(factory, held, 'RECEIVED', receipt), transition(factory, held, 'RECEIVED', receipt)
  ]);
  assert(receiptReplies.every(reply => reply.status === 200));
  assert.equal(receiptReplies.filter(reply => reply.body.replayed).length, 1);
  assert.equal((await transition(factory, held, 'RECEIVED', receipt)).body.replayed, true);
  await transition(factory, held, 'RECEIVED', { receiptEvidence: 'Different note' }).expect(409);
  assert.equal((await transition(supplier, held, 'DISPATCHED', dispatch).expect(200)).body.state, 'RECEIVED');
  assert.equal((await first(db, `SELECT COUNT(*) AS count FROM activity_events
    WHERE request_id = ? AND event_type IN ('RESERVATION_READY','RESERVATION_DISPATCHED','RESERVATION_RECEIVED')`, [id])).count, 3);
  const received = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  assert.equal(received.request.state, 'FULFILLED');
  assert(received.request.receipt_at);
  assert.equal(received.request.restart_at, null);
  assert.equal(received.reservations.find(item => item.id === held).handoff_reference, 'DEMO-DN-1');
  assert.equal(received.reservations.find(item => item.id === held).receipt_evidence, 'Delivery note verified, all four received.');
  await factory.post(`/api/requests/${id}/restart`).expect(200);
  const report = (await factory.get('/api/impact').expect(200)).body;
  const measured = report.requests.find(item => item.id === id);
  assert(measured.confirmationMinutes >= 0 && measured.reservationMinutes >= 0);
  assert(Number.isFinite(measured.handoffMinutes) && measured.handoffMinutes <= measured.receiptMinutes);
  const { dispatched_at: dispatchedAt } = await first(db, 'SELECT dispatched_at FROM reservations WHERE id = ?', [held]);
  assert.equal(measured.successful_handoff_at, dispatchedAt.toISOString());
  assert(Number.isFinite(measured.handoffToReceiptMinutes));
  assert(measured.restart_at);
  assert(measured.estimatedAvoidedCost > 0);
  assert.deepEqual(await first(db, 'SELECT stock_quantity, reserved_quantity FROM inventory_items WHERE id = 3'),
    { stock_quantity: 8, reserved_quantity: 0 });
});

test('pre-dispatch cleanup releases a timed-out hold exactly once', async () => {
  const id = await make();
  const offer = await ask(id);
  await declare(offer, 4);
  const held = (await reserve(factory, id, offer, 'expires-hold-replay').expect(201)).body.id;
  await rows(db, 'UPDATE reservations SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id = ?', [held]);
  const result = await Promise.all([expireHolds(db), expireHolds(db)]);
  assert.equal(result.reduce((sum, item) => sum + item.expired, 0), 1);
  assert.equal((await expireHolds(db)).expired, 0);
  assert.equal((await first(db, 'SELECT state FROM reservations WHERE id = ?', [held])).state, 'EXPIRED');
  assert.equal((await first(db, 'SELECT reserved_quantity FROM inventory_items WHERE id = 3')).reserved_quantity, 0);
});

test('inventory edits preserve existing holds and withdraw offer eligibility or private current quantities', async () => {
  const id = await make();
  const offer = await ask(id);
  await declare(offer, 4);
  const held = (await reserve(factory, id, offer, 'stock-edit-preserves-hold').expect(201)).body.id;
  const update = { stockQuantity: 3, condition: 'NEW', location: 'Counter B', shared: false, availability: 'ACTIVE' };
  await supplier.patch('/api/inventory/3').send(update).expect(409);
  await supplier.patch('/api/inventory/3').send({ ...update, stockQuantity: 8 }).expect(200);
  const buyer = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  assert.equal(buyer.offers[0].state, 'EXPIRED');
  assert.equal(buyer.offers[0].available_quantity, null);
  assert.equal(buyer.reservations[0].id, held);
  assert.equal(buyer.reservations[0].state, 'RESERVED');
  assert.equal((await factory.get(`/api/requests/${id}/matches`).expect(200)).body.some(item => item.id === 3), false);
  await transition(factory, held, 'CANCELLED').expect(200);
});

test('inventory revisions between declaration and reservation cannot authorize a stale hold', async () => {
  const item = { ...unlisted('REVISION-BETWEEN-DECLARE-AND-HOLD'),
    manufacturer: 'Revision Audit Works', description: 'Isolated inventory revision test bearing' };
  const inventoryId = await sharedStock(supplier, item);
  const id = await make(factory, item);
  const offer = await ask(id, inventoryId);
  await declare(offer, 4);
  await supplier.patch(`/api/inventory/${inventoryId}`).send({
    stockQuantity: 8, condition: 'NEW', location: 'Counter B', shared: true, availability: 'ACTIVE'
  }).expect(200);
  await reserve(factory, id, offer, 'revision-stale-offer-reservation').expect(409);
  assert.deepEqual(await first(db, 'SELECT stock_quantity, reserved_quantity FROM inventory_items WHERE id = ?', [inventoryId]),
    { stock_quantity: 8, reserved_quantity: 0 });
});

test('piece listings coexist with packaged stock and prior box offers cannot be confirmed or reserved', async () => {
  const inventory = { ...testRequest(), description: 'Bearing box', unit: 'box', stockQuantity: 18, condition: 'NEW',
    location: 'Counter B', shared: true };
  const box = (await supplier.post('/api/inventory').send(inventory).expect(201)).body.id;
  const id = await make();
  const listing = (await factory.get(`/api/requests/${id}/matches`).expect(200)).body.find(item => item.id === box);
  assert.equal(listing.queue, 'STOCK_UNIT');
  await factory.post(`/api/requests/${id}/confirmations`).send({ inventoryId: box }).expect(409);
  const legacy = await rows(db, `INSERT INTO supplier_offers
    (request_id, inventory_id, inventory_revision, state, expires_at) VALUES (?, ?, 1, 'PENDING', DATE_ADD(UTC_TIMESTAMP(3), INTERVAL 1 HOUR))`, [id, box]);
  await supplier.patch(`/api/supplier/confirmations/${legacy.insertId}`).send(offerDeclaration()).expect(409);
  await rows(db, `UPDATE supplier_offers SET state = 'CONFIRMED', confirmed_quantity = 4, handoff_method = 'PICKUP',
    available_from = UTC_TIMESTAMP(3) WHERE id = ?`, [legacy.insertId]);
  await reserve(factory, id, legacy.insertId, 'legacy-packaged-offer').expect(409);
});

test('shelf reconciliation preserves holds, binds its offer and separates historical replies from withdrawals', async () => {
  const firstRequest = await make();
  const firstOffer = await ask(firstRequest, 2);
  await otherSupplier.patch(`/api/supplier/confirmations/${firstOffer}`)
    .send({ ...offerDeclaration(4), countedUnreservedQuantity: 5 }).expect(200);
  await reserve(factory, firstRequest, firstOffer, 'keep-existing-hold').expect(201);
  const sameListing = await make();
  const invalidated = await ask(sameListing, 2);
  const nextRequest = await make();
  const nextOffer = await ask(nextRequest, 2);
  const before = await first(db, 'SELECT stock_quantity, reserved_quantity, revision FROM inventory_items WHERE id = 2');
  assert.deepEqual({ stock: before.stock_quantity, held: before.reserved_quantity }, { stock: 5, held: 4 });
  await otherSupplier.patch(`/api/supplier/confirmations/${nextOffer}`).send({ ...offerDeclaration(4), countedUnreservedQuantity: 3 }).expect(409);
  assert.deepEqual(await first(db, 'SELECT stock_quantity, reserved_quantity, revision FROM inventory_items WHERE id = 2'), before);
  const metrics = (await factory.get('/api/impact').expect(200)).body;
  await otherSupplier.patch(`/api/supplier/confirmations/${nextOffer}`).send({ ...offerDeclaration(4), countedUnreservedQuantity: 4 }).expect(200);
  const afterCount = await first(db, 'SELECT stock_quantity, reserved_quantity, revision FROM inventory_items WHERE id = 2');
  assert.deepEqual(afterCount, { stock_quantity: 8, reserved_quantity: 4, revision: before.revision + 1 });
  const payload = (await factory.get(`/api/requests/${nextRequest}`).expect(200)).body;
  assert.equal(payload.offers[0].state, 'CONFIRMED');
  assert(payload.activity.some(item => item.event_type === 'STOCK_RECONCILED'));
  assert.equal((await factory.get(`/api/requests/${sameListing}`).expect(200)).body.offers[0].state, 'EXPIRED');
  await otherSupplier.patch(`/api/supplier/confirmations/${invalidated}`).send(offerDeclaration()).expect(409);
  const revisedMetrics = (await factory.get('/api/impact').expect(200)).body;
  assert.equal(revisedMetrics.declinedCount, metrics.declinedCount);
  assert.equal(revisedMetrics.unansweredTimeoutCount, metrics.unansweredTimeoutCount);
  assert.equal(revisedMetrics.ineligibleCount, metrics.ineligibleCount + 2);
  await reserve(factory, nextRequest, nextOffer, 'hold-reconciled-stock').expect(201);
});

test('late readiness requires acknowledgment and closes other pending replies in both workspaces', async () => {
  await supplier.patch('/api/inventory/3').send({
    stockQuantity: 12, condition: 'NEW', location: 'Counter B', shared: true, availability: 'ACTIVE'
  }).expect(200);
  const id = await make();
  const late = await ask(id);
  const pending = await ask(id, 2);
  await supplier.patch(`/api/supplier/confirmations/${late}`)
    .send({ ...offerDeclaration(), availableFrom: new Date(Date.now() + 5 * 3600000).toISOString() }).expect(200);
  const detail = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  assert.equal(detail.offers.find(item => item.id === late).late_readiness, true);
  assert.equal(detail.offers.find(item => item.id === pending).actionable, true);
  await reserve(factory, id, late, 'accept-late-readiness').expect(409);
  await reserve(factory, id, late, 'accept-late-readiness', { acceptLateReadiness: true }).expect(201);
  const updated = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  assert(updated.activity.some(item => item.event_type === 'LATE_READINESS_ACCEPTED'));
  assert.equal(updated.offers.find(item => item.id === pending).actionable, false);
  assert.equal((await factory.get('/api/requests').expect(200)).body.find(item => item.id === id).pending_count, 0);
  assert.equal((await otherSupplier.get('/api/supplier/confirmations').expect(200)).body.find(item => item.id === pending).actionable, false);
});

const invite = (id, supplierOrganizationId, agent = factory) => agent.post(`/api/requests/${id}/shelf-checks`).send({ supplierOrganizationId });
const shelfReply = (agent, id, data = {}) => agent.patch(`/api/supplier/shelf-checks/${id}`).send({
  ...offerDeclaration(), decision: 'FOUND', attested: true,
  stock: { source: 'NEW', location: 'Hingna west counter' }, ...data
});
const unlisted = partNumber => ({ manufacturer: 'Unindexed Test Spares', partNumber, specs: {}, description: 'Unindexed maintenance spare' });

test('an unlisted part becomes an exact request-only offer, never a shared listing', async () => {
  const item = unlisted('SHELF-UNLISTED-19');
  const id = await make(factory, item);
  assert.deepEqual((await factory.get(`/api/requests/${id}/matches`).expect(200)).body, []);
  const candidates = (await factory.get(`/api/requests/${id}/shelf-checks`).expect(200)).body.candidates;
  assert.deepEqual(new Set(candidates.map(candidate => candidate.id)), new Set([2, 3, 6]));
  await otherFactory.get(`/api/requests/${id}/shelf-checks`).expect(404);
  await invite(id, 3, otherFactory).expect(404);
  await supplier.patch('/api/supplier/shelf-check-settings').send({ enabled: true }).expect(200);
  await invite(id, 4).expect(404);
  const invitations = await Promise.all([invite(id, 3), invite(id, 3)]);
  assert.deepEqual(invitations.map(result => result.status).sort(), [201, 409]);
  const check = invitations.find(result => result.status === 201).body.id;
  const inbox = (await otherSupplier.get('/api/supplier/shelf-checks').expect(200)).body.find(item => item.id === check);
  assert.equal(inbox.requester, 'Deccan Forgeworks');
  assert.equal(inbox.quantity, 4);
  assert.equal(inbox.listing_id, null);
  assert(!('baseline_hours' in inbox) && !('downtime_hourly_cost' in inbox) && !('description' in inbox));
  assert(!(await supplier.get('/api/supplier/shelf-checks').expect(200)).body.some(item => item.id === check));
  await shelfReply(supplier, check).expect(404);
  await shelfReply(otherSupplier, check, { attested: false }).expect(400);
  await shelfReply(otherSupplier, check, { quantity: 3 }).expect(409);
  const confirmations = await Promise.all([
    shelfReply(otherSupplier, check, { countedUnreservedQuantity: 10 }),
    shelfReply(otherSupplier, check, { countedUnreservedQuantity: 10 })
  ]);
  assert.deepEqual(confirmations.map(result => result.status).sort(), [200, 409]);
  const request = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  const [offer] = request.offers;
  assert.equal(request.offers.length, 1);
  assert.equal(offer.shelf_check_id, check);
  assert.equal(offer.available_quantity, 4);
  assert(offer.on_time_full);
  const stock = await first(db, 'SELECT is_shared, stock_quantity FROM inventory_items WHERE id = ?', [offer.inventory_id]);
  assert.deepEqual(stock, { is_shared: 0, stock_quantity: 10 });
  assert.deepEqual((await factory.get(`/api/requests/${id}/matches`).expect(200)).body, []);
  const foreign = await make(otherFactory, item);
  assert.deepEqual((await otherFactory.get(`/api/requests/${foreign}/matches`).expect(200)).body, []);
  await reserve(otherFactory, foreign, offer.id, 'cross-tenant-shelf-offer').expect(404);
  assert.equal((await factory.get(`/api/requests/${id}/shelf-checks`).expect(200)).body.candidates.length, 0);
  await invite(id, 2).expect(409);
  await reserve(factory, id, offer.id, 'request-only-hold').expect(201);
  const again = await make(factory, item);
  const againCheck = (await invite(again, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, againCheck, { stock: { source: 'EXISTING', inventoryId: offer.inventory_id }, countedUnreservedQuantity: 5 }).expect(200);
  const againOffer = (await factory.get(`/api/requests/${again}`).expect(200)).body.offers[0];
  assert.equal(againOffer.inventory_id, offer.inventory_id);
  assert.deepEqual(await first(db, 'SELECT stock_quantity, reserved_quantity FROM inventory_items WHERE id = ?', [offer.inventory_id]),
    { stock_quantity: 9, reserved_quantity: 4 });
  assert.deepEqual((await otherFactory.get(`/api/requests/${foreign}/matches`).expect(200)).body, []);
});

test('shelf-check invitations require exact identity and enforce consent, deadline and the three-supplier cap', async () => {
  const lacksIdentity = await make(factory, { manufacturer: null, partNumber: null });
  await invite(lacksIdentity, 3).expect(409);
  const id = await make(factory, unlisted('SHELF-EXPIRY-52'));
  await otherSupplier.patch('/api/supplier/shelf-check-settings').send({ enabled: false }).expect(200);
  await invite(id, 3).expect(404);
  await otherSupplier.patch('/api/supplier/shelf-check-settings').send({ enabled: true }).expect(200);
  const [one, two, three] = await Promise.all([invite(id, 2), invite(id, 3), invite(id, 6)]);
  assert([one, two, three].every(reply => reply.status === 201));
  const before = (await factory.get(`/api/requests/${id}/shelf-checks`).expect(200)).body;
  assert.equal(before.remaining, 0);
  assert.match(before.blocked, /all three/i);
  const dealer = await login('hingna');
  await dealer.patch(`/api/supplier/shelf-checks/${one.body.id}`).send({ decision: 'UNAVAILABLE' }).expect(200);
  await rows(db, 'UPDATE shelf_checks SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id = ?', [two.body.id]);
  await shelfReply(otherSupplier, two.body.id).expect(409);
  const after = (await factory.get(`/api/requests/${id}/shelf-checks`).expect(200)).body;
  assert.equal(after.checks.find(check => check.id === one.body.id).state, 'UNAVAILABLE');
  assert.equal(after.checks.find(check => check.id === two.body.id).state, 'EXPIRED');
  const metrics = (await factory.get('/api/impact').expect(200)).body.requests.find(item => item.id === id);
  assert(Number.isFinite(metrics.firstReplyMinutes));
  assert.equal(metrics.usableOfferMinutes, null);
});

async function sharedStock(agent, item, quantity = 8) {
  return (await agent.post('/api/inventory').send({
    ...testRequest(item), unit: 'pcs', stockQuantity: quantity, condition: 'NEW', location: 'Counter A', shared: true
  }).expect(201)).body.id;
}

test('supplier cancellation retires stale pending replies while preserving a confirmed alternative', async () => {
  const item = { ...unlisted('CANCEL-CLOSE-REPLIES-39'),
    manufacturer: 'Cancellation Audit Works', description: 'Isolated cancellation lifecycle test bearing' };
  const requestId = await make(factory, item);
  const selectedInventory = await sharedStock(supplier, item);
  const alternativeInventory = await sharedStock(otherSupplier, item);
  const dealer = await login('hingna');
  const pendingInventory = await sharedStock(dealer, item);
  const selected = await ask(requestId, selectedInventory);
  const alternative = await ask(requestId, alternativeInventory);
  const pending = await ask(requestId, pendingInventory);
  const shelfCheck = (await invite(requestId, 6).expect(201)).body.id;
  await declare(selected, 4, supplier);
  await declare(alternative, 4, otherSupplier);
  const held = (await reserve(factory, requestId, selected, 'cancel-close-selected-hold').expect(201)).body.id;
  // Model pending rows left behind by an older release before sourcing reopens.
  await rows(db, "UPDATE supplier_offers SET state = 'PENDING', closed_at = NULL WHERE id = ?", [pending]);
  await rows(db, "UPDATE shelf_checks SET state = 'PENDING', closed_at = NULL WHERE id = ?", [shelfCheck]);
  const beforeMetrics = (await factory.get('/api/impact').expect(200)).body;
  await transition(supplier, held, 'CANCELLED', { reason: 'Physical count changed.' }).expect(200);

  const [selectedRow, pendingRow, alternativeRow, checkRow] = await Promise.all([
    first(db, 'SELECT state, closed_at FROM supplier_offers WHERE id = ?', [selected]),
    first(db, 'SELECT state, closed_at FROM supplier_offers WHERE id = ?', [pending]),
    first(db, 'SELECT state, closed_at FROM supplier_offers WHERE id = ?', [alternative]),
    first(db, 'SELECT state, closed_at FROM shelf_checks WHERE id = ?', [shelfCheck])
  ]);
  assert.equal(selectedRow.state, 'EXPIRED');
  assert(selectedRow.closed_at instanceof Date);
  assert.equal(pendingRow.state, 'EXPIRED');
  assert(pendingRow.closed_at instanceof Date);
  assert.equal(alternativeRow.state, 'CONFIRMED');
  assert.equal(alternativeRow.closed_at, null);
  assert.equal(checkRow.state, 'CLOSED');
  assert(checkRow.closed_at instanceof Date);
  await dealer.patch(`/api/supplier/confirmations/${pending}`).send(offerDeclaration()).expect(409);

  const metrics = (await factory.get('/api/impact').expect(200)).body;
  assert.equal(metrics.closedCount - beforeMetrics.closedCount, 2);
  assert.equal(metrics.pendingCount, beforeMetrics.pendingCount - 2);
  const alternativeHold = await reserve(factory, requestId, alternative, 'cancel-close-alternative-hold').expect(201);
  assert.equal(alternativeHold.body.state, 'RESERVED');
});

test('supplier profiles expose opted-in category and hours and arrival remains a separate estimate', async () => {
  await otherSupplier.patch('/api/supplier/shelf-check-settings').send({ enabled: true, capabilityCategories: ['BEARING'], workingHours: '08:00–18:00 IST' }).expect(200);
  const item = unlisted('PILOT-ARRIVAL-15');
  const id = await make(factory, item);
  const candidates = (await factory.get(`/api/requests/${id}/shelf-checks`).expect(200)).body.candidates;
  assert.equal(candidates[0].id, 3);
  assert.equal(candidates[0].workingHours, '08:00–18:00 IST');
  assert(candidates[0].categoryMatch);
  const inventoryId = await sharedStock(otherSupplier, item);
  const offer = await ask(id, inventoryId);
  const ready = new Date(Date.now() + 60000).toISOString();
  const arrival = new Date(Date.now() + 3600000).toISOString();
  await otherSupplier.patch(`/api/supplier/confirmations/${offer}`).send({ ...offerDeclaration(), availableFrom: ready, estimatedArrival: new Date(Date.now() - 60000).toISOString() }).expect(400);
  await otherSupplier.patch(`/api/supplier/confirmations/${offer}`).send({ ...offerDeclaration(), availableFrom: ready, estimatedArrival: arrival }).expect(200);
  const presented = (await factory.get(`/api/requests/${id}`).expect(200)).body.offers[0];
  assert.equal(presented.estimated_arrival_at, arrival);
  assert(presented.on_time_full);
  const match = (await factory.get(`/api/requests/${id}/matches`).expect(200)).body.find(entry => entry.id === inventoryId);
  assert.equal(match.estimatedArrival, arrival);
  await otherSupplier.patch('/api/supplier/shelf-check-settings').send({ enabled: true, capabilityCategories: [], workingHours: null }).expect(200);
});

test('shelf verification completes missing exact specifications and preserves held pieces without overwriting known conflicts', async () => {
  const item = unlisted('AUDIT-MISSING-SPECS');
  const inventoryId = (await otherSupplier.post('/api/inventory').send({
    ...testRequest(item), unit: 'pcs', stockQuantity: 8, condition: 'NEW', location: 'Private shelf', shared: false
  }).expect(201)).body.id;
  const firstRequest = await make(factory, item);
  const firstCheck = (await invite(firstRequest, 3).expect(201)).body.id;
  const existing = { stock: { source: 'EXISTING', inventoryId } };
  await shelfReply(otherSupplier, firstCheck, { ...existing, countedUnreservedQuantity: 8 }).expect(200);
  const firstOffer = (await factory.get(`/api/requests/${firstRequest}`).expect(200)).body.offers[0];
  const held = (await reserve(factory, firstRequest, firstOffer.id, 'audit-existing-hold').expect(201)).body.id;
  const secondRequest = await make(factory, { ...item, specs: { boreMm: 25 } });
  const check = (await invite(secondRequest, 3).expect(201)).body.id;
  const before = await first(db, 'SELECT revision FROM inventory_items WHERE id = ?', [inventoryId]);
  const inbox = (await otherSupplier.get('/api/supplier/shelf-checks').expect(200)).body.find(entry => entry.id === check);
  assert.equal(inbox.listing_id, inventoryId);
  assert(inbox.missing_specs.length);
  await shelfReply(otherSupplier, check, { ...existing, countedUnreservedQuantity: 5 }).expect(200);
  const stock = await first(db, 'SELECT specs, revision, stock_quantity, reserved_quantity, is_shared FROM inventory_items WHERE id = ?', [inventoryId]);
  assert.deepEqual(stock, { specs: { boreMm: 25 }, revision: before.revision + 1, stock_quantity: 9, reserved_quantity: 4, is_shared: 0 });
  const detail = (await factory.get(`/api/requests/${secondRequest}`).expect(200)).body;
  assert(detail.offers[0].on_time_full);
  assert(detail.activity.some(entry => entry.event_type === 'SHELF_SPECS_VERIFIED'));
  const conflicting = await make(factory, { ...item, specs: { boreMm: 30 } });
  const conflictCheck = (await invite(conflicting, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, conflictCheck, { ...existing, countedUnreservedQuantity: 5 }).expect(409);
  const update = { stockQuantity: 9, condition: 'NEW', location: 'Private shelf', shared: false, availability: 'ACTIVE', specs: { boreMm: 30 } };
  await otherSupplier.patch(`/api/inventory/${inventoryId}`).send(update).expect(400);
  await otherSupplier.patch(`/api/inventory/${inventoryId}`).send({ ...update, specsVerified: true }).expect(409);
  await transition(factory, held, 'CANCELLED').expect(200);
  await otherSupplier.patch(`/api/inventory/${inventoryId}`).send({ ...update, specsVerified: true }).expect(200);
  assert.equal((await factory.get(`/api/requests/${secondRequest}`).expect(200)).body.offers[0].state, 'EXPIRED');
});

test('supplier cancellation releases once, invalidates the offer, and supports a fresh listed or private confirmation', async () => {
  const item = unlisted('AUDIT-SUPPLIER-CANCEL');
  const inventoryId = await sharedStock(otherSupplier, item);
  const id = await make(factory, item);
  const offer = await ask(id, inventoryId);
  await declare(offer, 4, otherSupplier);
  const held = (await reserve(factory, id, offer, 'audit-cancel-hold').expect(201)).body.id;
  const cancel = await Promise.all([transition(otherSupplier, held, 'CANCELLED', { reason: 'Stock damaged' }), transition(otherSupplier, held, 'CANCELLED', { reason: 'Stock damaged' })]);
  assert(cancel.every(result => result.status === 200));
  assert.equal(cancel.filter(result => result.body.replayed).length, 1);
  await transition(otherSupplier, held, 'CANCELLED', { reason: 'Different explanation' }).expect(409);
  await transition(factory, held, 'CANCELLED', { reason: 'Stock damaged' }).expect(409);
  await reserve(factory, id, offer, 'audit-cancel-fresh-key').expect(409);
  assert.equal((await reserve(factory, id, offer, 'audit-cancel-hold').expect(200)).body.state, 'CANCELLED');
  assert.deepEqual(await first(db, 'SELECT stock_quantity, reserved_quantity FROM inventory_items WHERE id = ?', [inventoryId]), { stock_quantity: 8, reserved_quantity: 0 });
  const detail = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  assert.equal(detail.reservations[0].cancellation_reason, 'Stock damaged');
  assert(detail.chronology.canFollowUp);
  const fresh = await ask(id, inventoryId);
  assert.notEqual(fresh, offer);
  await declare(fresh, 4, otherSupplier);
  await reserve(factory, id, fresh, 'audit-fresh-confirmation').expect(201);

  const privateItem = unlisted('AUDIT-PRIVATE-CANCEL');
  const privateRequest = await make(factory, privateItem);
  const check = (await invite(privateRequest, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, check).expect(200);
  const offerRow = (await factory.get(`/api/requests/${privateRequest}`).expect(200)).body.offers[0];
  const privateHold = (await reserve(factory, privateRequest, offerRow.id, 'audit-private-cancel').expect(201)).body.id;
  await transition(otherSupplier, privateHold, 'CANCELLED', { reason: 'Counter closed' }).expect(200);
  await reserve(factory, privateRequest, offerRow.id, 'audit-private-repeat').expect(409);
  const followUp = (await factory.post(`/api/requests/${privateRequest}/follow-up`).send({ requiredBy: new Date(Date.now() + 3600000).toISOString() }).expect(201)).body.id;
  const freshCheck = (await invite(followUp, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, freshCheck, { stock: { source: 'EXISTING', inventoryId: offerRow.inventory_id }, countedUnreservedQuantity: 4 }).expect(200);
});

test('private shelf counts remain visible only in supplier audit, including historical timeline records', async () => {
  const item = unlisted('AUDIT-PRIVATE-COUNT');
  const id = await make(factory, item);
  const check = (await invite(id, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, check, { countedUnreservedQuantity: 8 }).expect(200);
  const listing = (await factory.get(`/api/requests/${id}`).expect(200)).body.offers[0].inventory_id;
  const next = await make(factory, item);
  const nextCheck = (await invite(next, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, nextCheck, { stock: { source: 'EXISTING', inventoryId: listing }, countedUnreservedQuantity: 10 }).expect(200);
  await rows(db, `INSERT INTO activity_events (request_id, organization_id, event_type, message) VALUES (?, 3, 'STOCK_RECONCILED', 'Shelf count corrected from 17 to 23 unreserved pieces.')`, [next]);
  const detail = (await factory.get(`/api/requests/${next}`).expect(200)).body;
  assert.equal(detail.offers[0].available_quantity, 4);
  const events = detail.activity.filter(entry => entry.event_type === 'STOCK_RECONCILED');
  assert.equal(events.length, 2);
  assert(events.every(entry => entry.message === 'Supplier reconciled the shelf record before declaring stock.'));
  const audits = (await otherSupplier.get('/api/inventory/activity').expect(200)).body;
  assert(audits.some(entry => entry.event_type === 'STOCK_RECONCILED_PRIVATE' && /from 8 to 10/.test(entry.message)));
  assert(audits.some(entry => /from 17 to 23/.test(entry.message)));
  await otherFactory.get(`/api/requests/${next}`).expect(404);
  assert(!(await supplier.get('/api/inventory/activity').expect(200)).body.some(entry => /from 17 to 23/.test(entry.message)));
});

test('a newly shared listing accepts direct outreach independently of targeted offers', async () => {
  const item = unlisted('SHELF-NEWLY-SHARED-31');
  const beforeSharing = await make(factory, item);
  const afterSharing = await make(factory, item);
  const firstCheck = (await invite(beforeSharing, 3).expect(201)).body.id;
  const secondCheck = (await invite(afterSharing, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, firstCheck).expect(200);
  const privateOffer = (await factory.get(`/api/requests/${beforeSharing}`).expect(200)).body.offers[0];
  const inventoryId = privateOffer.inventory_id;
  await otherSupplier.patch(`/api/inventory/${inventoryId}`).send({
    stockQuantity: 4, condition: 'NEW', location: 'Hingna west counter', shared: true, availability: 'ACTIVE'
  }).expect(200);
  await shelfReply(otherSupplier, secondCheck, { stock: { source: 'EXISTING', inventoryId } }).expect(200);
  const detail = (await factory.get(`/api/requests/${afterSharing}`).expect(200)).body;
  assert.equal(detail.offers[0].state, 'CONFIRMED');
  assert.equal(detail.offers[0].shelf_check_id, secondCheck);
  assert.equal(detail.offers[0].inventory_id, inventoryId);
  const firstListed = await ask(beforeSharing, inventoryId);
  const secondListed = await ask(afterSharing, inventoryId);
  const listedInbox = (await otherSupplier.get('/api/supplier/confirmations').expect(200)).body;
  assert(listedInbox.some(offer => offer.id === firstListed && offer.actionable));
  assert(listedInbox.some(offer => offer.id === secondListed && offer.actionable));
  assert(!listedInbox.some(offer => offer.id === detail.offers[0].id || offer.id === privateOffer.id));
  await factory.post(`/api/requests/${afterSharing}/confirmations`).send({ inventoryId }).expect(409);
});

test('the supplier inbox puts actionable replies first, ahead of expired and invalidated pending offers', async () => {
  const item = unlisted('INBOX-PENDING-ORDER-46');
  const inventoryId = await sharedStock(otherSupplier, item);
  const active = await ask(await make(factory, item), inventoryId);
  const expired = await ask(await make(factory, item), inventoryId);
  await rows(db, 'UPDATE supplier_offers SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id = ?', [expired]);
  const changedItem = unlisted('INBOX-REVISED-46');
  const changedListing = await sharedStock(otherSupplier, changedItem);
  const invalidated = await ask(await make(factory, changedItem), changedListing);
  await otherSupplier.patch(`/api/inventory/${changedListing}`).send({
    stockQuantity: 3, condition: 'NEW', location: 'Counter A', shared: true, availability: 'ACTIVE'
  }).expect(200);
  const stored = await rows(db, 'SELECT state FROM supplier_offers WHERE id IN (?, ?, ?)', [active, expired, invalidated]);
  assert.deepEqual(stored.map(offer => offer.state), ['PENDING', 'PENDING', 'PENDING']);
  const inbox = (await otherSupplier.get('/api/supplier/confirmations').expect(200)).body
    .filter(offer => [active, expired, invalidated].includes(offer.id));
  assert.deepEqual(inbox.map(({ id, state, actionable }) => ({ id, state, actionable })), [
    { id: active, state: 'PENDING', actionable: true },
    { id: invalidated, state: 'EXPIRED', actionable: false },
    { id: expired, state: 'EXPIRED', actionable: false }
  ]);
});

test('shelf checks omit unavailable piece listings and explain how to reactivate them', async () => {
  const item = unlisted('SHELF-UNAVAILABLE-53');
  const inventoryId = await sharedStock(otherSupplier, item);
  const update = { stockQuantity: 8, condition: 'NEW', location: 'Counter A', shared: false };
  await otherSupplier.patch(`/api/inventory/${inventoryId}`).send({ ...update, availability: 'UNAVAILABLE' }).expect(200);
  const id = await make(factory, item);
  const checkId = (await invite(id, 3).expect(201)).body.id;
  const inboxItem = async () => (await otherSupplier.get('/api/supplier/shelf-checks').expect(200)).body.find(check => check.id === checkId);
  assert.equal((await inboxItem()).listing_id, null);
  const response = await shelfReply(otherSupplier, checkId).expect(409);
  assert.match(response.body.error, /marked unavailable.*mark the listing active in Inventory/i);
  assert.equal((await inboxItem()).state, 'PENDING');
  await otherSupplier.patch(`/api/inventory/${inventoryId}`).send({ ...update, availability: 'ACTIVE' }).expect(200);
  assert.equal((await inboxItem()).listing_id, inventoryId);
  await shelfReply(otherSupplier, checkId, { stock: { source: 'EXISTING', inventoryId } }).expect(200);
  const offer = (await factory.get(`/api/requests/${id}`).expect(200)).body.offers[0];
  assert.equal(offer.inventory_id, inventoryId);
  assert.equal(offer.shelf_check_id, checkId);
});

test('an early late offer and a short offer do not populate the immutable usable-offer metric', async () => {
  const item = unlisted('SHELF-TIMING-64');
  const id = await make(factory, item);
  const late = await ask(id, await sharedStock(supplier, item));
  await supplier.patch(`/api/supplier/confirmations/${late}`).send({
    ...offerDeclaration(), availableFrom: new Date(Date.now() + 5 * 3600000).toISOString()
  }).expect(200);
  const secondListing = await sharedStock(otherSupplier, item);
  await declare(await ask(id, secondListing), 3, otherSupplier);
  const readRow = async () => (await factory.get('/api/impact').expect(200)).body.requests.find(item => item.id === id);
  assert((await readRow()).firstReplyMinutes >= 0);
  assert.equal((await readRow()).usableOfferMinutes, null);
  const third = (await invite(id, 6).expect(201)).body.id;
  await shelfReply(await login('workshop'), third).expect(200);
  const before = await readRow();
  assert(before.usableOfferMinutes > before.firstReplyMinutes);
  const fourth = (await factory.get(`/api/requests/${id}`).expect(200)).body.offers.find(offer => offer.shelf_check_id === third);
  await reserve(factory, id, fourth.id, 'immutable-usable-offer').expect(201);
  assert.equal((await readRow()).usable_at, before.usable_at);
});

test('a reported handoff holds stock until reconciled once, or until the factory confirms whole receipt', async () => {
  const item = unlisted('SHELF-HANDOFF-90');
  const inventoryId = await sharedStock(otherSupplier, item, 12);
  const dispatch = async key => {
    const id = await make(factory, item);
    const offer = await ask(id, inventoryId);
    await declare(offer, 4, otherSupplier);
    const { body } = await reserve(factory, id, offer, key).expect(201);
    await transition(otherSupplier, body.id, 'READY').expect(200);
    await transition(otherSupplier, body.id, 'DISPATCHED').expect(200);
    return { requestId: id, id: body.id };
  };
  const firstHold = await dispatch('failed-handoff-stock');
  const secondHold = await dispatch('received-after-issue');
  const stock = () => first(db, 'SELECT stock_quantity, reserved_quantity FROM inventory_items WHERE id = ?', [inventoryId]);
  await transition(otherFactory, firstHold.id, 'DISPUTED', { reason: 'Irrelevant organization' }).expect(404);
  await transition(factory, firstHold.id, 'DISPUTED').expect(400);
  await transition(factory, firstHold.id, 'DISPUTED', { reason: 'Courier returned a damaged package.' }).expect(200);
  await transition(otherSupplier, secondHold.id, 'DISPUTED', { reason: 'Handoff delayed en route.' }).expect(200);
  await rows(db, 'UPDATE reservations SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id IN (?, ?)', [firstHold.id, secondHold.id]);
  await expireHolds(db);
  assert.deepEqual(await stock(), { stock_quantity: 12, reserved_quantity: 8 });
  const correction = { returnedQuantity: 2, reason: 'Two physically returned. Two unrecovered.' };
  await transition(factory, firstHold.id, 'RECONCILED', correction).expect(403);
  await transition(otherSupplier, firstHold.id, 'RECONCILED', { ...correction, returnedQuantity: 5 }).expect(409);
  await transition(factory, firstHold.id, 'DISPUTED', { reason: 'Different dispute.' }).expect(409);
  await transition(factory, firstHold.id, 'DISPUTED', { reason: 'Courier returned a damaged package.' }).expect(200);
  const reconciliations = await Promise.all([
    transition(otherSupplier, firstHold.id, 'RECONCILED', correction), transition(otherSupplier, firstHold.id, 'RECONCILED', correction)
  ]);
  assert(reconciliations.every(reply => reply.status === 200));
  assert.equal(reconciliations.filter(reply => reply.body.replayed).length, 1);
  await transition(otherSupplier, firstHold.id, 'RECONCILED', { ...correction, reason: 'Changed reconciliation.' }).expect(409);
  assert.deepEqual(await stock(), { stock_quantity: 10, reserved_quantity: 4 });
  const reopened = (await factory.get(`/api/requests/${firstHold.requestId}`).expect(200)).body;
  assert.equal(reopened.request.state, 'OPEN');
  assert.equal(reopened.reservations[0].returned_quantity, 2);
  assert.equal(reopened.activity.filter(event => event.event_type === 'RESERVATION_RECONCILED').length, 1);
  await transition(factory, secondHold.id, 'RECEIVED').expect(200);
  const received = (await factory.get(`/api/requests/${secondHold.requestId}`).expect(200)).body;
  assert.equal(received.request.state, 'FULFILLED');
  assert.equal(received.request.restart_at, null);
  assert.deepEqual(await stock(), { stock_quantity: 6, reserved_quantity: 0 });
});

test('a reconciled overdue attempt opens one linked successor under retries and completes through a fresh private offer', async () => {
  const item = unlisted('FOLLOW-UP-EXACT-31');
  const id = await make(factory, item);
  const originalInvite = (await invite(id, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, originalInvite).expect(200);
  const start = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  const held = (await reserve(factory, id, start.offers[0].id, 'follow-up-first-hold').expect(201)).body.id;
  const requiredBy = new Date(Date.now() + 3600000).toISOString();
  const follow = (agent = factory, deadline = requiredBy) => agent.post(`/api/requests/${id}/follow-up`).send({ requiredBy: deadline });
  await follow().expect(409);
  await follow(otherFactory).expect(404);
  await transition(otherSupplier, held, 'READY').expect(200);
  await transition(otherSupplier, held, 'DISPATCHED').expect(200);
  await transition(factory, held, 'DISPUTED', { reason: 'Returned by the carrier.' }).expect(200);
  await rows(db, 'UPDATE spare_part_requests SET required_by = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE) WHERE id = ?', [id]);
  await follow().expect(409);
  await transition(otherSupplier, held, 'RECONCILED', { returnedQuantity: 4, reason: 'All four counted back in stores.' }).expect(200);
  await invite(id, 2).expect(409);
  await follow(factory, new Date(Date.now() - 3600000).toISOString()).expect(400);
  const results = await Promise.all([follow(), follow()]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  const next = results[0].body.id;
  assert.equal(results[1].body.id, next);
  await follow(factory, new Date(Date.now() + 7200000).toISOString()).expect(409);
  const original = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  const successor = (await factory.get(`/api/requests/${next}`).expect(200)).body;
  assert.equal(original.request.state, 'CANCELLED');
  assert.equal(original.chronology.nextId, next);
  assert.equal(successor.chronology.previousId, id);
  assert.equal(successor.request.part_key, original.request.part_key);
  assert.equal(successor.request.quantity, original.request.quantity);
  assert.equal(successor.chronology.attemptNumber, 2);
  assert((await factory.get(`/api/requests/${next}/shelf-checks`).expect(200)).body.candidates.some(item => item.id === 3));
  const check = (await invite(next, 3).expect(201)).body.id;
  await shelfReply(otherSupplier, check, { stock: { source: 'EXISTING', inventoryId: start.offers[0].inventory_id } }).expect(200);
  const offer = (await factory.get(`/api/requests/${next}`).expect(200)).body.offers[0];
  const reservation = (await reserve(factory, next, offer.id, 'follow-up-second-hold').expect(201)).body.id;
  await transition(otherSupplier, reservation, 'READY').expect(200);
  await transition(otherSupplier, reservation, 'DISPATCHED').expect(200);
  await transition(factory, reservation, 'RECEIVED').expect(200);
  const completed = (await factory.get(`/api/requests/${next}`).expect(200)).body;
  const previous = (await factory.get(`/api/requests/${id}`).expect(200)).body;
  assert.equal(completed.request.state, 'FULFILLED');
  assert(completed.chronology.originalReceiptMinutes > completed.chronology.attemptReceiptMinutes);
  assert.equal(previous.chronology.originalReceiptMinutes, completed.chronology.originalReceiptMinutes);
  const report = (await factory.get('/api/impact').expect(200)).body;
  const attempt = report.requests.find(row => row.id === next);
  assert.equal(attempt.originalReceiptMinutes, completed.chronology.originalReceiptMinutes);
  assert(attempt.estimatedAvoidedCost < (attempt.baseline_hours - attempt.receiptMinutes / 60) * attempt.downtime_hourly_cost);
  assert.equal(report.pilot.requestCount, new Set(report.requests.map(row => row.root_id)).size);
});

test('combined outreach counts three of four completed checks and keeps pending, closure and stock withdrawal distinct', async () => {
  const buyer = await login('toolworks');
  const localDealer = await login('hingna');
  const identity = unlisted('METRICS-LISTED-843');
  const listedId = await make(buyer, identity);
  const listedStock = await sharedStock(supplier, identity);
  await declare(await ask(listedId, listedStock, buyer), 4);
  const makeCheck = async (name, org = 2) => {
    const id = await make(buyer, unlisted(name));
    const check = await invite(id, org, buyer).expect(201);
    return { id, checkId: check.body.id };
  };
  const found = await makeCheck('METRICS-FOUND-62', 6);
  await shelfReply(await login('workshop'), found.checkId).expect(200);
  const unavailable = await makeCheck('METRICS-DECLINED-56');
  await localDealer.patch(`/api/supplier/shelf-checks/${unavailable.checkId}`).send({ decision: 'UNAVAILABLE' }).expect(200);
  const timeout = await makeCheck('METRICS-TIMEOUT-53');
  await rows(db, 'UPDATE shelf_checks SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id = ?', [timeout.checkId]);
  await makeCheck('METRICS-PENDING-77');
  const closed = await makeCheck('METRICS-CLOSED-54');
  await buyer.post(`/api/requests/${closed.id}/cancel`).expect(200);
  await supplier.patch(`/api/inventory/${listedStock}`).send({
    stockQuantity: 0, condition: 'NEW', location: 'Counter A', shared: true, availability: 'UNAVAILABLE'
  }).expect(200);
  const metrics = (await buyer.get('/api/impact').expect(200)).body;
  assert.equal(metrics.completedResponseRate, 0.75);
  assert.equal(metrics.outreachCount, 6);
  assert.equal(metrics.respondedCount, 3);
  assert.equal(metrics.declinedCount, 1);
  assert.equal(metrics.unansweredTimeoutCount, 1);
  assert.equal(metrics.pendingCount, 1);
  assert.equal(metrics.closedCount, 1);
  assert.equal(metrics.ineligibleCount, 1);
  assert.equal(metrics.pilot.requestCount, 6);
  assert.equal(metrics.pilot.usableOfferSamples, 2);
  assert.equal(metrics.pilot.receiptSamples, 0);
  assert.equal(metrics.pilot.unresolvedCount, 6);
  assert(metrics.pilot.medianUsableOfferMinutes >= 0);
});

function pilotCommand(args, password = '', database = config.TEST_DB_NAME) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server/pilot.js', ...args, '--database', database, '--disposable-test'], {
      env: { ...process.env, NODE_ENV: 'test' }, stdio: ['pipe', 'pipe', 'pipe']
    });
    let output = '';
    child.stdout.on('data', value => { output += value; });
    child.stderr.on('data', value => { output += value; });
    child.on('error', reject);
    child.on('close', code => resolve({ code, output }));
    child.stdin.end(password ? `${password}\n` : undefined);
  });
}

test('pilot operator CLI provisions isolated roles and deactivation revokes an existing session', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'partrelay-pilot-test-'));
  const file = join(directory, 'participant.json');
  const password = randomBytes(16).toString('hex');
  const input = async (name, role, type) => {
    const email = `${role.toLowerCase()}-pilot@partrelay.example`;
    await writeFile(file, JSON.stringify({
      organization: { name, type, cluster: 'MIDC Hingna', latitude: 21.1, longitude: 79 },
      account: { name: 'Pilot tester', email, role }
    }));
    return email;
  };
  const loginWith = async (email) => {
    const agent = supertest.agent(app);
    await agent.post('/api/auth/login').send({ email, password }).expect(200);
    return agent;
  };
  try {
    const factoryEmail = await input('Fictional Pilot Factory', 'FACTORY', 'FACTORY');
    const provision = () => pilotCommand(['provision', '--participant', file], password);
    const productionGuard = await pilotCommand(['provision', '--participant', file], password, 'partrelay_dev');
    assert.equal(productionGuard.code, 1);
    const created = await provision();
    assert.equal(created.code, 0, created.output);
    assert(!created.output.includes(password));
    assert.equal(JSON.parse(created.output).shelfChecksEnabled, false);
    assert.equal((await provision()).code, 1);
    const supplierEmail = await input('Fictional Pilot Stores', 'SUPPLIER', 'DEALER');
    assert.equal((await provision()).code, 0);
    const buyer = await loginWith(factoryEmail);
    const stores = await loginWith(supplierEmail);
    const requester = (await buyer.get('/api/auth/me').expect(200)).body.user;
    const vendor = (await stores.get('/api/auth/me').expect(200)).body.user;
    assert.notEqual(requester.organization_id, vendor.organization_id);
    assert.equal((await stores.get('/api/supplier/shelf-check-settings').expect(200)).body.enabled, false);
    const id = await make(buyer, unlisted('PILOT-ISOLATION-30'));
    await otherFactory.get(`/api/requests/${id}`).expect(404);
    await stores.get(`/api/requests/${id}`).expect(403);
    await invite(id, vendor.organization_id, buyer).expect(404);
    await stores.patch('/api/supplier/shelf-check-settings').send({ enabled: true }).expect(200);
    await invite(id, vendor.organization_id, buyer).expect(201);
    assert.equal((await pilotCommand(['deactivate', '--email', supplierEmail])).code, 0);
    await stores.get('/api/supplier/shelf-checks').expect(401);
    await request.post('/api/auth/login').send({ email: supplierEmail, password }).expect(401);
    const next = await make(buyer, unlisted('PILOT-DISABLED-31'));
    await invite(next, vendor.organization_id, buyer).expect(404);
    await buyer.get('/api/requests').expect(200);
  } finally {
    await unlink(file);
    await rmdir(directory);
  }
});

test('API rate limit caps requests per IP while leaving health checks available', async () => {
  const limited = supertest(createApp(db, { log: false, serveClient: false }));
  const limit = 300;
  for (let count = 0; count < limit; count += 1) {
    await limited.get('/api/auth/me').expect(401);
  }
  await limited.get('/api/auth/me').expect(429);
  await limited.get('/api/health').expect(200);
});

test('authenticated rate limits isolate accounts sharing the same IP', async () => {
  const isolated = createApp(db, { log: false, serveClient: false });
  const a = supertest.agent(isolated);
  const b = supertest.agent(isolated);
  await a.post('/api/auth/login').send({ email: 'factory@partrelay.demo', password: demoPassword }).expect(200);
  await b.post('/api/auth/login').send({ email: 'stale@partrelay.demo', password: demoPassword }).expect(200);
  for (let count = 0; count < 300; count += 1) {
    await a.get('/api/auth/me').expect(200);
    if (count % 2 === 0) await b.get('/api/auth/me').expect(200);
  }
  await a.get('/api/auth/me').expect(429);
  await b.get('/api/auth/me').expect(200);
});
