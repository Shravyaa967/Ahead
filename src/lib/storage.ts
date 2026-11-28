import {
  COMMITMENTS_KEY,
  EXPENSES_KEY,
  FUNDS_KEY,
  IDENTITY_KEY,
  SAVED_AT_KEY,
  SENT_EVENT_PREFIX,
} from '../config';
import type { Commitment, Expense } from '../types';

const memory = new Map<string, string>();

export function safeGet(key: string): string | null {
  try {
    const value = window.localStorage.getItem(key);
    if (value !== null) return value;
  } catch {
    // Storage can be blocked or full; fall back to page-memory.
  }
  return memory.get(key) ?? null;
}

export function safeSet(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Keep the in-memory copy only.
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

export function loadExpenses(): Expense[] {
  return parseJSON<Expense[]>(safeGet(EXPENSES_KEY), []);
}

export function loadCommitments(): Commitment[] {
  return parseJSON<Commitment[]>(safeGet(COMMITMENTS_KEY), []);
}

export function loadFunds(): number {
  const value = Number(safeGet(FUNDS_KEY) ?? '0');
  return Number.isFinite(value) ? value : 0;
}

export function loadSavedAt(): Record<string, number> {
  return parseJSON<Record<string, number>>(safeGet(SAVED_AT_KEY), {});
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
