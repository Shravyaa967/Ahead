import {
  CATEGORIES,
  COMMITMENTS_KEY,
  EXPENSES_KEY,
  FUNDS_KEY,
  FUNDS_MINOR_KEY,
  IDENTITY_KEY,
  INCOMES_KEY,
  SAVED_AT_KEY,
  SENT_EVENT_PREFIX,
  SETUP_DISMISSED_KEY,
} from '../config';
import type { Category, Commitment, Expense, Income } from '../types';
import { asCategory, isISODate, isRecurrence } from './finance';
import { isValidMinor, legacyAmountToMinor, parseBalance } from './money';

const memory = new Map<string, string>();
let writeBlocked = false;

export function storageWriteBlocked(): boolean {
  return writeBlocked;
}

export function safeGet(key: string): string | null {
  // Memory wins over a stale localStorage value when a write was blocked.
  const cached = memory.get(key);
  if (cached !== undefined) return cached;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeSet(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
    writeBlocked = false;
  } catch {
    // Keep the in-memory copy only and let the UI explain the consequence.
    writeBlocked = true;
  }
}

export function safeRemove(key: string): void {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing else to do.
  }
}

export function parseJSON<T>(raw: string | null, fallback: T): T {
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && CATEGORIES.includes(value as Category);
}

function readAmountMinor(value: Record<string, unknown>): number | null {
  if (isValidMinor(value.amountMinor)) return value.amountMinor;
  return legacyAmountToMinor(value.amount);
}

function hasId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

/** Corrupt or outdated entries are dropped instead of crashing the planner. */
export function loadExpenses(): Expense[] {
  const raw = parseJSON<unknown>(safeGet(EXPENSES_KEY), []);
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter((value): value is Record<string, unknown> => {
    if (!isRecord(value)) return false;
    return (
      hasId(value.id) &&
      readAmountMinor(value) !== null &&
      isCategory(value.category) &&
      isISODate(value.date) &&
      typeof value.note === 'string' &&
      typeof value.savedAt === 'number' &&
      Number.isFinite(value.savedAt) &&
      value.savedAt >= 0
    );
  });
  return dedupeById(valid.map((item) => ({
    id: (item.id as string).trim(),
    amountMinor: readAmountMinor(item) as number,
    category: item.category as Category,
    date: item.date as string,
    note: (item.note as string).slice(0, 300),
    savedAt: item.savedAt as number,
  })));
}

export function loadCommitments(): Commitment[] {
  const raw = parseJSON<unknown>(safeGet(COMMITMENTS_KEY), []);
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter((value): value is Record<string, unknown> => {
    if (!isRecord(value)) return false;
    return (
      hasId(value.id) &&
      typeof value.name === 'string' &&
      value.name.trim().length > 0 &&
      readAmountMinor(value) !== null &&
      isISODate(value.dueDate) &&
      (value.recurrence === undefined || isRecurrence(value.recurrence)) &&
      (value.paid === undefined || typeof value.paid === 'boolean')
    );
  });
  return dedupeById(valid.map((item) => ({
    id: (item.id as string).trim(),
    name: (item.name as string).trim().slice(0, 120),
    amountMinor: readAmountMinor(item) as number,
    dueDate: item.dueDate as string,
    recurrence: isRecurrence(item.recurrence) ? item.recurrence : 'none',
    paid: item.paid === true,
  })));
}

export function loadIncomes(): Income[] {
  const raw = parseJSON<unknown>(safeGet(INCOMES_KEY), []);
  if (!Array.isArray(raw)) return [];
  const valid = raw.filter((value): value is Record<string, unknown> => {
    if (!isRecord(value)) return false;
    return (
      hasId(value.id) &&
      typeof value.name === 'string' &&
      value.name.trim().length > 0 &&
      readAmountMinor(value) !== null &&
      isISODate(value.date) &&
      (value.recurrence === undefined || isRecurrence(value.recurrence)) &&
      (value.note === undefined || typeof value.note === 'string')
    );
  });
  return dedupeById(valid.map((item) => ({
    id: (item.id as string).trim(),
    name: (item.name as string).trim().slice(0, 120),
    amountMinor: readAmountMinor(item) as number,
    date: item.date as string,
    recurrence: isRecurrence(item.recurrence) ? item.recurrence : 'none',
    note: typeof item.note === 'string' ? item.note.slice(0, 300) : '',
  })));
}

/** New balances are integer paise. Legacy decimal values are migrated on read. */
export function loadFunds(): number {
  const minorRaw = safeGet(FUNDS_MINOR_KEY);
  if (minorRaw !== null) {
    const minor = Number(minorRaw.trim());
    if (isValidMinor(minor, true)) return minor;
  }
  return parseBalance(safeGet(FUNDS_KEY) ?? '0') ?? 0;
}

export function loadSetupSkipped(): boolean {
  return safeGet(SETUP_DISMISSED_KEY) === '1';
}

export function persistExpenses(expenses: Expense[]): void {
  safeSet(EXPENSES_KEY, JSON.stringify(expenses));
}

export function persistCommitments(commitments: Commitment[]): void {
  safeSet(COMMITMENTS_KEY, JSON.stringify(commitments));
}

export function persistIncomes(incomes: Income[]): void {
  safeSet(INCOMES_KEY, JSON.stringify(incomes));
}

export function persistFunds(fundsMinor: number): void {
  safeSet(FUNDS_MINOR_KEY, String(isValidMinor(fundsMinor, true) ? fundsMinor : 0));
}

export function persistSetupSkipped(skipped: boolean): void {
  safeSet(SETUP_DISMISSED_KEY, skipped ? '1' : '0');
}

/** Drop planner caches after another tab changes storage. */
export function forgetPlannerCache(): void {
  [EXPENSES_KEY, COMMITMENTS_KEY, INCOMES_KEY, FUNDS_KEY, FUNDS_MINOR_KEY, SETUP_DISMISSED_KEY]
    .forEach((key) => memory.delete(key));
}

/** Reset planner data and sent-event markers, but never remove the identity. */
export function clearPlannerData(): void {
  [EXPENSES_KEY, COMMITMENTS_KEY, INCOMES_KEY, FUNDS_KEY, FUNDS_MINOR_KEY, SETUP_DISMISSED_KEY, SAVED_AT_KEY]
    .forEach(safeRemove);

  for (const key of Array.from(memory.keys())) {
    if (key.startsWith(SENT_EVENT_PREFIX)) memory.delete(key);
  }

  try {
    const remove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key !== IDENTITY_KEY && (key.startsWith(SENT_EVENT_PREFIX) || key.startsWith('ahead.'))) {
        remove.push(key);
      }
    }
    remove.forEach(safeRemove);
  } catch {
    // In-memory sent markers were already cleared above.
  }
}

export { asCategory };
