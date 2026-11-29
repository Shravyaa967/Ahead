import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMMITMENTS_KEY,
  EXPENSES_KEY,
  FUNDS_KEY,
  FUNDS_MINOR_KEY,
  IDENTITY_KEY,
  INCOMES_KEY,
  SAVED_AT_KEY,
  SENT_EVENT_PREFIX,
} from '../config';
import {
  clearPlannerData,
  forgetPlannerCache,
  loadCommitments,
  loadExpenses,
  loadFunds,
  loadIncomes,
  loadSetupSkipped,
  persistSetupSkipped,
  safeGet,
  safeRemove,
  safeSet,
  storageWriteBlocked,
} from './storage';
import type { Commitment, Expense, Income } from '../types';

const expense: Expense = {
  id: 'good',
  amountMinor: 1250,
  category: 'Food',
  date: '2026-11-28',
  note: 'valid',
  savedAt: 1,
};
const commitment: Commitment = {
  id: 'rent',
  name: 'Rent',
  amountMinor: 80000,
  dueDate: '2026-12-01',
  recurrence: 'none',
  paid: false,
};
const income: Income = {
  id: 'salary',
  name: 'Salary',
  amountMinor: 250000,
  date: '2026-12-01',
  recurrence: 'monthly',
  note: '',
};

describe('storage validation', () => {
  beforeEach(() => {
    window.localStorage.clear();
    forgetPlannerCache();
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(SENT_EVENT_PREFIX)) safeRemove(key);
    }
  });

  it('drops malformed expenses instead of crashing the planner', () => {
    window.localStorage.setItem(
      EXPENSES_KEY,
      JSON.stringify([expense, { amountMinor: '12' }, null, { ...expense, date: 'not-a-date' }]),
    );
    expect(loadExpenses()).toEqual([expense]);
  });

  it('migrates legacy rupee amounts to integer paise', () => {
    window.localStorage.setItem(
      EXPENSES_KEY,
      JSON.stringify([{ ...expense, amountMinor: undefined, amount: 12.5 }]),
    );
    window.localStorage.setItem(
      COMMITMENTS_KEY,
      JSON.stringify([{ ...commitment, amountMinor: undefined, amount: 800 }]),
    );
    window.localStorage.setItem(
      INCOMES_KEY,
      JSON.stringify([{ ...income, amountMinor: undefined, amount: 2500 }]),
    );
    expect(loadExpenses()[0].amountMinor).toBe(1250);
    expect(loadCommitments()[0].amountMinor).toBe(80000);
    expect(loadIncomes()[0].amountMinor).toBe(250000);
  });

  it('drops malformed and duplicate commitments', () => {
    window.localStorage.setItem(
      COMMITMENTS_KEY,
      JSON.stringify([
        commitment,
        commitment,
        { name: 'Bad', amountMinor: -1, dueDate: '2026-12-01' },
        { ...commitment, id: 'impossible', dueDate: '2026-02-30' },
        42,
      ]),
    );
    expect(loadCommitments()).toEqual([commitment]);
  });

  it('validates and deduplicates incoming money records', () => {
    window.localStorage.setItem(
      INCOMES_KEY,
      JSON.stringify([
        income,
        income,
        { ...income, id: 'bad-date', date: '2026-13-01' },
        { ...income, id: 'bad-recurrence', recurrence: 'daily' },
        { ...income, id: 'negative', amountMinor: -1 },
      ]),
    );
    expect(loadIncomes()).toEqual([income]);
  });

  it('reads integer paise balances and migrates legacy decimal balances', () => {
    window.localStorage.setItem(FUNDS_MINOR_KEY, '1250');
    expect(loadFunds()).toBe(1250);
    window.localStorage.removeItem(FUNDS_MINOR_KEY);
    safeRemove(FUNDS_MINOR_KEY);
    window.localStorage.setItem(FUNDS_KEY, '12.50');
    expect(loadFunds()).toBe(1250);
    window.localStorage.setItem(FUNDS_KEY, '0x10');
    expect(loadFunds()).toBe(0);
  });

  it('persists the skipped-setup choice across reads', () => {
    expect(loadSetupSkipped()).toBe(false);
    persistSetupSkipped(true);
    expect(loadSetupSkipped()).toBe(true);
    persistSetupSkipped(false);
    expect(loadSetupSkipped()).toBe(false);
  });

  it('prefers a newer in-memory value over stale localStorage', () => {
    const key = 'ahead.test.value';
    safeSet(key, 'fresh');
    window.localStorage.setItem(key, 'stale');
    expect(safeGet(key)).toBe('fresh');
    safeRemove(key);
  });

  it('refreshes planner values after another tab changes storage', () => {
    safeSet(EXPENSES_KEY, JSON.stringify([expense]));
    window.localStorage.setItem(EXPENSES_KEY, JSON.stringify([{ ...expense, id: 'other-tab' }]));
    expect(loadExpenses()[0].id).toBe('good');
    forgetPlannerCache();
    expect(loadExpenses()[0].id).toBe('other-tab');
  });

  it('clears planner data and sent markers but keeps the visitor identity', () => {
    safeSet(IDENTITY_KEY, 'ahead_test');
    safeSet(`${SENT_EVENT_PREFIX}ahead_test.first_expense_saved`, '1');
    safeSet(SAVED_AT_KEY, '123');
    clearPlannerData();
    expect(safeGet(IDENTITY_KEY)).toBe('ahead_test');
    expect(safeGet(`${SENT_EVENT_PREFIX}ahead_test.first_expense_saved`)).toBeNull();
    expect(safeGet(SAVED_AT_KEY)).toBeNull();
  });

  it('reports blocked writes so the UI can warn about lost data', () => {
    const key = 'ahead.test.blocked';
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      safeSet(key, 'memory-only');
      expect(storageWriteBlocked()).toBe(true);
      expect(safeGet(key)).toBe('memory-only');
    } finally {
      setItem.mockRestore();
      safeSet(key, 'persisted');
    }
    expect(storageWriteBlocked()).toBe(false);
    safeRemove(key);
  });
});
