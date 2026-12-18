import { startDemoServer } from '../server/demo.js';

export default function startTestServer(playwright) {
  return startDemoServer(playwright.projects[0].use.baseURL, { cleanupIntervalMs: 350 });
}
