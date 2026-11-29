export const FLAG_NAME = 'expense_capture_flow';
export const GOAL_EVENT = 'first_expense_saved';
export const GUARDRAIL_EVENT = 'expense_quick_undo';

export const GOAL_METRIC_NAME = 'First expense saved';
export const GUARDRAIL_METRIC_NAME = 'Quick undo';
export const EXPERIMENT_NAME = 'Amount-first expense capture';
export const EXPERIMENT_DASHBOARD_URL =
  'https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1734';
export const EXPERIMENT_RESULT_URL =
  'https://github.com/Shravyaa967/Ahead/blob/main/docs/EXPERIMENT_RESULT.md';

// Dated public snapshot read from the Flagsmith dashboard. It is a report of
// what the dashboard showed, not a calculated result produced by this app.
export const RESULT_SNAPSHOT_DATE = '28 Nov 2026, 17:00 UTC';
export const RESULT_STATUS = 'Running';
export const RESULT_ENROLLED = 312;
export const RESULT_CONTROL_RATE = '60.8% (87/143)';
export const RESULT_GUIDED_RATE = '71.6% (121/169)';
export const RESULT_LIFT = '+17.7%';
export const RESULT_CHANCE_TO_BEST = '96% guided';
export const RESULT_CREDIBLE_INTERVAL = '[-1.5%, 36.8%]';
export const RESULT_SUMMARY =
  'Guided led 71.6% (121/169) against 60.8% (87/143) for standard: a +17.7% lift with a 96% chance to be best. The 95% credible interval [-1.5%, 36.8%] crosses zero.';
export const RESULT_DELIVERY =
  'All 312 identities were generated locally as simulated traffic. The four-day hypothesis window has not elapsed, so this is not a ship decision.';
export const RESULT_DECISION =
  'Inconclusive — keep the standard experience until the interval clears zero and the four-day window is met.';

export const HYPOTHESIS =
  'Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.';

export const IDENTITY_KEY = 'ahead.identity.v1';
export const EXPENSES_KEY = 'ahead.expenses.v1';
export const COMMITMENTS_KEY = 'ahead.commitments.v1';
export const FUNDS_KEY = 'ahead.funds.v1';
export const SAVED_AT_KEY = 'ahead.saved-at.v1';
export const SENT_EVENT_PREFIX = 'ahead.sent.';
export const EXPOSED_ARM_PREFIX = 'ahead.exposed.';

export const CATEGORIES = ['Food', 'Transport', 'Bills', 'Other'] as const;
export const QUICK_UNDO_WINDOW_MS = 5 * 60 * 1000;
export const READINESS_TIMEOUT_MS = 2500;

export const CONTROL_VALUE = 'control';
export const GUIDED_VALUE = 'guided';
