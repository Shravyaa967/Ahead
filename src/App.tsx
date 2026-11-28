import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  CATEGORIES,
  EXPERIMENT_DASHBOARD_URL,
  EXPERIMENT_RESULT_URL,
  GOAL_EVENT,
  GUARDRAIL_EVENT,
  QUICK_UNDO_WINDOW_MS,
} from './config';
import type { Category, Commitment, ConnectionStatus, Expense, View } from './types';
import { ExpenseCapture } from './components/ExpenseCapture';
import type { ExpenseInput } from './components/ExpenseCapture';
import { ExperimentLab } from './components/ExperimentLab';
import { ConfirmDialog } from './components/ConfirmDialog';
import { clearSentEventMemory, flushEventsSafely, sendEventOnce } from './lib/events';
import { client, hasFlagsmithKey, isDevBuild } from './lib/flagsmith';
import { getIdentity, makeId, rotateIdentity } from './lib/identity';
import { formatDay, runwayDate, todayISO } from './lib/runway';
import { useExperimentReadiness } from './lib/useExperimentReadiness';
import {
  clearPlannerData,
  loadCommitments,
  loadExpenses,
  loadFunds,
  persistCommitments,
  persistExpenses,
  persistFunds,
  storageWriteBlocked,
} from './lib/storage';

const VIEWS: { id: View; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'commitments', label: 'Commitments' },
  { id: 'lab', label: 'Experiment Lab' },
];

const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  local: 'Local mode',
  connecting: 'Checking experiment',
  connected: 'Experiment active',
  unavailable: 'Standard fallback',
};

function asCategory(value: string): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : 'Other';
}

function money(value: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value);
}

