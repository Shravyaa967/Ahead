import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Commitment } from '../types';
import { addDaysISO, todayISO } from '../lib/finance';
import { formatMinor, moneyError, parseBalance, parseSpend } from '../lib/money';
import { makeId } from '../lib/identity';

interface SetupStepProps {
  onComplete: (fundsMinor: number, commitment: Commitment) => void;
  onSkip: () => void;
}

export function SetupStep({ onComplete, onSkip }: SetupStepProps) {
  const [funds, setFunds] = useState('0');
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => addDaysISO(todayISO(), 7));
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const fundsMinor = parseBalance(funds);
    const amountMinor = parseSpend(amount);
    if (fundsMinor === null || amountMinor === null || !name.trim() || !date) {
      setError(`Add your available funds, ${moneyError('a bill amount')}, a name and a due date.`);
      return;
    }
    setError('');
    onComplete(fundsMinor, {
      id: makeId(),
      name: name.trim().slice(0, 120),
      amountMinor,
      dueDate: date,
      recurrence: 'none',
      paid: false,
    });
  };

  return (
    <section className="setup-step" aria-labelledby="setup-title" data-testid="setup-step">
      <span className="eyebrow">First, the shape of your month</span>
      <h2 id="setup-title">Set up your plan</h2>
      <p className="muted">
        Add what you have and one bill with a date. The coverage ribbon needs both to show anything useful.
      </p>
      <form onSubmit={submit} className="setup-form" noValidate>
        <label className="field">
          <span>Available funds</span>
          <input
            data-testid="setup-funds"
            type="text"
            inputMode="decimal"
            value={funds}
            onChange={(event) => setFunds(event.target.value)}
            aria-invalid={funds.trim().length > 0 && parseBalance(funds) === null}
          />
          <small>Zero is fine.</small>
        </label>
        <label className="field">
          <span>One upcoming bill</span>
          <input data-testid="setup-bill-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Rent" />
        </label>
        <label className="field">
          <span>Bill amount</span>
          <input
            data-testid="setup-bill-amount"
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder={formatMinor(0)}
            aria-invalid={amount.trim().length > 0 && parseSpend(amount) === null}
          />
        </label>
        <label className="field">
          <span>Due date</span>
          <input data-testid="setup-bill-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="submit" data-testid="setup-complete">Set up my plan</button>
          <button type="button" className="secondary" data-testid="setup-skip" onClick={onSkip}>I’ll add this later</button>
        </div>
      </form>
    </section>
  );
}
