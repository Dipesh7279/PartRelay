export const categories = {
  BEARING: { label: 'Bearings', fields: {
    boreMm: ['Bore (mm)', 'number'], outerMm: ['Outer diameter (mm)', 'number'], widthMm: ['Width (mm)', 'number'],
    seal: ['Seal', ['OPEN', '2RS', 'ZZ']], clearance: ['Clearance', ['C2', 'CN', 'C3', 'C4', 'C5']]
  } },
  SENSOR: { label: 'Sensors', fields: {
    technology: ['Technology', ['INDUCTIVE', 'CAPACITIVE', 'PHOTOELECTRIC', 'TEMPERATURE', 'PRESSURE']],
    voltageV: ['Nominal voltage (V)', 'number'], output: ['Output', ['PNP_NO', 'PNP_NC', 'NPN_NO', 'NPN_NC', '4_20_MA', '0_10_V']],
    rangeMm: ['Range (mm)', 'number'], connection: ['Connection', 'text']
  } },
  BELT: { label: 'Belts', fields: {
    profile: ['Profile', 'text'], lengthMm: ['Length (mm)', 'number'], widthMm: ['Width (mm)', 'number'],
    teeth: ['Tooth count', 'number'], pitchMm: ['Pitch (mm)', 'number']
  } },
  VALVE: { label: 'Valves', fields: {
    valveType: ['Valve type', ['BALL', 'CHECK', 'SOLENOID', 'GATE', 'BUTTERFLY']],
    sizeMm: ['Nominal size (mm)', 'number'], pressureBar: ['Rated pressure (bar)', 'number'],
    material: ['Material', 'text'], connection: ['Connection', 'text'], voltageV: ['Coil voltage (V)', 'number']
  } }
};

const pieceAliases = new Set(['pc', 'pcs', 'piece', 'pieces', 'ea', 'each']);

export function normalizeStockUnit(value) {
  const unit = value?.trim();
  return pieceAliases.has(unit?.toLowerCase()) ? 'pcs' : unit;
}

export const conditions = ['NEW', 'UNUSED_SPARE', 'REFURBISHED', 'USED'];
export const urgencies = ['CRITICAL', 'HIGH', 'STANDARD'];
export const demoIdentity = { manufacturer: 'RelayMotion', partNumber: '6205-2RS-C3' };
export const unlistedDemoIdentity = { manufacturer: 'Orange Axis Components', partNumber: '6310-2RS-C3' };
