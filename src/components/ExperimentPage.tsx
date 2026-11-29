import { useMemo, useState } from 'react';
import { useFlags } from '@flagsmith/flagsmith/react';
import { CONTROL_VALUE, FLAG_NAME, GUIDED_VALUE } from '../config';
import type { Arm, ConnectionStatus, Expense } from '../types';
import { addDaysISO, todayISO } from '../lib/finance';
import { formatMinor } from '../lib/money';
import { ExpenseForm } from './ExpenseCapture';
import type { ExpenseInput } from './ExpenseCapture';
import { ResultsPanel } from './ResultsPanel';

interface ExperimentPageProps {
  hasKey: boolean;
  connection: ConnectionStatus;
}

function makeSandboxData() {
  const date = addDaysISO(todayISO(), 14);
  const bill: Expense = {
    id: 'sandbox-bill',
    amountMinor: 250_000,
    category: 'Bills',
    date,
    note: '',
    savedAt: 0,
  };
  return {
    fundsMinor: 1_000_000,
    expenses: [bill],
    commitments: [{
      id: 'sandbox-rent',
      name: 'Rent',
      amountMinor: 250_000,
      dueDate: date,
      recurrence: 'none' as const,
      paid: false,
    }],
    incomes: [],
    today: new Date(),
  };
}

export function ExperimentPage({ hasKey, connection }: ExperimentPageProps) {
  const flags = useFlags([FLAG_NAME]);
  const observed = flags[FLAG_NAME];
  const served: Arm | null = observed
    ? ((observed.variant ?? observed.value) === GUIDED_VALUE ? GUIDED_VALUE : CONTROL_VALUE)
    : null;

  const [sandboxArm, setSandboxArm] = useState<Arm>(CONTROL_VALUE);
  const [sandboxCount, setSandboxCount] = useState(0);
  const sandboxFinance = useMemo(makeSandboxData, []);

  const versionCopy = !hasKey
    ? 'The experiment is off in this browser, so you are using the standard form.'
    : connection === 'connected' && served === GUIDED_VALUE
      ? 'You are using the amount-first form, with the running coverage note beside it.'
      : connection === 'connected'
        ? 'You are using the standard form: amount, category, date and note.'
        : 'The experiment is not available right now, so you are using the standard form.';

  return (
    <div className="view-stack experiment-page">
      <header className="view-heading">
        <div>
          <span className="eyebrow">Your experience</span>
          <h1>Two ways to record an expense</h1>
          <p className="muted">One is chosen for you. Both are shown here so you can see what is being compared.</p>
        </div>
      </header>

      <section className="version-section" aria-labelledby="version-title" data-testid="version-section">
        <h2 id="version-title">Your version</h2>
        <p data-testid="version-copy">{versionCopy}</p>
      </section>

      <section className="sandbox-section" aria-labelledby="sandbox-title" data-testid="sandbox-section">
        <div className="section-head">
          <div>
            <h2 id="sandbox-title">Compare both versions</h2>
            <p className="muted">This sandbox uses throwaway numbers. It never reads or changes your saved plan, and it sends nothing.</p>
          </div>
          <span className="pill">Sandbox</span>
        </div>
        <div className="segmented" role="group" aria-label="Choose a sandbox version">
          <button
            type="button"
            data-testid="sandbox-control"
            className={sandboxArm === CONTROL_VALUE ? 'active' : ''}
            aria-pressed={sandboxArm === CONTROL_VALUE}
            onClick={() => { setSandboxArm(CONTROL_VALUE); setSandboxCount(0); }}
          >
            Standard form
          </button>
          <button
            type="button"
            data-testid="sandbox-guided"
            className={sandboxArm === GUIDED_VALUE ? 'active' : ''}
            aria-pressed={sandboxArm === GUIDED_VALUE}
            onClick={() => { setSandboxArm(GUIDED_VALUE); setSandboxCount(0); }}
          >
            Amount-first form
          </button>
        </div>
        <div className="sandbox-card">
          <ExpenseForm
            key={sandboxArm}
            variant={sandboxArm}
            financeInput={sandboxFinance}
            onSave={(_input: ExpenseInput) => setSandboxCount((count) => count + 1)}
          />
          {sandboxCount > 0 && (
            <p className="sandbox-note" data-testid="sandbox-note">
              Sandbox only. Nothing was saved to your plan. Example funds stayed at {formatMinor(sandboxFinance.fundsMinor)}.
            </p>
          )}
        </div>
      </section>

      <section className="results-section" aria-labelledby="results-title">
        <h2 id="results-title">Live results</h2>
        <p className="muted">Figures come from a Flagsmith snapshot published with this site. If it is missing or old, nothing is shown.</p>
        <ResultsPanel />
      </section>

      <section className="privacy-section" aria-labelledby="privacy-title">
        <h2 id="privacy-title">What is measured</h2>
        <p>
          The test asks whether putting the amount first, with a live coverage note, helps people save an expense.
          A save counts once the entry is stored in this browser. A quick undo is watched as a guardrail.
          Amounts, categories, notes, dates and balances never leave the browser; only an anonymous visitor identifier and those event names reach Flagsmith.
        </p>
      </section>
    </div>
  );
}
