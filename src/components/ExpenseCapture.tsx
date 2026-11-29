import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useExperiment, useFlags } from '@flagsmith/flagsmith/react';
import { CATEGORIES, CONTROL_VALUE, FLAG_NAME, GUIDED_VALUE } from '../config';
import type { Arm, Category } from '../types';
import { describeCoverage, analyzeFinances, todayISO } from '../lib/finance';
import { formatMinor, moneyError, parseSpend } from '../lib/money';
import { getExposedArm, rememberExposure } from '../lib/exposure';
import type { Readiness } from '../lib/useExperimentReadiness';
import type { FinanceInput } from '../lib/finance';
import { RunwayRibbon } from './RunwayRibbon';

export interface ExpenseInput {
  amountMinor: number;
  category: Category;
  date: string;
  note: string;
}

interface ExpenseSheetProps {
  open: boolean;
  hasKey: boolean;
  readiness: Readiness;
  connected: boolean;
  financeInput: FinanceInput;
  onClose: () => void;
  onSave: (input: ExpenseInput) => void;
}

interface FormProps {
  variant: Arm;
  financeInput: FinanceInput;
  onSave: (input: ExpenseInput) => void;
  initial?: ExpenseInput;
}

function flagArm(value: unknown): Arm {
  return value === GUIDED_VALUE ? GUIDED_VALUE : CONTROL_VALUE;
}

function mostUsedCategory(expenses: FinanceInput['expenses']): Category {
  const counts = new Map<Category, number>();
  expenses.forEach((expense) => counts.set(expense.category, (counts.get(expense.category) ?? 0) + 1));
  let best: Category = 'Food';
  let bestCount = 0;
  counts.forEach((count, category) => {
    if (count > bestCount) {
      best = category;
      bestCount = count;
    }
  });
  return best;
}

