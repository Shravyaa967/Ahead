import { Flagsmith } from '@flagsmith/nodejs';

const FLAG_NAME = 'expense_capture_flow';
const GOAL_EVENT = 'first_expense_saved';
const GUARDRAIL_EVENT = 'expense_quick_undo';

// Runner inputs, not findings. They choose simulated behaviour only; the
// experiment result must come from the configured Flagsmith experiment.
const CONTROL_RATE = 0.55;
const GUIDED_RATE = 0.70;
const AA_RATE = 0.62;
const QUICK_UNDO_RATE = 0.04;

function parseArgs(argv) {
  const options = { users: 300, seed: 1, dryRun: false, aa: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg === '--aa') options.aa = true;
    else if (arg === '--users' || arg === '--seed') {
      const value = Number(argv[i + 1]);
      if (!Number.isInteger(value) || value < 1) throw new Error(`${arg} needs a positive integer`);
      options[arg.slice(2)] = value;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

/** Deterministic PRNG so the same seed always produces the same simulated traffic. */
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
  const rates = options.aa
    ? { control: AA_RATE, guided: AA_RATE }
    : { control: CONTROL_RATE, guided: GUIDED_RATE };
  const summary = {
    users: options.users,
    seed: options.seed,
    dryRun: options.dryRun,
    aa: options.aa,
    note: 'Rates are runner inputs, not findings. Judge the configured Flagsmith experiment instead.',
    assignments: { control: 0, guided: 0, other: 0 },
    goals: { control: 0, guided: 0, other: 0 },
    quickUndos: 0,
  };

  if (options.dryRun) {
    for (let index = 0; index < options.users; index += 1) {
      const identifier = `sim_${options.seed}_${String(index).padStart(6, '0')}`;
      const draw = random();
      const arm = draw < 0.5 ? 'control' : 'guided';
      summary.assignments[arm] += 1;
      if (random() < rates[arm]) summary.goals[arm] += 1;
    }
    process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    return;
  }

  const serverKey = process.env.FLAGSMITH_SERVER_KEY?.trim();
  if (!serverKey) {
    throw new Error('FLAGSMITH_SERVER_KEY is required unless --dry-run is used. Never use a VITE_ key on the server.');
  }

  const flagsmith = new Flagsmith({ environmentKey: serverKey, enableEvents: true });
  try {
    for (let index = 0; index < options.users; index += 1) {
      const identifier = `sim_${options.seed}_${String(index).padStart(6, '0')}`;
      // getExperimentFlag records one $flag_exposure for enrolled identities.
      const flag = await flagsmith.getExperimentFlag(FLAG_NAME, identifier);
      const variant = flag.variant ?? flag.value;
      const arm = variant === 'guided' || variant === 'control' ? variant : 'other';
      summary.assignments[arm] += 1;

      if (random() < rates[arm]) {
        flagsmith.trackEvent(GOAL_EVENT, { identifier });
        summary.goals[arm] += 1;
        if (random() < QUICK_UNDO_RATE) {
          flagsmith.trackEvent(GUARDRAIL_EVENT, { identifier });
          summary.quickUndos += 1;
        }
      }
    }
  } finally {
    // Flush exposures and events before the process exits.
    await flagsmith.close();
  }

  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
