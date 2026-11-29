#!/usr/bin/env node
// Reproducible product walkthrough. All Flagsmith responses and events are
// intercepted locally; the recording uses synthetic numbers and never contacts
// Flagsmith or creates real experiment traffic.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = 'http://127.0.0.1:4174';
const outDir = path.join(root, 'docs');
const outFile = path.join(outDir, 'demo.webm');
const screenshot = path.join(outDir, 'screenshot.png');
const videoDir = path.join(root, 'test-results', 'demo-video');
const FLAG_NAME = 'expense_capture_flow';
const SPEND_SHADOW_FLAG = 'spend_shadow';
const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'x-environment-key, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function caption(page, eyebrow, copy, duration = 1200) {
  await page.evaluate(({ eyebrow: label, copy: message }) => {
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
      'background:rgba(18,26,22,0.84)',
      'color:#fff',
      'text-align:center',
      'font-family:Georgia,serif',
    ].join(';');
    const box = document.createElement('div');
    box.style.maxWidth = '720px';
    const small = document.createElement('p');
    small.textContent = label;
    small.style.cssText = 'letter-spacing:.16em;text-transform:uppercase;color:#b9dfc6;font:700 .78rem system-ui,sans-serif;margin:0 0 .9rem';
    const heading = document.createElement('p');
    heading.textContent = message;
    heading.style.cssText = 'font-size:1.65rem;line-height:1.4;margin:0;font-weight:700';
    box.append(small, heading);
    layer.append(box);
    document.body.append(layer);
  }, { eyebrow, copy });
  await delay(duration);
  await page.evaluate(() => document.getElementById('demo-caption')?.remove());
}

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function build() {
  if (existsSync(path.join(root, 'dist', 'index.html'))) return;
  const env = { ...process.env, VITE_FLAGSMITH_ENVIRONMENT_KEY: 'demo-dummy-client-key' };
  delete env.VITE_FLAGSMITH_API_URL;
  delete env.VITE_FLAGSMITH_EVENTS_URL;
  const result = process.platform === 'win32'
    ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/c', 'npm.cmd', 'run', 'build'], { cwd: root, env, stdio: 'inherit' })
    : spawnSync('npm', ['run', 'build'], { cwd: root, env, stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`build exited with status ${result.status}`);
}

async function waitForServer() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      // Preview is still starting.
    }
    await delay(100);
  }
  throw new Error(`preview server did not start at ${base}`);
}

