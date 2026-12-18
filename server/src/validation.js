import { z } from 'zod';
import { categories, conditions, normalizeStockUnit, urgencies } from '../../shared/parts.js';
import { HttpError } from './errors.js';

const shortText = (max, min = 1) => z.string().trim().min(min).max(max);
const optionalText = max => shortText(max).nullish().transform(value => value ?? null);
const number = (min, max) => z.number().finite().min(min).max(max);
const count = (minimum = 1) => number(minimum, 1000000).int();
const money = number(0, 9999999999.99).nullish().transform(value => value ?? null);
const date = z.iso.datetime({ offset: true }).transform(value => new Date(value));
export const idSchema = z.coerce.number().int().positive().max(4294967295);
const category = z.enum(Object.keys(categories));
const condition = z.enum(conditions);
const method = z.enum(['PICKUP', 'DELIVERY']);

export function validateSpecs(categoryKey, specs) {
  const shape = Object.fromEntries(Object.entries(categories[categoryKey].fields).map(([key, [, type]]) => {
    const rule = type === 'number' ? number(key === 'voltageV' ? 0 : 0.001, 1000000)
      : type === 'text' ? shortText(45) : z.enum(type);
    return [key, rule.optional()];
  }));
  return parse(z.strictObject(shape), specs);
}

export const inventorySchema = z.object({
  manufacturer: shortText(80), partNumber: shortText(90), category, description: shortText(240),
  specs: z.record(z.string(), z.unknown()).default({}), unit: shortText(20).transform(normalizeStockUnit).default('pcs'),
  stockQuantity: count(0), condition, unitPrice: money, location: shortText(140), shared: z.boolean().default(false)
});

export const inventoryUpdateSchema = z.object({
  stockQuantity: count(0), condition, unitPrice: money, location: shortText(140),
  shared: z.boolean(), availability: z.enum(['ACTIVE', 'UNAVAILABLE']),
  specs: z.record(z.string(), z.unknown()).optional(), specsVerified: z.boolean().optional()
});

export const requestSchema = z.object({
  manufacturer: optionalText(80), partNumber: optionalText(90), category, description: shortText(240),
  specs: z.record(z.string(), z.unknown()).default({}), quantity: count(), urgency: z.enum(urgencies),
  requiredBy: date.refine(value => value > new Date(), { message: 'Choose a future time' }),
  downtimeHourlyCost: money, baselineHours: number(0, 999999.99).nullish().transform(value => value ?? null)
});

export const followUpSchema = z.object({ requiredBy: date });

export const offerRequestSchema = z.object({ inventoryId: idSchema, verificationNote: optionalText(600) });
const confirmedStock = {
  quantity: count(), countedUnreservedQuantity: count(0).optional(), condition, availableFrom: date,
  estimatedArrival: date.nullish().transform(value => value ?? null),
  handoffMethod: z.enum(['PICKUP', 'DELIVERY', 'EITHER']), unitPrice: money, note: optionalText(600)
};
export const offerResponseSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('DENIED'), note: optionalText(600) }),
  z.object({ decision: z.literal('CONFIRMED'), ...confirmedStock })
]);

export const shelfCheckInviteSchema = z.object({ supplierOrganizationId: idSchema });
export const shelfCheckSettingsSchema = z.object({ enabled: z.boolean(),
  capabilityCategories: z.array(category).max(Object.keys(categories).length).refine(values => new Set(values).size === values.length, 'Choose each category once').optional(),
  workingHours: shortText(140).nullable().optional()
});
export const shelfCheckResponseSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('UNAVAILABLE') }),
  z.object({
    decision: z.literal('FOUND'), ...confirmedStock, attested: z.literal(true),
    stock: z.discriminatedUnion('source', [
      z.object({ source: z.literal('EXISTING'), inventoryId: idSchema }),
      z.object({ source: z.literal('NEW'), location: shortText(140) })
    ])
  })
]);

export const reservationSchema = z.object({
  offerId: idSchema, quantity: count(), handoffMethod: method, acceptLateReadiness: z.boolean().default(false),
  idempotencyKey: z.string().regex(/^[a-zA-Z0-9_-]{12,80}$/)
});

export const transitionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('READY') }),
  z.object({ action: z.literal('DISPATCHED'), handoffReference: optionalText(120) }),
  z.object({ action: z.literal('RECEIVED'), receiptEvidence: optionalText(300) }),
  z.object({ action: z.literal('CANCELLED'), reason: optionalText(300) }),
  z.object({ action: z.literal('DISPUTED'), reason: shortText(300) }),
  z.object({ action: z.literal('RECONCILED'), returnedQuantity: count(0), reason: shortText(300) })
]);
export const loginSchema = z.object({ email: z.email().max(160).transform(value => value.toLowerCase()), password: z.string().min(1).max(72) });

export function parse(schema, value) {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new HttpError(400, 'Check the highlighted fields.', result.error.issues.map(issue => ({
    field: issue.path.join('.'), message: issue.message
  })));
}
