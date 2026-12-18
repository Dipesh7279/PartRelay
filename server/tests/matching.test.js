import assert from 'node:assert/strict';
import test from 'node:test';
import { classify, distanceKm, matchCandidates, normalize, offerStatus } from '../src/matching.js';
import { normalizeStockUnit } from '../../shared/parts.js';

const specs = { boreMm: 25, seal: '2RS', clearance: 'C3' };
const request = {
  category: 'BEARING', manufacturer_key: normalize(' relaymotion '), part_key: normalize(' 6205-2rs-c3 '), specs,
  quantity: 4, latitude: 21.105, longitude: 79.002
};
const item = {
  id: 9, manufacturer_key: 'RELAYMOTION', part_key: '6205-2RS-C3', category: 'BEARING', specs,
  part_number: '6205-2RS-C3', description: 'Deep groove bearing', latitude: 20.95, longitude: 79,
  availability: 'ACTIVE', is_shared: 1, revision: 1, stock_quantity: 10, reserved_quantity: 0, unit: 'pcs',
  updated_at: new Date(), verified_at: null
};

test('normalizes casing and surrounding whitespace while preserving identifier punctuation', () => {
  assert.equal(classify(request, item).group, 'A');
  assert.equal(normalize(' A/27-2RS '), 'A/27-2RS');
  assert.notEqual(normalize('A/27'), normalize('A27'));
});

test('rejects known conflicting variants, including a documented bearing suffix', () => {
  assert.equal(classify(request, { ...item, specs: { ...specs, seal: 'ZZ' } }).group, 'C');
  assert.equal(classify(request, { ...item, part_key: '6205-2RS-C4', specs: { boreMm: 25 } }).group, 'C');
  assert.equal(classify(request, { ...item, category: 'VALVE' }).group, 'C');
});

test('missing required specifications are uncertain even for the same identifier', () => {
  const result = classify(request, { ...item, specs: { boreMm: 25 } });
  assert.equal(result.group, 'B');
  assert.deepEqual(result.missing, ['Seal', 'Clearance']);
});

test('a closer incompatible supplier cannot outrank the exact candidate', () => {
  const close = { ...item, id: 1, latitude: request.latitude, longitude: request.longitude,
    specs: { ...specs, clearance: 'C4' }, part_key: '6205-2RS-C4' };
  const results = matchCandidates(request, [close, item], [], {
    freshnessHours: 24
  });
  assert.equal(distanceKm(request, close), 0);
  assert.deepEqual(results.map(result => [result.id, result.group, result.canConfirm]), [[9, 'A', true], [1, 'C', false]]);
});

test('piece aliases normalize and a confirmed box listing cannot fill a piece request', () => {
  for (const alias of ['pc', 'pcs', 'piece', 'pieces', 'EA', ' each ']) assert.equal(normalizeStockUnit(alias), 'pcs');
  const box = { ...item, unit: 'box' };
  const [result] = matchCandidates(request, [box], [{
    inventory_id: item.id, inventory_revision: 1, state: 'CONFIRMED', confirmed_quantity: 10,
    available_from: new Date(), expires_at: new Date(Date.now() + 60000)
  }], { freshnessHours: 24 });
  assert.equal(result.group, 'A');
  assert.equal(result.queue, 'STOCK_UNIT');
  assert.equal(result.canConfirm, false);
});

test('readiness, straight-line distance and listing ID order sufficient confirmations ahead of late and unverified stock', () => {
  const now = new Date('2026-12-17T08:00:00Z');
  const near = { ...item, latitude: request.latitude, longitude: request.longitude };
  const items = [{ ...near, id: 1, stock_quantity: 80 }, { ...near, id: 5, stock_quantity: 80 },
    { ...item, id: 6 }, { ...near, id: 8 }, { ...near, id: 7 }, { ...near, id: 4 }];
  const ready = new Map([[1, '10:00'], [5, '08:15'], [6, '08:05'], [8, '08:05'], [7, '08:05']]);
  const offers = items.filter(row => ready.has(row.id)).map(row => ({
    inventory_id: row.id, inventory_revision: 1, state: 'CONFIRMED', confirmed_quantity: 4,
    available_from: `2026-12-17T${ready.get(row.id)}:00Z`, expires_at: '2026-12-17T11:00:00Z'
  }));
  const results = matchCandidates({ ...request, required_by: '2026-12-17T08:20:00Z' }, items, offers, { now, freshnessHours: 24 });
  assert.deepEqual(results.map(result => [result.id, result.queue]), [
    [7, 'ON_TIME'], [8, 'ON_TIME'], [6, 'ON_TIME'], [5, 'ON_TIME'], [1, 'LATE'], [4, 'SHELF_CHECK']
  ]);
});

test('declarations expire on the deadline or inventory revision change', () => {
  const now = new Date('2026-12-17T08:00:00Z');
  const offer = { state: 'CONFIRMED', expires_at: '2026-12-17T09:00:00Z', inventory_revision: 1 };
  assert.equal(offerStatus(offer, item, now), 'CONFIRMED');
  assert.equal(offerStatus(offer, { ...item, revision: 2 }, now), 'EXPIRED');
  assert.equal(offerStatus(offer, item, new Date(offer.expires_at)), 'EXPIRED');
});
