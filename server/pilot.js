import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { parseArgs } from 'node:util';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { migrate } from './db.js';
import { config } from './src/config.js';
import { connect, first, rows, transaction } from './src/database.js';
import { ensure } from './src/errors.js';
import { parse } from './src/validation.js';

const text = max => z.string().trim().min(1).max(max);
const email = text(160).pipe(z.email()).transform(value => value.toLowerCase());
const participantSchema = z.strictObject({
  organization: z.strictObject({
    name: text(120), type: z.enum(['FACTORY', 'DEALER', 'WORKSHOP']), cluster: text(60),
    latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180)
  }),
  account: z.strictObject({ name: text(100), email, role: z.enum(['FACTORY', 'SUPPLIER']) })
}).refine(data => data.organization.type === 'FACTORY' || data.account.role === 'SUPPLIER',
  { path: ['account', 'role'], message: 'Dealers and workshops must use the supplier role.' });

async function readPassword() {
  if (process.stdin.isTTY) {
    const muted = new Writable({ write(_chunk, _encoding, next) { next(); } });
    const rl = createInterface({ input: process.stdin, output: muted, terminal: true });
    try {
      process.stderr.write('Initial password (hidden): ');
      return await rl.question('');
    } finally {
      rl.close();
      process.stderr.write('\n');
    }
  }
  const rl = createInterface({ input: process.stdin });
  try {
    for await (const line of rl) return line;
    return '';
  } finally {
    rl.close();
  }
}

async function provision(db, file) {
  ensure(file, 400, 'Pass a participant JSON file with --participant.');
  const { organization, account } = parse(participantSchema, JSON.parse(await readFile(file, 'utf8')));
  const password = await readPassword();
  ensure(password.trim().length >= 12 && Buffer.byteLength(password) <= 72, 400, 'The initial password must have at least 12 characters and fit in 72 UTF-8 bytes.');
  const hash = await bcrypt.hash(password, 12);
  return transaction(db, async connection => {
    const existing = await first(connection, 'SELECT id FROM organizations WHERE name = ? AND cluster = ?', [organization.name, organization.cluster]);
    ensure(!existing, 409, 'This organization is already provisioned in this cluster.');
    const org = await rows(connection, `INSERT INTO organizations (name, type, cluster, latitude, longitude, shelf_checks_enabled)
      VALUES (?, ?, ?, ?, ?, FALSE)`, [organization.name, organization.type, organization.cluster, organization.latitude, organization.longitude]);
    const user = await rows(connection, `INSERT INTO users (organization_id, name, email, role, password_hash)
      VALUES (?, ?, ?, ?, ?)`, [org.insertId, account.name, account.email, account.role, hash]);
    return { organizationId: org.insertId, userId: user.insertId, shelfChecksEnabled: false };
  });
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: {
      database: { type: 'string' }, participant: { type: 'string' }, email: { type: 'string' }, 'disposable-test': { type: 'boolean' }
    }
  });
  const [command] = positionals;
  ensure(positionals.length === 1 && ['migrate', 'provision', 'deactivate'].includes(command), 400, 'Use migrate, provision or deactivate.');
  const database = values.database;
  const allowed = values['disposable-test']
    ? config.NODE_ENV === 'test' && database === config.TEST_DB_NAME
    : /^partrelay_pilot(?:_[a-zA-Z0-9_]{1,40})?$/.test(database ?? '');
  ensure(allowed, 400, 'Select an explicit partrelay_pilot database. The disposable-test flag requires test mode and the configured test database.');
  const db = connect(database);
  try {
    const selected = await first(db, 'SELECT DATABASE() AS name');
    ensure(selected.name === database, 409, 'The selected database does not match the command.');
    if (command === 'migrate') {
      await migrate(db);
      console.info(JSON.stringify({ migrated: database }));
    } else if (command === 'provision') {
      console.info(JSON.stringify(await provision(db, values.participant)));
    } else {
      const result = await rows(db, 'UPDATE users SET active = FALSE WHERE email = ?', [parse(email, values.email)]);
      ensure(result.affectedRows, 404, 'No participant account matched that email.');
      console.info(JSON.stringify({ active: false }));
    }
  } finally {
    await db.end();
  }
}

try {
  await main();
} catch (error) {
  const message = error.code === 'ER_DUP_ENTRY' ? 'That email already belongs to an account.'
    : error.details?.length ? error.details.map(detail => `${detail.field || 'input'}: ${detail.message}`).join('\n')
      : error.status || error.code === 'ENOENT' || error.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' ? error.message
        : error.code ?? 'The pilot command failed. Check the participant JSON and database setup.';
  console.error(message);
  process.exitCode = 1;
}
