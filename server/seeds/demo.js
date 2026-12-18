import bcrypt from 'bcryptjs';
import { first, rows, transaction } from '../src/database.js';
import { normalize } from '../src/matching.js';
import { demoIdentity } from '../../shared/parts.js';

export const demoPassword = 'RelayDemo!2027';
const orgs = [
  ['Deccan Forgeworks', 'FACTORY', 'MIDC Hingna', 21.1050, 79.0020],
  ['Hingna Rotary Stores', 'DEALER', 'MIDC Hingna', 21.1105, 79.0083],
  ['Vidarbha Toolworks', 'FACTORY', 'MIDC Hingna', 21.0915, 78.9905],
  ['Butibori Motion Supply', 'DEALER', 'Butibori MIDC', 20.9453, 78.9944],
  ['MIHAN Gauge & Drive', 'DEALER', 'MIHAN', 21.0758, 79.0325],
  ['Kanha Rebuild Works', 'WORKSHOP', 'MIDC Hingna', 21.1220, 78.9861],
  ['Orange Ridge Packaging', 'FACTORY', 'Butibori MIDC', 20.9660, 78.9832],
  ['Wardha Road Flow Controls', 'WORKSHOP', 'MIHAN', 21.0643, 79.0510]
];
const accounts = [
  [1, 'Asha Deshmukh', 'factory', 'FACTORY'], [1, 'Nikhil Ambade', 'maintenance', 'FACTORY'],
  [2, 'Iqbal Sheikh', 'hingna', 'SUPPLIER'], [3, 'Veda Wankhede', 'stale', 'SUPPLIER'],
  [4, 'Rohan Korde', 'supplier', 'SUPPLIER'], [4, 'Meera Thakre', 'butibori', 'SUPPLIER'],
  [5, 'Neel Patil', 'mihan', 'SUPPLIER'], [6, 'Zoya Borkar', 'workshop', 'SUPPLIER'],
  [7, 'Pooja Kale', 'factory2', 'FACTORY'], [8, 'Dev Khobragade', 'flow', 'SUPPLIER'],
  [3, 'Ira Nandan', 'toolworks', 'FACTORY'], [7, 'Aarav Kapse', 'packaging', 'SUPPLIER']
];
const bearing = { boreMm: 25, outerMm: 52, widthMm: 15, seal: '2RS', clearance: 'C3' };

