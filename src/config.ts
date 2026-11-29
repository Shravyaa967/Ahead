export const FLAG_NAME = 'expense_capture_flow';
export const GOAL_EVENT = 'first_expense_saved';
export const GUARDRAIL_EVENT = 'expense_quick_undo';

export const EXPERIMENT_NAME = 'Amount-first expense capture';
export const EXPERIMENT_DASHBOARD_URL =
  'https://app.flagsmith.com/project/56917/environment/6rukFXuGSdMdUcuD3ArL4k/experiments/1734';

export const EXPERIMENT_QUESTION =
  'Does putting the amount first and showing the live coverage date help people record an expense?';

export const IDENTITY_KEY = 'ahead.identity.v1';
export const EXPENSES_KEY = 'ahead.expenses.v1';
export const COMMITMENTS_KEY = 'ahead.commitments.v1';
export const FUNDS_KEY = 'ahead.funds.v1';
export const FUNDS_MINOR_KEY = 'ahead.funds-minor.v1';
export const SAVED_AT_KEY = 'ahead.saved-at.v1';
export const SENT_EVENT_PREFIX = 'ahead.sent.';
export const EXPOSED_ARM_PREFIX = 'ahead.exposed.';

export const CATEGORIES = ['Food', 'Transport', 'Bills', 'Other'] as const;
export const QUICK_UNDO_WINDOW_MS = 5 * 60 * 1000;
export const READINESS_TIMEOUT_MS = 2500;

export const CONTROL_VALUE = 'control';
export const GUIDED_VALUE = 'guided';
