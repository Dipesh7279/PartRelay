import { existsSync } from 'node:fs';
import { z } from 'zod';

if (existsSync('.env')) process.loadEnvFile('.env');

const hour = z.coerce.number().int().min(1).max(168);
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  BIND_HOST: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(2).default(0),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  PARTRELAY_DEMO: z.enum(['true', 'false']).default('false'),
  PARTRELAY_JUDGE: z.enum(['true', 'false']).default('false'),
  DB_HOST: z.string().min(1).default('127.0.0.1'),
  DB_PORT: z.coerce.number().int().min(1).max(65535).default(3306),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().default(''),
  DB_NAME: z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/),
  TEST_DB_NAME: z.string().regex(/^partrelay_test(?:_[a-zA-Z0-9_]{1,40})?$/).default('partrelay_test'),
  JWT_SECRET: z.string().min(32).refine(value => !value.startsWith('replace-with')),
  CONFIRMATION_HOURS: hour.default(2),
  FRESHNESS_HOURS: hour.default(24),
  RESERVATION_HOURS: hour.default(4)
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) throw new Error(`Invalid environment variables: ${parsed.error.issues.map(issue => issue.path.join('.')).join(', ')}`);
export const config = parsed.data;
if (config.NODE_ENV === 'production' && (config.PARTRELAY_DEMO === 'true' || !config.WEB_ORIGIN.startsWith('https://')
  || !config.DB_PASSWORD || /^partrelay_(dev|test)(?:_|$)/i.test(config.DB_NAME))) {
  throw new Error('Production requires HTTPS, a database password, disabled demo access, and a separate database.');
}
export const isDemo = config.PARTRELAY_DEMO === 'true';
export const isJudge = config.PARTRELAY_JUDGE === 'true';
if (isJudge && (config.DB_NAME !== 'partrelay_judge' || config.NODE_ENV !== 'production' || isDemo)) {
  throw new Error('Judge review requires production mode, partrelay_judge, and disabled local demo shortcuts.');
}
