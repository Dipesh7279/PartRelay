import { test, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { mixedXlsx, testRequest } from '../server/tests/fixtures.js';

const captureDir = 'output/shortlisting/screenshots';
const capture = process.env.PARTRELAY_CAPTURE_LISTED_DEMO === '1';
const supportCapture = process.env.PARTRELAY_CAPTURE_DEMO === '1';

async function supportScreenshot(page, name, element) {
  if (!supportCapture) return;
  if (element) await element.evaluate(target => target.scrollIntoView({ block: 'center' }));
  await mkdir(captureDir, { recursive: true });
  await page.screenshot({ path: join(captureDir, name), animations: 'disabled' });
}

async function screenshot(page, name, element) {
  if (!capture) return;
  await mkdir(captureDir, { recursive: true });
  if (element) {
    await element.scrollIntoViewIfNeeded();
    await element.evaluate(target => target.scrollIntoView({ block: 'center' }));
  }
  await page.screenshot({ path: join(captureDir, name), animations: 'disabled' });
}

async function login(page, name) {
  await page.bringToFront();
  await page.goto('/');
  await page.getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { name: /overview/i })).toBeVisible();
}

async function session(browser, name) {
  const context = await browser.newContext(capture ? { viewport: { width: 1280, height: 800 } } : {});
  const page = await context.newPage();
  await login(page, name);
  return page;
}