/** Pure form. The sandbox uses this with throwaway data and never calls the experiment hook. */
export function ExpenseForm({ variant, financeInput, onSave, initial }: FormProps) {
  const guided = variant === GUIDED_VALUE;
  const [amount, setAmount] = useState(() => initial ? String(initial.amountMinor / 100) : '');
  const [category, setCategory] = useState<Category>(() =>
    initial?.category ?? (guided ? mostUsedCategory(financeInput.expenses) : 'Food'),
  );
  const [date, setDate] = useState(() => initial?.date ?? todayISO());
  const [note, setNote] = useState(() => initial?.note ?? '');
  const [showNote, setShowNote] = useState(Boolean(initial?.note));
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (guided) amountRef.current?.focus();
  }, [guided]);

  const amountMinor = parseSpend(amount);
  const invalid = amount.trim().length > 0 && amountMinor === null;

  const preview = useMemo(() => {
    if (amountMinor === null) return null;
    return analyzeFinances({
      ...financeInput,
      scenario: { amountMinor, date, category, note: '' },
    });
  }, [amountMinor, category, date, financeInput]);
  const sentence = preview ? describeCoverage(preview) : 'Enter an amount to see what changes.';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (amountMinor === null) return;
    onSave({ amountMinor, category, date, note: note.trim() });
  };

  return (
    <form
      className={`expense-form ${guided ? 'guided' : 'control'}`}
      data-arm={variant}
      data-testid="expense-form"
      onSubmit={submit}
      noValidate
    >
      {guided && (
        <p className="form-lead" data-testid="form-lead">
          Start with what you spent. The coverage note updates as you type.
        </p>
      )}

      <label className="field amount-field">
        <span>Amount</span>
        <input
          ref={amountRef}
          data-testid="amount-input"
          type="text"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          placeholder="0.00"
          aria-invalid={invalid}
          aria-describedby={invalid ? 'amount-error' : undefined}
        />
        {invalid && <small id="amount-error" className="field-error" role="alert">{moneyError('The amount')}</small>}
      </label>

      {guided ? (
        <fieldset className="chip-field">
          <legend>Category</legend>
          <div className="chip-row">
            {CATEGORIES.map((item) => (
              <button
                key={item}
                type="button"
                data-testid="category-chip"
                className={`chip ${category === item ? 'selected' : ''}`}
                aria-pressed={category === item}
                onClick={() => setCategory(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </fieldset>
      ) : (
        <label className="field">
          <span>Category</span>
          <select value={category} onChange={(event) => setCategory(asCategoryValue(event.target.value))}>
            {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
      )}

      <label className="field">
        <span>Date</span>
        <input data-testid="expense-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
      </label>

      {guided ? (
        <div className="note-collapse">
          <button type="button" className="link-button" onClick={() => setShowNote((value) => !value)} aria-expanded={showNote}>
            {showNote ? 'Hide note' : 'Add a note'}
          </button>
          {showNote && (
            <label className="field">
              <span>Note (optional)</span>
              <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="Optional" />
            </label>
          )}
        </div>
      ) : (
        <label className="field">
          <span>Note (optional)</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="Optional" />
        </label>
      )}

      {guided && (
        <div className="guided-coverage" aria-live="polite">
          <p className="coverage-sentence" data-testid="coverage-sentence">{sentence}</p>
          {preview && <RunwayRibbon analysis={preview} label="With this expense" compact />}
        </div>
      )}

      <div className="form-actions">
        <button type="submit" data-testid="save-expense" disabled={amountMinor === null}>
          Save expense
        </button>
      </div>
    </form>
  );
}

function asCategoryValue(value: string): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : 'Food';
}

type BrightFormProps = Omit<FormProps, 'variant'> & { connected: boolean };

function ExposedForm({ connected, ...formProps }: BrightFormProps) {
  const flag = useExperiment(FLAG_NAME);
  const variant = flagArm(flag?.variant ?? flag?.value);
  const pinned = useRef<Arm | null>(null);
  if (pinned.current === null) pinned.current = variant;

  useEffect(() => {
    if (connected && flag) rememberExposure(pinned.current as Arm);
  }, [connected, flag]);

  return <ExpenseForm variant={pinned.current} {...formProps} />;
}

function StoredForm({ storedArm, connected, ...formProps }: BrightFormProps & { storedArm: Arm }) {
  const flags = useFlags([FLAG_NAME]);
  const observed = flags[FLAG_NAME];
  const served = observed ? flagArm(observed.variant ?? observed.value) : null;
  const variant = connected && served ? served : storedArm;
  return <ExpenseForm variant={variant} {...formProps} />;
}

function LiveForm(props: ExpenseSheetProps) {
  const storedArm = getExposedArm();

  if (storedArm) {
    return <StoredForm storedArm={storedArm} connected={props.connected} financeInput={props.financeInput} onSave={props.onSave} />;
  }
  if (!props.hasKey || props.readiness === 'control') {
    return <ExpenseForm variant={CONTROL_VALUE} financeInput={props.financeInput} onSave={props.onSave} />;
  }
  if (props.readiness === 'waiting') {
    return (
      <div className="loading-form" data-testid="form-loading" role="status">
        <span className="loading-shimmer" aria-hidden="true" />
        Preparing your form…
      </div>
    );
  }
  return <ExposedForm connected={props.connected} financeInput={props.financeInput} onSave={props.onSave} />;
}

export function ExpenseSheet({ open, onClose, ...formProps }: ExpenseSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="sheet-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" data-testid="expense-sheet">
        <div className="sheet-head">
          <div>
            <span className="eyebrow">New entry</span>
            <h2 id="sheet-title">Record an expense</h2>
            <p className="muted">Your entry stays in this browser.</p>
          </div>
          <button ref={closeRef} type="button" className="icon-button" data-testid="sheet-close" onClick={onClose} aria-label="Close expense form">
            Close
          </button>
        </div>
        <LiveForm open={open} onClose={onClose} {...formProps} />
      </div>
    </div>
  );
}

export function formatSavedAmount(minor: number): string {
  return formatMinor(minor);
}
