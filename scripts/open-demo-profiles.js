import { chromium } from '@playwright/test';

const address = 'http://127.0.0.1:4317';
const headless = process.argv.includes('--headless');
const browser = await chromium.launch({ headless });

async function openRole(role, heading, destination) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(address);
  await page.getByRole('button', { name: role }).click();
  await page.getByRole('heading', { name: heading }).waitFor();
  if (destination) await page.getByRole('link', { name: destination, exact: true }).click();
  return page;
}

try {
  const factory = await openRole(/Factory desk/, 'Sourcing overview');
  const supplier = await openRole(/Factory stores/, 'Supplier overview', 'Confirmations');
  await supplier.getByRole('heading', { name: 'Stock confirmations' }).waitFor();
  await factory.bringToFront();
  console.info('Factory and supplier are signed in to separate browser profiles.');
  if (!headless) await new Promise(resolve => {
    browser.once('disconnected', resolve);
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, resolve);
  });
} finally {
  await browser.close();
}
