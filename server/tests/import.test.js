import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectImport } from '../src/inventory.js';
import { mixedCsv, mixedXlsx } from './fixtures.js';

const user = { organization_id: 4 };
const fakeReader = { execute: async () => [[]] };

test('CSV reports duplicate, negative and incomplete rows without accepting them', async () => {
  const buffer = mixedCsv();
  const result = await inspectImport(fakeReader, user, { buffer, size: buffer.length, originalname: 'inventory.csv' });
  assert.deepEqual(result.map(row => row.status), ['VALID', 'DUPLICATE', 'INVALID', 'INVALID']);
  assert.equal(result[0].item.stockQuantity, 8);
  assert.equal(result[0].item.shared, true);
});

test('XLSX parses real cells and rejects formulas even when a cached result exists', async () => {
  const buffer = await mixedXlsx();
  const result = await inspectImport(fakeReader, user, { buffer, size: buffer.length, originalname: 'inventory.xlsx' });
  assert.deepEqual(result.map(row => row.status), ['VALID', 'DUPLICATE', 'INVALID', 'INVALID', 'INVALID']);
  assert.match(result.at(-1).errors[0], /formulas/);
});

test('common ledger headings map to canonical fields without guessing ambiguous duplicates', async () => {
  const buffer = Buffer.from('Brand,Part No,Part Category,Part Description,Qty,Item Condition,Stock Location,UOM\nLedger Works,LW-1,BEARING,Bearing,8,NEW,Shelf 4,pieces');
  const result = await inspectImport(fakeReader, user, { buffer, size: buffer.length, originalname: 'ledger.csv' });
  assert.equal(result[0].status, 'VALID');
  assert.equal(result[0].item.partNumber, 'LW-1');
  assert.equal(result[0].item.stockQuantity, 8);
  assert.equal(result[0].item.unit, 'pcs');
  assert.equal(result[0].item.shared, false);
  const ambiguous = Buffer.from('Brand,Manufacturer,Part No,Category,Description,Qty,Condition,Location\nA,B,P,BEARING,Bearing,4,NEW,Shelf');
  await assert.rejects(inspectImport(fakeReader, user, { buffer: ambiguous, size: ambiguous.length, originalname: 'ledger.csv' }), /one|once|aliases/i);
});
