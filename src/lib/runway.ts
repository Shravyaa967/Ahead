import type { Commitment, Expense } from '../types';

export interface RunwayInput {
  funds: number;
  expenses: Expense[];
  commitments: Commitment[];
  today?: Date;
}

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Money stops covering listed commitments on the first date when the remaining
 * balance after all expenses and every commitment due on or before that date is
 * negative; commitments already past are counted today, and an exact tie is still covered.
 */
export function runwayDate(input: RunwayInput): string | null {
  const { commitments, expenses, funds } = input;
  if (commitments.length === 0) return null;

  const today = input.today ?? new Date();
  const todayISO = isoDay(today);
  const spent = expenses.reduce((total, expense) => total + expense.amount, 0);
  const remaining = funds - spent;

  if (remaining <= 0) return todayISO;

  const due = new Map<string, number>();
  commitments.forEach((commitment) => {
    const day = commitment.dueDate < todayISO ? todayISO : commitment.dueDate;
    due.set(day, (due.get(day) ?? 0) + commitment.amount);
  });

  const days = Array.from(due.keys()).sort();

  const uncovered = days.find((_day, index) => {
    let running = funds - spent;
    for (let i = 0; i <= index; i += 1) running -= due.get(days[i]) ?? 0;
    return running < 0;
  });

  return uncovered ?? null;
}

export function formatDay(iso: string | null): string {
  if (!iso) return 'no dated runway yet';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function todayISO(): string {
  return isoDay(new Date());
}
