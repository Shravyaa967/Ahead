import type { CATEGORIES } from './config';

export type Category = (typeof CATEGORIES)[number];

export interface Expense {
  id: string;
  amount: number;
  category: Category;
  date: string;
  note: string;
  savedAt: number;
}

export interface Commitment {
  id: string;
  name: string;
  amount: number;
  dueDate: string;
}

export type View = 'overview' | 'expenses' | 'commitments' | 'lab';
export type Arm = 'control' | 'guided';
export type ConnectionStatus = 'local' | 'connecting' | 'connected' | 'unavailable';
