import assert from 'node:assert/strict';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { config } from '../server/src/config.js';
import { connect } from '../server/src/database.js';
import { createApp } from '../server/src/app.js';
import { demoPassword } from '../server/seeds/demo.js';

assert.equal(config.TEST_DB_NAME, 'partrelay_test');
const db = connect(config.TEST_DB_NAME);
const server = createApp(db, { log: false, serveClient: false }).listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = `http://127.0.0.1:${server.address().port}`;
const aliases = ['factory', 'maintenance', 'factory2', 'toolworks', 'hingna', 'stale', 'supplier', 'butibori', 'mihan', 'workshop', 'flow', 'packaging'];
const timings = [];
const read = async (cookie, path) => {
  const started = performance.now();
  const response = await fetch(`${origin}/api${path}`, { headers: { Cookie: cookie } });
  assert.equal(response.status, 200, `Pilot read ${path} returned ${response.status}`);
  await response.json();
  timings.push(performance.now() - started);
};

try {
  const sessions = await Promise.all(aliases.map(async alias => {
    const response = await fetch(`${origin}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `${alias}@partrelay.demo`, password: demoPassword })
    });
    assert.equal(response.status, 200);
    const { user } = await response.json();
    const cookie = response.headers.get('set-cookie').split(';', 1)[0];
    const endpoints = user.role === 'FACTORY' ? ['/requests', '/impact']
      : ['/supplier/confirmations', '/supplier/shelf-checks', '/supplier/reservations'];
    return { cookie, endpoints };
  }));
  const started = performance.now();
  for (let burst = 0; burst < 12; burst++) {
    await Promise.all(sessions.flatMap(({ cookie, endpoints }) => endpoints.map(path => read(cookie, path))));
  }
  timings.sort((a, b) => a - b);
  const percentile = fraction => timings[Math.ceil(fraction * timings.length) - 1].toFixed(1);
  console.info(JSON.stringify({ accounts: sessions.length, reads: timings.length, simultaneousReads: sessions.reduce((sum, session) => sum + session.endpoints.length, 0),
    failures: 0, elapsedSeconds: Number(((performance.now() - started) / 1000).toFixed(2)), medianMs: Number(percentile(0.5)), p95Ms: Number(percentile(0.95)) }));
} finally {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await db.end();
}
