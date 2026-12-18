import { readdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { config } from './src/config.js';
import { connect, first, rows, transaction } from './src/database.js';
import { seedDemo } from './seeds/demo.js';

const migrationDir = new URL('./migrations/', import.meta.url);

export async function migrate(db) {
  await rows(db, `CREATE TABLE IF NOT EXISTS schema_migrations (
    filename VARCHAR(150) PRIMARY KEY, applied_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB`);
  for (const filename of (await readdir(migrationDir)).filter(name => name.endsWith('.sql')).sort()) {
    if (await first(db, 'SELECT filename FROM schema_migrations WHERE filename = ?', [filename])) continue;
    const sql = await readFile(new URL(filename, migrationDir), 'utf8');
    for (const statement of sql.split(';').map(value => value.trim()).filter(Boolean)) await rows(db, statement);
    await rows(db, 'INSERT INTO schema_migrations (filename) VALUES (?)', [filename]);
  }
}

export async function clearDemo(db, { test = false } = {}) {
  const selected = await first(db, 'SELECT DATABASE() AS name');
  const allowed = test ? /^partrelay_test(?:_[a-zA-Z0-9_]{1,40})?$/.test(selected?.name)
    && selected?.name === config.TEST_DB_NAME : selected?.name === 'partrelay_dev' && config.DB_NAME === 'partrelay_dev';
  if (config.NODE_ENV === 'production' || !allowed) throw new Error('Reset is limited to the dedicated PartRelay development or selected test database.');
  await transaction(db, async connection => {
    await rows(connection, 'DELETE FROM activity_events');
    await rows(connection, 'DELETE FROM reservations');
    await rows(connection, 'DELETE FROM supplier_offers');
    await rows(connection, 'DELETE FROM shelf_checks');
    await rows(connection, 'DELETE FROM spare_part_requests');
    await rows(connection, 'DELETE FROM inventory_items');
    await rows(connection, 'DELETE FROM users');
    await rows(connection, 'DELETE FROM organizations');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const command = process.argv[2];
  const db = connect();
  try {
    if (command === 'migrate') {
      await migrate(db);
      console.info(`Migrations current in ${config.DB_NAME}.`);
    } else if (command === 'seed' || command === 'reset') {
      if (config.PARTRELAY_DEMO !== 'true' || config.NODE_ENV !== 'development' || config.DB_NAME !== 'partrelay_dev') {
        throw new Error('Demo seed and reset require development mode, demo access, and DB_NAME=partrelay_dev.');
      }
      await migrate(db);
      if (command === 'reset') await clearDemo(db);
      console.info(JSON.stringify(await seedDemo(db)));
    } else {
      throw new Error('Use migrate, seed, or reset.');
    }
  } catch (error) {
    console.error(error.code ?? error.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
