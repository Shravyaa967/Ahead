import { CATEGORIES } from '../config';
import type {
  Category,
  Commitment,
  Expense,
  FinanceAnalysis,
  Income,
  Recurrence,
  ScenarioInput,
  ShadowComparison,
  TimelineEntry,
} from '../types';
import { formatMinor, isValidMinor } from './money';

export const DEFAULT_HORIZON_DAYS = 365;
export const DAY_ORDER = ['income', 'expense', 'commitment'] as const;

export interface FinanceInput {
  fundsMinor: number;
  expenses: Expense[];
  commitments: Commitment[];
  incomes?: Income[];
  scenario?: ScenarioInput | null;
  today?: Date;
  horizonDays?: number;
}

export interface RunwayInput {
  fundsMinor: number;
  expenses: Expense[];
  commitments: Commitment[];
  incomes?: Income[];
  today?: Date;
}

type EventKind = (typeof DAY_ORDER)[number];

interface DatedEvent {
  id: string;
  sourceId: string;
  name: string;
  amountMinor: number;
  date: string;
  kind: EventKind;
}

interface MutableEntry extends TimelineEntry {
  incomes: DatedEvent[];
  expenses: DatedEvent[];
  commitments: DatedEvent[];
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/** Calendar date in the visitor's local timezone, not UTC. */
export function localISODate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

/** Strict calendar validation. Rejects impossible dates such as 2026-02-30. */
export function isISODate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function todayISO(): string {
  return localISODate(new Date());
}

export function formatDay(iso: string | null): string {
  if (!isISODate(iso)) return 'No dated shortfall';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

export function addDaysISO(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  const lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return lengths[month - 1];
}

export function addMonthsISO(iso: string, months: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const absolute = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(absolute / 12);
  const nextMonth = (absolute % 12) + 1;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth));
  return `${pad(nextYear, 4)}-${pad(nextMonth, 2)}-${pad(nextDay, 2)}`;
}

export function isRecurrence(value: unknown): value is Recurrence {
  return value === 'none' || value === 'weekly' || value === 'monthly';
}

export function asCategory(value: string): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : 'Other';
}

function recurrenceOf(value: Recurrence | undefined): Recurrence {
  return isRecurrence(value) ? value : 'none';
}

function nextOccurrence(date: string, recurrence: Recurrence): string | null {
  if (recurrence === 'weekly') return addDaysISO(date, 7);
  if (recurrence === 'monthly') return addMonthsISO(date, 1);
  return null;
}

function occurrenceDates(
  start: string,
  recurrence: Recurrence | undefined,
  today: string,
  horizon: string,
): string[] {
  if (!isISODate(start)) return [];
  const mode = recurrenceOf(recurrence);
  if (mode === 'none') return start >= today ? [start] : [];

  const dates: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor < today && guard < 20_000) {
    const next = nextOccurrence(cursor, mode);
    if (!next) return dates;
    cursor = next;
    guard += 1;
  }
  while (cursor <= horizon && guard < 20_000) {
    dates.push(cursor);
    const next = nextOccurrence(cursor, mode);
    if (!next) break;
    cursor = next;
    guard += 1;
  }
  return dates;
}

function futureHorizon(input: FinanceInput, today: string): string {
  const days = Number.isFinite(input.horizonDays)
    ? Math.max(1, Math.floor(input.horizonDays as number))
    : DEFAULT_HORIZON_DAYS;
  let horizon = addDaysISO(today, days);
  const candidates = [
    ...input.expenses.map((item) => item.date),
    ...input.commitments.filter((item) => !item.paid).map((item) => item.dueDate),
    ...(input.incomes ?? []).map((item) => item.date),
    input.scenario?.date,
  ];
  for (const candidate of candidates) {
    if (isISODate(candidate) && candidate > horizon) horizon = candidate;
  }
  return horizon;
}

