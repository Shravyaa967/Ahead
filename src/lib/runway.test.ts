import { describe, expect, it } from 'vitest';
import { formatDay, localISODate, runwayDate } from './runway';
import type { Commitment, Expense } from '../types';

const today = new Date(2026, 10, 28, 12);
const day = (offset: number): string =>
  localISODate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));
const expense = (amountMinor: number, date = day(0)): Expense => ({
  id: 'e1',
  amountMinor,
  category: 'Food',
  date,
  note: '',
  savedAt: Date.parse('2026-11-28T10:00:00Z'),
});
const commitment = (name: string, amountMinor: number, dueDate: string): Commitment => ({
  id: name,
  name,
  amountMinor,
  dueDate,
});

describe('runwayDate with integer paise', () => {
  it('returns no date when there are no commitments', () => {
    expect(runwayDate({ fundsMinor: 10000, expenses: [], commitments: [], today })).toBeNull();
  });

  it('returns today when funds are already spent and commitments exist', () => {
    expect(
      runwayDate({
        fundsMinor: 0,
        expenses: [],
        commitments: [commitment('rent', 5000, day(3))],
        today,
      }),
    ).toBe(day(0));
  });

  it('returns today when remaining funds are negative', () => {
    expect(
      runwayDate({
        fundsMinor: 1000,
        expenses: [expense(2500)],
        commitments: [commitment('rent', 5000, day(3))],
        today,
      }),
    ).toBe(day(0));
  });

  it('counts a past commitment today', () => {
    expect(
      runwayDate({
        fundsMinor: 10000,
        expenses: [],
        commitments: [commitment('old bill', 12000, day(-8))],
        today,
      }),
    ).toBe(day(0));
  });

  it('treats an exact tie on a date as still covered', () => {
    expect(
      runwayDate({
        fundsMinor: 10000,
        expenses: [],
        commitments: [commitment('rent', 10000, day(3))],
        today,
      }),
    ).toBeNull();
  });

  it('sums commitments that tie on the same date', () => {
    expect(
      runwayDate({
        fundsMinor: 10000,
        expenses: [],
        commitments: [
          commitment('rent', 6000, day(3)),
          commitment('loan', 5000, day(3)),
        ],
        today,
      }),
    ).toBe(day(3));
  });

  it('finds the first uncovered date in order', () => {
    expect(
      runwayDate({
        fundsMinor: 10000,
        expenses: [],
        commitments: [
          commitment('small', 3000, day(12)),
          commitment('large', 9000, day(22)),
        ],
        today,
      }),
    ).toBe(day(22));
  });

  it('counts expenses only from their own date onwards', () => {
    const commitments = [commitment('rent', 6000, day(10))];
    expect(
      runwayDate({ fundsMinor: 10000, expenses: [expense(5000, day(20))], commitments, today }),
    ).toBeNull();
    expect(
      runwayDate({ fundsMinor: 10000, expenses: [expense(5000, day(5))], commitments, today }),
    ).toBe(day(10));
  });

  it('ignores malformed expense dates instead of throwing', () => {
    expect(
      runwayDate({
        fundsMinor: 10000,
        expenses: [expense(5000, 'not-a-date')],
        commitments: [commitment('rent', 6000, day(10))],
        today,
      }),
    ).toBeNull();
  });

  it('does not create a false shortfall from floating-point money', () => {
    expect(
      runwayDate({
        fundsMinor: 30,
        expenses: [expense(10), expense(20)],
        commitments: [commitment('rent', 6000, day(5))],
        today,
      }),
    ).toBe(day(0));
  });
});

describe('formatDay', () => {
  it('describes a covered runway with the original wording', () => {
    expect(formatDay(null)).toBe('no dated runway yet');
    expect(formatDay('2026-12-01')).toBe('1 Dec 2026');
    expect(formatDay('2026-02-30')).toBe('no dated runway yet');
  });
});
