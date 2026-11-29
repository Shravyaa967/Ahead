import type { CATEGORIES } from './config';

export type Category = (typeof CATEGORIES)[number];
export type Recurrence = 'none' | 'weekly' | 'monthly';
export type Arm = 'control' | 'guided';
export type ConnectionStatus = 'local' | 'connecting' | 'connected' | 'unavailable';
export type View = 'overview' | 'expenses' | 'commitments' | 'shadow' | 'experiment';

export interface Expense {
  id: string;
  amountMinor: number;
  category: Category;
  date: string;
  note: string;
  savedAt: number;
}

export interface Commitment {
  id: string;
  name: string;
  amountMinor: number;
  dueDate: string;
  recurrence: Recurrence;
  paid: boolean;
}

export interface Income {
  id: string;
  name: string;
  amountMinor: number;
  date: string;
  recurrence: Recurrence;
  note: string;
}

export interface ScenarioInput {
  amountMinor: number;
  date: string;
  category: Category;
  note: string;
}

export interface TimelineEntry {
  date: string;
  openingMinor: number;
  incomeMinor: number;
  expenseMinor: number;
  commitmentMinor: number;
  closingMinor: number;
  shortfallMinor: number;
  eventCount: number;
  incomeIds: string[];
  expenseIds: string[];
  commitmentIds: string[];
  incomeLabels: string[];
  expenseLabels: string[];
  commitmentLabels: string[];
}

export interface FinanceAnalysis {
  today: string;
  horizon: string;
  startingBalanceMinor: number;
  timeline: TimelineEntry[];
  firstShortfall: TimelineEntry | null;
  firstCommitmentShortfall: TimelineEntry | null;
  projectedBalanceMinor: number;
  upcomingCommitmentMinor: number;
  outstandingCommitmentMinor: number;
  recordedExpensesMinor: number;
  recordedIncomeMinor: number;
  eventCount: number;
  allCovered: boolean;
  commitmentsHaveData: boolean;
}

export interface ShadowComparison {
  baseline: FinanceAnalysis;
  scenario: FinanceAnalysis;
  scenarioDate: string;
  balanceDeltaMinor: number;
  affectedCommitments: Commitment[];
  firstAffectedDate: string | null;
  shortfallAmountMinor: number;
  changed: boolean;
}

export interface ResultArm {
  visitors: number;
  saves: number;
  rate: number | null;
}

export interface ExperimentResults {
  status: 'running' | 'complete';
  asOf: string;
  arms: Record<Arm, ResultArm>;
  winProbability: number | null;
  interval: [number, number] | null;
  lift: number | null;
  sampleRatioMismatch: boolean;
}
