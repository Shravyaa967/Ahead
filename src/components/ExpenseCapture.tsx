import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useExperiment } from '@flagsmith/flagsmith/react';
import { CONTROL_VALUE, FLAG_NAME, GUIDED_VALUE } from '../config';
import type { Arm } from '../types';
import { todayISO } from '../lib/runway';
import type { Readiness } from '../lib/useExperimentReadiness';

export interface ExpenseInput {
  amount: number;
  category: string;
  date: string;
  note: string;
}

interface ExpenseCaptureProps {
  hasKey: boolean;
  readiness: Readiness;
  previewArm: Arm | null;
  onPreviewArmChange: (arm: Arm | null) => void;
  previewActive: boolean;
  onPreviewSimulate: () => void;
  onSave: (input: ExpenseInput) => void;
  runwayFor: (additionalSpend: number) => string;
  hasCommitments: boolean;
}

interface FormProps {
  guided: boolean;
  onSave: (input: ExpenseInput) => void;
  runwayFor: (additionalSpend: number) => string;
  hasCommitments: boolean;
}

function CaptureForm({ guided, onSave, runwayFor, hasCommitments }: FormProps) {
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [date, setDate] = useState(todayISO);
  const [note, setNote] = useState('');

  const parsedAmount = Number(amount);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const previewDate = useMemo(
    () => runwayFor(validAmount ? parsedAmount : 0),
    [runwayFor, validAmount, parsedAmount],
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!validAmount || !date) return;
    onSave({ amount: parsedAmount, category, date, note: note.trim() });
    setAmount('');
    setCategory('Food');
    setDate(todayISO());
    setNote('');
  };

  const amountField = (
    <label>
      Amount
      <input
        data-testid="amount-input"
        inputMode="decimal"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        placeholder="0.00"
        required
      />
    </label>
  );

  const categoryField = (
    <label>
      Category
      <select value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="Food">Food</option>
        <option value="Transport">Transport</option>
        <option value="Bills">Bills</option>
        <option value="Other">Other</option>
      </select>
    </label>
  );

  const dateField = (
    <label>
      Date
      <input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
    </label>
  );

  const noteField = (
    <label>
      Note (optional)
      <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional" maxLength={300} />
    </label>
  );

  return (
    <form
      className={`capture-form ${guided ? 'guided' : 'control'}`}
      data-arm={guided ? GUIDED_VALUE : CONTROL_VALUE}
      onSubmit={submit}
    >
      {guided ? (
        <>
          <div className="guided-intro">
            <span className="pill">Amount-first</span>
            <p>Start with what you spent. The dated runway updates as you type.</p>
          </div>
          {amountField}
          <div className="runway-preview" data-testid="runway-preview" aria-live="polite">
            <span className="runway-label">Live dated runway</span>
            <strong data-testid="runway-date" aria-atomic="true">{previewDate}</strong>
            <small>
              {hasCommitments
                ? `Includes ${validAmount ? `the ${parsedAmount} you are entering and ` : ''}your saved expenses and commitments.`
                : 'Add a commitment to see a dated runway.'}
            </small>
          </div>
          {categoryField}
          {dateField}
          {noteField}
        </>
      ) : (
        <>
          {categoryField}
          {dateField}
          {amountField}
          {noteField}
        </>
      )}
      <button type="submit" data-testid="save-expense" disabled={!validAmount}>
        Save expense
      </button>
    </form>
  );
}

function RemoteCapture(props: ExpenseCaptureProps) {
  const experiment = useExperiment(FLAG_NAME);
  const guided = experiment?.value === GUIDED_VALUE;
  return (
    <>
      <CaptureForm
        guided={guided}
        onSave={props.onSave}
        runwayFor={props.runwayFor}
        hasCommitments={props.hasCommitments}
      />
      <p className="assignment" data-testid="assignment">
        Your experience: <strong>{guided ? 'Guided' : 'Standard'}</strong>
      </p>
    </>
  );
}

/** The single useExperiment surface. It is mounted once per visitor identity. */
export function ExpenseCapture(props: ExpenseCaptureProps) {
  const preview = props.previewArm ?? CONTROL_VALUE;

  if (props.previewActive) {
    return (
      <>
        <div className="preview-banner" data-testid="local-preview">
          <strong>Local preview</strong>
          <span>No Flagsmith exposure, no events. This is a visual check only.</span>
          <div className="preview-buttons">
            <button
              type="button"
              onClick={() => props.onPreviewArmChange(CONTROL_VALUE)}
              aria-pressed={preview === CONTROL_VALUE}
            >
              Control
            </button>
            <button
              type="button"
              onClick={() => props.onPreviewArmChange(GUIDED_VALUE)}
              aria-pressed={preview === GUIDED_VALUE}
            >
              Guided
            </button>
            <button type="button" onClick={props.onPreviewSimulate}>
              Simulate save
            </button>
          </div>
        </div>
        <CaptureForm
          guided={preview === GUIDED_VALUE}
          onSave={props.onSave}
          runwayFor={props.runwayFor}
          hasCommitments={props.hasCommitments}
        />
        <p className="assignment" data-testid="assignment">
          Local preview: <strong>{preview === GUIDED_VALUE ? 'Guided' : 'Standard'}</strong>
        </p>
      </>
    );
  }

  if (!props.hasKey) {
    return (
      <>
        <CaptureForm
          guided={false}
          onSave={props.onSave}
          runwayFor={props.runwayFor}
          hasCommitments={props.hasCommitments}
        />
        <p className="assignment" data-testid="assignment">
          Local build: <strong>Standard</strong>
        </p>
      </>
    );
  }

  if (props.readiness === 'waiting') {
    return (
      <div className="loading-form" data-testid="form-loading" role="status">
        <span className="loading-shimmer" aria-hidden="true" />
        Checking your experience…
      </div>
    );
  }

  if (props.readiness === 'control') {
    return (
      <>
        <CaptureForm
          guided={false}
          onSave={props.onSave}
          runwayFor={props.runwayFor}
          hasCommitments={props.hasCommitments}
        />
        <p className="assignment" data-testid="assignment">
          Flagsmith unavailable: showing the <strong>standard</strong> form. This visit was not counted.
        </p>
      </>
    );
  }

  return <RemoteCapture {...props} />;
}