async function openRequest(page, name) {
  await page.bringToFront();
  await page.getByRole('link', { name: 'New emergency request' }).click();
  await page.getByRole('button', { name: 'Fill demo bearing' }).click();
  await page.getByLabel('Request description').fill(name);
  await page.getByRole('button', { name: 'Create request and find matches' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Shelf check needed' })).toBeVisible();
}

function candidate(page, supplier) {
  return page.locator('.match-card').filter({ hasText: supplier });
}

function exactCandidate(page, supplier) {
  return candidate(page.locator('section').filter({ has: page.getByRole('heading', { name: 'Shelf check needed' }) }), supplier);
}

async function sendOffer(page, request, { late = false, counted } = {}) {
  await page.bringToFront();
  await page.getByRole('link', { name: 'Confirmations', exact: true }).click();
  const card = candidate(page, request);
  await card.getByRole('button', { name: 'Confirm stock' }).click();
  if (late) {
    const date = new Date(Date.now() + 5 * 3600000);
    await card.getByLabel('Ready for handoff from').fill(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  }
  if (counted !== undefined) {
    await card.getByLabel('Counted unreserved pieces (optional)').fill(String(counted));
    await card.getByLabel('Confirmed quantity').fill('4');
    await screenshot(page, '03-shelf-count.png', card.getByLabel('Counted unreserved pieces (optional)'));
  }
  await card.getByLabel('Optional unit price (₹)').fill('480');
  await card.getByRole('button', { name: 'Send confirmed offer' }).click();
  await expect(card.getByText('Confirmed', { exact: true })).toBeVisible();
}

test('demo bearing proceeds from discovery through receipt and a separate production restart', async ({ page, browser }) => {
  if (capture) await page.setViewportSize({ width: 1280, height: 800 });
  const name = 'Line 2 conveyor bearing';
  const supplier = await session(browser, /Supplier desk/);
  const alternate = await session(browser, /Factory stores/);
  await login(page, /Factory desk/);
  await openRequest(page, name);
  const lifecycle = page.getByRole('list', { name: 'Sourcing lifecycle' });
  const currentStep = lifecycle.locator('[aria-current="step"]');
  await expect(lifecycle.getByRole('listitem')).toHaveCount(5);
  await expect(currentStep).toContainText('Match & Confirm');
  await screenshot(page, '01-request.png');
  await expect(page.getByRole('heading', { name: 'Technical verification needed' })).toBeVisible();
  await supportScreenshot(page, 'support-technical-verification.png', page.getByRole('heading', { name: 'Technical verification needed' }));
  await expect(page.getByRole('heading', { name: 'Incompatible candidates' })).toBeVisible();
  await expect(candidate(page, 'Hingna Rotary Stores').getByRole('button')).toHaveCount(0);
  await screenshot(page, '02-incompatible.png', candidate(page, 'Hingna Rotary Stores'));
  const stale = exactCandidate(page, 'Vidarbha Toolworks');
  await expect(stale.getByText(/Stale record/)).toBeVisible();
  await expect(stale.getByText(/1 pcs recorded available/)).toBeVisible();
  await exactCandidate(page, 'Butibori Motion Supply').getByRole('button', { name: 'Request stock confirmation' }).click();
  await expect(exactCandidate(page, 'Butibori Motion Supply').getByText('Pending confirmation', { exact: true })).toBeVisible();
  await exactCandidate(page, 'Vidarbha Toolworks').getByRole('button', { name: 'Request stock confirmation' }).click();

  await page.getByRole('button', { name: /Supplier offers/ }).click();
  await expect(page.getByText(/Awaiting supplier reply by .*left/)).toHaveCount(2);
  await sendOffer(supplier, name, { late: true });
  await sendOffer(alternate, name, { counted: 4 });
  await page.bringToFront();
  const onTime = candidate(page, 'Vidarbha Toolworks');
  const late = candidate(page, 'Butibori Motion Supply');
  await expect(onTime.getByRole('button', { name: 'Reserve 4 pieces' })).toBeEnabled({ timeout: 10000 });
  await expect(late.getByRole('button', { name: 'Reserve 4 pieces' })).toBeDisabled();
  await expect(page.locator('.match-card').first()).toContainText('Vidarbha Toolworks');
  await screenshot(page, '04-ranked-offers.png', onTime);
  await onTime.getByRole('button', { name: 'Reserve 4 pieces' }).click();
  await expect(page.getByRole('heading', { name: 'Reservation and handoff' })).toBeVisible();
  await expect(currentStep).toContainText('Reserve & Handoff');
  await expect(page.getByText(/Hold expires .*left/)).toBeVisible();
  const id = new URL(page.url()).pathname.split('/').pop();
  const ref = `PR-${id.padStart(3, '0')}`;

  await alternate.getByRole('link', { name: 'Reservations', exact: true }).click();
  const reservation = candidate(alternate, ref);
  await expect(reservation.getByText(/Hold expires .*left/)).toBeVisible();
  await reservation.getByRole('button', { name: 'Mark ready' }).click();
  await reservation.getByRole('button', { name: 'Mark collected or dispatched' }).click();
  await expect(reservation.getByText('Handed off', { exact: true })).toBeVisible();
  await page.bringToFront();
  await expect(reservation.getByText(/Hold expires/)).toHaveCount(0);
  await screenshot(alternate, '05-handoff.png', reservation);
  await expect(page.getByRole('button', { name: 'Confirm receipt' })).toBeVisible({ timeout: 10000 });
  await expect(currentStep).toContainText('Receipt');
  await page.getByRole('button', { name: 'Confirm receipt' }).click();
  await page.getByRole('button', { name: 'Confirm all 4 pieces received' }).click();
  await expect(page.getByText('Factory confirmed part receipt.')).toBeVisible();
  await expect(currentStep).toContainText('Restart');
  await expect(page.getByText('Factory separately recorded production restart.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Record production restart' }).click();
  await expect(page.getByText('Factory separately recorded production restart.')).toBeVisible();
  await expect(currentStep).toHaveCount(0);
  await expect(lifecycle.locator('[data-status="Completed"]')).toHaveCount(5);
  await screenshot(page, '06-receipt.png', page.getByText('Factory separately recorded production restart.'));
  await page.getByRole('link', { name: 'Impact', exact: true }).click();
  const metric = page.getByRole('row').filter({ hasText: name });
  await expect(metric).toContainText('< 1 min');
  await page.getByText('Hypothetical cost comparison and assumptions', { exact: true }).click();
  const assumptions = page.locator('details').getByRole('row').filter({ hasText: name });
  await expect(assumptions).toContainText('24 hr');
  await expect(assumptions).toContainText('₹18,000');
  await screenshot(page, '07-impact.png', metric);
  if (capture) {
    const response = await page.request.get('/api/impact');
    expect(response.ok()).toBe(true);
    const data = await response.json();
    const run = data.requests.find(request => request.id === Number(id));
    await writeFile(join(captureDir, '..', 'demo-measurements.json'), JSON.stringify(run, null, 2) + '\n');
  }
});

test('supplier imports an XLSX preview through the frontend and imports only valid rows', async ({ page }) => {
  await login(page, /Supplier desk/);
  await page.getByRole('link', { name: 'Inventory', exact: true }).click();
  await page.getByRole('button', { name: 'Spreadsheet import' }).click();
  const fileInput = page.getByLabel('Inventory file');
  await fileInput.setInputFiles({
    name: 'jury-inventory.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await mixedXlsx('BROWSER')
  });
  await page.getByRole('button', { name: 'Preview import' }).click();
  await expect(page.getByText('1 valid · 4 rejected')).toBeVisible();
  await expect(page.getByText(/formulas, rich cells/)).toBeVisible();
  await supportScreenshot(page, 'support-spreadsheet-import.png', page.getByText('1 valid · 4 rejected'));
  await page.getByRole('button', { name: 'Import valid rows' }).click();
  await expect(page.getByText('1 record imported as unverified. 4 rows rejected.')).toBeVisible();
  await expect(fileInput).toHaveValue('');
  await page.getByRole('button', { name: 'Stock register' }).click();
  await page.getByRole('searchbox', { name: 'Search inventory' }).fill('BROWSER-OK');
  await expect(page.getByRole('row').filter({ hasText: 'BROWSER-OK' })).toContainText('Unverified');
});

test('pilot CSV exports formula-like request descriptions as literal text', async ({ page }) => {
  await login(page, /Factory desk/);
  const formula = '=HYPERLINK("https://example.invalid","part")';
  const created = await page.request.post('/api/requests', {
    data: testRequest({ description: formula, manufacturer: 'CSV Safety Works', partNumber: 'CSV-SAFE-1' })
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  await page.getByRole('link', { name: 'Impact', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: formula })).toBeVisible();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export pilot report (CSV)' }).click();
  const download = await downloadPromise;
  const csv = await readFile(await download.path(), 'utf8');
  expect(csv).toContain(`"'=HYPERLINK(""https://example.invalid"",""part"")"`);
  expect(csv).toContain('Original Request ID');
  expect(csv).toContain('Restarted at (UTC)');
  expect(csv).toContain('Fictional simulation');
});

test('a failed live refresh visibly marks data stale, disables sourcing actions, and recovers on retry', async ({ page }) => {
  await login(page, /Factory desk/);
  await openRequest(page, 'Stale data recovery bearing');
  const button = exactCandidate(page, 'Butibori Motion Supply').getByRole('button', { name: 'Request stock confirmation' });
  await expect(button).toBeEnabled();
  const requestPath = new URL(page.url()).pathname;
  const pattern = `**/api${requestPath}`;
  await page.route(pattern, route => route.abort());
  await expect(page.getByText('Connection interrupted · showing last known data')).toBeVisible({ timeout: 10000 });
  await expect(button).toBeDisabled();
  // Exercise manual retry while the fault is still present, then restore the network.
  // This avoids racing the automatic recovery that can remove the retry button.
  const retryRequest = page.waitForRequest(request => request.url().endsWith(`/api${requestPath}`));
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await retryRequest;
  await page.unroute(pattern);
  await expect(page.getByText('Connection interrupted · showing last known data')).toHaveCount(0, { timeout: 25000 });
  await expect(button).toBeEnabled();
  await button.focus();
  await expect(button).toBeFocused();
});

test('factory proceeds with an alternative when a supplier denies availability', async ({ page, browser }) => {
  const name = 'Alternate sourcing bearing';
  const supplier = await session(browser, /Supplier desk/);
  const alternate = await session(browser, /Factory stores/);
  await login(page, /Factory desk/);
  await openRequest(page, name);
  await exactCandidate(page, 'Vidarbha Toolworks').getByRole('button', { name: 'Request stock confirmation' }).click();
  await alternate.getByRole('link', { name: 'Confirmations', exact: true }).click();
  const rejected = candidate(alternate, name);
  await rejected.getByRole('button', { name: 'Deny availability' }).click();
  await rejected.getByLabel('Reason (optional)').fill('Stock assigned to another maintenance job.');
  await rejected.getByRole('button', { name: 'Send unavailable reply' }).click();
  await expect(rejected.getByText('Unavailable', { exact: true })).toBeVisible();
  await page.bringToFront();

  await exactCandidate(page, 'Butibori Motion Supply').getByRole('button', { name: 'Request stock confirmation' }).click();
  await sendOffer(supplier, name);
  await page.bringToFront();
  await page.getByRole('button', { name: /Supplier offers/ }).click();
  await page.getByRole('button', { name: 'Refresh request' }).click();
  await expect(candidate(page, 'Vidarbha Toolworks').getByText('Unavailable', { exact: true })).toBeVisible();
  await candidate(page, 'Butibori Motion Supply').getByRole('button', { name: 'Reserve 4 pieces' }).click();
  await expect(page.getByRole('heading', { name: 'Reservation and handoff' })).toBeVisible();
  await expect(page.getByText('Reserved', { exact: true })).toBeVisible();
});

test('factory dashboard and request lifecycle fit at 390 px and retain working navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, /Factory desk/);
  await expect(page.getByRole('heading', { name: 'Active emergency requests' })).toBeVisible();
  const layout = await page.evaluate(() => ({
    width: document.documentElement.scrollWidth,
    overflow: [...document.querySelectorAll('main *')].filter(item => item.getBoundingClientRect().right > window.innerWidth
      && (!item.closest('.table-scroll') || item.classList.contains('sr-only')))
      .slice(0, 8).map(item => `${item.tagName}.${item.getAttribute('class')}`)
  }));
  expect(layout.width, `Overflowing elements: ${layout.overflow.join(', ')}`).toBeLessThanOrEqual(390);
  await page.getByRole('link', { name: 'Emergency requests', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Emergency requests', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'New emergency request' }).click();
  const deadline = page.getByLabel(/Handoff required by/);
  const originalDate = await deadline.inputValue();
  await deadline.fill('2000-01-01T12:00');
  expect(await deadline.evaluate(input => !input.validity.valid)).toBe(true);
  await deadline.fill(originalDate);
  await page.getByRole('button', { name: 'Fill unlisted-part demo' }).click();
  await page.getByRole('button', { name: 'Create request and find matches' }).click();
  const lifecycle = page.getByRole('list', { name: 'Sourcing lifecycle' });
  await expect(lifecycle.getByRole('listitem')).toHaveText([
    /Specify.*Completed/, /Match & Confirm.*Current/, /Reserve & Handoff.*Upcoming/, /Receipt.*Upcoming/, /Restart.*Upcoming/
  ]);
  await expect(page.getByText('No matching shared inventory', { exact: true })).toBeVisible();
  await supportScreenshot(page, 'support-mobile.png');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('a supplier can correct a zero recorded shelf count and confirm the full quantity', async ({ page, browser }) => {
  const name = 'Zero ledger conveyor spare';
  const identity = testRequest({ description: name, manufacturer: 'Ledger Test Components', partNumber: 'ZERO-BEARING-42', specs: {} });
  const supplier = await session(browser, /Supplier desk/);
  await login(page, /Factory desk/);
  const listing = await supplier.request.post('/api/inventory', { data: {
    ...identity, unit: 'pcs', stockQuantity: 0, condition: 'NEW', location: 'Butibori stores', shared: true
  } });
  await expect(listing).toBeOK();
  const created = await page.request.post('/api/requests', { data: identity });
  await expect(created).toBeOK();
  const { id } = await created.json();
  const { id: inventoryId } = await listing.json();
  const requested = await page.request.post(`/api/requests/${id}/confirmations`, { data: { inventoryId } });
  await expect(requested).toBeOK();
  await supplier.getByRole('link', { name: 'Confirmations', exact: true }).click();
  const card = candidate(supplier, name);
  await expect(card.getByText(/\d[hm] left/)).toBeVisible();
  await card.getByRole('button', { name: 'Confirm stock' }).click();
  const quantity = card.getByLabel('Confirmed quantity');
  const count = card.getByLabel(/Counted unreserved pieces/);
  await expect(quantity).toHaveValue('1');
  expect(await quantity.getAttribute('max')).toBeNull();
  await expect(card.getByText(/The ledger shows zero available/)).toBeVisible();
  expect(await count.evaluate(input => input.validity.valueMissing)).toBe(true);
  await count.fill('4');
  await expect(quantity).toHaveAttribute('max', '4');
  await quantity.fill('4');
  await card.getByRole('button', { name: 'Send confirmed offer' }).click();
  await expect(card.getByText('Confirmed', { exact: true })).toBeVisible();
  await page.bringToFront();
  await page.goto(`/requests/${id}?tab=offers`);
  await expect(page.getByRole('button', { name: 'Reserve 4 pieces' })).toBeEnabled();
});

test('the supplier keeps a draft shelf count through live refresh in the two-profile fallback', async ({ page, browser }) => {
  const name = 'Fallback practice bearing';
  const supplier = await session(browser, /Factory stores/);
  await supplier.getByRole('link', { name: 'Confirmations', exact: true }).click();
  await login(page, /Factory desk/);
  await openRequest(page, name);
  await exactCandidate(page, 'Vidarbha Toolworks').getByRole('button', { name: 'Request stock confirmation' }).click();
  await page.getByRole('button', { name: /Supplier offers/ }).click();
  await supplier.bringToFront();
  const card = candidate(supplier, name);
  await expect(card.getByRole('button', { name: 'Confirm stock' })).toBeVisible({ timeout: 10000 });
  await card.getByRole('button', { name: 'Confirm stock' }).click();
  const count = card.getByLabel(/Counted unreserved pieces/);
  await count.fill('4');
  await card.getByLabel('Confirmed quantity').fill('4');
  await card.getByLabel('Pickup or delivery note (optional)').fill('Pickup at the Hingna stores counter.');
  await supplier.waitForResponse(reply => reply.url().endsWith('/api/supplier/confirmations') && reply.ok(), { timeout: 10000 });
  await expect(count).toHaveValue('4');
  await expect(card.getByLabel('Pickup or delivery note (optional)')).toHaveValue('Pickup at the Hingna stores counter.');
  await card.getByRole('button', { name: 'Send confirmed offer' }).click();
  await page.bringToFront();
  await expect(page.getByRole('button', { name: 'Reserve 4 pieces' })).toBeEnabled({ timeout: 10000 });
  await page.getByRole('button', { name: 'Reserve 4 pieces' }).click();
  await expect(page.getByRole('heading', { name: 'Reservation and handoff' })).toBeVisible();
});
