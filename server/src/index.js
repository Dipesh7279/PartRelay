import { createApp } from './app.js';
import { config } from './config.js';
import { connect, rows } from './database.js';
import { startHoldCleanup } from './hold-cleanup.js';

const db = connect();
await rows(db, 'SELECT 1 FROM organizations LIMIT 1');
const server = createApp(db).listen(config.PORT, config.BIND_HOST, () => {
  console.info(JSON.stringify({ level: 'info', event: 'started', port: config.PORT }));
});
const stopCleanup = startHoldCleanup(db);
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    const stopped = stopCleanup();
    server.close(async () => { await stopped; await db.end(); });
  });
}