function collectEvents(input: FinanceInput, today: string, horizon: string): DatedEvent[] {
  const events: DatedEvent[] = [];
  const seen = new Set<string>();
  const add = (event: DatedEvent) => {
    const key = `${event.kind}:${event.sourceId}:${event.date}`;
    if (seen.has(key)) return;
    seen.add(key);
    events.push(event);
  };

  input.expenses.forEach((expense) => {
    if (!isValidMinor(expense.amountMinor) || !isISODate(expense.date)) return;
    add({
      id: `${expense.id}-${expense.date}`,
      sourceId: expense.id,
      name: expense.category,
      amountMinor: expense.amountMinor,
      date: expense.date,
      kind: 'expense',
    });
  });

  (input.incomes ?? []).forEach((income) => {
    if (!isValidMinor(income.amountMinor)) return;
    occurrenceDates(income.date, income.recurrence, today, horizon).forEach((date) => {
      add({
        id: `${income.id}-${date}`,
        sourceId: income.id,
        name: income.name,
        amountMinor: income.amountMinor,
        date,
        kind: 'income',
      });
    });
  });

  input.commitments.forEach((commitment) => {
    if (commitment.paid || !isValidMinor(commitment.amountMinor)) return;
    const mode = recurrenceOf(commitment.recurrence);
    const dates = mode === 'none'
      ? (isISODate(commitment.dueDate) ? [commitment.dueDate < today ? today : commitment.dueDate] : [])
      : occurrenceDates(commitment.dueDate, mode, today, horizon);
    dates.forEach((date) => {
      add({
        id: `${commitment.id}-${date}`,
        sourceId: commitment.id,
        name: commitment.name,
        amountMinor: commitment.amountMinor,
        date,
        kind: 'commitment',
      });
    });
  });

  if (input.scenario && isValidMinor(input.scenario.amountMinor) && isISODate(input.scenario.date)) {
    add({
      id: 'scenario-shadow',
      sourceId: 'scenario-shadow',
      name: input.scenario.category,
      amountMinor: input.scenario.amountMinor,
      date: input.scenario.date < today ? today : input.scenario.date,
      kind: 'expense',
    });
  }

  return events;
}

function emptyEntry(date: string, openingMinor: number): MutableEntry {
  return {
    date,
    openingMinor,
    incomeMinor: 0,
    expenseMinor: 0,
    commitmentMinor: 0,
    closingMinor: openingMinor,
    shortfallMinor: 0,
    eventCount: 0,
    incomeIds: [],
    expenseIds: [],
    commitmentIds: [],
    incomeLabels: [],
    expenseLabels: [],
    commitmentLabels: [],
    incomes: [],
    expenses: [],
    commitments: [],
  };
}

function applyEvent(entry: MutableEntry, event: DatedEvent): void {
  entry.eventCount += 1;
  if (event.kind === 'income') {
    entry.incomeMinor += event.amountMinor;
    entry.incomeIds.push(event.sourceId);
    entry.incomeLabels.push(event.name);
    entry.incomes.push(event);
  } else if (event.kind === 'expense') {
    entry.expenseMinor += event.amountMinor;
    entry.expenseIds.push(event.sourceId);
    entry.expenseLabels.push(event.name);
    entry.expenses.push(event);
  } else {
    entry.commitmentMinor += event.amountMinor;
    entry.commitmentIds.push(event.sourceId);
    entry.commitmentLabels.push(event.name);
    entry.commitments.push(event);
  }
}

/**
 * The one authoritative financial calculation. Every amount is integer paise.
 * Within a day, income lands first, then expenses, then commitments. A day is
 * covered when its closing balance is zero or above; an exact tie is covered.
 */
