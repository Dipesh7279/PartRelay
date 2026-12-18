import { categories, demoIdentity, normalizeStockUnit } from '../../shared/parts.js';
import { parse as parseCsv } from 'csv-parse/sync';
import { event, first, recordInventoryRevision, rows, transaction } from './database.js';
import { ensure, HttpError } from './errors.js';
import { normalize } from './matching.js';
import { inventorySchema, parse, validateSpecs } from './validation.js';
import { xlsxRows } from './xlsx.js';

export const uploadLimit = 1024 * 1024;
const rowLimit = 300;
const specColumns = [...new Set(Object.values(categories).flatMap(category => Object.keys(category.fields)))];
export const columns = ['manufacturer', 'partNumber', 'category', 'description', 'unit', 'stockQuantity',
  'condition', 'unitPrice', 'location', 'shared', ...specColumns];
const requiredColumns = ['manufacturer', 'partNumber', 'category', 'description', 'stockQuantity', 'condition', 'location'];
const headerKey = value => String(value ?? '').trim().toLowerCase().replace(/[ _-]/g, '');
const headerAliases = new Map(columns.map(column => [headerKey(column), column]));
for (const [alias, column] of Object.entries({
  brand: 'manufacturer', mfr: 'manufacturer', partno: 'partNumber', mfrpartnumber: 'partNumber', manufacturerpartnumber: 'partNumber',
  partdescription: 'description', partcategory: 'category', qty: 'stockQuantity', quantity: 'stockQuantity', stockcount: 'stockQuantity',
  uom: 'unit', stocklocation: 'location', storagelocation: 'location', itemcondition: 'condition', price: 'unitPrice'
})) headerAliases.set(alias, column);
const sampleRow = [demoIdentity.manufacturer, demoIdentity.partNumber, 'BEARING', 'Deep groove bearing', 'pcs',
  '8', 'NEW', '', 'Hingna Stores', 'false', '25', '52', '15', '2RS', 'C3'];
export const inventoryTemplate = `${columns.join(',')}\r\n${columns.map((_, index) => sampleRow[index] ?? '').join(',')}\r\n`;

export function validateInventory(input) {
  const item = parse(inventorySchema, input);
  return { ...item, specs: validateSpecs(item.category, item.specs) };
}

export async function addInventory(db, user, item) {
  const result = await rows(db, `INSERT INTO inventory_items
    (organization_id, manufacturer, manufacturer_key, part_number, part_key, category, description,
    specs, unit, stock_quantity, item_condition, unit_price, location, is_shared)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [user.organization_id, item.manufacturer, normalize(item.manufacturer), item.partNumber, normalize(item.partNumber),
    item.category, item.description, JSON.stringify(item.specs), item.unit, item.stockQuantity, item.condition,
    item.unitPrice, item.location, item.shared]);
  return result.insertId;
}

export async function createInventory(db, user, item) {
  return transaction(db, async connection => {
    const id = await addInventory(connection, user, validateInventory(item));
    await event(connection, user, 'INVENTORY_CREATED', `Inventory item #${id} added.`);
    return { id };
  });
}

export async function updateInventory(db, user, id, item) {
  return transaction(db, async connection => {
    const current = await first(connection, 'SELECT * FROM inventory_items WHERE id = ? AND organization_id = ? FOR UPDATE', [id, user.organization_id]);
    ensure(current, 404, 'Inventory item was not found.');
    ensure(item.stockQuantity >= current.reserved_quantity, 409, 'Recorded stock cannot be lower than reserved stock.');
    const specs = item.specs === undefined ? current.specs : validateSpecs(current.category, item.specs);
    const changed = [...new Set([...Object.keys(current.specs), ...Object.keys(specs)])]
      .filter(key => current.specs[key] !== specs[key]);
    if (changed.length) {
      ensure(item.specsVerified, 400, 'Verify the corrected specifications against the part or its documentation.');
      ensure(!current.reserved_quantity || changed.every(key => current.specs[key] == null || current.specs[key] === ''),
        409, 'Existing specifications cannot be replaced or removed while pieces are held. Complete the hold first.');
      await event(connection, user, 'INVENTORY_SPECS_VERIFIED', `Verified specification changes for listing #${id}: ${changed.join(', ')}.`);
    }
    await recordInventoryRevision(connection, current);
    await rows(connection, `UPDATE inventory_items SET stock_quantity = ?, item_condition = ?, unit_price = ?, location = ?,
      is_shared = ?, availability = ?, specs = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP(3), verified_at = NULL WHERE id = ?`,
    [item.stockQuantity, item.condition, item.unitPrice, item.location, item.shared, item.availability, JSON.stringify(specs), id]);
    await event(connection, user, 'INVENTORY_UPDATED', `Inventory item #${id} updated.`);
    return { id };
  });
}

