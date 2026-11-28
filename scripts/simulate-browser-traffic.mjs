import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFlagsmithInstance } from '@flagsmith/flagsmith/isomorphic';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FLAG_NAME = 'expense_capture_flow';
const GOAL_EVENT = 'first_expense_saved';
const GUARDRAIL_EVENT = 'expense_quick_undo';

// These rates describe simulated visitor behaviour only. They are not results
// and are never shown as findings; Flagsmith computes the actual experiment.
const CONTROL_RATE = 0.55;
const GUIDED_RATE = 0.70;
const QUICK_UNDO_RATE = 0.04;

function parseArgs(argv) {
  const options = { users: 300, seed: 1, prefix: 'browser_simulation' };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--users' || arg === '--seed') {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 1) throw new Error(`${arg} needs a positive integer`);
      options[arg.slice(2)] = value;
      i += 1;
    } else if (arg === '--prefix') {
      options.prefix = argv[i + 1];
      if (!options.prefix || options.prefix.startsWith('--')) throw new Error('--prefix needs a value');
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function clientKey() {
  const fromEnv = process.env.VITE_FLAGSMITH_ENVIRONMENT_KEY?.trim();
  if (fromEnv) return fromEnv;
  const envPath = path.join(root, '.env.local');
  if (!existsSync(envPath)) throw new Error('Set VITE_FLAGSMITH_ENVIRONMENT_KEY or add it to .env.local.');
  const line = readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find((entry) => /^\s*VITE_FLAGSMITH_ENVIRONMENT_KEY\s*=/.test(entry));
  const value = line?.split('=').slice(1).join('=').trim().replace(/^["']|["']$/g, '');
  if (!value) throw new Error('VITE_FLAGSMITH_ENVIRONMENT_KEY is empty.');
  return value;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const random = mulberry32(options.seed);
  const rates = { control: CONTROL_RATE, guided: GUIDED_RATE };
  const summary = {
    users: options.users,
    seed: options.seed,
    transport: 'browser-sdk',
    trafficType: 'simulated',
    note: 'Rates are runner inputs, not findings. Flagsmith computes the experiment result.',
    assignments: { control: 0, guided: 0, other: 0 },
    goals: { control: 0, guided: 0, other: 0 },
    quickUndos: 0,
  };

  const flagsmith = createFlagsmithInstance();
  try {
    // The client environment key is public. Exposure and event identifiers are
    // generated locally and carry no planner data.
    await flagsmith.init({ environmentID: clientKey(), enableEvents: true });
    for (let index = 0; index < options.users; index += 1) {
      const identifier = `${options.prefix}_${options.seed}_${String(index).padStart(6, '0')}`;
      await flagsmith.identify(identifier);
      // One exposure per identity, recorded only for an enrolled experiment.
      const flag = flagsmith.getExperimentFlag(FLAG_NAME);
      const variant = flag?.variant ?? flag?.value;
      const arm = variant === 'guided' || variant === 'control' ? variant : 'other';
      summary.assignments[arm] += 1;

      if (random() < rates[arm]) {
        flagsmith.trackEvent(GOAL_EVENT);
        summary.goals[arm] += 1;
        if (random() < QUICK_UNDO_RATE) {
          flagsmith.trackEvent(GUARDRAIL_EVENT);
          summary.quickUndos += 1;
        }
      }
    }
    await flagsmith.flushEvents();
  } finally {
    await flagsmith.close(10000).catch(() => undefined);
  }

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