export function analyzeFinances(input: FinanceInput): FinanceAnalysis {
  const today = input.today ? localISODate(input.today) : localISODate(new Date());
  const horizon = futureHorizon(input, today);
  const startingBalanceMinor = isValidMinor(input.fundsMinor, true) ? input.fundsMinor : 0;
  const events = collectEvents(input, today, horizon);

  const byDate = new Map<string, MutableEntry>();
  byDate.set(today, emptyEntry(today, startingBalanceMinor));
  events.forEach((event) => {
    if (event.date > horizon) return;
    if (!byDate.has(event.date)) byDate.set(event.date, emptyEntry(event.date, 0));
    applyEvent(byDate.get(event.date) as MutableEntry, event);
  });

  let balance = startingBalanceMinor;
  const timeline: TimelineEntry[] = [];
  Array.from(byDate.keys()).sort().forEach((date) => {
    const entry = byDate.get(date) as MutableEntry;
    entry.openingMinor = balance;
    entry.incomes.forEach((event) => { balance += event.amountMinor; });
    entry.expenses.forEach((event) => { balance -= event.amountMinor; });
    entry.commitments.forEach((event) => { balance -= event.amountMinor; });
    entry.closingMinor = balance;
    entry.shortfallMinor = Math.max(0, -balance);
    timeline.push({
      date: entry.date,
      openingMinor: entry.openingMinor,
      incomeMinor: entry.incomeMinor,
      expenseMinor: entry.expenseMinor,
      commitmentMinor: entry.commitmentMinor,
      closingMinor: entry.closingMinor,
      shortfallMinor: entry.shortfallMinor,
      eventCount: entry.eventCount,
      incomeIds: [...entry.incomeIds],
      expenseIds: [...entry.expenseIds],
      commitmentIds: [...entry.commitmentIds],
      incomeLabels: [...entry.incomeLabels],
      expenseLabels: [...entry.expenseLabels],
      commitmentLabels: [...entry.commitmentLabels],
    });
  });

  const firstShortfall = timeline.find((entry) => entry.shortfallMinor > 0) ?? null;
  const firstCommitmentShortfall =
    timeline.find((entry) => entry.commitmentMinor > 0 && entry.shortfallMinor > 0) ?? null;
  const upcomingCommitmentMinor = timeline.reduce((sum, entry) => sum + entry.commitmentMinor, 0);
  const outstandingCommitmentMinor = input.commitments.reduce((sum, commitment) => {
    if (commitment.paid || !isValidMinor(commitment.amountMinor)) return sum;
    return sum + commitment.amountMinor;
  }, 0);
  const recordedExpensesMinor = input.expenses.reduce(
    (sum, expense) => sum + (isValidMinor(expense.amountMinor) ? expense.amountMinor : 0),
    0,
  );
  const recordedIncomeMinor = (input.incomes ?? []).reduce(
    (sum, income) => sum + (isValidMinor(income.amountMinor) ? income.amountMinor : 0),
    0,
  );

  return {
    today,
    horizon,
    startingBalanceMinor,
    timeline,
    firstShortfall,
    firstCommitmentShortfall,
    projectedBalanceMinor: balance,
    upcomingCommitmentMinor,
    outstandingCommitmentMinor,
    recordedExpensesMinor,
    recordedIncomeMinor,
    eventCount: events.length,
    allCovered: firstCommitmentShortfall === null,
    commitmentsHaveData: input.commitments.some((commitment) => !commitment.paid),
  };
}

/** Dated runway used by the guided capture preview and the overview. */
export function runwayDate(input: RunwayInput): string | null {
  const hasOutstanding = input.commitments.some((commitment) => !commitment.paid);
  if (!hasOutstanding) return null;
  const analysis = analyzeFinances({ ...input, incomes: input.incomes ?? [], scenario: null });
  return analysis.firstCommitmentShortfall?.date ?? null;
}

export function compareShadows(
  baseline: FinanceAnalysis,
  scenario: FinanceAnalysis,
  commitments: Commitment[],
  scenarioDate: string,
): ShadowComparison {
  const baseByDate = new Map(baseline.timeline.map((entry) => [entry.date, entry]));
  const affectedIds = new Set<string>();
  let firstAffectedDate: string | null = null;

  scenario.timeline.forEach((entry) => {
    if (entry.date < scenarioDate) return;
    const before = baseByDate.get(entry.date);
    const beforeShortfall = before?.shortfallMinor ?? 0;
    const worsened = entry.shortfallMinor > beforeShortfall;
    if (!entry.commitmentIds.length || !worsened) return;
    entry.commitmentIds.forEach((id) => affectedIds.add(id));
    if (worsened && !firstAffectedDate) firstAffectedDate = entry.date;
  });

  const affectedCommitments = commitments.filter(
    (commitment) => !commitment.paid && affectedIds.has(commitment.id),
  );
  const balanceDeltaMinor = scenario.projectedBalanceMinor - baseline.projectedBalanceMinor;
  const beforeDate = baseline.firstCommitmentShortfall?.date ?? null;
  const afterDate = scenario.firstCommitmentShortfall?.date ?? null;

  return {
    baseline,
    scenario,
    scenarioDate,
    balanceDeltaMinor,
    affectedCommitments,
    firstAffectedDate,
    shortfallAmountMinor: scenario.firstShortfall?.shortfallMinor ?? 0,
    changed: balanceDeltaMinor !== 0 || beforeDate !== afterDate,
  };
}

export function describeCoverage(analysis: FinanceAnalysis): string {
  if (!analysis.commitmentsHaveData) return 'Add a bill to see your dated runway.';
  if (analysis.allCovered) return 'With this expense your money still covers every listed commitment.';
  return `With this expense your money stops covering listed commitments on ${formatDay(analysis.firstCommitmentShortfall?.date ?? null)}.`;
}

export function formatMoneyLabel(minor: number): string {
  return formatMinor(minor);
}
