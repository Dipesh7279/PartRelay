import { categories, normalizeStockUnit } from '../../shared/parts.js';

export const normalize = value => value?.trim().toUpperCase() || null;

export function classify(request, item) {
  const matched = [];
  const missing = [];
  const conflicts = [];
  const exact = Boolean(request.manufacturer_key && request.part_key
    && request.manufacturer_key === item.manufacturer_key && request.part_key === item.part_key);
  if (request.category !== item.category) conflicts.push('Part category differs');
  const fields = categories[request.category].fields;
  for (const [key, value] of Object.entries(request.specs)) {
    const label = fields[key]?.[0] ?? key;
    const candidate = item.specs[key];
    if (candidate === undefined || candidate === null || candidate === '') missing.push(label);
    else if (typeof value === 'string' ? normalize(value) === normalize(candidate) : candidate === value) matched.push(label);
    else conflicts.push(`${label}: requested ${value}, listed ${candidate}`);
  }
  if (request.category === 'BEARING' && request.manufacturer_key && request.manufacturer_key === item.manufacturer_key) {
    const identifier = /^([0-9]{4,5})-(2RS|ZZ|OPEN)-(C2|CN|C3|C4|C5)(?:-|$)/;
    const wanted = request.part_key?.match(identifier);
    const listed = item.part_key?.match(identifier);
    if (wanted && listed && wanted[1] === listed[1]) {
      if (wanted[2] !== listed[2]) conflicts.push(`Bearing identifier seal suffix differs (${wanted[2]} / ${listed[2]})`);
      if (wanted[3] !== listed[3]) conflicts.push(`Bearing identifier clearance suffix differs (${wanted[3]} / ${listed[3]})`);
    }
  }
  const group = conflicts.length ? 'C' : exact && !missing.length ? 'A' : 'B';
  const reason = group === 'A' ? 'Exact manufacturer and part identifier'
    : group === 'C' ? 'Known technical conflict'
      : exact ? 'Exact identifier with missing specifications' : 'Technical verification required for this identifier';
  return { group, reason, matched, missing, conflicts };
}

export function relevant(request, item) {
  if (request.part_key && request.part_key === item.part_key) return true;
  if (request.category !== item.category) return false;
  if (request.manufacturer_key && request.manufacturer_key === item.manufacturer_key) return true;
  if (Object.entries(request.specs).some(([key, value]) => item.specs[key] === value)) return true;
  const categoryName = normalize(categories[request.category].label);
  const terms = normalize([request.part_number, request.description].filter(Boolean).join(' '))
    ?.split(/\s+/).filter(term => term.length >= 3 && term !== categoryName && term !== categoryName.slice(0, -1)) ?? [];
  const catalog = normalize(`${item.part_number} ${item.description}`);
  return terms.some(term => catalog.includes(term)) || (!request.part_key && !request.manufacturer_key && !Object.keys(request.specs).length);
}

