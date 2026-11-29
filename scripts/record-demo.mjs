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

async function caption(page, title, body, duration = 1500) {
  await page.evaluate(({ title: heading, body: copy }) => {
    document.getElementById('demo-caption')?.remove();
    const layer = document.createElement('div');
    layer.id = 'demo-caption';
    layer.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:9999',
      'display:grid',
      'place-items:center',
      'padding:2rem',
      'background:rgba(12,24,16,0.78)',
      'color:#fff',
      'text-align:center',
      'font-family:Inter,system-ui,sans-serif',
    ].join(';');
    layer.innerHTML = `<div style="max-width:720px"><p style="letter-spacing:.14em;text-transform:uppercase;color:#b9dfc6;font-size:.8rem;font-weight:700;margin:0 0 .8rem">${heading}</p><p style="font-size:1.7rem;line-height:1.4;margin:0;font-weight:700">${copy}</p></div>`;
    document.body.appendChild(layer);
  }, { title, body });
  await delay(duration);
  await page.evaluate(() => document.getElementById('demo-caption')?.remove());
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
    await caption(
      page,
      'The problem',
      'Budgets show totals after you spend. Ahead dates the bills your money still covers before you spend.',
    );
    await delay(600);

    // Rotate real Flagsmith identities until Flagsmith assigns the guided form.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      await page.locator('[data-testid="nav-lab"]').click();
      await page.getByRole('button', { name: 'Start as a new visitor' }).click();
      await page.getByTestId('confirm-action').click();
      await page.waitForFunction(
        () => /Your experience: (Guided|Standard)/.test(
          document.querySelector('[data-testid="assignment"]')?.textContent ?? '',
        ),
        undefined,
        { timeout: 10000 },
      );
      const assignment = await page.locator('[data-testid="assignment"]').textContent();
      if (/guided/i.test(assignment ?? '')) break;
      if (attempt === 11) throw new Error(`no guided assignment after ${attempt + 1} visitors`);
    }
    await caption(
      page,
      'Flagsmith decides the form',
      'One flag, two experiences. Only the form that is actually shown records an exposure.',
    );
    await delay(600);

    await page.getByLabel('Available funds').fill('100');
    await page.locator('[data-testid="nav-commitments"]').click();
    await page.getByLabel('Name').fill('Rent');
    await page.locator('form.inline-form').getByLabel('Amount').fill('60');
    const due = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await page.getByLabel('Due date').fill(due);
    await page.locator('form.inline-form button[type="submit"]').click();
    await delay(1000);

    await page.locator('[data-testid="nav-overview"]').click();
    await caption(
      page,
      'Guided experience',
      'Amount first. The coverage date updates live while the expense is being entered.',
      1200,
    );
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
    await page.getByTestId('review-mode').waitFor();
    await caption(
      page,
      'Inspect either treatment',
      'Review mode switches the form locally without another exposure or event.',
      1200,
    );
    await page.getByTestId('review-standard').click();
    await page.getByTestId('review-open-form').click();
    await delay(800);
    await page.getByTestId('form-review-off').click();
    await page.locator('[data-testid="nav-lab"]').click();
    await page.locator('.hypothesis').waitFor();
    await caption(
      page,
      'Published result snapshot',
      '312 simulated visitors. Guided led 71.6% to 60.8%, but the 95% interval crosses zero and the four-day window is unmet. Inconclusive.',
      1800,
    );
    await delay(600);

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
