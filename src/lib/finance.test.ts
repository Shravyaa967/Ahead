import { describe, expect, it } from 'vitest';
import {
  addDaysISO,
  addMonthsISO,
  analyzeFinances,
  asCategory,
  compareShadows,
  formatDay,
  isISODate,
  isRecurrence,
  localISODate,
  runwayDate,
} from './finance';
import type { FinanceInput } from './finance';
import type { Commitment, Expense, Income, Recurrence } from '../types';

const todayDate = new Date(2026, 10, 28, 12);
const day = (offset: number): string => addDaysISO(localISODate(todayDate), offset);

const expense = (id: string, amountMinor: number, date = day(0)): Expense => ({
  id,
  amountMinor,
  category: 'Food',
  date,
  note: '',
  savedAt: 1,
});

const commitment = (
  id: string,
  amountMinor: number,
  dueDate: string,
  recurrence: Recurrence = 'none',
  paid = false,
): Commitment => ({ id, name: id, amountMinor, dueDate, recurrence, paid });

const income = (
  id: string,
  amountMinor: number,
  date: string,
  recurrence: Recurrence = 'none',
): Income => ({ id, name: id, amountMinor, date, recurrence, note: '' });

function analyze(overrides: Partial<FinanceInput> = {}) {
  return analyzeFinances({
    fundsMinor: 10_000,
    expenses: [],
    commitments: [],
    incomes: [],
    today: todayDate,
    ...overrides,
  });
}

