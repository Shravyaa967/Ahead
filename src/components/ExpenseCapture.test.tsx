import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ExpenseForm } from './ExpenseCapture';
import type { FinanceInput } from '../lib/finance';
import type { ExpenseInput } from './ExpenseCapture';

const date = '2026-12-05';
const financeInput: FinanceInput = {
  fundsMinor: 10_000,
  expenses: [],
  commitments: [{
    id: 'rent',
    name: 'Rent',
    amountMinor: 6_000,
    dueDate: date,
    recurrence: 'none',
    paid: false,
  }],
  incomes: [],
  today: new Date(2026, 11, 1, 12),
};

describe('ExpenseForm treatments', () => {
  it('gives the guided treatment amount first, chips and a dated coverage note', () => {
    const onSave = vi.fn<(input: ExpenseInput) => void>();
    render(<ExpenseForm variant="guided" financeInput={financeInput} onSave={onSave} />);

    const form = screen.getByTestId('expense-form');
    expect(form).toHaveAttribute('data-arm', 'guided');
    expect(screen.getAllByTestId('category-chip')).toHaveLength(4);
    expect(screen.getByTestId('coverage-sentence')).toHaveTextContent('Enter an amount');
    expect(screen.getByText(/coverage note updates as you type/i)).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('amount-input'), { target: { value: '50' } });
    fireEvent.change(screen.getByTestId('expense-date'), { target: { value: date } });
    expect(screen.getByTestId('coverage-sentence')).toHaveTextContent('stops covering listed commitments');
    fireEvent.click(screen.getByTestId('save-expense'));
    expect(onSave).toHaveBeenCalledWith({ amountMinor: 5_000, category: 'Food', date, note: '' });
  });

  it('keeps the control treatment as a plain amount, category, date, note form', () => {
    const onSave = vi.fn<(input: ExpenseInput) => void>();
    render(<ExpenseForm variant="control" financeInput={financeInput} onSave={onSave} />);

    expect(screen.getByTestId('expense-form')).toHaveAttribute('data-arm', 'control');
    expect(screen.queryByTestId('category-chip')).toBeNull();
    expect(screen.queryByTestId('coverage-sentence')).toBeNull();
    expect(screen.queryByTestId('runway-ribbon')).toBeNull();
    expect(screen.queryByText(/coverage note updates as you type/i)).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Category' })).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('amount-input'), { target: { value: '12.50' } });
    fireEvent.click(screen.getByTestId('save-expense'));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ amountMinor: 1_250 }));
  });

  it('refuses an invalid amount and seeds an edit without creating a new expense', () => {
    const onSave = vi.fn<(input: ExpenseInput) => void>();
    render(
      <ExpenseForm
        variant="control"
        financeInput={financeInput}
        onSave={onSave}
        initial={{ amountMinor: 1_250, category: 'Transport', date, note: 'Bus' }}
      />,
    );

    expect(screen.getByTestId('amount-input')).toHaveValue('12.5');
    expect(screen.getByTestId('expense-date')).toHaveValue(date);
    fireEvent.change(screen.getByTestId('amount-input'), { target: { value: '0x10' } });
    expect(screen.getByTestId('save-expense')).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('more than zero');
    expect(onSave).not.toHaveBeenCalled();
  });
});
