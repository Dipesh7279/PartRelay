import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export async function startDemoServer(address, { cleanupIntervalMs } = {}) {
  if (!existsSync('dist/index.html')) throw new Error('Run npm run build before launching the isolated demo.');
  const origin = new URL(address);
  if (origin.hostname !== '127.0.0.1') throw new Error('The seeded demo must bind to IPv4 loopback.');
  Object.assign(process.env, { NODE_ENV: 'test', PORT: origin.port, WEB_ORIGIN: origin.origin, PARTRELAY_DEMO: 'true' });
  const [{ migrate, clearDemo }, { createApp }, { config }, { connect }, { seedDemo }, { startHoldCleanup }] = await Promise.all([
    import('./db.js'), import('./src/app.js'), import('./src/config.js'),
    import('./src/database.js'), import('./seeds/demo.js'), import('./src/hold-cleanup.js')
  ]);
  const pool = connect(config.TEST_DB_NAME);
  const app = createApp(pool, { log: false });
  let ready = false;
  const server = createServer((req, res) => {
    if (ready) return app(req, res);
    res.writeHead(503).end('Demo is loading');
  });
  // Acquire the port before seeding, so launching a second copy cannot reset a running demo.
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(config.PORT, origin.hostname, resolve));
    await migrate(pool);
    await clearDemo(pool, { test: true });
    await seedDemo(pool);
    ready = true;
  } catch (error) {
    if (server.listening) {
      server.close();
      server.closeAllConnections();
    }
    await pool.end();
    throw error;
  }
  const stopCleanup = startHoldCleanup(pool, cleanupIntervalMs);
  return async () => {
    const stopped = stopCleanup();
    const closed = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    server.closeAllConnections();
    await Promise.all([closed, stopped]);
    await pool.end();
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const address = 'http://127.0.0.1:4317';
  const stop = await startDemoServer(address);
  console.info(`PartRelay live demo ready at ${address} using the disposable test schema.`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
}
