import { expect, test } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { offerDeclaration, testRequest } from '../server/tests/fixtures.js';

const capture = process.env.PARTRELAY_CAPTURE_DEMO === '1';
const evidence = 'output/shortlisting';

async function login(page, role) {
  await page.bringToFront();
  await page.goto('/');
  await page.getByRole('button', { name: role }).click();
  await expect(page.getByRole('heading', { name: /overview/i })).toBeVisible();
}

async function recordStage(page, filename, operation, testInfo, manifest) {
  await page.bringToFront();
  if (!capture) return operation();
  const directory = testInfo.outputPath(filename);
  await mkdir(directory, { recursive: true });
  await mkdir(`${evidence}/screenshots`, { recursive: true });
  const frames = [];
  let recording = true;
  const sample = async () => {
    while (recording) {
      const frame = resolve(directory, `${frames.length}.jpg`);
      await page.screenshot({ type: 'jpeg', quality: 83, path: frame });
      frames.push(frame);
      await new Promise(resolveDelay => setTimeout(resolveDelay, 145));
    }
  };
  const task = sample();
  try {
    await operation();
  } finally {
    recording = false;
    await task;
  }
  await page.screenshot({ path: `${evidence}/screenshots/${filename}.png`, animations: 'disabled' });
  manifest[filename] = frames;
}

