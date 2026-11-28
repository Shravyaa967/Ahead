import { describe, expect, it } from 'vitest';
import { runwayDate } from './runway';
import type { Commitment, Expense, Category } from '../types';

const today = new Date('2026-11-28T12:00:00Z');
const expense = (amount: number): Expense => ({
  id: 'e1',
  amount,
  category: 'Food' as Category,
  date: '2026-11-28',
  note: '',
  savedAt: Date.parse('2026-11-28T10:00:00Z'),
});
const commitment = (name: string, amount: number, dueDate: string): Commitment => ({
  id: name,
  name,
  amount,
  dueDate,
});

describe('runwayDate', () => {
  it('returns no date when there are no commitments', () => {
    expect(runwayDate({ funds: 100, expenses: [], commitments: [], today })).toBeNull();
  });

  it('returns today when funds are already spent and commitments exist', () => {
    expect(
      runwayDate({
        funds: 0,
        expenses: [],
        commitments: [commitment('rent', 50, '2026-12-01')],
        today,
      }),
    ).toBe('2026-11-28');
  });

  it('returns today when remaining funds are negative', () => {
    expect(
      runwayDate({
        funds: 10,
        expenses: [expense(25)],
        commitments: [commitment('rent', 50, '2026-12-01')],
        today,
      }),
    ).toBe('2026-11-28');
  });

  it('counts a past commitment today', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [],
        commitments: [commitment('old bill', 120, '2026-11-20')],
        today,
      }),
    ).toBe('2026-11-28');
  });

  it('treats an exact tie on a date as still covered', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [],
        commitments: [commitment('rent', 100, '2026-12-01')],
        today,
      }),
    ).toBeNull();
  });

  it('sums commitments that tie on the same date', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [],
        commitments: [
          commitment('rent', 60, '2026-12-01'),
          commitment('loan', 50, '2026-12-01'),
        ],
        today,
      }),
    ).toBe('2026-12-01');
  });

  it('finds the first uncovered date in order', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [],
        commitments: [
          commitment('small', 30, '2026-12-10'),
          commitment('large', 90, '2026-12-20'),
        ],
        today,
      }),
    ).toBe('2026-12-20');
  });
});
