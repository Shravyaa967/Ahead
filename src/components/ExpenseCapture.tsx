import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useExperiment, useFlags } from '@flagsmith/flagsmith/react';
import { CATEGORIES, CONTROL_VALUE, FLAG_NAME, GUIDED_VALUE } from '../config';
import type { Arm } from '../types';
import { getExposedArm, rememberExposure } from '../lib/exposure';
import { formatMinor, parseSpend } from '../lib/money';
import { isISODate, todayISO } from '../lib/runway';
import type { Readiness } from '../lib/useExperimentReadiness';

export interface ExpenseInput {
  amountMinor: number;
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
  runwayFor: (additionalSpendMinor: number) => string;
  hasCommitments: boolean;
}

interface FormProps {
  guided: boolean;
  onSave: (input: ExpenseInput) => void;
  runwayFor: (additionalSpendMinor: number) => string;
  hasCommitments: boolean;
}

interface ResolvedCaptureProps extends ExpenseCaptureProps {
  storedArm: Arm;
}

function armFrom(value: unknown): Arm | null {
  return value === GUIDED_VALUE || value === CONTROL_VALUE ? value : null;
}

function CaptureForm({ guided, onSave, runwayFor, hasCommitments }: FormProps) {
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>('Food');
  const [date, setDate] = useState(todayISO);
  const [note, setNote] = useState('');

  const parsedAmount = parseSpend(amount);
  const amountInvalid = amount.trim().length > 0 && parsedAmount === null;
  const validAmount = parsedAmount !== null && isISODate(date);
  const previewDate = useMemo(
    () => runwayFor(validAmount ? parsedAmount! : 0),
    [runwayFor, validAmount, parsedAmount],
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!validAmount) return;
    onSave({ amountMinor: parsedAmount!, category, date, note: note.trim() });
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
        aria-invalid={amountInvalid}
        aria-describedby={amountInvalid ? 'amount-error' : undefined}
        required
      />
      {amountInvalid && (
        <small id="amount-error" className="field-error" role="alert">
          Enter an amount up to two decimals, for example 125.50.
        </small>
      )}
    </label>
  );

  const categoryField = (
    <label>
      Category
      <select value={category} onChange={(event) => setCategory(event.target.value)}>
        {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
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
                ? `Includes ${validAmount ? `the ${formatMinor(parsedAmount!)} you are entering and ` : ''}your saved expenses and commitments.`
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

function assignment(text: string) {
  return <p className="assignment" data-testid="assignment">{text}</p>;
}

function PreviewBanner({ props }: { props: ExpenseCaptureProps }) {
  const arm = props.previewArm ?? CONTROL_VALUE;
  return (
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
          aria-pressed={arm === CONTROL_VALUE}
        >
          Standard
        </button>
        <button
          type="button"
          data-testid="form-review-guided"
          onClick={() => props.onPreviewArmChange(GUIDED_VALUE)}
          aria-pressed={arm === GUIDED_VALUE}
        >
          Guided
        </button>
      </div>
    </div>
  );
}

function previewCapture(props: ExpenseCaptureProps) {
  return (
    <>
      <PreviewBanner props={props} />
      <CaptureForm
        guided={props.previewArm === GUIDED_VALUE}
        onSave={props.onSave}
        runwayFor={props.runwayFor}
        hasCommitments={props.hasCommitments}
      />
      {assignment(`Review: ${props.previewArm === GUIDED_VALUE ? 'Guided' : 'Standard'}`)}
    </>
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
      {assignment(`Your experience: ${guided ? 'Guided' : 'Standard'}`)}
    </>
  );
}

/**
 * A returning visitor: read the current served arm with useFlags only. This
 * never mounts the experiment hook, so a rollout change cannot double-expose.
 */
function ResolvedCapture({ storedArm, ...props }: ResolvedCaptureProps) {
  const flags = useFlags([FLAG_NAME]);
  const observed = flags[FLAG_NAME];
  const arm = armFrom(observed?.variant ?? observed?.value) ?? storedArm;
  return props.previewActive ? previewCapture(props) : liveCapture(arm, props);
}

/**
 * The single useExperiment surface. It stays mounted for the identity so a
 * review switch cannot create a second exposure. The served arm is read with
 * useFlags after exposure; that hook does not expose.
 */
function ExposedCapture(props: ExpenseCaptureProps) {
  const experiment = useExperiment(FLAG_NAME);
  const flags = useFlags([FLAG_NAME]);
  const initialArm = useRef<Arm | null>(null);

  const servedArm = armFrom(experiment?.value);
  const observed = flags[FLAG_NAME];
  const flagArm = armFrom(observed?.variant ?? observed?.value);
  const arm = flagArm ?? servedArm ?? CONTROL_VALUE;

  useEffect(() => {
    if (!servedArm) return;
    if (initialArm.current === null) initialArm.current = servedArm;
    rememberExposure(initialArm.current);
  }, [servedArm]);

  return props.previewActive ? previewCapture(props) : liveCapture(arm, props);
}

export function ExpenseCapture(props: ExpenseCaptureProps) {
  const storedArm = getExposedArm();

  if (!props.hasKey || props.readiness === 'control') {
    if (props.previewActive) return previewCapture(props);
    return (
      <>
        <CaptureForm
          guided={false}
          onSave={props.onSave}
          runwayFor={props.runwayFor}
          hasCommitments={props.hasCommitments}
        />
        {assignment(
          !props.hasKey
            ? 'Local build: Standard'
            : 'Flagsmith unavailable: showing the standard form. This visit was not counted.',
        )}
      </>
    );
  }

  // Review mode must never mount the live hook, even when flags are still
  // loading. The chosen form is local only until the visitor follows Flagsmith.
  if (props.previewActive) return previewCapture(props);

  if (props.readiness === 'waiting') {
    return (
      <div className="loading-form" data-testid="form-loading" role="status">
        <span className="loading-shimmer" aria-hidden="true" />
        Checking your experience…
      </div>
    );
  }

  // Once an arm is stored, never mount the experiment hook again. This covers
  // return visits, flag changes and a review switch back to Follow Flagsmith.
  if (storedArm) return <ResolvedCapture {...props} storedArm={storedArm} />;
  return <ExposedCapture {...props} />;
}
