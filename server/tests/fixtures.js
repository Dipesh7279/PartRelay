import { strToU8, zipSync } from 'fflate';
import { demoIdentity } from '../../shared/parts.js';

export const testRequest = (overrides = {}) => ({
  ...demoIdentity, category: 'BEARING', description: 'Line 2 conveyor bearing', quantity: 4, urgency: 'CRITICAL',
  specs: { boreMm: 25, outerMm: 52, widthMm: 15, seal: '2RS', clearance: 'C3' },
  requiredBy: new Date(Date.now() + 4 * 3600000).toISOString(), baselineHours: 24, downtimeHourlyCost: 18000, ...overrides
});

export const offerDeclaration = (quantity = 4) => ({
  decision: 'CONFIRMED', quantity, condition: 'NEW', availableFrom: new Date().toISOString(), handoffMethod: 'PICKUP',
  unitPrice: 480, note: 'Four units counted on the specified shelf.'
});

export function mixedCsv(prefix = 'CSV') {
  return Buffer.from([
    'manufacturer,partNumber,category,description,stockQuantity,condition,location,shared,boreMm,seal',
    `BenchLab,${prefix}-OK,BEARING,Deep groove bearing,8,NEW,Counter A,true,25,2RS`,
    `BenchLab,${prefix}-OK,BEARING,Duplicate bearing,4,NEW,Counter A,false,25,2RS`,
    `BenchLab,${prefix}-NEG,BEARING,Negative quantity,-2,NEW,Counter A,false,25,2RS`,
    `,${prefix}-MISSING,BEARING,Missing manufacturer,2,NEW,Counter A,false,25,2RS`
  ].join('\r\n'));
}

export async function mixedXlsx(prefix = 'SHEET') {
  const [header, valid, duplicate, negative, missing] = mixedCsv(prefix).toString().split('\r\n').map(line => line.split(','));
  const records = [header, valid, duplicate, negative, missing,
    ['BenchLab', `${prefix}-FORMULA`, 'BEARING', 'Formula quantity', { formula: '2+2', result: 4 }, 'NEW', 'Counter A', 'false', '25', '2RS']];
  const data = records.map((record, row) => `<row r="${row + 1}">${record.map((value, col) => {
    const ref = `${String.fromCharCode(65 + col)}${row + 1}`;
    if (typeof value === 'object') return `<c r="${ref}"><f>${value.formula}</f><v>${value.result}</v></c>`;
    if (row === 0 && col === 0) return `<c r="${ref}" t="s"><v>0</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`;
  }).join('')}</row>`).join('');
  const packageNs = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const documentNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const typePrefix = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const files = {
    '[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${typePrefix}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${typePrefix}.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${typePrefix}.sharedStrings+xml"/></Types>`,
    '_rels/.rels': `<Relationships xmlns="${packageNs}"><Relationship Id="r1" Type="${documentNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<workbook xmlns="${sheetNs}" xmlns:r="${documentNs}"><sheets><sheet name="Inventory" sheetId="1" r:id="r1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNs}"><Relationship Id="r1" Type="${documentNs}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Type="${documentNs}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/sharedStrings.xml': `<sst xmlns="${sheetNs}" count="1" uniqueCount="1"><si><t>manufacturer</t></si></sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet xmlns="${sheetNs}"><sheetData>${data}</sheetData></worksheet>`
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)]))));
}
