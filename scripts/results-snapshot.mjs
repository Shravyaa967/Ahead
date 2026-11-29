#!/usr/bin/env node
// Build the optional runtime results snapshot from a Flagsmith results response
// that the user has already exported. This script makes no API calls, reads no
// credentials, and never invents or estimates a figure.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const USAGE = `Usage: npm run results:snapshot -- --input <exported-results.json> [--metric-id <id>] [--status running|complete] [--output <path>]

The input must be a local export of:
  GET api/v1/environments/<environment api key>/experiments/<experiment id>/results/
or the payload object from that response. No network request is made here.`;

function fail(message) {
  console.error(`results:snapshot: ${message}`);
  process.exit(1);
}

function args() {
  const parsed = { output: path.resolve('public/experiment-results.json') };
  const keys = {
    '--input': 'input',
    '--metric-id': 'metricId',
    '--status': 'status',
    '--output': 'output',
  };
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    process.exit(0);
  }
  for (let i = 0; i < argv.length; i += 1) {
    const key = keys[argv[i]];
    if (!key) fail(`unknown argument ${argv[i]}\n${USAGE}`);
    if (!argv[i + 1] || argv[i + 1].startsWith('--')) fail(`${argv[i]} needs a value`);
    parsed[key] = argv[++i];
  }
  if (!parsed.input) fail(`an explicit --input file is required\n${USAGE}`);
  if (parsed.status && !['running', 'complete'].includes(parsed.status)) {
    fail('--status must be running or complete');
  }
  return parsed;
}

const SECRET_KEY = /(api[-_]?key|authorization|password|secret|token|credential)/i;
function containsSecretKey(value) {
  if (Array.isArray(value)) return value.some(containsSecretKey);
  if (!value || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, child]) => SECRET_KEY.test(key) || containsSecretKey(child));
}

function integer(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) fail(`${label} must be a non-negative integer`);
  return value;
}

function fraction(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${label} must be a number`);
  return value;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function extract(raw, options) {
  if (containsSecretKey(raw)) {
    fail('the input contains a credential-looking field; remove it before exporting results');
  }

  const wrapper = raw?.results && typeof raw.results === 'object' ? raw.results : raw;
  const payload = wrapper?.payload && typeof wrapper.payload === 'object' ? wrapper.payload : wrapper;
  const asOf = wrapper.as_of ?? payload.as_of;
  if (typeof asOf !== 'string' || Number.isNaN(Date.parse(asOf))) {
    fail('the results response needs an ISO as_of timestamp');
  }

  const status = options.status ?? (typeof wrapper.status === 'string' ? wrapper.status : null);
  if (!['running', 'complete'].includes(status)) {
    fail('pass --status running or --status complete; the results endpoint does not expose experiment status');
  }

  if (!Array.isArray(payload.metrics) || payload.metrics.length === 0) {
    fail('the payload has no metrics array');
  }
  const metric = options.metricId
    ? payload.metrics.find((entry) => String(entry.metric_id) === String(options.metricId))
    : payload.metrics.length === 1
      ? payload.metrics[0]
      : null;
  if (!metric) {
    fail('select exactly one metric with --metric-id when the payload has several metrics');
  }

  const control = metric.variants?.control;
  const guided = metric.variants?.guided;
  if (!control || !guided) fail('the metric needs both control and guided variants');
  const visitors = {
    control: integer(control.n, 'control.n'),
    guided: integer(guided.n, 'guided.n'),
  };
  const saves = {
    control: integer(control.sum, 'control.sum'),
    guided: integer(guided.sum, 'guided.sum'),
  };
  if (saves.control > visitors.control || saves.guided > visitors.guided) {
    fail('an occurrence metric cannot have more conversions than visitors');
  }

  const inference = metric.inference?.guided;
  const optional = {
    winProbability: inference ? round1(fraction(inference.chance_to_win, 'chance_to_win') * 100) : null,
    lift: inference ? round1(fraction(inference.lift, 'lift') * 100) : null,
    interval: inference
      ? [
          round1(fraction(inference.ci_low, 'ci_low') * 100),
          round1(fraction(inference.ci_high, 'ci_high') * 100),
        ]
      : null,
  };
  for (const key of ['winProbability', 'lift']) {
    if (optional[key] !== null && !Number.isFinite(optional[key])) fail(`${key} is not a finite number`);
  }
  if (optional.interval && optional.interval.some((value) => !Number.isFinite(value))) {
    fail('interval is not a finite pair');
  }

  return {
    status,
    asOf,
    arms: {
      control: {
        visitors: visitors.control,
        saves: saves.control,
        rate: visitors.control ? round1((saves.control / visitors.control) * 100) : null,
      },
      guided: {
        visitors: visitors.guided,
        saves: saves.guided,
        rate: visitors.guided ? round1((saves.guided / visitors.guided) * 100) : null,
      },
    },
    ...optional,
    sampleRatioMismatch:
      typeof payload.srm_p_value === 'number' && payload.srm_p_value < 0.001,
  };
}

const options = args();
let raw;
try {
  raw = JSON.parse(readFileSync(options.input, 'utf8'));
} catch (error) {
  fail(`could not read ${options.input}: ${error.message}`);
}
const snapshot = extract(raw, options);
writeFileSync(options.output, `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(
  `Wrote ${path.relative(process.cwd(), options.output)} from the supplied export. ` +
    `Control ${snapshot.arms.control.visitors} visitors / ${snapshot.arms.control.saves} saves; ` +
    `guided ${snapshot.arms.guided.visitors} visitors / ${snapshot.arms.guided.saves} saves. ` +
    'Flagsmith remains authoritative; confirm the figures in the dashboard before publishing.',
);
