import { strFromU8, unzipSync } from 'fflate';
import { SaxesParser } from 'saxes';
import { ensure } from './errors.js';

const workbook = 'xl/workbook.xml';
const relationships = 'xl/_rels/workbook.xml.rels';
const sharedStrings = 'xl/sharedStrings.xml';
const worksheet = /^xl\/worksheets\/[a-zA-Z0-9_-]+\.xml$/;

function readXml(entries, path, handlers) {
  const xml = entries[path];
  ensure(xml, 400, 'The workbook is missing a required worksheet record.');
  const parser = new SaxesParser();
  parser.on('doctype', () => ensure(false, 400, 'XML document type declarations are unsupported.'));
  for (const [name, handler] of Object.entries(handlers)) parser.on(name, handler);
  parser.write(strFromU8(xml)).close();
}

const localName = name => name.split(':').at(-1);
const column = reference => {
  const name = reference?.match(/^([A-Z]{1,3})[1-9]\d*$/)?.[1];
  return name ? [...name].reduce((result, letter) => result * 26 + letter.charCodeAt(0) - 64, 0) - 1 : null;
};

export function xlsxRows(buffer, rowLimit) {
  let bytes = 0;
  let files = 0;
  const entries = unzipSync(buffer, { filter(entry) {
    if (![workbook, relationships, sharedStrings].includes(entry.name) && !worksheet.test(entry.name)) return false;
    bytes += entry.originalSize;
    files++;
    ensure(bytes <= 8 * 1024 * 1024 && files <= 100, 400, 'Expanded spreadsheet exceeds the workbook limit.');
    return true;
  } });
  let firstSheet;
  readXml(entries, workbook, { opentag({ name, attributes }) {
    if (firstSheet === undefined && localName(name) === 'sheet') {
      firstSheet = Object.entries(attributes).find(([key]) => key.endsWith(':id'))?.[1] ?? null;
    }
  } });
  ensure(firstSheet, 400, 'Workbook has no worksheet.');
  let path;
  readXml(entries, relationships, { opentag({ name, attributes }) {
    if (localName(name) !== 'Relationship' || attributes.Id !== firstSheet) return;
    ensure(attributes.TargetMode !== 'External' && typeof attributes.Target === 'string', 400, 'External worksheets are unsupported.');
    path = attributes.Target.startsWith('/') ? attributes.Target.slice(1) : `xl/${attributes.Target}`;
  } });
  ensure(path && worksheet.test(path), 400, 'The worksheet is outside the supported workbook format.');

  const strings = [];
  if (entries[sharedStrings]) {
    let shared = null;
    let reading = false;
    readXml(entries, sharedStrings, {
      opentag({ name }) {
        if (name === 'si') shared = '';
        if (name === 't') reading = true;
      },
      text(text) { if (reading && shared !== null) shared += text; },
      closetag({ name }) {
        if (name === 't') reading = false;
        if (name !== 'si') return;
        ensure(strings.length < 50000 && shared.length <= 16000, 400, 'Workbook shared text exceeds the spreadsheet limit.');
        strings.push(shared);
        shared = null;
      }
    });
  }

  const result = [];
  let row;
  let cell;
  let line = 0;
  let reading = false;
  const collect = text => {
    if (!cell || !reading) return;
    cell.text += text;
    ensure(cell.text.length <= 16000, 400, 'A worksheet cell is too long.');
  };
  readXml(entries, path, {
    opentag({ name, attributes }) {
      if (name === 'row') {
        line = Number(attributes.r) || line + 1;
        row = { values: [], line };
      }
      if (name === 'c' && row) {
        const index = column(attributes.r) ?? row.values.length;
        ensure(index < 80, 400, 'Workbook has too many columns.');
        cell = { index, type: attributes.t, text: '', formula: false };
      }
      if (cell && ['v', 't'].includes(name)) reading = true;
      if (cell && name === 'f') cell.formula = true;
    },
    text: collect,
    cdata: collect,
    closetag({ name }) {
      if (['v', 't'].includes(name)) reading = false;
      if (name === 'c' && cell) {
        const { index, type, text, formula } = cell;
        if (formula || type === 'e') row.values[index] = { invalidCell: true };
        else if (type === 's') {
          ensure(/^\d+$/.test(text) && Number(text) < strings.length, 400, 'Workbook contains an invalid shared string reference.');
          row.values[index] = strings[Number(text)];
        } else if (type === 'b') row.values[index] = text === '1';
        else row.values[index] = text;
        cell = null;
      }
      if (name === 'row' && row?.values.some(value => value !== '')) {
        ensure(result.length <= rowLimit, 400, `Import a maximum of ${rowLimit} data rows.`);
        result.push(row);
      }
      if (name === 'row') row = null;
    }
  });
  return result;
}