describe('calendar dates and recurrence', () => {
  it('rejects impossible calendar dates', () => {
    expect(isISODate('2026-11-28')).toBe(true);
    expect(isISODate('2026-02-30')).toBe(false);
    expect(isISODate('2026-00-10')).toBe(false);
    expect(isISODate('not-a-date')).toBe(false);
    expect(formatDay(null)).toBe('No dated shortfall');
  });

  it('clamps monthly recurrence to the last valid day', () => {
    expect(addMonthsISO('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsISO('2028-01-31', 1)).toBe('2028-02-29');
    expect(isRecurrence('weekly')).toBe(true);
    expect(isRecurrence('daily')).toBe(false);
    expect(asCategory('nothing')).toBe('Other');
  });

  it('expands weekly commitments without counting past occurrences', () => {
    const result = analyze({
      commitments: [commitment('weekly', 3_000, day(-7), 'weekly')],
    });
    expect(result.timeline.some((entry) => entry.date === day(0))).toBe(true);
    expect(result.firstCommitmentShortfall?.date).toBe(day(21));
  });

  it('expands monthly income into later dates', () => {
    const result = analyze({
      fundsMinor: 5_000,
      incomes: [income('salary', 10_000, day(2), 'monthly')],
      commitments: [commitment('rent', 12_000, day(5))],
    });
    expect(result.allCovered).toBe(true);
    expect(result.timeline.some((entry) => entry.incomeIds.includes('salary'))).toBe(true);
  });
});

describe('authoritative integer-paise timeline', () => {
  it('handles empty data without inventing a shortfall', () => {
    const result = analyze();
    expect(result.timeline).toHaveLength(1);
    expect(result.projectedBalanceMinor).toBe(10_000);
    expect(result.firstShortfall).toBeNull();
    expect(result.allCovered).toBe(true);
    expect(result.commitmentsHaveData).toBe(false);
    expect(runwayDate({
      fundsMinor: 10_000,
      expenses: [],
      commitments: [],
      today: todayDate,
    })).toBeNull();
  });

  it('treats an exact tie as covered and one paise short as a shortfall', () => {
    expect(analyze({ commitments: [commitment('rent', 10_000, day(3))] }).allCovered).toBe(true);
    expect(analyze({ commitments: [commitment('rent', 10_001, day(3))] }).firstShortfall?.date).toBe(day(3));
  });

  it('does not let binary floating point create a false shortfall', () => {
    const result = analyze({
      fundsMinor: 30,
      expenses: [expense('a', 10), expense('b', 20)],
      commitments: [commitment('rent', 6_000, day(5))],
    });
    expect(result.timeline[0].closingMinor).toBe(0);
    expect(result.firstShortfall?.date).toBe(day(5));
  });

  it('applies income, then expenses, then commitments on the same date', () => {
    const result = analyze({
      fundsMinor: 5_000,
      incomes: [income('today-income', 10_000, day(3))],
      expenses: [expense('today-expense', 12_000, day(3))],
      commitments: [commitment('today-bill', 2_000, day(3))],
    });
    const entry = result.timeline.find((item) => item.date === day(3));
    expect(entry?.incomeMinor).toBe(10_000);
    expect(entry?.expenseMinor).toBe(12_000);
    expect(entry?.commitmentMinor).toBe(2_000);
    expect(entry?.closingMinor).toBe(1_000);
    expect(entry?.shortfallMinor).toBe(0);
  });

  it('does not double-count a paid commitment against a logged expense', () => {
    const result = analyze({
      expenses: [expense('paid-rent', 6_000, day(3))],
      commitments: [commitment('rent', 6_000, day(3), 'none', true)],
    });
    expect(result.firstShortfall).toBeNull();
    expect(result.upcomingCommitmentMinor).toBe(0);
    expect(result.outstandingCommitmentMinor).toBe(0);
  });

  it('adds dated income before later commitments', () => {
    const result = analyze({
      fundsMinor: 5_000,
      incomes: [income('salary', 10_000, day(2))],
      commitments: [commitment('rent', 12_000, day(5))],
    });
    expect(result.firstShortfall).toBeNull();
    expect(result.timeline.find((entry) => entry.date === day(2))?.closingMinor).toBe(15_000);
  });

  it('ignores negative, zero, duplicate and invalid records', () => {
    const result = analyze({
      expenses: [
        expense('dupe', 4_000, day(5)),
        expense('dupe', 4_000, day(5)),
        expense('negative', -2_000, day(2)),
        expense('zero', 0, day(2)),
        expense('invalid-date', 5_000, '2026-02-30'),
      ],
      commitments: [commitment('rent', 6_000, day(5))],
    });
    expect(result.eventCount).toBe(2);
    expect(result.firstShortfall).toBeNull();
    expect(result.timeline.find((entry) => entry.date === day(5))?.expenseIds).toEqual(['dupe']);
  });

  it('uses the supplied horizon and never double-adds the opening balance', () => {
    const result = analyze({
      horizonDays: 7,
      commitments: [commitment('rent', 1_000, day(2))],
    });
    expect(result.horizon).toBe(day(7));
    expect(result.timeline.find((entry) => entry.date === day(2))?.openingMinor).toBe(10_000);
    expect(result.projectedBalanceMinor).toBe(9_000);
  });
});

describe('hypothetical Spend Shadow scenarios', () => {
  it('counts a future-dated scenario from its own date', () => {
    const result = analyze({
      commitments: [commitment('rent', 6_000, day(10))],
      scenario: { amountMinor: 10_000, date: day(20), category: 'Other', note: '' },
    });
    expect(result.timeline.find((entry) => entry.date === day(0))?.closingMinor).toBe(10_000);
    expect(result.firstShortfall?.date).toBe(day(20));
  });

  it('clamps a past-dated scenario to today', () => {
    const result = analyze({
      commitments: [commitment('rent', 6_000, day(10))],
      scenario: { amountMinor: 12_000, date: day(-5), category: 'Other', note: '' },
    });
    expect(result.firstShortfall?.date).toBe(day(0));
  });

  it('compares baseline and scenario balance and affected commitments', () => {
    const base = analyze({ commitments: [commitment('rent', 6_000, day(10))] });
    const shadow = analyze({
      commitments: [commitment('rent', 6_000, day(10))],
      scenario: { amountMinor: 5_000, date: day(0), category: 'Other', note: '' },
    });
    const comparison = compareShadows(
      base,
      shadow,
      [commitment('rent', 6_000, day(10))],
      day(0),
    );
    expect(comparison.balanceDeltaMinor).toBe(-5_000);
    expect(comparison.shortfallAmountMinor).toBe(1_000);
    expect(comparison.firstAffectedDate).toBe(day(10));
    expect(comparison.affectedCommitments.map((item) => item.id)).toEqual(['rent']);
    expect(comparison.changed).toBe(true);
  });

  it('reports no affected bills when a purchase leaves coverage unchanged', () => {
    const base = analyze({ commitments: [commitment('rent', 6_000, day(10))] });
    const shadow = analyze({
      commitments: [commitment('rent', 6_000, day(10))],
      scenario: { amountMinor: 1_000, date: day(0), category: 'Other', note: '' },
    });
    const comparison = compareShadows(
      base,
      shadow,
      [commitment('rent', 6_000, day(10))],
      day(0),
    );
    expect(comparison.balanceDeltaMinor).toBe(-1_000);
    expect(comparison.affectedCommitments).toEqual([]);
    expect(comparison.firstAffectedDate).toBeNull();
  });
});