test('unlisted spare progresses from zero results to local shelf check, private offer and full receipt', async ({ page, browser }, testInfo) => {
  const manifest = {};
  const name = 'Line 3 unlisted spindle spare';
  if (capture) await page.setViewportSize({ width: 1280, height: 800 });
  const context = await browser.newContext(capture ? { viewport: { width: 1280, height: 800 } } : {});
  const supplier = await context.newPage();
  const stage = (tab, image, operation) => recordStage(tab, image, operation, testInfo, manifest);
  try {
    await login(supplier, /Factory stores/);
    await supplier.getByRole('link', { name: 'Confirmations', exact: true }).click();
    await login(page, /Factory desk/);
    await stage(page, '01-no-listing', async () => {
      await page.getByRole('link', { name: 'New emergency request' }).click();
      await page.getByRole('button', { name: 'Fill unlisted-part demo' }).click();
      await page.getByRole('button', { name: 'Create request and find matches' }).click();
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      await expect(page.getByText('No matching shared inventory', { exact: true })).toBeVisible();
    });
    const path = new URL(page.url()).pathname;
    const id = Number(path.split('/').pop());
    await stage(page, '02-invitation', async () => {
      await page.getByLabel('Local supplier').selectOption({ label: await page.getByRole('option', { name: /Vidarbha Toolworks/ }).textContent() });
      await page.getByRole('button', { name: 'Send shelf check' }).click();
      await expect(page.getByText(/Shelf check sent/)).toBeVisible();
      await expect(page.getByText(/Reply by .*left/)).toBeVisible();
    });
    await page.getByRole('button', { name: 'Progress', exact: true }).click();
    const alertEvent = page.locator('.timeline-alert').filter({ hasText: 'In-app shelf check created' });
    await expect(alertEvent).toBeVisible();
    await expect(alertEvent.locator('.timeline-node-alert svg')).toBeVisible();
    await page.getByRole('button', { name: 'Matching inventory', exact: true }).click();
    await page.getByRole('button', { name: 'Review supplier offers' }).click();
    const card = supplier.locator('.match-card').filter({ hasText: 'Orange Axis Components 6310-2RS-C3' });
    await supplier.bringToFront();
    await supplier.getByRole('link', { name: 'Overview', exact: true }).click();
    await expect(supplier.getByRole('link').filter({ hasText: 'Orange Axis Components 6310-2RS-C3' })).toContainText('Local shelf check');
    await supplier.getByRole('link', { name: 'Confirmations', exact: true }).click();
    await stage(supplier, '03-supplier-shelf', async () => {
      await expect(card.getByText(/Reply by .*left/)).toBeVisible();
      await card.getByRole('button', { name: 'Reply with stock' }).click();
      await card.getByLabel('Stock location').fill('Hingna west stores counter');
      await card.getByText(/I checked the manufacturer/).click();
      await expect(card.getByRole('button', { name: 'Send private offer' })).toBeEnabled();
    });
    await stage(page, '04-private-offer', async () => {
      await supplier.bringToFront();
      await card.getByRole('button', { name: 'Send private offer' }).click();
      await expect(card.getByText('Stock found', { exact: true })).toBeVisible();
      await page.bringToFront();
      await expect(page.getByText('Request-only offer', { exact: true })).toBeVisible({ timeout: 10000 });
    });
    await page.getByRole('button', { name: 'Matching inventory' }).click();
    await expect(page.getByText('No matching shared inventory', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Supplier offers/ }).click();
    await stage(page, '05-reservation', async () => {
      await page.getByRole('button', { name: 'Reserve 4 pieces' }).click();
      await expect(page.getByRole('heading', { name: 'Reservation and handoff' })).toBeVisible();
      await expect(page.getByText('Reserved', { exact: true })).toBeVisible();
    });
    await stage(supplier, '06-handoff', async () => {
      await supplier.getByRole('link', { name: 'Reservations', exact: true }).click();
      const held = supplier.locator('.match-card').filter({ hasText: `PR-${String(id).padStart(3, '0')}` });
      await held.getByRole('button', { name: 'Mark ready' }).click();
      await held.getByLabel('Collection or dispatch reference (optional)').fill('DEMO-DN-4');
      await held.getByRole('button', { name: 'Mark collected or dispatched' }).click();
      await expect(held.getByText('Handed off', { exact: true })).toBeVisible();
    });
    await stage(page, '07-receipt', async () => {
      await expect(page.getByRole('button', { name: 'Confirm receipt' })).toBeVisible({ timeout: 10000 });
      await page.getByRole('button', { name: 'Confirm receipt' }).click();
      await page.getByLabel(/Receipt evidence or note/).fill('Fictional delivery note checked; all four pieces received.');
      await page.getByRole('button', { name: 'Confirm all 4 pieces received' }).click();
      await expect(page.getByText('Factory confirmed part receipt.')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Record production restart' })).toBeVisible();
    });
    const beforeRestart = await page.request.get('/api/impact');
    expect((await beforeRestart.json()).requests.find(request => request.id === id).restart_at).toBeNull();
    await stage(page, '07b-restart', async () => {
      await page.getByRole('button', { name: 'Record production restart' }).click();
      await expect(page.getByText('Factory separately recorded production restart.')).toBeVisible();
    });
    await stage(page, '08-impact', async () => {
      await page.getByRole('link', { name: 'Impact', exact: true }).click();
      const measurement = page.getByRole('row').filter({ hasText: name });
      await expect(measurement).toContainText('< 1 min');
      await measurement.evaluate(row => row.scrollIntoView({ block: 'center' }));
    });
    const response = await page.request.get('/api/impact');
    expect(response.ok()).toBeTruthy();
    const outcome = (await response.json()).requests.find(request => request.id === id);
    expect(outcome.usableOfferMinutes).toBeGreaterThan(0);
    expect(outcome.receiptMinutes).toBeGreaterThan(outcome.usableOfferMinutes);
    expect(outcome.handoffToReceiptMinutes).toBeGreaterThan(0);
    expect(outcome.restart_at).toBeTruthy();
    if (capture) {
      await writeFile(`${evidence}/demo-measurements.json`, JSON.stringify(outcome, null, 2) + '\n');
      await writeFile('test-results/partrelay-walkthrough-frames.json', JSON.stringify(manifest));
    }
  } finally {
    await context.close();
  }
});

test('the isolated live demo expires pre-dispatch stock and the supplier can reconcile a reported handoff issue', async ({ page, request }) => {
  const { config } = await import('../server/src/config.js');
  const { connect, rows } = await import('../server/src/database.js');
  const pool = connect(config.TEST_DB_NAME);
  // The demo runner seeded dispatch PR-005. Backdate it alongside two newly created records and observe the shared job through the API.
  const password = 'RelayDemo!2027';
  const signIn = async email => {
    const login = await request.post('/api/auth/login', { data: { email, password } });
    expect(login.ok()).toBeTruthy();
    return { Cookie: login.headers()['set-cookie'].split(';')[0] };
  };
  const factory = await signIn('factory@partrelay.demo');
  const supplier = await signIn('stale@partrelay.demo');
  const identity = testRequest({ partNumber: 'SCHEDULE-6310-2RS', description: 'Cleanup scenario' });
  const post = async (path, data, headers, method = 'POST') => {
    const response = await request.fetch(path, { method, data, headers });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  try {
    const inventory = await post('/api/inventory', { ...identity, stockQuantity: 12, unit: 'pcs', condition: 'NEW', shared: true, location: 'Shelf A' }, supplier);
    const reserve = async key => {
      const record = await post('/api/requests', identity, factory);
      const offer = await post(`/api/requests/${record.id}/confirmations`, { inventoryId: inventory.id }, factory);
      await post(`/api/supplier/confirmations/${offer.id}`, offerDeclaration(), supplier, 'PATCH');
      const held = await post(`/api/requests/${record.id}/reservations`, {
        offerId: offer.id, quantity: 4, handoffMethod: 'PICKUP', idempotencyKey: key
      }, factory);
      return { requestId: record.id, id: held.id };
    };
    const pending = await reserve('expire-scheduled-hold');
    const ready = await reserve('expire-scheduled-ready');
    const disputed = await reserve('retain-scheduled-issue');
    await post(`/api/reservations/${ready.id}`, { action: 'READY' }, supplier, 'PATCH');
    const transition = action => post(`/api/reservations/${disputed.id}`, { action }, supplier, 'PATCH');
    await transition('READY');
    await transition('DISPATCHED');
    await login(page, /Factory stores/);
    await page.getByRole('link', { name: 'Reservations', exact: true }).click();
    const affected = page.locator('.match-card').filter({ hasText: `PR-${String(disputed.requestId).padStart(3, '0')}` });
    await affected.getByRole('button', { name: 'Report handoff issue' }).click();
    await affected.getByLabel('Handoff issue reason').fill('Shipment tracking stopped.');
    await affected.getByRole('button', { name: 'Submit handoff issue' }).click();
    await expect(affected.getByText('Handoff issue', { exact: true })).toBeVisible();
    await rows(pool, 'UPDATE reservations SET expires_at = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 SECOND) WHERE id IN (?, ?, ?, 5)',
      [pending.id, ready.id, disputed.id]);
    const state = async id => (await (await request.get(`/api/requests/${id}`, { headers: factory })).json()).reservations[0].state;
    await expect.poll(() => state(pending.requestId)).toBe('EXPIRED');
    await expect.poll(() => state(ready.requestId)).toBe('EXPIRED');
    expect(await state(disputed.requestId)).toBe('DISPUTED');
    expect(await state(5)).toBe('DISPATCHED');
    await affected.getByLabel('Pieces physically returned').fill('2');
    await affected.getByLabel('Reconciliation note').fill('Two pieces returned to usable stock.');
    await affected.getByRole('button', { name: 'Reconcile and reopen sourcing' }).click();
    await expect(affected.getByText('Reconciled', { exact: true })).toBeVisible();
    expect(await state(disputed.requestId)).toBe('RECONCILED');
  } finally {
    await pool.end();
  }
});

test('a failed handoff can lead to exactly one follow-up and a private receipt across linked attempts', async ({ page, browser }) => {
  const { config } = await import('../server/src/config.js');
  const { connect, rows } = await import('../server/src/database.js');
  const pool = connect(config.TEST_DB_NAME);
  const context = await browser.newContext();
  const supplier = await context.newPage();
  const name = 'Retry spindle spare';
  const stockPart = 'RETRY-6310-423';
  const submit = async (who, path, data, method = 'POST') => {
    const response = await who.request.fetch(path, { method, data });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  try {
    await login(page, /Factory desk/);
    await login(supplier, /Factory stores/);
    const original = (await submit(page, '/api/requests', testRequest({
      manufacturer: 'Trial Bearing Works', partNumber: stockPart, specs: {}, description: name
    }))).id;
    const oldPath = `/api/requests/${original}`;
    const invite = await submit(page, `${oldPath}/shelf-checks`, { supplierOrganizationId: 3 });
    await submit(supplier, `/api/supplier/shelf-checks/${invite.id}`, {
      ...offerDeclaration(), decision: 'FOUND', attested: true, stock: { source: 'NEW', location: 'Private recovery shelf' }
    }, 'PATCH');
    const listing = (await (await page.request.get(oldPath)).json()).offers[0];
    const hold = await submit(page, `${oldPath}/reservations`, {
      offerId: listing.id, quantity: 4, handoffMethod: 'PICKUP', idempotencyKey: 'chromium-retry-original'
    });
    for (const action of ['READY', 'DISPATCHED']) await submit(supplier, `/api/reservations/${hold.id}`, { action }, 'PATCH');
    await submit(page, `/api/reservations/${hold.id}`, { action: 'DISPUTED', reason: 'Carrier returned the shipment.' }, 'PATCH');
    await rows(pool, 'UPDATE spare_part_requests SET required_by = DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 MINUTE) WHERE id = ?', [original]);
    await submit(supplier, `/api/reservations/${hold.id}`, {
      action: 'RECONCILED', returnedQuantity: 4, reason: 'All four pieces returned to stores.'
    }, 'PATCH');
    await page.goto(`/requests/${original}`);
    await expect(page.getByText('Reconciled', { exact: true })).toBeVisible();
    const deadline = page.getByLabel('New required-by time');
    const originalDate = await deadline.inputValue();
    await deadline.fill('2000-01-01T12:00');
    expect(await deadline.evaluate(input => !input.validity.valid)).toBe(true);
    await deadline.fill(originalDate);
    const sent = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/follow-up'));
    const browserResponse = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/follow-up'));
    await page.getByRole('button', { name: 'Start follow-up', exact: true }).click();
    const replay = page.request.post(`${oldPath}/follow-up`, { data: (await sent).postDataJSON() });
    const responses = await Promise.all([browserResponse, replay]);
    expect(responses.map(response => response.status()).sort()).toEqual([200, 201]);
    const [first, second] = await Promise.all(responses.map(response => response.json()));
    expect(first.id).toBe(second.id);
    const next = first.id;
    await expect(page).toHaveURL(new RegExp(`/requests/${next}\\?tab=matches`));
    await page.getByLabel('Local supplier').selectOption('3');
    await page.getByRole('button', { name: 'Send shelf check', exact: true }).click();
    await page.getByRole('button', { name: 'Review supplier offers' }).click();
    await supplier.getByRole('link', { name: 'Confirmations', exact: true }).click();
    const pending = supplier.locator('.match-card').filter({ hasText: stockPart }).filter({
      has: supplier.getByText('Pending confirmation', { exact: true })
    });
    await pending.getByRole('button', { name: 'Reply with stock' }).click();
    await expect(pending.getByText(/Use your existing exact piece listing/)).toBeVisible();
    await pending.getByText(/I checked the manufacturer/).click();
    await pending.getByRole('button', { name: 'Send private offer' }).click();
    await page.bringToFront();
    await expect(page.getByText('Request-only offer', { exact: true })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Reserve 4 pieces' }).click();
    await expect(page.getByRole('link', { name: `Previous attempt PR-${original}` })).toBeVisible();
    await supplier.getByRole('link', { name: 'Reservations', exact: true }).click();
    const active = supplier.locator('.match-card').filter({ hasText: `PR-${String(next).padStart(3, '0')}` });
    await active.getByRole('button', { name: 'Mark ready', exact: true }).click();
    await active.getByRole('button', { name: 'Mark collected or dispatched' }).click();
    await page.bringToFront();
    await expect(page.getByRole('button', { name: 'Confirm receipt' })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Confirm receipt' }).click();
    await page.getByRole('button', { name: 'Confirm all 4 pieces received' }).click();
    await expect(page.getByText(/Original request to receipt.*This attempt to receipt/)).toBeVisible();
    await page.getByRole('link', { name: `Previous attempt PR-${original}` }).click();
    await expect(page.getByRole('link', { name: `Follow-up PR-${next}` })).toBeVisible();
    if (capture) {
      await page.getByRole('link', { name: `Follow-up PR-${next}` }).evaluate(link => link.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: `${evidence}/screenshots/support-handoff-recovery.png`, animations: 'disabled' });
    }
  } finally {
    await context.close();
    await pool.end();
  }
});
