import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMMITMENTS_KEY,
  EXPENSES_KEY,
  FUNDS_KEY,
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
  amount: 12.5,
  category: 'Food',
  date: '2026-11-28',
  note: 'valid',
  savedAt: 1,
};
const commitment: Commitment = {
  id: 'rent',
  name: 'Rent',
  amount: 800,
  dueDate: '2026-12-01',
};

describe('storage validation', () => {
  beforeEach(() => {
    window.localStorage.clear();
    [EXPENSES_KEY, COMMITMENTS_KEY, FUNDS_KEY].forEach(safeRemove);
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(SENT_EVENT_PREFIX)) safeRemove(key);
    }
  });

  it('drops malformed expenses instead of crashing the planner', () => {
    window.localStorage.setItem(
      EXPENSES_KEY,
      JSON.stringify([expense, { amount: '12' }, null, { ...expense, date: 'not-a-date' }]),
    );
    expect(loadExpenses()).toEqual([expense]);
  });

  it('drops malformed commitments instead of crashing the runway', () => {
    window.localStorage.setItem(
      COMMITMENTS_KEY,
      JSON.stringify([commitment, { name: 'Bad', amount: -1, dueDate: '2026-12-01' }, 42]),
    );
    expect(loadCommitments()).toEqual([commitment]);
  });

  it('clamps funds to a finite, non-negative number', () => {
    window.localStorage.setItem(FUNDS_KEY, '-50');
    expect(loadFunds()).toBe(0);
    window.localStorage.setItem(FUNDS_KEY, 'not-a-number');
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
