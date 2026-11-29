#!/usr/bin/env node
// End-to-end checks for the local-first planner and its one Flagsmith test.
// Every Flagsmith response here is intercepted in the browser: this script
// never contacts Flagsmith, signs in, or changes remote configuration.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = 'http://127.0.0.1:4173';
const dummyKey = 'verify-dummy-environment-key';
const FLAG_NAME = 'expense_capture_flow';
const SPEND_SHADOW_FLAG = 'spend_shadow';
const GOAL_EVENT = 'first_expense_saved';
const GUARDRAIL_EVENT = 'expense_quick_undo';
const EXPERIMENT_ID = 99;
const results = [];
const sessions = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function check(label, fn) {
  try {
    await fn();
    results.push({ label, ok: true });
    process.stdout.write(`PASS  ${label}\n`);
  } catch (error) {
    results.push({ label, ok: false, message: error instanceof Error ? error.message : String(error) });
    process.stdout.write(`FAIL  ${label}\n      ${error instanceof Error ? error.message : error}\n`);
  }
}

async function waitFor(predicate, message, timeout = 7000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return;
    await delay(50);
  }
  throw new Error(message);
}

function build() {
  const env = { ...process.env, VITE_FLAGSMITH_ENVIRONMENT_KEY: dummyKey };
  delete env.VITE_FLAGSMITH_API_URL;
  delete env.VITE_FLAGSMITH_EVENTS_URL;
  const result = process.platform === 'win32'
    ? spawnSync(process.env.ComSpec ?? 'cmd.exe', ['/c', 'npm.cmd', 'run', 'build'], { cwd: root, env, stdio: 'inherit' })
    : spawnSync('npm', ['run', 'build'], { cwd: root, env, stdio: 'inherit' });
  assert(result.status === 0, `build exited with status ${result.status}`);
}

async function startPreview() {
  const vite = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const child = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], {
    cwd: root,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += String(chunk); });
  await waitFor(async () => {
    try {
      return (await fetch(base)).ok;
    } catch {
      return false;
    }
  }, `preview server did not start: ${stderr}`, 15000);
  return child;
}

const corsHeaders = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'x-environment-key, content-type',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

function flagsBody(identifier, arm, shadow) {
  return {
    identifier,
    traits: [],
    flags: [
      {
        enabled: true,
        feature_state_value: arm,
        variant: arm,
        feature: { id: 1, name: FLAG_NAME },
        metadata: {
          experiment: { id: EXPERIMENT_ID, name: 'Manual vs Guided Expense Capture', in_experiment: true },
        },
      },
      {
        enabled: shadow,
        feature_state_value: String(shadow),
        feature: { id: 2, name: SPEND_SHADOW_FLAG },
      },
    ],
  };
}

function daysFromNow(days) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function fixture() {
  return {
    fundsMinor: 10_000,
    commitments: [{
      id: 'fixture-rent',
      name: 'Rent',
      amountMinor: 6_000,
      dueDate: daysFromNow(10),
      recurrence: 'none',
      paid: false,
    }],
    expenses: [],
    incomes: [],
    setupSkipped: false,
  };
}

async function openApp(browser, options = {}) {
  const {
    arm = 'control',
    shadow = true,
    data = fixture(),
    flagsDelay = 0,
    failFlags = false,
    resultsBody,
    viewport = { width: 1280, height: 900 },
  } = options;
  const context = await browser.newContext({ viewport });
  const state = { flagIdentifiers: [], eventBatches: [], errors: [] };
  sessions.push({ context, state });

  await context.addInitScript((value) => {
    const seed = (key, item) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, item);
    };
    seed('ahead.funds-minor.v1', String(value.fundsMinor));
    seed('ahead.commitments.v1', JSON.stringify(value.commitments));
    seed('ahead.expenses.v1', JSON.stringify(value.expenses));
    seed('ahead.incomes.v1', JSON.stringify(value.incomes));
    seed('ahead.setup-skipped.v1', value.setupSkipped ? '1' : '0');
  }, data);

  await context.route('**/api/v1/identities/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    const identifier = new URL(route.request().url()).searchParams.get('identifier');
    state.flagIdentifiers.push(identifier);
    if (failFlags) {
      await route.abort('failed');
      return;
    }
    if (flagsDelay) await delay(flagsDelay);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: corsHeaders,
      body: JSON.stringify(flagsBody(identifier, arm, shadow)),
    });
  });

  await context.route('**/v1/events', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    const payload = JSON.parse(route.request().postData() || '{}');
    state.eventBatches.push(Array.isArray(payload.events) ? payload.events : []);
    await route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: '{}' });
  });

  await context.route('**/experiment-results.json', async (route) => {
    if (resultsBody === undefined) {
      await route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(resultsBody) });
  });

  const page = await context.newPage();
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  return { context, page, state };
}

