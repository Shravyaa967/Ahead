import {
  CATEGORIES,
  COMMITMENTS_KEY,
  EXPENSES_KEY,
  FUNDS_KEY,
  IDENTITY_KEY,
  SAVED_AT_KEY,
  SENT_EVENT_PREFIX,
} from '../config';
import type { Category, Commitment, Expense } from '../types';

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

function isISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isPositiveAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && CATEGORIES.includes(value as Category);
}

function isExpense(value: unknown): value is Expense {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    isPositiveAmount(value.amount) &&
    isCategory(value.category) &&
    isISODate(value.date) &&
    typeof value.note === 'string' &&
    typeof value.savedAt === 'number' &&
    Number.isFinite(value.savedAt) &&
    value.savedAt >= 0
  );
}

function isCommitment(value: unknown): value is Commitment {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.name === 'string' &&
    value.name.trim().length > 0 &&
    isPositiveAmount(value.amount) &&
    isISODate(value.dueDate)
  );
}

/** Corrupt or outdated entries are dropped instead of crashing the planner. */
export function loadExpenses(): Expense[] {
  const raw = parseJSON<unknown>(safeGet(EXPENSES_KEY), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isExpense).map((expense) => ({
    ...expense,
    note: expense.note.slice(0, 300),
  }));
}

export function loadCommitments(): Commitment[] {
  const raw = parseJSON<unknown>(safeGet(COMMITMENTS_KEY), []);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isCommitment).map((item) => ({
    ...item,
    name: item.name.trim().slice(0, 120),
  }));
}

export function loadFunds(): number {
  const value = Number(safeGet(FUNDS_KEY) ?? '0');
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export function loadSavedAt(): Record<string, number> {
  const raw = parseJSON<unknown>(safeGet(SAVED_AT_KEY), {});
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0,
    ),
  );
}

export function persistExpenses(expenses: Expense[]): void {
  safeSet(EXPENSES_KEY, JSON.stringify(expenses));
}

export function persistCommitments(commitments: Commitment[]): void {
  safeSet(COMMITMENTS_KEY, JSON.stringify(commitments));
}

export function persistFunds(funds: number): void {
  safeSet(FUNDS_KEY, String(funds));
}

export function persistSavedAt(savedAt: Record<string, number>): void {
  safeSet(SAVED_AT_KEY, JSON.stringify(savedAt));
}

/** Reset planner data and sent-event markers, but never remove the identity. */
export function clearPlannerData(): void {
  [EXPENSES_KEY, COMMITMENTS_KEY, FUNDS_KEY, SAVED_AT_KEY].forEach(safeRemove);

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
