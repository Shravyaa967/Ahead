import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = 'http://127.0.0.1:4173';
const dummyKey = 'verify-dummy-environment-key';
const FLAG_NAME = 'expense_capture_flow';
const GOAL_EVENT = 'first_expense_saved';
const GUARDRAIL_EVENT = 'expense_quick_undo';
const EXPERIMENT_ID = 99;
const results = [];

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

async function waitFor(predicate, message, timeout = 6000) {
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
  child.stderr.on('data', (chunk) => {
    stderr += String(chunk);
  });
  await waitFor(async () => {
    try {
      const response = await fetch(base);
      return response.ok;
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

function flagsBody(identifier, arm) {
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
          experiment: { id: EXPERIMENT_ID, name: 'Amount-first expense capture', in_experiment: true },
        },
      },
    ],
  };
}

async function openArm(browser, arm, fixture) {
  const context = await browser.newContext();
  const state = { flagIdentifiers: [], eventBatches: [], errors: [] };

  await context.addInitScript((data) => {
    window.localStorage.setItem('ahead.funds.v1', String(data.funds));
    window.localStorage.setItem('ahead.commitments.v1', JSON.stringify(data.commitments));
    window.localStorage.setItem('ahead.expenses.v1', JSON.stringify(data.expenses));
  }, fixture);

  await context.route('**/api/v1/identities/**', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    const identifier = new URL(route.request().url()).searchParams.get('identifier');
    state.flagIdentifiers.push(identifier);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: corsHeaders,
      body: JSON.stringify(flagsBody(identifier, arm)),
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

  const page = await context.newPage();
  page.on('pageerror', (error) => state.errors.push(error.message));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('[data-testid="assignment"]').waitFor({ timeout: 8000 });
  return { context, page, state };
}

function events(state) {
  return state.eventBatches.flat();
}

function productEvents(state, name) {
  return events(state).filter((event) => event.event === name);
}

function forbiddenKeys(event) {
  const forbidden = ['amount', 'category', 'note', 'date', 'expense_id', 'id', 'saved_at', 'identifier_value'];
  return Object.keys(event).filter((key) => forbidden.includes(key));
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
  await check('01 build succeeds with a dummy client key', async () => build());

  let server;
  let browser;
  const contexts = [];
  try {
    server = await startPreview();
    browser = await chromium.launch({ headless: true });

    const dueISO = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const expectedDate = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${dueISO}T00:00:00Z`));
    const fixture = {
      funds: 100,
      commitments: [{ id: 'fixture-rent', name: 'Rent', amount: 60, dueDate: dueISO }],
      expenses: [
        {
          id: 'fixture-old',
          amount: 1,
          category: 'Food',
          date: new Date().toISOString().slice(0, 10),
          note: '',
          savedAt: Date.now() - 10 * 60 * 1000,
        },
      ],
    };

    const guided = await openArm(browser, 'guided', fixture);
    contexts.push(guided.context);
    const control = await openArm(browser, 'control', fixture);
    contexts.push(control.context);

    // Save once up front so the buffered exposure and the goal event are
    // delivered together. Assertion 06 still checks that a second save is not
    // counted again.
    for (const entry of [guided, control]) {
      await entry.page.locator('[data-testid="amount-input"]').fill('12.50');
      await entry.page.locator('[data-testid="save-expense"]').click();
      await waitFor(() => productEvents(entry.state, GOAL_EVENT).length === 1, 'initial goal event was not sent');
    }

    await check('02 identity is ahead_<uuid> and shared by flags and events', async () => {
      for (const { page, state } of [guided, control]) {
        const stored = await page.evaluate(() => window.localStorage.getItem('ahead.identity.v1'));
        assert(/^ahead_[0-9a-f-]{36}$/.test(stored ?? ''), `bad identity: ${stored}`);
        assert(state.flagIdentifiers[0] === stored, 'flag request used a different identity');
        const identifiers = new Set(events(state).map((event) => event.identifier));
        assert(identifiers.size > 0 && identifiers.has(stored), 'events did not use the flag identity');
        assert((state.errors || []).length === 0, `page errors: ${state.errors.join('; ')}`);
      }
    });

    await check('03 one $flag_exposure per visitor with the correct arm', async () => {
      for (const [arm, entry] of [['guided', guided], ['control', control]]) {
        const stored = await entry.page.evaluate(() => window.localStorage.getItem('ahead.identity.v1'));
        await waitFor(
          () => events(entry.state).filter((event) => event.event === '$flag_exposure' && event.feature_name === FLAG_NAME).length === 1,
          `expected one exposure for ${arm}, saw ${events(entry.state).length} events`,
        );
        const exposure = events(entry.state).find(
          (event) => event.event === '$flag_exposure' && event.feature_name === FLAG_NAME,
        );
        assert(exposure.value === arm, `exposure value was ${exposure.value}, expected ${arm}`);
        assert(exposure.identifier === stored, 'exposure used a different identity');
        assert(exposure.metadata?.experiment_id === EXPERIMENT_ID, 'exposure missing experiment id');
      }
    });

    await check('04 exposure stays single across view navigation', async () => {
      for (const [arm, entry] of [['guided', guided], ['control', control]]) {
        await entry.page.locator('[data-testid="nav-lab"]').click();
        await entry.page.locator('[data-testid="nav-expenses"]').click();
        await entry.page.locator('[data-testid="nav-overview"]').click();
        await entry.page.locator('form[data-arm]').waitFor({ timeout: 4000 });
        await delay(250);
        const count = events(entry.state).filter(
          (event) => event.event === '$flag_exposure' && event.feature_name === FLAG_NAME,
        ).length;
        assert(count === 1, `${arm} had ${count} exposures after navigation`);
      }
    });

    await check('05 control form renders without the guided preview', async () => {
      await control.page.locator('form[data-arm="control"]').waitFor({ timeout: 4000 });
      assert((await control.page.locator('[data-testid="runway-preview"]').count()) === 0, 'control showed a guided preview');
      assert((await control.page.locator('.guided-intro').count()) === 0, 'control showed the guided intro');
      assert(
        (await control.page.locator('[data-testid="funds-total"]').textContent())?.startsWith('₹'),
        'currency is not Indian rupees',
      );
    });

    await check('06 guided form updates a live dated runway as amount is typed', async () => {
      await guided.page.locator('form[data-arm="guided"]').waitFor({ timeout: 4000 });
      await guided.page.locator('[data-testid="runway-preview"]').waitFor({ timeout: 4000 });
      const initial = await guided.page.locator('[data-testid="runway-date"]').textContent();
      assert(initial?.includes('no dated runway yet'), `unexpected initial runway: ${initial}`);
      await guided.page.locator('[data-testid="amount-input"]').fill('50');
      await guided.page.waitForFunction(
        (expected) => document.querySelector('[data-testid="runway-date"]')?.textContent === expected,
        expectedDate,
        { timeout: 4000 },
      );
    });

    await check('07 first_expense_saved fires once per identity', async () => {
      for (const entry of [guided, control]) {
        assert(productEvents(entry.state, GOAL_EVENT).length === 1, 'goal event was not sent exactly once');
        await entry.page.locator('[data-testid="amount-input"]').fill('7.25');
        await entry.page.locator('[data-testid="save-expense"]').click();
        await delay(250);
        assert(productEvents(entry.state, GOAL_EVENT).length === 1, 'goal event fired more than once');
      }
    });

    await check('08 quick undo fires guardrail; undo after 5 minutes does not', async () => {
      for (const entry of [guided, control]) {
        const before = productEvents(entry.state, GUARDRAIL_EVENT).length;
        await entry.page.locator('[data-testid="expense-row"]').first().locator('[data-testid="undo-expense"]').click();
        await waitFor(
          () => productEvents(entry.state, GUARDRAIL_EVENT).length === before + 1,
          'quick undo guardrail was not sent',
        );
        await entry.page.locator('[data-expense-id="fixture-old"] [data-testid="undo-expense"]').click();
        await delay(350);
        assert(productEvents(entry.state, GUARDRAIL_EVENT).length === before + 1, 'slow undo incorrectly sent a guardrail');
      }
    });

    await check('09 event payloads contain names only, never financial data', async () => {
      const all = [...events(guided.state), ...events(control.state)];
      assert(all.length > 0, 'no events were captured');
      for (const event of all) {
        assert(forbiddenKeys(event).length === 0, `forbidden event keys: ${forbiddenKeys(event).join(', ')}`);
        if (event.event === '$flag_exposure') {
          assert(event.value === 'guided' || event.value === 'control', `exposure value was ${event.value}`);
        } else {
          assert(event.value === null, `event carried a value: ${event.event}`);
        }
        assert(event.traits === null || Object.keys(event.traits).length === 0, `event carried traits: ${event.event}`);
        const metadataKeys = Object.keys(event.metadata ?? {});
        const allowedMetadata = metadataKeys.every(
          (key) => key === 'sdk_version' || (event.event === '$flag_exposure' && key === 'experiment_id'),
        );
        assert(allowedMetadata, `event carried unexpected metadata: ${event.event}`);
      }
      assert(!all.some((event) => event.event === 'expense_entry_cancelled'), 'cancelled event was sent');
    });

    await check('10 flag failure latches control without any exposure', async () => {
      const context = await browser.newContext();
      contexts.push(context);
      const state = { eventBatches: [] };
      await context.route('**/api/v1/identities/**', async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        await route.abort('failed');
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
      const page = await context.newPage();
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.locator('form[data-arm="control"]').waitFor({ timeout: 6000 });
      const assignment = await page.locator('[data-testid="assignment"]').textContent();
      assert(assignment?.includes('Flagsmith unavailable'), `unexpected fallback assignment: ${assignment}`);
      await page.locator('[data-testid="amount-input"]').fill('10');
      await page.locator('[data-testid="save-expense"]').click();
      await delay(250);
      assert(events(state).filter((event) => event.event === '$flag_exposure').length === 0, 'failed flags still exposed');
      assert(productEvents(state, GOAL_EVENT).length === 0, 'fallback still sent a conversion event');
      assert(productEvents(state, GUARDRAIL_EVENT).length === 0, 'fallback still sent a guardrail event');
    });

    await check('11 source wiring keeps exposure in the form and events in Flagsmith', async () => {
      const files = walk(path.join(root, 'src')).filter((file) => !/\.test\.tsx?$/.test(file));
      const contents = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
      const all = Array.from(contents.values()).join('\n');
      const rel = (file) => path.relative(root, file).replace(/\\/g, '/');
      const usersOf = (needle) => files.filter((file) => contents.get(file).includes(needle)).map(rel);

      assert(!all.includes('defaultFlags'), 'source contains a default-flag fallback');
      assert(!all.includes('$flag_exposure'), 'source manually emits the reserved exposure event');
      assert(!all.includes('expense_entry_cancelled'), 'source contains a cancelled event');

      const exposureUsers = usersOf('useExperiment(');
      assert(exposureUsers.length === 1 && exposureUsers[0].endsWith('ExpenseCapture.tsx'), `useExperiment locations: ${exposureUsers}`);
      const flagReaders = usersOf('useFlags(');
      assert(
        flagReaders.length === 2 &&
          flagReaders.some((file) => file.endsWith('ExpenseCapture.tsx')) &&
          flagReaders.some((file) => file.endsWith('ExperimentLab.tsx')),
        `useFlags locations: ${flagReaders}`,
      );

      const config = contents.get(path.join(root, 'src', 'config.ts')) ?? '';
      assert(config.includes(`export const FLAG_NAME = '${FLAG_NAME}'`), 'wrong flag name in config');
      assert(config.includes("export const CONTROL_VALUE = 'control'"), 'wrong control value');
      assert(config.includes("export const GUIDED_VALUE = 'guided'"), 'wrong guided value');
      assert(config.includes("export const GOAL_EVENT = 'first_expense_saved'"), 'wrong goal event');
      assert(config.includes("export const GUARDRAIL_EVENT = 'expense_quick_undo'"), 'wrong guardrail event');
      assert(!/RESULT_[A-Z_]+/.test(config), 'config still contains result constants');
      assert(!all.includes('71.6%') && !all.includes('60.8%'), 'source contains hard-coded result rates');
      assert(!all.includes('Published result snapshot'), 'source still shows the old result snapshot');
    });

    await check('12 review switch is available in production and never sends events', async () => {
      const review = await openArm(browser, 'guided', fixture);
      contexts.push(review.context);
      const exposureCount = () =>
        events(review.state).filter(
          (event) => event.event === '$flag_exposure' && event.feature_name === FLAG_NAME,
        ).length;
      // Flush the buffered exposure without creating a conversion first.
      await review.page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await waitFor(() => exposureCount() === 1, 'initial exposure was not sent');

      await review.page.locator('[data-testid="nav-lab"]').click();
      await review.page.getByTestId('review-mode').waitFor({ timeout: 4000 });
      assert(
        (await review.page.getByRole('button', { name: 'Simulate save' }).count()) === 0,
        'fake simulate button is present',
      );
      await review.page.getByTestId('review-standard').click();
      await review.page.getByTestId('review-guided').click();
      assert(exposureCount() === 1, `review switch created ${exposureCount()} exposures`);

      await review.page.getByTestId('review-open-form').click();
      await waitFor(
        () => review.page.locator('[data-testid="review-banner"]').isVisible(),
        'review banner did not render',
      );
      await review.page.locator('[data-testid="amount-input"]').fill('18');
      await review.page.locator('[data-testid="save-expense"]').click();
      await review.page.locator('[data-testid="expense-row"]').first().waitFor({ timeout: 4000 });
      await delay(300);
      assert(exposureCount() === 1, 'review save created another exposure');
      assert(productEvents(review.state, GOAL_EVENT).length === 0, 'review save sent a conversion event');

      await review.page.getByTestId('form-review-off').click();
      await review.page.locator('form[data-arm="guided"]').waitFor({ timeout: 4000 });
      await review.page.locator('[data-testid="amount-input"]').fill('19');
      await review.page.locator('[data-testid="save-expense"]').click();
      await waitFor(
        () => productEvents(review.state, GOAL_EVENT).length === 1,
        'live save after review did not send an event',
      );
      assert(exposureCount() === 1, 'returning to Flagsmith created another exposure');

      const app = readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
      const eventsSource = readFileSync(path.join(root, 'src', 'lib', 'events.ts'), 'utf8');
      assert(app.includes("'pagehide'") && app.includes("'visibilitychange'"), 'missing lifecycle flush listeners');
      assert(app.includes('flushEventsSafely'), 'lifecycle listeners do not use the guarded flush helper');
      assert(eventsSource.includes('client.flushEvents()') && eventsSource.includes('pending.catch'), 'flush failures are not guarded');
    });

    await check('13 shared money parser stores integer paise and shows inline errors', async () => {
      const captureSource = readFileSync(path.join(root, 'src', 'components', 'ExpenseCapture.tsx'), 'utf8');
      const appSource = readFileSync(path.join(root, 'src', 'App.tsx'), 'utf8');
      const moneySource = readFileSync(path.join(root, 'src', 'lib', 'money.ts'), 'utf8');
      assert(captureSource.includes('parseSpend('), 'expense form does not use the shared parser');
      assert(appSource.includes('parseBalance(') && appSource.includes('parseSpend('), 'planner does not use the shared parser');
      assert(moneySource.includes('MAX_MINOR') && moneySource.includes('MONEY_FORMAT'), 'missing strict money rules');

      for (const [arm, entry] of [['guided', guided], ['control', control]]) {
        const amount = entry.page.locator('[data-testid="amount-input"]');
        const error = entry.page.getByText('Enter an amount up to two decimals, for example 125.50.');
        const save = entry.page.locator('[data-testid="save-expense"]');

        await amount.fill('0x10');
        assert(await error.isVisible(), `${arm} did not show an inline money error`);
        assert(await save.isDisabled(), `${arm} allowed an invalid amount`);

        await amount.fill('1,250.75');
        assert((await error.count()) === 0, `${arm} kept an error for a valid grouped amount`);
        assert(!(await save.isDisabled()), `${arm} rejected a valid grouped amount`);

        const rows = await entry.page.evaluate(() => {
          const raw = window.localStorage.getItem('ahead.expenses.v1');
          return raw ? JSON.parse(raw) : [];
        });
        assert(rows.length > 0, `${arm} had no stored expenses`);
        assert(
          rows.every((row) => Number.isSafeInteger(row.amountMinor) && row.amountMinor > 0),
          `${arm} did not store integer paise`,
        );
        assert(rows.every((row) => !('amount' in row)), `${arm} stored a legacy rupee amount`);
      }
    });

    await check('14 the Lab hides raw identifiers and calls the run a pipeline test', async () => {
      await control.page.locator('[data-testid="nav-lab"]').click();
      await control.page.getByText('Pipeline test, not a result').waitFor({ timeout: 4000 });
      const text = await control.page.locator('body').innerText();
      const stored = await control.page.evaluate(() => window.localStorage.getItem('ahead.identity.v1'));
      assert(Boolean(stored), 'identity was not available for the privacy assertion');
      assert(!text.includes(stored), `raw identity was rendered: ${stored}`);
      assert(!/ahead_[0-9a-f-]{36}/i.test(text), 'a raw ahead_<uuid> value was rendered');
      assert(text.includes('simulated visitors, not a result'), 'pipeline-test disclosure was not shown');
      assert(!text.includes('71.6%') && !text.includes('60.8%'), 'hard-coded result rates were rendered');
      assert(!text.includes('312'), 'hard-coded enrolled count was rendered');
      assert(text.includes('95% credible interval'), 'decision rule omitted the credible interval');
    });

    await check('15 review mode before flags never exposes', async () => {
      const context = await browser.newContext();
      contexts.push(context);
      const state = { eventBatches: [], errors: [] };
      const exposureCount = () =>
        events(state).filter((event) => event.event === '$flag_exposure' && event.feature_name === FLAG_NAME).length;

      await context.route('**/api/v1/identities/**', async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        await delay(900);
        const identifier = new URL(route.request().url()).searchParams.get('identifier');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: corsHeaders,
          body: JSON.stringify(flagsBody(identifier, 'guided')),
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

      const page = await context.newPage();
      page.on('pageerror', (error) => state.errors.push(error.message));
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.getByTestId('form-loading').waitFor({ timeout: 2000 });
      await page.locator('[data-testid="nav-lab"]').click();
      await page.getByTestId('review-mode').waitFor({ timeout: 2000 });
      await page.getByTestId('review-guided').click();
      await page.getByTestId('review-open-form').click();
      await page.getByTestId('review-banner').waitFor({ timeout: 2000 });
      await delay(1200);
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await delay(150);
      assert(exposureCount() === 0, `early review created ${exposureCount()} exposures`);
      assert(productEvents(state, GOAL_EVENT).length === 0, 'early review sent a goal event');

      await page.getByTestId('form-review-off').click();
      await page.locator('form[data-arm="guided"]').waitFor({ timeout: 4000 });
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await waitFor(() => exposureCount() === 1, 'following Flagsmith after review did not expose once');
      assert(state.errors.length === 0, `page errors: ${state.errors.join('; ')}`);
    });

    await check('16 stored control follows a guided rollout without new exposure', async () => {
      const context = await browser.newContext();
      contexts.push(context);
      const identity = 'ahead_00000000-0000-4000-8000-000000000001';
      await context.addInitScript((id) => {
        window.localStorage.setItem('ahead.identity.v1', id);
        window.localStorage.setItem(`ahead.exposed.${id}`, 'control');
      }, identity);
      const state = { eventBatches: [], errors: [] };
      const exposureCount = () =>
        events(state).filter((event) => event.event === '$flag_exposure' && event.feature_name === FLAG_NAME).length;

      await context.route('**/api/v1/identities/**', async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        const identifier = new URL(route.request().url()).searchParams.get('identifier');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: corsHeaders,
          body: JSON.stringify(flagsBody(identifier, 'guided')),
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

      const page = await context.newPage();
      page.on('pageerror', (error) => state.errors.push(error.message));
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.locator('form[data-arm="guided"]').waitFor({ timeout: 6000 });
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
      await delay(150);
      assert(exposureCount() === 0, `rollout created ${exposureCount()} exposures`);
      assert(productEvents(state, GOAL_EVENT).length === 0, 'rollout sent a goal event');
      assert(state.errors.length === 0, `page errors: ${state.errors.join('; ')}`);
    });
  } finally {
    for (const context of contexts) await context.close().catch(() => undefined);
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