function events(state) {
  return state.eventBatches.flat();
}

function productEvents(state, name) {
  return events(state).filter((event) => event.event === name);
}

function experimentExposures(state) {
  return events(state).filter((event) => event.event === '$flag_exposure' && event.feature_name === FLAG_NAME);
}

async function storedIdentity(page) {
  return page.evaluate(() => window.localStorage.getItem('ahead.identity.v1'));
}

async function waitConnected(page) {
  await page.locator('[data-testid="connection-status"]').getByText('Experiment active').waitFor({ timeout: 8000 });
}

async function openSheet(page) {
  await waitConnected(page);
  await page.locator('[data-testid="open-sheet"]').click();
  await page.locator('[data-testid="expense-sheet"]').waitFor();
}

function walk(dir) {
  const entries = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) entries.push(...walk(full));
    else if (/\.tsx?$/.test(name)) entries.push(full);
  }
  return entries;
}

async function main() {
  await check('01 production build succeeds with a dummy client key', build);

  let server;
  let browser;
  try {
    server = await startPreview();
    browser = await chromium.launch({ headless: true });

    await check('02 first-run setup captures integer paise and a dated bill', async () => {
      const { page } = await openApp(browser, { data: { fundsMinor: 0, commitments: [], expenses: [], incomes: [], setupSkipped: false } });
      await page.locator('[data-testid="setup-step"]').waitFor();
      await page.locator('[data-testid="setup-funds"]').fill('1,250.75');
      await page.locator('[data-testid="setup-bill-name"]').fill('Rent');
      await page.locator('[data-testid="setup-bill-amount"]').fill('600');
      await page.locator('[data-testid="setup-complete"]').click();
      await page.locator('[data-testid="funds-total"]').waitFor();
      assert((await page.locator('[data-testid="funds-total"]').textContent())?.includes('1,250.75'), 'funds were not shown from setup');
      assert((await page.locator('[data-testid="runway-ribbon"]').count()) === 1, 'setup did not render the shared ribbon');
      const stored = await page.evaluate(() => ({
        funds: JSON.parse(window.localStorage.getItem('ahead.funds-minor.v1') ?? 'null'),
        commitments: JSON.parse(window.localStorage.getItem('ahead.commitments.v1') ?? '[]'),
      }));
      assert(stored.funds === 125075, `funds stored as ${stored.funds} paise`);
      assert(stored.commitments[0].amountMinor === 60000, 'bill amount was not stored as integer paise');
      assert(!('amount' in stored.commitments[0]), 'legacy rupee amount was stored');
    });

    await check('03 skipping setup is remembered without inventing a plan', async () => {
      const { page } = await openApp(browser, { data: { fundsMinor: 0, commitments: [], expenses: [], incomes: [], setupSkipped: false } });
      await page.locator('[data-testid="setup-skip"]').click();
      await page.getByText('Set up your plan').waitFor();
      assert((await page.locator('[data-testid="funds-total"]').textContent())?.includes('0.00'), 'skipped setup invented funds');
      assert((await page.locator('[data-testid="commitment-row"]').count()) === 0, 'skipped setup invented a bill');
      await page.reload();
      await page.getByText('Set up your plan').waitFor();
      assert((await page.locator('[data-testid="setup-step"]').count()) === 0, 'skipped setup reappeared after reload');
    });

    const guided = await openApp(browser, { arm: 'guided' });
    const control = await openApp(browser, { arm: 'control' });

    await check('04 exposure happens when the sheet displays, not on page load', async () => {
      for (const entry of [guided, control]) {
        await waitFor(() => entry.state.flagIdentifiers.length > 0, 'flag request never happened');
        assert(experimentExposures(entry.state).length === 0, 'page load created an exposure before the sheet');
        await openSheet(entry.page);
        await entry.page.locator('form[data-arm]').waitFor();
        await entry.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
        await waitFor(() => experimentExposures(entry.state).length === 1, 'sheet display did not create exactly one exposure');
      }
    });

    await check('05 one persistent identity is shared by flags, exposure and events', async () => {
      for (const entry of [guided, control]) {
        const stored = await storedIdentity(entry.page);
        assert(/^ahead_[0-9a-f-]{36}$/.test(stored ?? ''), `bad identity: ${stored}`);
        assert(entry.state.flagIdentifiers[0] === stored, 'flag request used a different identity');
        const exposure = experimentExposures(entry.state)[0];
        assert(exposure.identifier === stored, 'exposure used a different identity');
        assert(exposure.metadata?.experiment_id === EXPERIMENT_ID, 'exposure omitted the experiment id');
      }
    });

    await check('06 the twoFlagSmith arms render genuinely different form bundles', async () => {
      assert((await guided.page.locator('form[data-arm="guided"]').count()) === 1, 'guided arm was not rendered');
      assert((await guided.page.locator('[data-testid="category-chip"]').count()) === 4, 'guided category chips are missing');
      assert((await guided.page.locator('[data-testid="coverage-sentence"]').count()) === 1, 'guided coverage note is missing');
      assert((await control.page.locator('form[data-arm="control"]').count()) === 1, 'control arm was not rendered');
      assert((await control.page.locator('[data-testid="category-chip"]').count()) === 0, 'control incorrectly showed guided chips');
      assert((await control.page.locator('[data-testid="coverage-sentence"]').count()) === 0, 'control incorrectly showed the guided note');
      assert((await control.page.locator('form[data-arm="control"] [data-testid="runway-ribbon"]').count()) === 0, 'control incorrectly showed the guided ribbon');
      assert((await control.page.getByRole('combobox', { name: 'Category' }).count()) === 1, 'control category select is missing');
    });

    await check('07 guided coverage note follows the amount and date', async () => {
      await guided.page.locator('[data-testid="amount-input"]').fill('50');
      await waitFor(
        async () => (await guided.page.locator('[data-testid="coverage-sentence"]').textContent())?.includes('stops covering'),
        'guided coverage note did not respond to the amount',
      );
      assert((await guided.page.locator('form[data-arm="guided"] [data-testid="runway-ribbon"]').count()) === 1, 'guided ribbon did not follow the amount');
      const due = daysFromNow(10);
      await guided.page.locator('[data-testid="expense-date"]').fill(due);
      const sentence = await guided.page.locator('[data-testid="coverage-sentence"]').textContent();
      assert(sentence?.includes('10') || sentence?.includes('Nov') || sentence?.includes('Dec'), `dated note was not date-sensitive: ${sentence}`);
    });

    await check('08 first save records one goal; edits and repeat saves do not', async () => {
      for (const entry of [guided, control]) {
        await entry.page.locator('[data-testid="amount-input"]').fill('12.50');
        await entry.page.locator('[data-testid="save-expense"]').click();
        await waitFor(() => productEvents(entry.state, GOAL_EVENT).length === 1, 'first save did not record a goal');
        await entry.page.locator('[data-testid="save-toast"]').waitFor();
        await entry.page.locator('[data-testid="dismiss-toast"]').click();
        await openSheet(entry.page);
        await entry.page.locator('[data-testid="amount-input"]').fill('7.25');
        await entry.page.locator('[data-testid="save-expense"]').click();
        await delay(300);
        assert(productEvents(entry.state, GOAL_EVENT).length === 1, 'a later save created a second goal event');
        assert(experimentExposures(entry.state).length === 1, 'reopening the sheet created another exposure');
      }
    });

    await check('09 quick undo records the guardrail once; a stale undo cannot', async () => {
      for (const entry of [guided, control]) {
        await entry.page.locator('[data-testid="toast-undo"]').click();
        await waitFor(() => productEvents(entry.state, GUARDRAIL_EVENT).length === 1, 'quick undo did not record a guardrail');
        await entry.page.evaluate(() => {
          const key = 'ahead.expenses.v1';
          const rows = JSON.parse(window.localStorage.getItem(key) ?? '[]');
          if (rows[0]) rows[0].savedAt = Date.now() - 10 * 60 * 1000;
          window.localStorage.setItem(key, JSON.stringify(rows));
        });
        await entry.page.reload();
        await delay(200);
        assert((await entry.page.locator('[data-testid="toast-undo"]').count()) === 0, 'stale expense still offered a quick undo');
      }
    });

    await check('10 events carry names only and no private financial fields', async () => {
      const forbidden = ['amount', 'amountMinor', 'category', 'note', 'date', 'expense_id', 'id', 'saved_at', 'identifier_value'];
      const all = [...events(guided.state), ...events(control.state)];
      assert(all.length > 0, 'no events were captured');
      for (const event of all) {
        assert(forbidden.every((key) => !(key in event)), `event leaked ${forbidden.filter((key) => key in event).join(', ')}`);
        assert(event.traits === null || Object.keys(event.traits).length === 0, 'event carried traits');
        if (event.event !== '$flag_exposure') assert(event.value === null, `event carried a value: ${event.event}`);
        const metadata = Object.keys(event.metadata ?? {});
        assert(metadata.every((key) => key === 'sdk_version' || (event.event === '$flag_exposure' && key === 'experiment_id')), `unexpected event metadata: ${event.event}`);
      }
      assert(!all.some((event) => event.event === 'expense_entry_cancelled'), 'a cancelled event was sent');
      for (const entry of [guided, control]) {
        const stored = await storedIdentity(entry.page);
        const text = await entry.page.locator('body').innerText();
        assert(!text.includes(stored ?? 'missing-identity'), 'raw identity was rendered in the UI');
        assert(!/ahead_[0-9a-f-]{36}/i.test(text), 'an anonymous identity was rendered in the UI');
      }
    });

    await check('11 flag failure latches control with no exposure or conversion', async () => {
      const { page, state } = await openApp(browser, { arm: 'guided', failFlags: true });
      await page.locator('[data-testid="connection-status"]').getByText('Standard form').waitFor({ timeout: 7000 });
      await page.locator('[data-testid="open-sheet"]').click();
      await page.locator('form[data-arm="control"]').waitFor();
      await page.locator('[data-testid="amount-input"]').fill('10');
      await page.locator('[data-testid="save-expense"]').click();
      await delay(300);
      assert(experimentExposures(state).length === 0, 'failed flags still created an exposure');
      assert(productEvents(state, GOAL_EVENT).length === 0, 'fallback arm still sent a goal event');
      assert(productEvents(state, GUARDRAIL_EVENT).length === 0, 'fallback arm still sent a guardrail event');
    });

    await check('12 a stored arm follows a later rollout without a second exposure', async () => {
      const identity = 'ahead_00000000-0000-4000-8000-000000000001';
      const rolloutData = fixture();
      const context = await browser.newContext();
      const state = { flagIdentifiers: [], eventBatches: [], errors: [] };
      sessions.push({ context, state });
      await context.addInitScript((data) => {
        window.localStorage.setItem('ahead.identity.v1', data.identity);
        window.localStorage.setItem(`ahead.exposed.${data.identity}`, 'control');
        window.localStorage.setItem('ahead.funds-minor.v1', '10000');
        window.localStorage.setItem('ahead.commitments.v1', JSON.stringify(data.commitments));
      }, { identity, commitments: rolloutData.commitments });
      await context.route('**/api/v1/identities/**', async (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders });
        const identifier = new URL(route.request().url()).searchParams.get('identifier');
        state.flagIdentifiers.push(identifier);
        return route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: JSON.stringify(flagsBody(identifier, 'guided', true)) });
      });
      await context.route('**/v1/events', async (route) => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders });
        const payload = JSON.parse(route.request().postData() || '{}');
        state.eventBatches.push(Array.isArray(payload.events) ? payload.events : []);
        return route.fulfill({ status: 200, contentType: 'application/json', headers: corsHeaders, body: '{}' });
      });
      const page = await context.newPage();
      page.on('pageerror', (error) => state.errors.push(error.message));
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await waitConnected(page);
      await page.locator('[data-testid="open-sheet"]').click();
      await page.locator('form[data-arm="guided"]').waitFor();
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await delay(200);
      assert(experimentExposures(state).length === 0, 'a rollout flip created another exposure');
      assert(productEvents(state, GOAL_EVENT).length === 0, 'a rollout flip created a conversion');
    });

    await check('13 spend_shadow missing hides the feature even on direct navigation', async () => {
      const { page, state } = await openApp(browser, { arm: 'control', shadow: false });
      await page.locator('[data-testid="nav-overview"]').waitFor();
      await waitConnected(page);
      assert((await page.locator('[data-testid="nav-shadow"]').count()) === 0, 'feature was visible without the release flag');
      await page.evaluate(() => window.localStorage.setItem('ahead.view', 'shadow'));
      assert((await page.locator('[data-testid="shadow-title"]').count()) === 0, 'hidden feature rendered direct content');
      assert(experimentExposures(state).length === 0, 'hidden feature created an exposure');
    });

    await check('14 Spend Shadow compares without saving until explicit confirmation', async () => {
      const shadow = await openApp(browser, { arm: 'control', shadow: true });
      await waitConnected(shadow.page);
      await shadow.page.locator('[data-testid="nav-shadow"]').click();
      await shadow.page.locator('[data-testid="shadow-title"]').waitFor();
      assert((await shadow.page.locator('[data-testid="shadow-empty"]').count()) === 1, 'shadow did not start empty');
      await shadow.page.locator('[data-testid="shadow-amount"]').fill('50');
      await shadow.page.locator('[data-testid="shadow-save"]').waitFor();
      const storedBefore = await shadow.page.evaluate(() => window.localStorage.getItem('ahead.expenses.v1'));
      assert(!JSON.parse(storedBefore ?? '[]').some((row) => row.amountMinor === 5000), 'shadow saved before confirmation');
      await shadow.page.locator('[data-testid="shadow-save"]').click();
      await shadow.page.getByRole('dialog').waitFor();
      assert(!(await shadow.page.getByRole('dialog').innerText()).includes('undefined'), 'confirmation copy was incomplete');
      await shadow.page.locator('[data-testid="cancel-action"]').click();
      assert(!JSON.parse(await shadow.page.evaluate(() => window.localStorage.getItem('ahead.expenses.v1')) ?? '[]').some((row) => row.amountMinor === 5000), 'cancel still saved the shadow');
      await shadow.page.locator('[data-testid="shadow-save"]').click();
      await shadow.page.locator('[data-testid="confirm-action"]').click();
      await shadow.page.locator('[data-testid="save-toast"]').waitFor();
      const storedAfter = JSON.parse(await shadow.page.evaluate(() => window.localStorage.getItem('ahead.expenses.v1')) ?? '[]');
      assert(storedAfter.some((row) => row.amountMinor === 5000), 'confirmed shadow was not saved');
    });

    await check('15 expense, bill and income CRUD updates the plan without a new goal', async () => {
      const { page, state } = await openApp(browser, { arm: 'guided' });
      await waitConnected(page);
      await page.locator('[data-testid="nav-expenses"]').click();
      await page.locator('[data-testid="open-sheet-expenses"]').click();
      await page.locator('[data-testid="amount-input"]').fill('18');
      await page.locator('[data-testid="save-expense"]').click();
      await page.locator('[data-testid="dismiss-toast"]').click();
      await page.locator('[data-testid="nav-expenses"]').click();
      await page.locator('[data-testid="expense-row"]').first().locator('[data-testid="edit-expense"]').click();
      await page.locator('[data-testid="amount-input"]').fill('19');
      await page.locator('[data-testid="save-expense"]').click();
      await page.getByText('₹19.00').first().waitFor();
      await page.locator('[data-testid="expense-filter"]').selectOption('Food');
      assert((await page.locator('[data-testid="expense-row"]').count()) === 1, 'category filter did not work');
      await page.locator('[data-testid="expense-row"]').first().locator('[data-testid="delete-expense"]').click();
      await page.locator('[data-testid="confirm-action"]').click();
      assert((await page.locator('[data-testid="expense-row"]').count()) === 0, 'expense delete did not work');

      await page.locator('[data-testid="nav-commitments"]').click();
      await page.locator('[data-testid="toggle-paid"]').click();
      assert((await page.locator('[data-testid="toggle-paid"]').textContent())?.includes('Mark unpaid'), 'paid bill did not toggle');
      await page.locator('[data-testid="edit-commitment"]').click();
      await page.locator('[data-testid="bill-amount"]').fill('700');
      await page.locator('[data-testid="bill-submit"]').click();
      await page.getByText('₹700.00').first().waitFor();
      await page.locator('[data-testid="delete-commitment"]').click();
      await page.locator('[data-testid="confirm-action"]').click();
      assert((await page.locator('[data-testid="commitment-row"]').count()) === 0, 'bill delete did not work');

      await page.locator('[data-testid="income-name"]').fill('Salary');
      await page.locator('[data-testid="income-amount"]').fill('1,000');
      await page.locator('[data-testid="income-submit"]').click();
      await page.locator('[data-testid="income-row"]').waitFor();
      await page.locator('[data-testid="edit-income"]').click();
      await page.locator('[data-testid="income-amount"]').fill('1,100');
      await page.locator('[data-testid="income-submit"]').click();
      await page.getByText('₹1,100.00').first().waitFor();
      await page.locator('[data-testid="delete-income"]').click();
      await page.locator('[data-testid="confirm-action"]').click();
      assert((await page.locator('[data-testid="income-row"]').count()) === 0, 'income delete did not work');
      assert(productEvents(state, GOAL_EVENT).length === 1, 'CRUD actions created extra goal events');
    });

    await check('16 experiment sandbox is isolated from the saved plan and measurement', async () => {
      const { page, state } = await openApp(browser, { arm: 'guided' });
      const beforeExposure = experimentExposures(state).length;
      await page.locator('[data-testid="nav-experiment"]').click();
      await page.locator('[data-testid="sandbox-section"]').waitFor();
      await page.locator('[data-testid="sandbox-guided"]').click();
      await page.locator('[data-testid="sandbox-section"] [data-testid="amount-input"]').fill('25');
      await page.locator('[data-testid="sandbox-section"] [data-testid="save-expense"]').click();
      await page.locator('[data-testid="sandbox-note"]').waitFor();
      const stored = JSON.parse(await page.evaluate(() => window.localStorage.getItem('ahead.expenses.v1')) ?? '[]');
      assert(stored.length === 0, 'sandbox wrote into the saved plan');
      assert(experimentExposures(state).length === beforeExposure, 'sandbox created an exposure');
      assert(productEvents(state, GOAL_EVENT).length === 0, 'sandbox created a conversion');
      const copy = await page.locator('[data-testid="version-copy"]').textContent();
      assert(copy?.includes('amount-first'), `unexpected version copy: ${copy}`);
      const body = await page.locator('body').innerText();
      assert(!/ahead_[0-9a-f-]{36}/i.test(body), 'experiment page exposed a raw identity');
    });

    await check('17 results are hidden when absent or stale, and shown only from a fresh snapshot', async () => {
      const missing = await openApp(browser, { arm: 'control' });
      await missing.page.locator('[data-testid="nav-experiment"]').click();
      await missing.page.locator('[data-testid="results-unavailable"]').waitFor();

      const snapshot = {
        status: 'running',
        asOf: new Date().toISOString(),
        arms: {
          control: { visitors: 120, saves: 61, rate: 50.8 },
          guided: { visitors: 118, saves: 84, rate: 71.2 },
        },
        winProbability: 96,
        interval: [2, 28],
        lift: 20.4,
        sampleRatioMismatch: false,
      };
      const ready = await openApp(browser, { arm: 'control', resultsBody: snapshot });
      await ready.page.locator('[data-testid="nav-experiment"]').click();
      await ready.page.locator('[data-testid="results-panel"]').waitFor();
      assert((await ready.page.locator('[data-testid="results-control-visitors"]').textContent())?.includes('120'), 'control count was not shown');
      assert((await ready.page.locator('[data-testid="results-guided-saves"]').textContent())?.includes('84'), 'guided count was not shown');
      assert((await ready.page.locator('[data-testid="results-win"]').textContent())?.includes('96%'), 'win probability was not shown');
      assert(!(await ready.page.locator('body').innerText()).match(/\bwinner\b/i), 'results page claimed a winner');
      assert(!existsSync(path.join(root, 'public', 'experiment-results.json')), 'a fabricated results file was committed to the workspace');

      const stale = await openApp(browser, { arm: 'control', resultsBody: { ...snapshot, asOf: '2020-01-01T00:00:00.000Z' } });
      await stale.page.locator('[data-testid="nav-experiment"]').click();
      await stale.page.locator('[data-testid="results-unavailable"]').waitFor();
    });

    await check('18 dialog focus, escape and 360px layout remain usable', async () => {
      const { page } = await openApp(browser, { arm: 'control', viewport: { width: 360, height: 800 } });
      await page.locator('[data-testid="skip-link"]').focus();
      assert(await page.locator('[data-testid="skip-link"]').evaluate((node) => node === document.activeElement), 'skip link did not receive focus');
      await openSheet(page);
      const focus = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
      assert(focus === 'sheet-close', `dialog did not move focus to its close button: ${focus}`);
      await page.keyboard.press('Escape');
      assert((await page.locator('[data-testid="expense-sheet"]').count()) === 0, 'escape did not close the dialog');
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert(overflow <= 1, `360px layout overflowed by ${overflow}px`);
      assert((await page.locator('[data-testid="nav-experiment"]').isVisible()), 'navigation was not reachable on mobile');
    });

    await check('19 source keeps one exposure surface and no internal/developer text', async () => {
      const files = walk(path.join(root, 'src')).filter((file) => !/\.test\.tsx?$/.test(file));
      const contents = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
      const all = Array.from(contents.values()).join('\n');
      const rel = (file) => path.relative(root, file).replace(/\\/g, '/');
      const usersOf = (needle) => files.filter((file) => contents.get(file).includes(needle)).map(rel);

      const exposureUsers = usersOf('useExperiment(');
      assert(exposureUsers.length === 1 && exposureUsers[0].endsWith('ExpenseCapture.tsx'), `useExperiment locations: ${exposureUsers}`);
      const flagReaders = usersOf('useFlags(').sort();
      assert(
        flagReaders.length === 3 &&
          flagReaders.some((file) => file.endsWith('App.tsx')) &&
          flagReaders.some((file) => file.endsWith('ExpenseCapture.tsx')) &&
          flagReaders.some((file) => file.endsWith('ExperimentPage.tsx')),
        `useFlags locations: ${flagReaders}`,
      );
      assert(!all.includes('defaultFlags'), 'source contains a flag fallback');
      assert(!all.includes('$flag_exposure'), 'source manually emits the reserved exposure event');
      assert(!all.includes('nav-lab') && !all.includes('review-mode') && !all.includes('assignment'), 'stale lab UI remains in source');
      assert(!/56917|1734|6rukFXuGSdMdUcuD3ArL4k/.test(all), 'old Flagsmith identifiers returned to client code');
      assert(!/71\.6%|60\.8%|312/.test(all), 'hard-coded result figures returned to client code');
      assert(/RESULT_[A-Z_]+/.test(all) === false, 'result constants returned to config');
      assert(all.includes('prefers-reduced-motion') || readFileSync(path.join(root, 'src', 'styles.css'), 'utf8').includes('prefers-reduced-motion'), 'reduced-motion styles are missing');
      const money = readFileSync(path.join(root, 'src', 'lib', 'money.ts'), 'utf8');
      assert(money.includes('MAX_MINOR') && money.includes('parseSpend') && money.includes('parseBalance'), 'integer-paise money engine is incomplete');
    });

    await check('20 no page produced a JavaScript error', async () => {
      const failures = sessions.filter(({ state }) => state.errors.length > 0);
      assert(failures.length === 0, failures.map(({ state }) => state.errors.join('; ')).join(' | '));
    });
  } finally {
    for (const { context } of sessions) await context.close().catch(() => undefined);
    if (browser) await browser.close().catch(() => undefined);
    if (server) server.kill('SIGTERM');
  }

  const failed = results.filter((result) => !result.ok);
  process.stdout.write(`\n${results.length - failed.length}/${results.length} assertions passed\n`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => {
  process.stderr.write(`verify crashed: ${error instanceof Error ? error.stack : error}\n`);
  process.exitCode = 1;
});