export default function App() {
  const [view, setView] = useState<View>('overview');
  const [identity, setIdentity] = useState(getIdentity);
  const [expenses, setExpenses] = useState<Expense[]>(loadExpenses);
  const [commitments, setCommitments] = useState<Commitment[]>(loadCommitments);
  const [funds, setFunds] = useState(loadFunds);
  const [fundsDraft, setFundsDraft] = useState(() => String(funds));
  const [fundsError, setFundsError] = useState('');
  const [previewArm, setPreviewArm] = useState<'control' | 'guided' | null>(null);
  const [previewMessage, setPreviewMessage] = useState('');
  const [expenseFilter, setExpenseFilter] = useState<'all' | Category>('all');
  const [commitmentName, setCommitmentName] = useState('');
  const [commitmentAmount, setCommitmentAmount] = useState('');
  const [commitmentDate, setCommitmentDate] = useState(todayISO);
  const [commitmentError, setCommitmentError] = useState('');
  const [storageBlocked, setStorageBlocked] = useState(storageWriteBlocked);
  const [announcement, setAnnouncement] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState<{ id: string; name: string } | null>(null);
  const [resetRequested, setResetRequested] = useState(false);

  const previewAllowed = !hasFlagsmithKey || isDevBuild;
  const previewActive = previewAllowed && previewArm !== null;
  const readiness = useExperimentReadiness(identity);
  const connection: ConnectionStatus = !hasFlagsmithKey
    ? 'local'
    : readiness === 'ready'
      ? 'connected'
      : readiness === 'control'
        ? 'unavailable'
        : 'connecting';
  // Conversions are only attributable when the form recorded a real exposure.
  const canMeasure = connection === 'connected' && !previewActive;

  useEffect(() => {
    const onHide = () => flushEventsSafely();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushEventsSafely();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(() => persistExpenses(expenses), [expenses]);
  useEffect(() => persistCommitments(commitments), [commitments]);
  useEffect(() => persistFunds(funds), [funds]);
  useEffect(() => setStorageBlocked(storageWriteBlocked()), [expenses, commitments, funds]);
  useEffect(() => {
    if (!announcement) return undefined;
    const timer = window.setTimeout(() => setAnnouncement(''), 4000);
    return () => window.clearTimeout(timer);
  }, [announcement]);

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
  const sortedCommitments = useMemo(
    () => [...commitments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [commitments],
  );
  const commitmentTotal = useMemo(
    () => commitments.reduce((sum, item) => sum + item.amount, 0),
    [commitments],
  );
  const today = todayISO();
  const upcomingCommitments = useMemo(
    () => sortedCommitments.filter((item) => item.dueDate >= today),
    [sortedCommitments, today],
  );
  const upcomingTotal = useMemo(
    () => upcomingCommitments.reduce((sum, item) => sum + item.amount, 0),
    [upcomingCommitments],
  );
  const nextCommitment = upcomingCommitments[0];
  const spentTotal = useMemo(
    () => expenses.reduce((sum, item) => sum + item.amount, 0),
    [expenses],
  );
  const visibleExpenses = useMemo(
    () =>
      expenses
        .filter((item) => expenseFilter === 'all' || item.category === expenseFilter)
        .sort((a, b) => b.date.localeCompare(a.date) || b.savedAt - a.savedAt),
    [expenses, expenseFilter],
  );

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
      setExpenses((previous) => [expense, ...previous]);
      if (canMeasure) {
        sendEventOnce(GOAL_EVENT);
        setAnnouncement('Expense saved. Your coverage date has been updated.');
      } else if (previewActive) {
        setPreviewMessage('Saved locally in preview. No Flagsmith event was sent.');
      } else {
        setAnnouncement('Expense saved locally. This visit is not counted in the experiment.');
      }
    },
    [canMeasure, previewActive],
  );

  const undoExpense = useCallback(
    (expense: Expense) => {
      setExpenses((previous) => previous.filter((item) => item.id !== expense.id));
      const withinWindow = Date.now() - expense.savedAt <= QUICK_UNDO_WINDOW_MS;
      if (withinWindow && canMeasure) {
        sendEventOnce(GUARDRAIL_EVENT);
        setAnnouncement('Expense undone.');
      } else if (withinWindow && previewActive) {
        setPreviewMessage('Undone in preview. No Flagsmith event was sent.');
      } else {
        setAnnouncement('Expense undone. This visit is not counted in the experiment.');
      }
    },
    [canMeasure, previewActive],
  );

  const updateFunds = useCallback((raw: string) => {
    setFundsDraft(raw);
    const trimmed = raw.trim();
    const parsed = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(parsed) && parsed >= 0) {
      setFundsError('');
      setFunds(parsed);
    } else {
      setFundsError('Enter a non-negative amount.');
    }
  }, []);

  const addCommitment = (event: FormEvent) => {
    event.preventDefault();
    const amount = Number(commitmentAmount);
    if (!commitmentName.trim() || !Number.isFinite(amount) || amount <= 0 || !commitmentDate) {
      setCommitmentError('Add a name, a positive amount and a due date.');
      return;
    }
    setCommitmentError('');
    setCommitments((previous) => [
      ...previous,
      { id: makeId(), name: commitmentName.trim(), amount, dueDate: commitmentDate },
    ]);
    setCommitmentName('');
    setCommitmentAmount('');
    setAnnouncement('Commitment added. Your coverage date has been recalculated.');
  };

  const removeCommitment = (id: string) => {
    const target = commitments.find((item) => item.id === id);
    if (target) setPendingRemoval({ id, name: target.name });
  };

  const confirmRemoval = () => {
    if (!pendingRemoval) return;
    setCommitments((previous) => previous.filter((item) => item.id !== pendingRemoval.id));
    setAnnouncement(`${pendingRemoval.name} removed. Your coverage date has been recalculated.`);
    setPendingRemoval(null);
  };

  const startNewVisitor = () => {
    setResetRequested(true);
  };

  const confirmNewVisitor = () => {
    setResetRequested(false);
    clearPlannerData();
    clearSentEventMemory();
    const nextIdentity = rotateIdentity();
    setIdentity(nextIdentity);
    setExpenses([]);
    setCommitments([]);
    setFunds(0);
    setFundsDraft('0');
    setFundsError('');
    setExpenseFilter('all');
    setPreviewArm(null);
    setPreviewMessage('');
    setView('overview');
    setAnnouncement('New visitor started. Local planner data was cleared.');
    if (hasFlagsmithKey) void client.identify(nextIdentity).catch(() => undefined);
  };

  // One mounted instance per visitor identity: switching views or opening the
  // Lab cannot create a second experiment exposure.
  const capture = (
    <ExpenseCapture
      key={identity}
      hasKey={hasFlagsmithKey}
      readiness={readiness}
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
        <label className="compact-filter">
          <span className="sr-only">Filter expenses by category</span>
          <select value={expenseFilter} onChange={(event) => setExpenseFilter(event.target.value as 'all' | Category)}>
            <option value="all">All categories</option>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>{category}</option>
            ))}
          </select>
        </label>
        <span className="count">{visibleExpenses.length} of {expenses.length}</span>
      </div>
      {expenses.length === 0 ? (
        <p className="empty">No expenses yet. Save one above to see it here.</p>
      ) : visibleExpenses.length === 0 ? (
        <p className="empty">No expenses in this category. Choose another filter to see them.</p>
      ) : (
        <ul className="rows">
          {visibleExpenses.map((expense) => {
            const quickUndo = Date.now() - expense.savedAt <= QUICK_UNDO_WINDOW_MS;
            return (
              <li key={expense.id} data-testid="expense-row" data-expense-id={expense.id}>
                <div>
                  <strong>{money(expense.amount)}</strong>
                  <span>{expense.category} · {expense.date}</span>
                  {expense.note && <small>{expense.note}</small>}
                </div>
                <div className="row-action">
                  <button
                    type="button"
                    className="link"
                    data-testid="undo-expense"
                    aria-label={`Undo ${money(expense.amount)} ${expense.category} expense`}
                    onClick={() => undoExpense(expense)}
                  >
                    Undo
                  </button>
                  {quickUndo && <small>Quick undo active</small>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {previewMessage && <p className="preview-note" data-testid="preview-message">{previewMessage}</p>}
    </div>
  );

  const captureView = view === 'overview' || view === 'expenses';
  const runwayExplanation = commitments.length === 0
    ? 'Add a commitment to get a dated runway.'
    : overviewRunway === 'no dated runway yet'
      ? 'All listed commitments are covered by what you have entered.'
      : `Recorded bills first stop being fully covered on ${overviewRunway}.`;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">A</span>
          <div>
            <strong>Ahead</strong>
            <small>Know which bills stay covered</small>
          </div>
        </div>
        <div className="topbar-actions">
          <span className={`status-chip ${connection}`} data-testid="connection-status" role="status" aria-live="polite">
            <span className="status-dot" aria-hidden="true" />
            {CONNECTION_LABELS[connection]}
          </span>
          <button type="button" className="ghost small" onClick={() => setView('lab')}>
            Experiment details
          </button>
        </div>
      </header>

      <nav className="nav" aria-label="Main navigation">
        {VIEWS.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`nav-${item.id}`}
            className={view === item.id ? 'active' : ''}
            aria-current={view === item.id ? 'page' : undefined}
            onClick={() => setView(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {storageBlocked && (
        <div className="notice" role="alert">
          Browser storage is blocked here. Changes will disappear when you close this tab.
        </div>
      )}

      <main id="main-content" tabIndex={-1}>
        <div className={`app-status ${announcement ? 'visible' : ''}`} role="status" aria-live="polite">
          {announcement}
        </div>
        <section className="view-stack capture-region" hidden={!captureView}>
          <header className="view-heading">
            <div>
              <span className="eyebrow">{view === 'overview' ? 'Overview' : 'Expenses'}</span>
              <h1>{view === 'overview' ? 'Your money, dated.' : 'Record an expense'}</h1>
              <p className="muted">
                {view === 'overview'
                  ? 'Your expense details stay in this browser. A random visitor ID and anonymous experiment events go to Flagsmith.'
                  : 'The form you see is chosen by Flagsmith, with a safe standard fallback.'}
              </p>
            </div>
          </header>

          {view === 'overview' && (
            <>
              <div className="summary-grid">
                <div className="card stat">
                  <span>Available funds</span>
                  <strong data-testid="funds-total">{money(funds)}</strong>
                  <label>
                    Update funds
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={fundsDraft}
                      onChange={(event) => updateFunds(event.target.value)}
                      aria-label="Available funds"
                      aria-invalid={Boolean(fundsError)}
                      aria-describedby={fundsError ? 'funds-error' : undefined}
                    />
                    {fundsError && <small id="funds-error" className="field-error" role="alert">{fundsError}</small>}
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
                  <small>{money(spentTotal)} recorded</small>
                </div>
              </div>

              <div className="card decision-strip">
                <div>
                  <span>Next commitment</span>
                  <strong>{nextCommitment ? nextCommitment.name : 'None scheduled'}</strong>
                  <small>{nextCommitment ? `${money(nextCommitment.amount)} · ${formatDay(nextCommitment.dueDate)}` : 'Add one to drive the runway.'}</small>
                </div>
                <div>
                  <span>Upcoming burden</span>
                  <strong>{upcomingCommitments.length} payment(s)</strong>
                  <small>{money(upcomingTotal)} due from today</small>
                </div>
                <div>
                  <span>What the date means</span>
                  <strong>{commitments.length === 0 ? 'Awaiting commitments' : 'Coverage ends'}</strong>
                  <small>{runwayExplanation}</small>
                </div>
              </div>
            </>
          )}

          <div className="card">
            <h2>Record an expense</h2>
            {capture}
          </div>
          {expenseList}
        </section>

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
                <label>Name<input value={commitmentName} onChange={(event) => setCommitmentName(event.target.value)} maxLength={120} required /></label>
                <label>Amount<input type="number" min="0.01" step="0.01" inputMode="decimal" value={commitmentAmount} onChange={(event) => setCommitmentAmount(event.target.value)} required /></label>
                <label>Due date<input type="date" value={commitmentDate} onChange={(event) => setCommitmentDate(event.target.value)} required /></label>
                <button type="submit">Add</button>
              </form>
              {commitmentError && <p className="field-error" role="alert">{commitmentError}</p>}
            </div>
            <div className="card">
              <div className="card-head">
                <h2>Your commitments</h2>
                <span className="count">{commitments.length} · {money(commitmentTotal)} total</span>
              </div>
              {commitments.length === 0 ? (
                <p className="empty">No commitments yet. Add one to see which bills stay covered.</p>
              ) : (
                <ul className="rows">
                  {sortedCommitments.map((item) => {
                    const overdue = item.dueDate < today;
                    return (
                      <li key={item.id}>
                        <div>
                          <strong>{item.name}</strong>
                          <span>{money(item.amount)} · due {formatDay(item.dueDate)}</span>
                        </div>
                        <div className="row-action">
                          <span className={`due-badge ${overdue ? 'overdue' : ''}`}>{overdue ? 'Past due' : 'Upcoming'}</span>
                          <button
                            type="button"
                            className="link"
                            aria-label={`Remove ${item.name} commitment`}
                            onClick={() => removeCommitment(item.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        )}

        {view === 'lab' && (
          <ExperimentLab
            hasKey={hasFlagsmithKey}
            connection={connection}
            previewAllowed={previewAllowed}
            previewArm={previewArm}
            onPreviewArmChange={setPreviewArm}
            onNewVisitor={startNewVisitor}
            onOpenForm={() => setView('overview')}
          />
        )}
      </main>

      <footer className="app-footer">
        <span>Expense details stay in this browser. No account, no financial upload.</span>
        <div className="footer-links">
          <a href={EXPERIMENT_RESULT_URL} target="_blank" rel="noreferrer">
            Read the experiment result<span className="sr-only"> (opens in a new tab)</span>
          </a>
          <a href={EXPERIMENT_DASHBOARD_URL} target="_blank" rel="noreferrer">
            Flagsmith dashboard<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      </footer>

      {pendingRemoval && (
        <ConfirmDialog
          title="Remove this commitment?"
          description={`Removing ${pendingRemoval.name} will recalculate the coverage date. This cannot be undone.`}
          confirmLabel="Remove commitment"
          danger
          onConfirm={confirmRemoval}
          onCancel={() => setPendingRemoval(null)}
        />
      )}
      {resetRequested && (
        <ConfirmDialog
          title="Start as a new visitor?"
          description="This clears the expenses, commitments, funds and sent-event markers stored in this browser, and assigns a new random visitor identifier."
          confirmLabel="Reset and start"
          danger
          onConfirm={confirmNewVisitor}
          onCancel={() => setResetRequested(false)}
        />
      )}
    </div>
  );
}
