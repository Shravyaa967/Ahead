import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useExperiment } from '@flagsmith/flagsmith/react';
import { CONTROL_VALUE, FLAG_NAME, GUIDED_VALUE } from '../config';
import type { Arm } from '../types';
import { getExposedArm, rememberExposure } from '../lib/exposure';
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

function liveCapture(arm: Arm, props: ExpenseCaptureProps) {
  const guided = arm === GUIDED_VALUE;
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

/** The single useExperiment surface. It records one exposure per visitor. */
function ExposedCapture(props: ExpenseCaptureProps) {
  const experiment = useExperiment(FLAG_NAME);
  const arm: Arm = experiment?.value === GUIDED_VALUE ? GUIDED_VALUE : CONTROL_VALUE;
  if (experiment) rememberExposure(arm);
  return liveCapture(arm, props);
}

export function ExpenseCapture(props: ExpenseCaptureProps) {
  const preview = props.previewArm ?? CONTROL_VALUE;
  const exposedArm = getExposedArm();

  if (props.previewActive) {
    return (
      <>
        <div className="preview-banner" data-testid="review-banner">
          <strong>Review mode</strong>
          <span>Local only: no exposure or events. Saving still works in this browser.</span>
          <div className="preview-buttons">
            <button
              type="button"
              data-testid="form-review-off"
              onClick={() => props.onPreviewArmChange(null)}
              aria-pressed={props.previewArm === null}
            >
              Follow Flagsmith
            </button>
            <button
              type="button"
              data-testid="form-review-control"
              onClick={() => props.onPreviewArmChange(CONTROL_VALUE)}
              aria-pressed={preview === CONTROL_VALUE}
            >
              Standard
            </button>
            <button
              type="button"
              data-testid="form-review-guided"
              onClick={() => props.onPreviewArmChange(GUIDED_VALUE)}
              aria-pressed={preview === GUIDED_VALUE}
            >
              Guided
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
          Review: <strong>{preview === GUIDED_VALUE ? 'Guided' : 'Standard'}</strong>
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

  // Once this identity has been exposed, reuse the recorded arm without
  // mounting the experiment hook again. Switching review mode on and off
  // therefore cannot create a second exposure.
  return exposedArm ? liveCapture(exposedArm, props) : <ExposedCapture {...props} />;
}
