import { describe, expect, it } from 'vitest';
import { localISODate, runwayDate } from './runway';
import type { Commitment, Expense, Category } from '../types';

const today = new Date(2026, 10, 28, 12);
const day = (offset: number): string =>
  localISODate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));
const expense = (amount: number, date = day(0)): Expense => ({
  id: 'e1',
  amount,
  category: 'Food' as Category,
  date,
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
        commitments: [commitment('rent', 50, day(3))],
        today,
      }),
    ).toBe(day(0));
  });

  it('returns today when remaining funds are negative', () => {
    expect(
      runwayDate({
        funds: 10,
        expenses: [expense(25)],
        commitments: [commitment('rent', 50, day(3))],
        today,
      }),
    ).toBe(day(0));
  });

  it('counts a past commitment today', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [],
        commitments: [commitment('old bill', 120, day(-8))],
        today,
      }),
    ).toBe(day(0));
  });

  it('treats an exact tie on a date as still covered', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [],
        commitments: [commitment('rent', 100, day(3))],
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
          commitment('rent', 60, day(3)),
          commitment('loan', 50, day(3)),
        ],
        today,
      }),
    ).toBe(day(3));
  });

  it('finds the first uncovered date in order', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [],
        commitments: [
          commitment('small', 30, day(12)),
          commitment('large', 90, day(22)),
        ],
        today,
      }),
    ).toBe(day(22));
  });

  it('counts expenses only from their own date onwards', () => {
    const commitments = [commitment('rent', 60, day(10))];
    expect(
      runwayDate({ funds: 100, expenses: [expense(50, day(20))], commitments, today }),
    ).toBeNull();
    expect(
      runwayDate({ funds: 100, expenses: [expense(50, day(5))], commitments, today }),
    ).toBe(day(10));
  });

  it('ignores malformed expense dates instead of throwing', () => {
    expect(
      runwayDate({
        funds: 100,
        expenses: [expense(50, 'not-a-date')],
        commitments: [commitment('rent', 60, day(10))],
        today,
      }),
    ).toBeNull();
  });
});
