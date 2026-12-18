import { expireHolds } from './sourcing.js';

export function startHoldCleanup(db, intervalMs = 60000) {
  let pending;
  const run = () => {
    pending ??= expireHolds(db)
      .catch(error => console.error(JSON.stringify({ level: 'error', event: 'hold_cleanup', code: error.code ?? error.name })))
      .finally(() => { pending = undefined; });
  };
  const timer = setInterval(run, intervalMs);
  timer.unref();
  run();
  return async () => {
    clearInterval(timer);
    await pending;
  };
}
