import mysql from 'mysql2/promise';
import { config } from './config.js';

export function connect(database = config.DB_NAME, overrides = {}) {
  const pool = mysql.createPool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    database,
    timezone: 'Z',
    charset: 'utf8mb4',
    decimalNumbers: true,
    connectionLimit: 8,
    ...overrides
  });
  pool.on('connection', connection => {
    connection.query("SET SESSION time_zone = '+00:00'");
  });
  return pool;
}

export async function transaction(pool, action) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await action(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function rows(db, sql, params = []) {
  const [result] = await db.execute(sql, params);
  return result;
}

export function recordInventoryRevision(db, item) {
  return rows(db, 'INSERT INTO inventory_revision_changes (inventory_id, previous_revision) VALUES (?, ?)', [item.id, item.revision]);
}

export async function first(db, sql, params = []) {
  return (await rows(db, sql, params))[0];
}

export async function event(db, user, type, message, requestId = null) {
  await rows(db, `INSERT INTO activity_events
    (request_id, organization_id, actor_id, event_type, message) VALUES (?, ?, ?, ?, ?)`,
  [requestId, user.organization_id, user.id, type, message]);
}
