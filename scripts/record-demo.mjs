import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = 'http://127.0.0.1:4174';
const outDir = path.join(root, 'docs');
const outFile = path.join(outDir, 'demo.webm');
const videoDir = path.join(root, 'test-results', 'demo-video');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForServer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(base);
      if (response.ok) return;
    } catch {
      // The preview server is still starting.
    }
    await delay(100);
  }
  throw new Error(`preview server did not start at ${base}`);
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  mkdirSync(videoDir, { recursive: true });
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', '4174', '--strictPort'], {
    cwd: root,
    stdio: 'ignore',
  });
  let browser;
  try {
    await waitForServer();
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } },
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => void dialog.accept());

    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-testid="assignment"]').waitFor({ timeout: 10000 });
    await delay(1200);

    // Rotate real Flagsmith identities until the running experiment assigns guided.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await page.locator('[data-testid="nav-lab"]').click();
      await page.getByRole('button', { name: 'Start as a new visitor' }).click();
      await page.locator('[data-testid="assignment"]').waitFor({ timeout: 10000 });
      const assignment = await page.locator('[data-testid="assignment"]').textContent();
      if (assignment?.includes('guided')) break;
      if (attempt === 11) throw new Error(`no guided assignment after ${attempt + 1} visitors`);
    }
    await delay(1000);

    await page.getByLabel('Available funds').fill('100');
    await page.locator('[data-testid="nav-commitments"]').click();
    await page.getByLabel('Name').fill('Rent');
    await page.locator('form.inline-form').getByLabel('Amount').fill('60');
    const due = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await page.getByLabel('Due date').fill(due);
    await page.locator('form.inline-form button[type="submit"]').click();
    await delay(1000);

    await page.locator('[data-testid="nav-overview"]').click();
    await page.locator('[data-testid="amount-input"]').fill('20');
    await delay(900);
    await page.locator('[data-testid="amount-input"]').fill('50');
    await delay(1200);

    await page.locator('[data-testid="save-expense"]').click();
    await page.locator('[data-testid="expense-row"]').first().waitFor();
    await delay(900);
    await page.locator('[data-testid="expense-row"]').first().locator('[data-testid="undo-expense"]').click();
    await delay(900);

    await page.locator('[data-testid="nav-lab"]').click();
    await page.locator('.hypothesis').waitFor();
    await delay(1400);

    if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
    const video = page.video();
    await context.close();
    if (video) await video.saveAs(outFile);
    process.stdout.write(`Saved demo video to ${path.relative(root, outFile)}\n`);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    server.kill('SIGTERM');
  }
}

main().catch((error) => {
  process.stderr.write(`record-demo crashed: ${error instanceof Error ? error.stack : error}\n`);
  process.exitCode = 1;
});