async function main() {
  build();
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
    const demoFixture = {
      fundsMinor: 125075,
      commitments: [{
        id: 'demo-rent',
        name: 'Rent',
        amountMinor: 60000,
        dueDate: daysFromNow(14),
        recurrence: 'none',
        paid: false,
      }],
      expenses: [],
      incomes: [],
      setupSkipped: false,
    };
    await context.addInitScript((data) => {
      window.localStorage.setItem('ahead.funds-minor.v1', String(data.fundsMinor));
      window.localStorage.setItem('ahead.commitments.v1', JSON.stringify(data.commitments));
      window.localStorage.setItem('ahead.expenses.v1', JSON.stringify(data.expenses));
      window.localStorage.setItem('ahead.incomes.v1', JSON.stringify(data.incomes));
    }, demoFixture);

    await context.route('**/api/v1/identities/**', async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }
      const identifier = new URL(route.request().url()).searchParams.get('identifier') ?? 'demo';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: corsHeaders,
        body: JSON.stringify({
          identifier,
          traits: [],
          flags: [
            {
              enabled: true,
              feature_state_value: 'guided',
              variant: 'guided',
              feature: { id: 1, name: FLAG_NAME },
              metadata: { experiment: { id: 99, name: 'Manual vs Guided Expense Capture', in_experiment: true } },
            },
            {
              enabled: true,
              feature_state_value: 'true',
              feature: { id: 2, name: SPEND_SHADOW_FLAG },
            },
          ],
        }),
      });
    });
    await context.route('**/v1/events', async (route) => {
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: '{}' });
    });
    await context.route('**/experiment-results.json', async (route) => {
      await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });

    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await page.goto(base, { waitUntil: 'domcontentloaded' });
    await caption(
      page,
      'Spend Shadow',
      'Before you spend, see which recorded bills your money still covers.',
      1500,
    );
    await page.locator('[data-testid="runway-ribbon"]').first().waitFor();
    await page.screenshot({ path: screenshot, fullPage: true });
    await caption(
      page,
      'A dated ribbon',
      'The same date axis appears on the overview, in capture and in Spend Shadow.',
      1300,
    );

    await page.locator('[data-testid="open-sheet"]').click();
    await page.locator('form[data-arm="guided"]').waitFor();
    await caption(
      page,
      'One flag, two forms',
      'Flagsmith chooses the experience when the form is shown, once per visitor.',
      1400,
    );
    await page.locator('[data-testid="amount-input"]').fill('20');
    await delay(700);
    await page.locator('[data-testid="amount-input"]').fill('50');
    await page.locator('[data-testid="coverage-sentence"]').waitFor();
    await caption(
      page,
      'Guided capture',
      'The coverage note and ribbon update as the amount is typed. Nothing is saved yet.',
      1400,
    );
    await page.locator('[data-testid="save-expense"]').click();
    await page.locator('[data-testid="save-toast"]').waitFor();
    await caption(
      page,
      'A real save',
      'Only a saved expense counts. A short undo window watches for regret.',
      1200,
    );
    await page.locator('[data-testid="toast-undo"]').click();
    await delay(500);

    await page.locator('[data-testid="nav-commitments"]').click();
    await page.locator('[data-testid="toggle-paid"]').click();
    await page.getByText('Mark unpaid').waitFor();
    await caption(
      page,
      'Plans change',
      'Marking a bill paid removes it from the runway without deleting it.',
      1200,
    );

    await page.locator('[data-testid="nav-shadow"]').click();
    await page.locator('[data-testid="shadow-amount"]').fill('200');
    await page.locator('[data-testid="shadow-scenario"]').getByText('With this purchase').first().waitFor();
    await caption(
      page,
      'Spend Shadow',
      'Try a purchase on paper. The two ribbons show exactly what changes.',
      1400,
    );
    await page.locator('[data-testid="shadow-save"]').click();
    await page.getByRole('dialog').waitFor();
    await caption(
      page,
      'Explicit by design',
      'A shadow stays hypothetical until you confirm it as a real expense.',
      1300,
    );
    await page.locator('[data-testid="confirm-action"]').click();
    await page.locator('[data-testid="save-toast"]').waitFor();

    await page.locator('[data-testid="nav-experiment"]').click();
    await page.locator('[data-testid="sandbox-section"]').waitFor();
    await caption(
      page,
      'Compare both treatments',
      'The sandbox uses throwaway numbers and never sends an event.',
      1300,
    );
    await page.locator('[data-testid="sandbox-guided"]').click();
    await page.locator('[data-testid="sandbox-section"] [data-testid="amount-input"]').fill('25');
    await delay(700);
    await page.locator('[data-testid="sandbox-control"]').click();
    await delay(700);
    await page.locator('[data-testid="results-unavailable"]').waitFor();
    await caption(
      page,
      'Results stay honest',
      'Flagsmith is authoritative. If no current snapshot is published, no figures are shown.',
      1600,
    );
    await caption(
      page,
      'Local by default',
      'Every planner record stays in the browser. Only anonymous event names can reach Flagsmith.',
      1600,
    );

    if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);
    const video = page.video();
    await context.close();
    if (video) await video.saveAs(outFile);
    process.stdout.write(`Saved ${path.relative(root, outFile)} and ${path.relative(root, screenshot)}\n`);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    server.kill('SIGTERM');
  }
}

main().catch((error) => {
  process.stderr.write(`record-demo crashed: ${error instanceof Error ? error.stack : error}\n`);
  process.exitCode = 1;
});
