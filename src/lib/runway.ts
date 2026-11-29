import type { Commitment, Expense } from '../types';
import { isValidMinor } from './money';

export interface RunwayInput {
  fundsMinor: number;
  expenses: Expense[];
  commitments: Commitment[];
  today?: Date;
}

export function isISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/** Calendar date in the visitor's local timezone, not UTC. */
export function localISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function balanceMinor(value: unknown): number {
  return isValidMinor(value, true) ? value : 0;
}

function positiveMinor(value: unknown): number {
  return isValidMinor(value) ? value : 0;
}

function addToDay(map: Map<string, number>, day: string, amount: number): void {
  if (!isISODate(day) || amount <= 0) return;
  map.set(day, (map.get(day) ?? 0) + amount);
}

/**
 * Money stops covering listed commitments on the first commitment date when
 * remaining funds, minus expenses dated on or before that date and every
 * commitment due on or before it, becomes negative. Past commitments are
 * counted today, and an exact tie is still covered. Amounts are integer paise.
 */
export function runwayDate(input: RunwayInput): string | null {
  const { commitments, expenses } = input;
  if (commitments.length === 0) return null;

  const fundsMinor = balanceMinor(input.fundsMinor);
  const todayISO = localISODate(input.today ?? new Date());
  const expenseDays = new Map<string, number>();
  expenses.forEach((expense) => addToDay(expenseDays, expense.date, positiveMinor(expense.amountMinor)));

  const spentTodayAndEarlier = Array.from(expenseDays.entries()).reduce(
    (sum, [day, amount]) => (day <= todayISO ? sum + amount : sum),
    0,
  );
  if (fundsMinor - spentTodayAndEarlier <= 0) return todayISO;

  const dueDays = new Map<string, number>();
  commitments.forEach((commitment) => {
    addToDay(dueDays, commitment.dueDate < todayISO ? todayISO : commitment.dueDate, positiveMinor(commitment.amountMinor));
  });

  const futureExpenseDays = Array.from(expenseDays.keys())
    .filter((day) => day > todayISO)
    .sort();
  const commitmentDays = Array.from(dueDays.keys()).sort();
  let spent = spentTodayAndEarlier;
  let committed = 0;
  let expenseIndex = 0;

  for (const day of commitmentDays) {
    while (expenseIndex < futureExpenseDays.length && futureExpenseDays[expenseIndex] <= day) {
      spent += expenseDays.get(futureExpenseDays[expenseIndex]) ?? 0;
      expenseIndex += 1;
    }
    committed += dueDays.get(day) ?? 0;
    if (fundsMinor - spent - committed < 0) return day;
  }

  return null;
}

export function formatDay(iso: string | null): string {
  if (!iso || !isISODate(iso)) return 'no dated runway yet';
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return 'no dated runway yet';
  }
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

export function todayISO(): string {
  return localISODate(new Date());
}
