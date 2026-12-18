import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import multer from 'multer';
import { createAuth, loginLimit, requireRole } from './auth.js';
import { config, isDemo, isJudge } from './config.js';
import { rows } from './database.js';
import { HttpError, ensure } from './errors.js';
import { createInventory, updateInventory, listInventory, inventoryTemplate, uploadLimit, inspectImport, commitImport } from './inventory.js';
import { impact } from './metrics.js';
import * as sourcing from './sourcing.js';
import * as shelfChecks from './shelf-checks.js';
import { followUpRequest } from './follow-up.js';
import {
  idSchema, inventoryUpdateSchema, requestSchema, offerRequestSchema, offerResponseSchema,
  reservationSchema, transitionSchema, shelfCheckInviteSchema, shelfCheckResponseSchema, shelfCheckSettingsSchema, followUpSchema, parse
} from './validation.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: uploadLimit, files: 1, fields: 0, parts: 2 } }).single('file');
const id = req => parse(idSchema, req.params.id);
const body = (req, schema) => parse(schema, req.body);

export function createApp(db, { log = true, serveClient = true } = {}) {
  const app = express();
  const api = express.Router();
  const factory = requireRole('FACTORY');
  const supplier = requireRole('SUPPLIER');
  const auth = createAuth(db);
  const apiLimit = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: req => req.path === '/health',
    message: { error: 'Too many requests. Try again shortly.' }
  });
  const userLimit = rateLimit({
    windowMs: 60 * 1000, limit: 300, keyGenerator: req => String(req.user.id),
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Your account is making too many requests. Automatic refresh will pause briefly.' }
  });
  if (config.TRUST_PROXY_HOPS > 0) app.set('trust proxy', config.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null } },
    strictTransportSecurity: config.NODE_ENV === 'production'
  }));
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.set('X-Request-Id', req.requestId);
    const started = performance.now();
    if (log) res.on('finish', () => console.info(JSON.stringify({
      level: 'info', requestId: req.requestId, method: req.method, status: res.statusCode,
      durationMs: Math.round(performance.now() - started)
    })));
    next();
  });
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.get('Origin');
      const trusted = origin === config.WEB_ORIGIN || (config.NODE_ENV !== 'production' &&
        origin === `http://localhost:${config.PORT}`);
      ensure(req.get('Sec-Fetch-Site') !== 'cross-site' && (!origin || trusted), 403, 'This request origin is not permitted.');
    }
    next();
  });
  api.use(express.json({ limit: '32kb' }), cookieParser());
  api.get('/health', async (_req, res) => {
    await rows(db, 'SELECT 1');
    res.json({ status: 'ready' });
  });
  api.get('/config', apiLimit, (_req, res) => res.json({ demo: isDemo, judge: isJudge, confirmationHours: config.CONFIRMATION_HOURS }));
  api.post('/auth/login', apiLimit, loginLimit, auth.login);
  api.post('/auth/logout', apiLimit, auth.logout);
  api.use(async (req, res, next) => {
    try {
      await auth.authenticate(req, res, () => {});
    } catch (error) {
      return apiLimit(req, res, () => next(error));
    }
    next();
  });
  api.use(userLimit);
  api.get('/auth/me', (req, res) => res.json({ user: req.user, demo: isDemo, judge: isJudge }));

  api.get('/inventory', supplier, async (req, res) => res.json(await listInventory(db, req.user)));
  api.post('/inventory', supplier, async (req, res) => res.status(201).json(await createInventory(db, req.user, req.body)));
  api.patch('/inventory/:id', supplier, async (req, res) => res.json(await updateInventory(db, req.user, id(req), body(req, inventoryUpdateSchema))));
  api.get('/inventory/activity', supplier, async (req, res) => res.json(await rows(db, `SELECT id, event_type, message, created_at
    FROM activity_events WHERE organization_id = ? AND (request_id IS NULL OR event_type = 'STOCK_RECONCILED') ORDER BY created_at DESC, id DESC LIMIT 50`, [req.user.organization_id])));
  api.get('/inventory/template', supplier, (_req, res) => res.attachment('partrelay-inventory-template.csv').type('text/csv').send(inventoryTemplate));
  api.post('/inventory/import/preview', supplier, upload, async (req, res) => res.json({ rows: await inspectImport(db, req.user, req.file) }));
  api.post('/inventory/import/commit', supplier, upload, async (req, res) => res.json(await commitImport(db, req.user, req.file)));

  api.get('/requests', factory, async (req, res) => res.json(await sourcing.listRequests(db, req.user)));
  api.post('/requests', factory, async (req, res) => res.status(201).json(await sourcing.createRequest(db, req.user, body(req, requestSchema))));
  api.get('/requests/:id', factory, async (req, res) => res.json(await sourcing.requestDetail(db, req.user, id(req))));
  api.post('/requests/:id/follow-up', factory, async (req, res) => {
    const result = await followUpRequest(db, req.user, id(req), body(req, followUpSchema).requiredBy);
    res.status(result.replayed ? 200 : 201).json(result);
  });
  api.get('/requests/:id/matches', factory, async (req, res) => res.json(await sourcing.discover(db, req.user, id(req))));
  api.post('/requests/:id/confirmations', factory, async (req, res) => res.status(201).json(await sourcing.askSupplier(db, req.user, id(req), body(req, offerRequestSchema))));
  api.get('/requests/:id/shelf-checks', factory, async (req, res) => res.json(await shelfChecks.factoryShelfChecks(db, req.user, id(req))));
  api.post('/requests/:id/shelf-checks', factory, async (req, res) => res.status(201).json(
    await shelfChecks.inviteShelfCheck(db, req.user, id(req), body(req, shelfCheckInviteSchema).supplierOrganizationId)));
  api.post('/requests/:id/reservations', factory, async (req, res) => {
    const result = await sourcing.reserve(db, req.user, id(req), body(req, reservationSchema));
    res.status(result.replayed ? 200 : 201).json(result);
  });
  api.post('/requests/:id/restart', factory, async (req, res) => res.json(await sourcing.recordRestart(db, req.user, id(req))));
  api.post('/requests/:id/cancel', factory, async (req, res) => res.json(await sourcing.cancelRequest(db, req.user, id(req))));
  api.get('/impact', factory, async (req, res) => res.json(await impact(db, req.user)));
  api.get('/supplier/confirmations', supplier, async (req, res) => res.json(await sourcing.supplierOffers(db, req.user)));
  api.patch('/supplier/confirmations/:id', supplier, async (req, res) => res.json(await sourcing.respondToOffer(db, req.user, id(req), body(req, offerResponseSchema))));
  api.get('/supplier/shelf-checks', supplier, async (req, res) => res.json(await shelfChecks.supplierShelfChecks(db, req.user)));
  api.patch('/supplier/shelf-checks/:id', supplier, async (req, res) => res.json(
    await shelfChecks.replyToShelfCheck(db, req.user, id(req), body(req, shelfCheckResponseSchema))));
  api.get('/supplier/shelf-check-settings', supplier, async (req, res) => res.json(await shelfChecks.shelfCheckSettings(db, req.user)));
  api.patch('/supplier/shelf-check-settings', supplier, async (req, res) => res.json(
    await shelfChecks.shelfCheckSettings(db, req.user, body(req, shelfCheckSettingsSchema))));
  api.get('/supplier/reservations', supplier, async (req, res) => res.json(await sourcing.supplierReservations(db, req.user)));
  api.patch('/reservations/:id', async (req, res) => {
    const { action, ...details } = body(req, transitionSchema);
    res.json(await sourcing.changeReservation(db, req.user, id(req), action, details));
  });

  api.use((_req, _res, next) => next(new HttpError(404, 'API endpoint was not found.')));
  app.use('/api', api);
  const distribution = resolve('dist');
  if (serveClient && existsSync(resolve(distribution, 'index.html'))) {
    app.use(express.static(distribution));
    app.get('/{*route}', (_req, res) => res.sendFile(resolve(distribution, 'index.html')));
  }
  app.use((error, req, res, _next) => {
    const internal = !(error instanceof HttpError);
    const status = !internal ? error.status
      : error.code === 'ER_DUP_ENTRY' ? 409
        : ['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error.code) ? 409
          : error.code === 'LIMIT_FILE_SIZE' || error.type === 'entity.too.large' ? 413
            : error instanceof multer.MulterError || error.type === 'entity.parse.failed' ? 400 : 500;
    if (status === 500 && log) console.error(JSON.stringify({ level: 'error', requestId: req.requestId, code: error.code ?? error.name }));
    const message = !internal ? error.message : ({
      400: 'The request or upload format is invalid.',
      409: error.code === 'ER_DUP_ENTRY' ? 'An inventory record with this manufacturer and part number already exists.' : 'This record changed during the operation. Refresh and retry.',
      413: 'This request exceeds the upload or body size limit.',
      500: 'The operation could not be completed.'
    })[status];
    res.status(status).json({ error: message, details: !internal ? error.details : undefined, requestId: req.requestId });
  });
  return app;
}
