import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { connect as tcpConnect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../server/src/config.js';
import { connect, first, rows } from '../server/src/database.js';

assert.equal(config.TEST_DB_NAME, 'partrelay_test', 'Backup restore verification is limited to partrelay_test.');
assert.notEqual(config.DB_NAME, config.TEST_DB_NAME, 'The application database must be separate from the disposable test schema.');
const demoIsRunning = await new Promise(resolve => {
  const socket = tcpConnect({ host: '127.0.0.1', port: 4317 });
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});
assert(!demoIsRunning, 'Stop the isolated demo before testing backup and restore.');

const windowsBin = 'C:/Program Files/MySQL/MySQL Server 8.0/bin';
const bin = process.env.MYSQL_BIN_DIR ?? (existsSync(windowsBin) ? windowsBin : '');
const executable = name => bin ? join(bin, process.platform === 'win32' ? `${name}.exe` : name) : name;
const connection = [`--host=${config.DB_HOST}`, `--port=${config.DB_PORT}`, `--user=${config.DB_USER}`, '--default-character-set=utf8mb4'];
const environment = { ...process.env, MYSQL_PWD: config.DB_PASSWORD };
const db = connect(config.TEST_DB_NAME);
const directory = await mkdtemp(join(tmpdir(), 'partrelay-test-backup-'));
const backup = join(directory, 'fictional-test-schema.sql');

function run(name, args, inputFile) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable(name), args, { env: environment, stdio: [inputFile ? 'pipe' : 'ignore', 'ignore', 'inherit'], windowsHide: true });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${name} exited ${code}`)));
    if (inputFile) createReadStream(inputFile).on('error', reject).pipe(child.stdin);
  });
}

const tables = ['organizations', 'users', 'inventory_items', 'spare_part_requests', 'supplier_offers', 'shelf_checks',
  'reservations', 'reservation_transition_replays', 'activity_events', 'inventory_revision_changes', 'schema_migrations'];
async function snapshot() {
  const selected = await first(db, 'SELECT DATABASE() AS name');
  assert.equal(selected.name, 'partrelay_test');
  return Promise.all(tables.map(async table => {
    const order = table === 'schema_migrations' ? 'filename'
      : table === 'inventory_revision_changes' ? 'inventory_id, previous_revision'
        : table === 'reservation_transition_replays' ? 'reservation_id, action' : 'id';
    const records = await rows(db, `SELECT * FROM ${table} ORDER BY ${order}`);
    return { table, count: records.length, hash: createHash('sha256').update(JSON.stringify(records)).digest('hex') };
  }));
}

try {
  const before = await snapshot();
  assert(before.some(table => table.table === 'organizations' && table.count > 0), 'Seed test fixtures before backing up.');
  await run('mysqldump', [...connection, '--single-transaction', '--no-tablespaces', '--set-gtid-purged=OFF', `--result-file=${backup}`, 'partrelay_test']);
  await run('mysql', [...connection, 'partrelay_test'], backup);
  assert.deepEqual(await snapshot(), before, 'Restored table contents differ from the backup source.');
  console.info(`Backup and restore verified across ${before.length} tables and ${before.reduce((total, table) => total + table.count, 0)} fictional records.`);
} finally {
  await db.end();
  if (existsSync(backup)) await unlink(backup);
  await rmdir(directory);
}
