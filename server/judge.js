import { config, isJudge } from './src/config.js';
import { connect, first } from './src/database.js';
import { migrate } from './db.js';
import { demoPassword, seedDemo } from './seeds/demo.js';

if (!isJudge || config.DB_NAME !== 'partrelay_judge') throw new Error('Judge initialization requires the dedicated judge schema.');
const password = process.env.JUDGE_DEMO_PASSWORD;
if (!password || password.length < 12 || Buffer.byteLength(password) > 72 || password === demoPassword) {
  throw new Error('Set a unique judge demo password of at least 12 characters and at most 72 bytes.');
}
const db = connect();
try {
  const selected = await first(db, 'SELECT DATABASE() AS name');
  if (selected.name !== 'partrelay_judge') throw new Error('Unexpected judge database.');
  await migrate(db);
  const existing = await first(db, 'SELECT COUNT(*) AS count FROM organizations');
  if (existing.count === 0) {
    await seedDemo(db, new Date(), password);
    console.info('Initialized fictional judge fixtures.');
  } else {
    console.info('Existing judge fixtures preserved.');
  }
} finally {
  await db.end();
}