async function insertItem(db, item) {
  await rows(db, `INSERT INTO inventory_items (id, organization_id, manufacturer, manufacturer_key, part_number, part_key,
    category, description, specs, unit, stock_quantity, reserved_quantity, item_condition, unit_price, location,
    is_shared, availability, updated_at, verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pcs', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [item.id, item.org, item.manufacturer, normalize(item.manufacturer), item.partNumber, normalize(item.partNumber),
    item.category, item.description, JSON.stringify(item.specs), item.stock, item.reserved ?? 0,
    item.condition ?? 'NEW', item.price ?? null, `${orgs[item.org - 1][2]} · ${item.bin ?? 'Stores counter'}`,
    item.shared ?? true, item.availability ?? 'ACTIVE', item.updated, item.verified ?? null]);
}

const catalog = [
  ['SENSOR', 'ArcSense', 'Inductive proximity switch', index => ({ technology: 'INDUCTIVE', voltageV: 24, output: index % 2 ? 'PNP_NO' : 'NPN_NO', rangeMm: 4 + index % 12 })],
  ['BELT', 'LineFlex', 'Industrial synchronous timing belt', index => ({ profile: 'HTD', lengthMm: 400 + index * 5, widthMm: 15 + index % 4 * 5, pitchMm: 5, teeth: 80 + index })],
  ['VALVE', 'FlowBench', 'Isolation ball valve', index => ({ valveType: 'BALL', sizeMm: 15 + index % 5 * 10, pressureBar: 16, material: 'SS316', connection: 'BSP' })],
  ['BEARING', 'TorqueSpan', 'Deep groove ball bearing', index => ({ boreMm: 30 + index % 8 * 5, seal: 'ZZ', clearance: 'CN' })]
];

export async function seedDemo(db, anchor = new Date(), password = demoPassword) {
  const ago = hours => new Date(anchor.getTime() - hours * 3600000);
  const hashes = await Promise.all(accounts.map(() => bcrypt.hash(password, 10)));
  return transaction(db, async connection => {
    const existing = await first(connection, 'SELECT COUNT(*) AS count FROM organizations');
    if (existing.count) throw new Error('Seed requires an empty PartRelay database. Use the guarded development reset for an existing demo.');
    for (const [index, org] of orgs.entries()) {
      await rows(connection, 'INSERT INTO organizations (id, name, type, cluster, latitude, longitude, shelf_checks_enabled) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [index + 1, ...org, [2, 3, 6].includes(index + 1)]);
    }
    for (const [index, [org, name, alias, role]] of accounts.entries()) {
      await rows(connection, 'INSERT INTO users (id, organization_id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
        [index + 1, org, name, `${alias}@partrelay.demo`, hashes[index], role]);
    }
    const special = [
      { id: 1, org: 2, partNumber: '6205-ZZ-CN', specs: { ...bearing, seal: 'ZZ', clearance: 'CN' }, stock: 24, updated: ago(3) },
      { id: 2, org: 3, stock: 1, updated: ago(120), verified: ago(120), condition: 'UNUSED_SPARE' },
      { id: 3, org: 4, stock: 12, updated: ago(2), price: 480 },
      { id: 4, org: 5, partNumber: '6205-2RS-C4', specs: { boreMm: 25, outerMm: 52, widthMm: 15, seal: '2RS' }, stock: 2, updated: ago(30) },
      { id: 5, org: 6, stock: 0, updated: ago(8), availability: 'UNAVAILABLE' },
      { id: 6, org: 7, stock: 2, updated: ago(9) },
      { id: 7, org: 8, stock: 9, updated: ago(72), shared: false },
      { id: 8, org: 5, partNumber: '6205-2RS-C3-M', specs: { boreMm: 25, widthMm: 15, seal: '2RS' }, stock: 8, updated: ago(48) }
    ];
    for (const item of special) {
      await insertItem(connection, { ...demoIdentity, category: 'BEARING', description: '6205 deep groove bearing', specs: bearing, ...item });
    }
    for (let id = 9; id <= 80; id++) {
      const [category, manufacturer, description, specs] = catalog[(id - 9) % catalog.length];
      const org = 2 + id % 7;
      await insertItem(connection, {
        id, org, manufacturer, partNumber: `${manufacturer.slice(0, 3).toUpperCase()}-${1000 + id}`, category,
        description, specs: specs(id), stock: 3 + id % 20, reserved: id === 15 ? 2 : 0,
        condition: id % 7 === 0 ? 'REFURBISHED' : 'NEW', shared: id % 11 !== 0,
        price: 180 + id * 13, updated: ago(id % 5 ? id : id * 2), verified: id % 9 === 0 ? ago(id) : null
      });
    }
    const fixtures = [
      ['Feed conveyor guide bearing', 'BEARING', '6205-2RS-C3', 3, 'FULFILLED', 'CONFIRMED'],
      ['Coolant valve replacement', 'VALVE', 'FLO-1011', 11, 'FULFILLED', 'CONFIRMED'],
      ['Carton drive timing belt', 'BELT', 'LIN-1010', 10, 'FULFILLED', 'CONFIRMED'],
      ['Press die position sensor', 'SENSOR', 'ARC-1009', 9, 'FULFILLED', 'CONFIRMED'],
      ['Air manifold isolation valve', 'VALVE', 'FLO-1015', 15, 'SOURCING_IN_PROGRESS', 'CONFIRMED'],
      ['Transfer station bearing', 'BEARING', '6205-2RS-C3', 2, 'AWAITING_CONFIRMATION', 'EXPIRED'],
      ['Lift gate sensor', 'SENSOR', 'ARC-1013', 13, 'AWAITING_CONFIRMATION', 'DENIED'],
      ['Return conveyor drive belt', 'BELT', 'LIN-1014', 14, 'AWAITING_CONFIRMATION', 'PENDING'],
      ['Packing spindle bearing', 'BEARING', '6205-2RS-C3', 3, 'OPEN', null],
      ['Spare workstation valve', 'VALVE', 'FLO-1019', 19, 'CANCELLED', null]
    ];
    for (const [index, [description, category, partNumber, inventory, state, offerState]] of fixtures.entries()) {
      const id = index + 1;
      const org = index >= 8 ? 7 : 1;
      const actor = org === 7 ? 9 : 1;
      const created = index < 4 ? 24 + (4 - index) * 24 : [5, 30, 9, 0.25, 2, 12][index - 4];
      const delivered = state === 'FULFILLED';
      const receipt = delivered ? ago(created - 1.8 - index * 0.4) : null;
      const restart = delivered && index !== 2 ? ago(created - 2.4 - index * 0.4) : null;
      const manufacturer = inventory <= 8 ? demoIdentity.manufacturer : catalog[(inventory - 9) % 4][1];
      await rows(connection, `INSERT INTO spare_part_requests (id, organization_id, created_by, manufacturer, manufacturer_key, part_number, part_key,
        category, description, specs, quantity, urgency, required_by, downtime_hourly_cost, baseline_hours, state, created_at, receipt_at, restart_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 2, ?, ?, ?, 24, ?, ?, ?, ?)`,
      [id, org, actor, manufacturer, normalize(manufacturer), partNumber, normalize(partNumber), category, description,
        JSON.stringify(category === 'BEARING' ? bearing : {}), index % 2 ? 'HIGH' : 'CRITICAL',
        ago(created - 8), 12500 + index * 2500, state, ago(created), receipt, restart]);
      const activity = (type, message, offset, eventOrg = org, eventActor = actor) => rows(connection,
        'INSERT INTO activity_events (request_id, organization_id, actor_id, event_type, message, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [id, eventOrg, eventActor, type, message, ago(created - offset)]);
      await activity('REQUEST_CREATED', 'Emergency request opened.', 0);
      if (state === 'CANCELLED') await activity('REQUEST_CANCELLED', 'Emergency request cancelled.', 0.6);
      if (!offerState) continue;
      const inventoryItem = await first(connection, `SELECT i.organization_id, (SELECT MIN(u.id) FROM users u
        WHERE u.organization_id = i.organization_id AND u.role = 'SUPPLIER') AS supplier FROM inventory_items i WHERE i.id = ?`, [inventory]);
      const responded = offerState !== 'PENDING' && offerState !== 'EXPIRED';
      const isConfirmed = offerState === 'CONFIRMED';
      await rows(connection, `INSERT INTO supplier_offers (id, request_id, inventory_id, inventory_revision, requested_at, state, expires_at,
        responded_by, responded_at, confirmed_quantity, item_condition, available_from, handoff_method, unit_price, supplier_note)
        VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, id, inventory, ago(created - 0.08), offerState, ago(created - 2), responded ? inventoryItem.supplier : null,
        responded ? ago(created - 0.25 - index * 0.04) : null, isConfirmed ? 3 : null, isConfirmed ? 'NEW' : null,
        isConfirmed ? ago(created - 0.6) : null, isConfirmed ? 'PICKUP' : null, isConfirmed ? 420 : null,
        offerState === 'DENIED' ? 'Shelf count returned zero.' : null]);
      await activity('CONFIRMATION_REQUESTED', 'Physical stock confirmation requested.', 0.08);
      if (responded) await activity(isConfirmed ? 'STOCK_CONFIRMED' : 'CONFIRMATION_DENIED',
        isConfirmed ? 'Supplier declared three units available.' : 'Supplier reported the part unavailable.',
        0.25 + index * 0.04, inventoryItem.organization_id, inventoryItem.supplier);
      if (delivered || state === 'SOURCING_IN_PROGRESS') {
        await rows(connection, `INSERT INTO reservations (id, request_id, offer_id, inventory_id, created_by, idempotency_key, quantity,
          handoff_method, state, created_at, expires_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 2, 'PICKUP', ?, ?, ?, ?)`,
        [id, id, id, inventory, actor, `seed-reservation-${id}`, delivered ? 'RECEIVED' : 'DISPATCHED', ago(created - 0.6), ago(created - 4), receipt ?? ago(created - 1)]);
        await activity('STOCK_RESERVED', 'Two units reserved.', 0.6);
        await activity('RESERVATION_READY', 'Supplier marked the part ready.', 0.8, inventoryItem.organization_id, inventoryItem.supplier);
        await activity('RESERVATION_DISPATCHED', 'Supplier recorded collection.', 1, inventoryItem.organization_id, inventoryItem.supplier);
        if (delivered) await activity('RESERVATION_RECEIVED', 'Factory confirmed part receipt.', 1.8 + index * 0.4);
        if (restart) await activity('PRODUCTION_RESTARTED', 'Factory separately recorded production restart.', 2.4 + index * 0.4);
      }
    }
    return { organizations: orgs.length, accounts: accounts.length, inventory: 80, requests: fixtures.length };
  });
}
