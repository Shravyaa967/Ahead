import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SpendShadow } from './SpendShadow';
import { addDaysISO, analyzeFinances, compareShadows, formatDay, localISODate } from '../lib/finance';
import type { Commitment, ScenarioInput } from '../types';

const todayDate = new Date(2026, 10, 28, 12);
const today = localISODate(todayDate);
const dueDate = addDaysISO(today, 10);
const commitments: Commitment[] = [
  { id: 'rent', name: 'Rent', amountMinor: 6_000, dueDate, recurrence: 'none', paid: false },
];
const scenarioInput: ScenarioInput = {
  amountMinor: 5_000,
  date: today,
  category: 'Food',
  note: '',
};
const baseline = analyzeFinances({
  fundsMinor: 10_000,
  expenses: [],
  commitments,
  incomes: [],
  today: todayDate,
});
const scenario = analyzeFinances({
  fundsMinor: 10_000,
  expenses: [],
  commitments,
  incomes: [],
  today: todayDate,
  scenario: scenarioInput,
});
const comparison = compareShadows(baseline, scenario, commitments, today);

function renderShadow(onScenarioChange = vi.fn(), onConfirmSave = vi.fn()) {
  render(
    <SpendShadow
      baseline={baseline}
      comparison={comparison}
      commitments={commitments}
      today={today}
      onScenarioChange={onScenarioChange}
      onConfirmSave={onConfirmSave}
    />,
  );
  fireEvent.change(screen.getByTestId('shadow-amount'), { target: { value: '50' } });
  fireEvent.change(screen.getByTestId('shadow-date'), { target: { value: today } });
  return { onScenarioChange, onConfirmSave };
}

describe('SpendShadow', () => {
  it('shows the baseline and hypothetical outcome from the shared engine', () => {
    renderShadow();
    expect(screen.getByTestId('shadow-baseline-balance')).toHaveTextContent('₹40.00');
    expect(screen.getByTestId('shadow-scenario-balance')).toHaveTextContent('-₹10.00');
    expect(screen.getByTestId('shadow-shortfall')).toHaveTextContent(formatDay(dueDate));
    expect(screen.getByTestId('shadow-affected')).toHaveTextContent('Rent');
    expect(screen.getByText(/nothing from this comparison is sent anywhere/)).toBeInTheDocument();
    expect(screen.getAllByTestId('runway-ribbon')).toHaveLength(2);
  });

  it('never confirms a shadow without a second explicit action', () => {
    const { onConfirmSave } = renderShadow();
    const save = screen.getByTestId('shadow-save');
    expect(save).toBeEnabled();
    expect(onConfirmSave).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(screen.getByRole('dialog')).toHaveTextContent('Make this purchase real?');
    expect(onConfirmSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('confirm-action'));
    expect(onConfirmSave).toHaveBeenCalledWith(scenarioInput);
  });

  it('clears the scenario when Discard shadow is pressed', () => {
    const { onScenarioChange } = renderShadow();
    onScenarioChange.mockClear();
    fireEvent.click(screen.getByTestId('shadow-discard'));
    expect(onScenarioChange).toHaveBeenCalledWith(null);
  });

  it('calculates a past-dated shadow from today without changing the date input', () => {
    renderShadow();
    fireEvent.change(screen.getByTestId('shadow-date'), { target: { value: addDaysISO(today, -3) } });
    expect(screen.getByText(/calculated from today/)).toBeInTheDocument();
  });
});