export function distanceKm(from, to) {
  const radians = value => value * Math.PI / 180;
  const lat = radians(to.latitude - from.latitude);
  const lon = radians(to.longitude - from.longitude);
  const a = Math.sin(lat / 2) ** 2 + Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(lon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function offerStatus(offer, item, now = new Date()) {
  if (offer.state === 'DENIED' || offer.state === 'EXPIRED') return offer.state;
  if (new Date(offer.expires_at) <= now || Number(offer.inventory_revision) !== Number(item.revision)
    || (!item.is_shared && !offer.shelf_check_id) || item.availability === 'UNAVAILABLE') return 'EXPIRED';
  return offer.state;
}

export function isLateReadiness(availableFrom, requiredBy, now = new Date()) {
  return availableFrom != null && requiredBy != null &&
    Math.max(+now, +new Date(availableFrom)) > +new Date(requiredBy);
}

export function technicallyEligible(request, item, offer) {
  const { group } = classify(request, item);
  return group === 'A' || (group === 'B' && Boolean(offer?.verified_by && offer?.verified_at && offer?.verification_note));
}

export function canFillOffer(request, item, offer, now = new Date()) {
  return offerStatus(offer, item, now) === 'CONFIRMED' && normalizeStockUnit(item.unit) === 'pcs'
    && technicallyEligible(request, item, offer) && offer.confirmed_quantity >= request.quantity
    && item.stock_quantity - item.reserved_quantity >= request.quantity && offer.available_from != null;
}

export function usableOffer(request, item, offer, now = new Date()) {
  return canFillOffer(request, item, offer, now) && !isLateReadiness(offer.available_from, request.required_by, now);
}

const groupOrder = ['ON_TIME', 'LATE', 'SHELF_CHECK', 'TECHNICAL_CHECK', 'INSUFFICIENT', 'UNAVAILABLE', 'STOCK_UNIT', 'INCOMPATIBLE'];

export function matchCandidates(request, items, offers, options) {
  const { now = new Date(), freshnessHours } = options;
  const hour = 3600000;
  const latest = new Map();
  for (const offer of offers) latest.set(offer.inventory_id, offer);
  const result = items.filter(item => relevant(request, item)).map(item => {
    const technical = classify(request, item);
    const offer = latest.get(item.id);
    const state = offer && offerStatus(offer, item, now);
    const available = item.stock_quantity - item.reserved_quantity;
    const confirmationQuantity = state === 'CONFIRMED' ? offer.confirmed_quantity : null;
    const freshness = now - new Date(item.verified_at ?? item.updated_at);
    const stale = freshness > freshnessHours * hour;
    const km = distanceKm(request, item);
    const unit = normalizeStockUnit(item.unit);
    const supported = unit === 'pcs';
    const sufficient = available >= request.quantity && confirmationQuantity >= request.quantity;
    const availableFrom = state === 'CONFIRMED' ? offer.available_from : null;
    const lateReadiness = isLateReadiness(availableFrom, request.required_by, now);
    const technicallyVerified = technical.group === 'A'
      || (technical.group === 'B' && Boolean(offer?.verified_by && offer?.verified_at && offer?.verification_note));
    const queue = technical.group === 'C' ? 'INCOMPATIBLE' : !supported ? 'STOCK_UNIT'
      : item.availability === 'UNAVAILABLE' || state === 'DENIED' ? 'UNAVAILABLE'
        : !technicallyVerified ? 'TECHNICAL_CHECK'
          : state !== 'CONFIRMED' ? 'SHELF_CHECK'
            : !sufficient ? 'INSUFFICIENT' : lateReadiness ? 'LATE' : 'ON_TIME';
    const availability = state === 'DENIED' || item.availability === 'UNAVAILABLE' ? 'UNAVAILABLE'
      : state === 'CONFIRMED' ? 'CONFIRMED' : state === 'EXPIRED' ? 'EXPIRED' : 'UNVERIFIED';
    return {
      id: item.id, supplier: item.supplier, cluster: item.cluster, manufacturer: item.manufacturer,
      partNumber: item.part_number, category: item.category, description: item.description, specs: item.specs,
      condition: item.item_condition, unit, group: technical.group, queue, reason: technical.reason,
      matched: technical.matched, missing: technical.missing, conflicts: technical.conflicts,
      availability, stale, updatedAt: item.updated_at, verifiedAt: item.verified_at, distanceKm: Math.round(km * 10) / 10,
      availableQuantity: item.availability === 'ACTIVE' ? available : 0, confirmedQuantity: confirmationQuantity,
      offerState: state ?? null, availableFrom, estimatedArrival: state === 'CONFIRMED' ? offer.estimated_arrival_at ?? null : null,
      lateReadiness, canConfirm: supported && technical.group !== 'C' && item.availability === 'ACTIVE'
        && state !== 'PENDING' && state !== 'CONFIRMED',
      physicalConfirmationRequired: state !== 'CONFIRMED',
      km
    };
  });
  return result.sort((a, b) => groupOrder.indexOf(a.queue) - groupOrder.indexOf(b.queue)
    || (+new Date(a.availableFrom ?? now) - +new Date(b.availableFrom ?? now))
    || a.km - b.km || a.id - b.id).map(({ km, ...item }) => item);
}
