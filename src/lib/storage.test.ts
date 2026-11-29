import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMMITMENTS_KEY,
  EXPENSES_KEY,
  FUNDS_KEY,
  FUNDS_MINOR_KEY,
  SENT_EVENT_PREFIX,
} from '../config';
import {
  loadCommitments,
  loadExpenses,
  loadFunds,
  safeGet,
  safeRemove,
  safeSet,
  storageWriteBlocked,
} from './storage';
import type { Commitment, Expense } from '../types';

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
};

describe('storage validation', () => {
  beforeEach(() => {
    window.localStorage.clear();
    [EXPENSES_KEY, COMMITMENTS_KEY, FUNDS_KEY, FUNDS_MINOR_KEY].forEach(safeRemove);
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
    expect(loadExpenses()[0].amountMinor).toBe(1250);
    expect(loadCommitments()[0].amountMinor).toBe(80000);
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

  it('prefers a newer in-memory value over stale localStorage', () => {
    const key = 'ahead.test.value';
    safeSet(key, 'fresh');
    window.localStorage.setItem(key, 'stale');
    expect(safeGet(key)).toBe('fresh');
    safeRemove(key);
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
