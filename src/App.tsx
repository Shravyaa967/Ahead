import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { CATEGORIES, GOAL_EVENT, GUARDRAIL_EVENT, QUICK_UNDO_WINDOW_MS } from './config';
import type { Category, Commitment, Expense, View } from './types';
import { ExpenseCapture } from './components/ExpenseCapture';
import type { ExpenseInput } from './components/ExpenseCapture';
import { ExperimentLab } from './components/ExperimentLab';
import { clearSentEventMemory, flushEvents, sendEventOnce } from './lib/events';
import { client, hasFlagsmithKey, isDevBuild } from './lib/flagsmith';
import { getIdentity, makeId, rotateIdentity } from './lib/identity';
import { formatDay, runwayDate, todayISO } from './lib/runway';
import {
  clearPlannerData,
  loadCommitments,
  loadExpenses,
  loadFunds,
  persistCommitments,
  persistExpenses,
  persistFunds,
} from './lib/storage';

const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'commitments', label: 'Commitments' },
  { id: 'lab', label: 'Experiment Lab' },
];

function asCategory(value: string): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : 'Other';
}

function money(value: number): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(value);
}

export default function App() {
  const [view, setView] = useState<View>('overview');
  const [identity, setIdentity] = useState(getIdentity);
  const [expenses, setExpenses] = useState<Expense[]>(loadExpenses);
  const [commitments, setCommitments] = useState<Commitment[]>(loadCommitments);
  const [funds, setFunds] = useState(loadFunds);
  const [fundsDraft, setFundsDraft] = useState(() => String(loadFunds()));
  const [previewArm, setPreviewArm] = useState<'control' | 'guided' | null>(null);
  const [previewMessage, setPreviewMessage] = useState('');
  const [commitmentName, setCommitmentName] = useState('');
  const [commitmentAmount, setCommitmentAmount] = useState('');
  const [commitmentDate, setCommitmentDate] = useState(todayISO);

  const previewAllowed = !hasFlagsmithKey || isDevBuild;
  const previewActive = previewAllowed && previewArm !== null;

  useEffect(() => {
    const onHide = () => flushEvents();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushEvents();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const runwayFor = useCallback(
    (additionalSpend: number) => {
      const safeAdditional = Number.isFinite(additionalSpend) ? Math.max(0, additionalSpend) : 0;
      return formatDay(
        runwayDate({
          funds: funds - safeAdditional,
          expenses,
          commitments,
        }),
      );
    },
    [funds, expenses, commitments],
  );

  const overviewRunway = useMemo(() => runwayFor(0), [runwayFor]);

  const saveExpense = useCallback(
    (input: ExpenseInput) => {
      const expense: Expense = {
        id: makeId(),
        amount: input.amount,
        category: asCategory(input.category),
        date: input.date,
        note: input.note,
        savedAt: Date.now(),
      };
      const next = [expense, ...expenses];
      setExpenses(next);
      persistExpenses(next);
      if (!previewActive) sendEventOnce(GOAL_EVENT);
      else setPreviewMessage('Saved locally in preview. No Flagsmith event was sent.');
    },
    [expenses, previewActive],
  );

  const undoExpense = useCallback(
    (expense: Expense) => {
      const next = expenses.filter((item) => item.id !== expense.id);
      setExpenses(next);
      persistExpenses(next);
      const withinWindow = Date.now() - expense.savedAt <= QUICK_UNDO_WINDOW_MS;
      if (withinWindow && !previewActive) sendEventOnce(GUARDRAIL_EVENT);
      else if (withinWindow) setPreviewMessage('Undone in preview. No Flagsmith event was sent.');
    },
    [expenses, previewActive],
  );

  const updateFunds = useCallback((raw: string) => {
    setFundsDraft(raw);
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      setFunds(parsed);
      persistFunds(parsed);
    }
  }, []);

  const addCommitment = (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(commitmentAmount);
    if (!commitmentName.trim() || !Number.isFinite(amount) || amount <= 0 || !commitmentDate) return;
    const next: Commitment[] = [
      ...commitments,
      { id: makeId(), name: commitmentName.trim(), amount, dueDate: commitmentDate },
    ];
    setCommitments(next);
    persistCommitments(next);
    setCommitmentName('');
    setCommitmentAmount('');
  };

  const removeCommitment = (id: string) => {
    const next = commitments.filter((item) => item.id !== id);
    setCommitments(next);
    persistCommitments(next);
  };

  const startNewVisitor = () => {
    clearPlannerData();
    clearSentEventMemory();
    const nextIdentity = rotateIdentity();
    setIdentity(nextIdentity);
    setExpenses([]);
    setCommitments([]);
    const zero = 0;
    setFunds(zero);
    setFundsDraft('0');
    persistFunds(zero);
    setPreviewArm(null);
    setPreviewMessage('');
    setView('overview');
    if (hasFlagsmithKey) void client.identify(nextIdentity).catch(() => undefined);
  };

  const capture = (
    <ExpenseCapture
      identity={identity}
      hasKey={hasFlagsmithKey}
      isDev={isDevBuild}
      previewArm={previewArm}
      onPreviewArmChange={setPreviewArm}
      previewActive={previewActive}
      onPreviewSimulate={() => setPreviewMessage('Preview save only. Nothing was stored and no event was sent.')}
      onSave={saveExpense}
      runwayFor={runwayFor}
      hasCommitments={commitments.length > 0}
    />
  );

  const expenseList = (
    <div className="card">
      <div className="card-head">
        <h2>Saved expenses</h2>
        <span className="count">{expenses.length}</span>
      </div>
      {expenses.length === 0 ? (
        <p className="empty">No expenses yet. Save one above to see it here.</p>
      ) : (
        <ul className="rows">
          {expenses.map((expense) => (
            <li key={expense.id} data-testid="expense-row" data-expense-id={expense.id}>
              <div>
                <strong>{money(expense.amount)}</strong>
                <span>{expense.category} · {expense.date}</span>
                {expense.note && <small>{expense.note}</small>}
              </div>
              <button type="button" className="link" data-testid="undo-expense" onClick={() => undoExpense(expense)}>
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}
      {previewMessage && <p className="preview-note" data-testid="preview-message">{previewMessage}</p>}
    </div>
  );

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">A</span>
          <div>
            <strong>Ahead</strong>
            <small>Know where your money runs out</small>
          </div>
        </div>
        <code className="identity-chip" data-testid="identity">{identity}</code>
      </header>

      <nav className="nav" aria-label="Main navigation">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`nav-${item.id}`}
            className={view === item.id ? 'active' : ''}
            onClick={() => setView(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <main>
        {view === 'overview' && (
          <section className="view-stack">
            <header className="view-heading">
              <div>
                <span className="eyebrow">Overview</span>
                <h1>Your money, dated.</h1>
                <p className="muted">Everything stays in this browser. No account, no sample data, no financial details sent to Flagsmith.</p>
              </div>
            </header>
            <div className="summary-grid">
              <div className="card stat">
                <span>Available funds</span>
                <strong data-testid="funds-total">{money(funds)}</strong>
                <label>
                  Update funds
                  <input
                    inputMode="decimal"
                    value={fundsDraft}
                    onChange={(event) => updateFunds(event.target.value)}
                    aria-label="Available funds"
                  />
                </label>
              </div>
              <div className="card stat">
                <span>Dated runway</span>
                <strong data-testid="overview-runway">{overviewRunway}</strong>
                <small>{commitments.length === 0 ? 'Add a commitment to get a date.' : `${commitments.length} commitment(s) included.`}</small>
              </div>
              <div className="card stat">
                <span>Saved expenses</span>
                <strong>{expenses.length}</strong>
                <small>{money(expenses.reduce((sum, item) => sum + item.amount, 0))} recorded</small>
              </div>
            </div>
            <div className="card">
              <h2>Record an expense</h2>
              {capture}
            </div>
            {expenseList}
          </section>
        )}

        {view === 'expenses' && (
          <section className="view-stack">
            <header className="view-heading">
              <div>
                <span className="eyebrow">Expenses</span>
                <h1>Guided capture</h1>
                <p className="muted">The form you are shown is decided by the Flagsmith experiment, with a safe control fallback.</p>
              </div>
            </header>
            <div className="card">
              <h2>New expense</h2>
              {capture}
            </div>
            {expenseList}
          </section>
        )}

        {view === 'commitments' && (
          <section className="view-stack">
            <header className="view-heading">
              <div>
                <span className="eyebrow">Commitments</span>
                <h1>What is already spoken for</h1>
                <p className="muted">Add the fixed costs that must be paid. They drive the dated runway preview.</p>
              </div>
            </header>
            <div className="card">
              <h2>Add a commitment</h2>
              <form className="inline-form" onSubmit={addCommitment}>
                <label>Name<input value={commitmentName} onChange={(event) => setCommitmentName(event.target.value)} required /></label>
                <label>Amount<input inputMode="decimal" value={commitmentAmount} onChange={(event) => setCommitmentAmount(event.target.value)} required /></label>
                <label>Due date<input type="date" value={commitmentDate} onChange={(event) => setCommitmentDate(event.target.value)} required /></label>
                <button type="submit">Add</button>
              </form>
            </div>
            <div className="card">
              <div className="card-head">
                <h2>Your commitments</h2>
                <span className="count">{commitments.length}</span>
              </div>
              {commitments.length === 0 ? (
                <p className="empty">No commitments yet. Add one to see when money runs out.</p>
              ) : (
                <ul className="rows">
                  {commitments.map((item) => (
                    <li key={item.id}>
                      <div>
                        <strong>{item.name}</strong>
                        <span>{money(item.amount)} · due {item.dueDate}</span>
                      </div>
                      <button type="button" className="link" onClick={() => removeCommitment(item.id)}>Remove</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {view === 'lab' && (
          <ExperimentLab
            identity={identity}
            hasKey={hasFlagsmithKey}
            previewAllowed={previewAllowed}
            previewArm={previewArm}
            onPreviewArmChange={setPreviewArm}
            onNewVisitor={startNewVisitor}
            onOpenForm={() => setView('overview')}
          />
        )}
      </main>
    </div>
  );
}