export const listInventory = (db, user) => rows(db, `SELECT id, manufacturer, part_number, category, description, specs, unit, stock_quantity,
  reserved_quantity, item_condition, unit_price, location, is_shared, availability, updated_at, verified_at
  FROM inventory_items WHERE organization_id = ? ORDER BY updated_at DESC, id DESC`, [user.organization_id]);

function sheet(file) {
  const name = file.originalname.toLowerCase();
  if (name.endsWith('.csv')) {
    try {
      return parseCsv(file.buffer, { bom: true, skip_empty_lines: true, relax_column_count: true,
        max_record_size: 16000, to: rowLimit + 2 }).map((values, index) => ({ values, line: index + 1 }));
    } catch {
      throw new HttpError(400, 'Could not read CSV. Use UTF-8 and standard comma-separated columns.');
    }
  }
  ensure(name.endsWith('.xlsx'), 400, 'Upload a CSV or XLSX file.');
  try {
    return xlsxRows(file.buffer, rowLimit);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, 'Could not read XLSX. Use an ordinary Excel workbook.');
  }
}

const cellText = value => String(value ?? '').trim();
const fingerprint = (manufacturer, partNumber, unit) => JSON.stringify([normalize(manufacturer), normalize(partNumber), normalizeStockUnit(unit)?.toLowerCase()]);

function readRow(headers, values) {
  const props = {};
  const specs = {};
  if (values.length > headers.length && values.slice(headers.length).some(cellText)) throw new Error('Extra values have no column header.');
  headers.forEach((key, index) => {
    const value = values[index];
    if (value && typeof value === 'object') throw new Error(`${key}: formulas, rich cells and other non-literal values are unsupported.`);
    const text = cellText(value);
    if (!text) return;
    if (/^[=+@]/.test(text) || /^-[^\d]/.test(text)) throw new Error(`${key}: formula-like cells are unsupported.`);
    if (specColumns.includes(key)) {
      const type = categories[cellText(values[headers.indexOf('category')]).toUpperCase()]?.fields[key]?.[1];
      specs[key] = type === 'number' ? Number(text) : Array.isArray(type) ? text.toUpperCase() : text;
    } else if (key === 'stockQuantity' || key === 'unitPrice') props[key] = Number(text);
    else if (key === 'shared') {
      if (!/^(true|false)$/i.test(text)) throw new Error('shared must be true or false.');
      props[key] = text.toLowerCase() === 'true';
    } else props[key] = ['category', 'condition'].includes(key) ? text.toUpperCase() : text;
  });
  return validateInventory({ ...props, specs });
}

export async function inspectImport(db, user, file) {
  ensure(file?.size > 0, 400, 'Choose a CSV or XLSX file.');
  const data = sheet(file);
  ensure(data.length >= 2, 400, 'File must include a header and at least one inventory row.');
  ensure(data.length - 1 <= rowLimit, 400, `Import a maximum of ${rowLimit} data rows.`);
  const rawHeaders = Array.from(data.shift().values, cellText);
  const headers = rawHeaders.map(header => headerAliases.get(headerKey(header)));
  ensure(headers.every(key => columns.includes(key)) && new Set(headers).size === headers.length
    && requiredColumns.every(key => headers.includes(key)), 400, 'Use the inventory template or recognized aliases. Include each required column once; remove unknown columns.');
  const existing = await rows(db, 'SELECT manufacturer_key, part_key, unit FROM inventory_items WHERE organization_id = ?', [user.organization_id]);
  const known = new Set(existing.map(item => fingerprint(item.manufacturer_key, item.part_key, item.unit)));
  const inFile = new Set();
  return data.map(({ values, line }) => {
    try {
      const item = readRow(headers, values);
      const key = fingerprint(item.manufacturer, item.partNumber, item.unit);
      if (known.has(key) || inFile.has(key)) return { line, status: 'DUPLICATE', label: item.partNumber, errors: ['This manufacturer, part number and stock unit already appear in inventory or earlier in this file.'] };
      inFile.add(key);
      return { line, status: 'VALID', label: item.partNumber, item };
    } catch (error) {
      const errors = error.details?.map(issue => `${issue.field}: ${issue.message}`) ?? [error.message];
      return { line, status: 'INVALID', label: cellText(values[headers.indexOf('partNumber')]), errors };
    }
  });
}

export async function commitImport(db, user, file) {
  const preview = await inspectImport(db, user, file);
  return transaction(db, async connection => {
    let imported = 0;
    for (const entry of preview.filter(row => row.status === 'VALID')) {
      try {
        await addInventory(connection, user, entry.item);
        entry.status = 'IMPORTED';
        imported++;
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY') throw error;
        entry.status = 'DUPLICATE';
        entry.errors = ['This item was added after preview. Existing stock was preserved.'];
      }
    }
    if (imported) await event(connection, user, 'INVENTORY_IMPORTED', `Imported ${imported} inventory records as unverified.`);
    return { rows: preview, imported, rejected: preview.length - imported };
  });
}
