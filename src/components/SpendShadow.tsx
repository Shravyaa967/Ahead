import { useEffect, useState } from 'react';
import { CATEGORIES } from '../config';
import type { Category, Commitment, FinanceAnalysis, ScenarioInput, ShadowComparison } from '../types';
import { asCategory, formatDay, isISODate } from '../lib/finance';
import { formatMinor, moneyError, parseSpend } from '../lib/money';
import { ConfirmDialog } from './ConfirmDialog';
import { RunwayRibbon } from './RunwayRibbon';

interface SpendShadowProps {
  baseline: FinanceAnalysis;
  comparison: ShadowComparison | null;
  commitments: Commitment[];
  today: string;
  onScenarioChange: (scenario: ScenarioInput | null) => void;
  onConfirmSave: (input: ScenarioInput) => void;
}

function shortfallCopy(date: string | null): string {
  return date ? formatDay(date) : 'No shortfall in this window';
}

export function SpendShadow({
  baseline,
  comparison,
  commitments,
  today,
  onScenarioChange,
  onConfirmSave,
}: SpendShadowProps) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<Category>('Food');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);

  const amountMinor = amount.trim() ? parseSpend(amount) : null;
  const invalid = amount.trim().length > 0 && amountMinor === null;
  const valid = amountMinor !== null && isISODate(date);
  const draft: ScenarioInput | null = valid
    ? { amountMinor: amountMinor as number, date, category, note: note.trim() }
    : null;

  useEffect(() => {
    onScenarioChange(draft);
  }, [draft?.amountMinor, draft?.date, draft?.category, draft?.note, onScenarioChange]);

  const clear = () => {
    setAmount('');
    setDate(today);
    setCategory('Food');
    setNote('');
    setConfirming(false);
    onScenarioChange(null);
  };

  const confirm = () => {
    if (!draft) return;
    onConfirmSave(draft);
    clear();
  };

  const scenario = comparison?.scenario ?? null;
  const affected = comparison?.affectedCommitments ?? [];
  const dueDateOf = (id: string) => commitments.find((item) => item.id === id)?.dueDate ?? '';

  return (
    <section className="shadow-section" aria-labelledby="shadow-title">
      <header className="view-heading">
        <div>
          <span className="eyebrow">Spend Shadow</span>
          <h1 id="shadow-title" data-testid="shadow-title">Before it becomes real</h1>
          <p className="muted">
            Try a purchase on paper. Nothing is saved until you say so, and nothing from this comparison is sent anywhere.
          </p>
        </div>
        <span className="pill">Hypothetical</span>
      </header>

      <div className="shadow-form">
        <label className="field">
          <span>What would you spend?</span>
          <input
            data-testid="shadow-amount"
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="0.00"
            aria-invalid={invalid}
            aria-describedby={invalid ? 'shadow-amount-error' : undefined}
          />
          {invalid && <small id="shadow-amount-error" className="field-error" role="alert">{moneyError('The amount')}</small>}
        </label>
        <label className="field">
          <span>When?</span>
          <input data-testid="shadow-date" type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="field">
          <span>Category</span>
          <select data-testid="shadow-category" value={category} onChange={(event) => setCategory(asCategory(event.target.value))}>
            {CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Note (optional)</span>
          <input data-testid="shadow-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} placeholder="Optional" />
        </label>
        <div className="form-actions">
          <button type="button" className="secondary" data-testid="shadow-discard" onClick={clear} disabled={!valid}>
            Discard shadow
          </button>
          <button type="button" data-testid="shadow-save" onClick={() => setConfirming(true)} disabled={!valid}>
            Save as expense
          </button>
        </div>
      </div>

      <div className="shadow-compare" data-testid="shadow-scenario" aria-live="polite">
        {!comparison || !scenario ? (
          <div className="shadow-empty" data-testid="shadow-empty">
            <h2>No shadow yet</h2>
            <p>Enter an amount above. Your saved plan stays exactly as it is while you compare.</p>
          </div>
        ) : (
          <>
            <div className="shadow-pair">
              <article className="shadow-side">
                <span className="eyebrow">As planned</span>
                <strong data-testid="shadow-baseline-balance">{formatMinor(baseline.projectedBalanceMinor)}</strong>
                <p>First uncovered day: {shortfallCopy(baseline.firstCommitmentShortfall?.date ?? null)}</p>
                <RunwayRibbon analysis={baseline} label="As planned" compact />
              </article>
              <article className={`shadow-side ${affected.length ? 'warning' : ''}`}>
                <span className="eyebrow">With this purchase</span>
                <strong data-testid="shadow-scenario-balance">{formatMinor(scenario.projectedBalanceMinor)}</strong>
                <p data-testid="shadow-shortfall">First uncovered day: {shortfallCopy(scenario.firstCommitmentShortfall?.date ?? null)}</p>
                <RunwayRibbon analysis={scenario} label="With this purchase" compact />
              </article>
            </div>

            <div className="shadow-details">
              <div>
                <span>Balance change</span>
                <strong className={comparison.balanceDeltaMinor < 0 ? 'negative' : ''}>
                  {formatMinor(Math.abs(comparison.balanceDeltaMinor))}
                  {comparison.balanceDeltaMinor < 0 ? ' less' : comparison.balanceDeltaMinor > 0 ? ' more' : ' unchanged'}
                </strong>
              </div>
              <div>
                <span>Shortfall amount</span>
                <strong>{comparison.shortfallAmountMinor > 0 ? formatMinor(comparison.shortfallAmountMinor) : 'None'}</strong>
              </div>
              <div>
                <span>Bills affected</span>
                <strong data-testid="shadow-affected-count">{affected.length}</strong>
              </div>
            </div>

            <div className="affected-list" data-testid="shadow-affected">
              <h2>Bills after this purchase</h2>
              {affected.length === 0 ? (
                <p>No outstanding bill loses coverage in this window.</p>
              ) : (
                <ul>
                  {affected.map((commitment) => (
                    <li key={commitment.id}>
                      <strong>{commitment.name}</strong>
                      <span>{formatMinor(commitment.amountMinor)} · due {formatDay(dueDateOf(commitment.id))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className="shadow-note-line">
              {date < today
                ? 'A past date is calculated from today. The shadow is still only on paper.'
                : `Modelled from ${formatDay(date)} through ${formatDay(scenario.horizon)}.`}
            </p>
          </>
        )}
      </div>

      {confirming && draft && (
        <ConfirmDialog
          title="Make this purchase real?"
          description={`This saves ${formatMinor(draft.amountMinor)} in ${draft.category} on ${formatDay(draft.date)}. It will stay in this browser and recalculate your ribbon.`}
          confirmLabel="Save expense"
          onConfirm={confirm}
          onCancel={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
