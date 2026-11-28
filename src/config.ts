export const FLAG_NAME = 'expense_capture_flow';
export const GOAL_EVENT = 'first_expense_saved';
export const GUARDRAIL_EVENT = 'expense_quick_undo';

export const GOAL_METRIC_NAME = 'First expense saved';
export const GUARDRAIL_METRIC_NAME = 'Quick undo';
export const EXPERIMENT_NAME = 'Amount-first expense capture';
export const EXPERIMENT_DASHBOARD_URL =
  'https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1624';

export const HYPOTHESIS =
  'Amount-first guided capture with a live dated runway preview raises the share of visitors who save an expense after the form is shown from about 55% to at least 70% (+15 points) within 4 days.';

export const IDENTITY_KEY = 'ahead.identity.v1';
export const EXPENSES_KEY = 'ahead.expenses.v1';
export const COMMITMENTS_KEY = 'ahead.commitments.v1';
export const FUNDS_KEY = 'ahead.funds.v1';
export const SAVED_AT_KEY = 'ahead.saved-at.v1';
export const SENT_EVENT_PREFIX = 'ahead.sent.';

export const CATEGORIES = ['Food', 'Transport', 'Bills', 'Other'] as const;
export const QUICK_UNDO_WINDOW_MS = 5 * 60 * 1000;
export const READINESS_TIMEOUT_MS = 2500;

export const CONTROL_VALUE = 'control';
export const GUIDED_VALUE = 'guided';
