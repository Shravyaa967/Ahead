import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useFlags } from '@flagsmith/flagsmith/react';
import {
  CONTROL_VALUE,
  GOAL_EVENT,
  GUARDRAIL_EVENT,
  QUICK_UNDO_WINDOW_MS,
  SPEND_SHADOW_FLAG,
} from './config';
import type {
  Category,
  Commitment,
  ConnectionStatus,
  Expense,
  Income,
  Recurrence,
  ScenarioInput,
  View,
} from './types';
import { CATEGORIES } from './config';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ExpenseForm, ExpenseSheet } from './components/ExpenseCapture';
import type { ExpenseInput } from './components/ExpenseCapture';
import { ExperimentPage } from './components/ExperimentPage';
import { RunwayRibbon } from './components/RunwayRibbon';
import { SetupStep } from './components/SetupStep';
import { SpendShadow } from './components/SpendShadow';
import { clearSentEventMemory, flushEventsSafely, sendEventOnce } from './lib/events';
import { hasFlagsmithKey } from './lib/flagsmith';
import { getExposedArm } from './lib/exposure';
import { getIdentity, makeId } from './lib/identity';
import { analyzeFinances, compareShadows, formatDay, isRecurrence, todayISO } from './lib/finance';
import { formatMinor, moneyError, parseBalance, parseSpend } from './lib/money';
import { useExperimentReadiness } from './lib/useExperimentReadiness';
import {
  clearPlannerData,
  forgetPlannerCache,
  loadCommitments,
  loadExpenses,
  loadFunds,
  loadIncomes,
  loadSetupSkipped,
  persistCommitments,
  persistExpenses,
  persistFunds,
  persistIncomes,
  persistSetupSkipped,
  storageWriteBlocked,
} from './lib/storage';

type RemovalTarget = { kind: 'expense' | 'commitment' | 'income'; id: string; name: string };

interface DraftState {
  name: string;
  amount: string;
  date: string;
  recurrence: Recurrence;
  note: string;
}

const emptyDraft = (date: string): DraftState => ({
  name: '', amount: '', date, recurrence: 'none', note: '',
});

function asCategory(value: string): Category {
  return CATEGORIES.includes(value as Category) ? (value as Category) : 'Food';
}

function ExpenseRow({
  expense,
  onEdit,
  onDelete,
}: {
  expense: Expense;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className="entry-row" data-testid="expense-row" data-expense-id={expense.id}>
      <div>
        <strong>{formatMinor(expense.amountMinor)}</strong>
        <span>{expense.category} · {formatDay(expense.date)}</span>
        {expense.note && <small>{expense.note}</small>}
      </div>
      <div className="row-actions">
        <button type="button" className="link-button" data-testid="edit-expense" onClick={onEdit}>Edit</button>
        <button type="button" className="link-button danger-text" data-testid="delete-expense" onClick={onDelete}>Delete</button>
      </div>
    </li>
  );
}

export default function App() {
  const [view, setView] = useState<View>('overview');
  const [identity] = useState(getIdentity);
  const [today, setToday] = useState(todayISO);
  const [expenses, setExpenses] = useState<Expense[]>(loadExpenses);
  const [commitments, setCommitments] = useState<Commitment[]>(loadCommitments);
  const [incomes, setIncomes] = useState<Income[]>(loadIncomes);
  const [fundsMinor, setFundsMinor] = useState(loadFunds);
  const [fundsDraft, setFundsDraft] = useState(() => String(loadFunds() / 100));
  const [fundsError, setFundsError] = useState('');
  const [setupSkipped, setSetupSkipped] = useState(loadSetupSkipped);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [toast, setToast] = useState<Expense | null>(null);
  const [expenseFilter, setExpenseFilter] = useState<'all' | Category>('all');
  const [commitmentDraft, setCommitmentDraft] = useState<DraftState>(() => emptyDraft(todayISO()));
  const [incomeDraft, setIncomeDraft] = useState<DraftState>(() => emptyDraft(todayISO()));
  const [editingCommitment, setEditingCommitment] = useState<string | null>(null);
  const [editingIncome, setEditingIncome] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState<RemovalTarget | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [storageBlocked, setStorageBlocked] = useState(storageWriteBlocked);
  const [scenario, setScenario] = useState<ScenarioInput | null>(null);

  const pendingGoal = useRef(false);
  const pendingGuardrail = useRef(false);

  const readiness = useExperimentReadiness(identity);
  const releaseFlags = useFlags([SPEND_SHADOW_FLAG]);
  const spendShadowEnabled = releaseFlags[SPEND_SHADOW_FLAG]?.enabled === true;
  const connection: ConnectionStatus = !hasFlagsmithKey
    ? 'local'
    : readiness === 'ready'
      ? 'connected'
      : readiness === 'control'
        ? 'unavailable'
        : 'connecting';

  const canMeasure = useCallback(
    () => connection === 'connected' && !editingExpense && getExposedArm() !== null,
    [connection, editingExpense],
  );

  const financeInput = useMemo(() => ({
    fundsMinor,
    expenses,
    commitments,
    incomes,
    today: new Date(`${today}T00:00:00`),
  }), [fundsMinor, expenses, commitments, incomes, today]);
  const baseline = useMemo(() => analyzeFinances(financeInput), [financeInput]);
  const comparison = useMemo(
    () => scenario ? compareShadows(baseline, analyzeFinances({ ...financeInput, scenario }), commitments, scenario.date) : null,
    [baseline, commitments, financeInput, scenario],
  );

  const setupDone = commitments.length > 0;
  const sortedCommitments = useMemo(
    () => [...commitments].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [commitments],
  );
  const sortedIncomes = useMemo(
    () => [...incomes].sort((a, b) => a.date.localeCompare(b.date)),
    [incomes],
  );
  const visibleExpenses = useMemo(
    () => expenses
      .filter((item) => expenseFilter === 'all' || item.category === expenseFilter)
      .sort((a, b) => b.date.localeCompare(a.date) || b.savedAt - a.savedAt),
    [expenses, expenseFilter],
  );
  const outstandingMinor = commitments.reduce(
    (sum, item) => sum + (item.paid ? 0 : item.amountMinor), 0,
  );
  const spentMinor = expenses.reduce((sum, item) => sum + item.amountMinor, 0);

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

  useEffect(() => {
    const timer = window.setInterval(() => setToday(todayISO()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key && !event.key.startsWith('ahead.')) return;
      forgetPlannerCache();
      setExpenses(loadExpenses());
      setCommitments(loadCommitments());
      setIncomes(loadIncomes());
      setFundsMinor(loadFunds());
      setFundsDraft(String(loadFunds() / 100));
      setSetupSkipped(loadSetupSkipped());
      setStorageBlocked(storageWriteBlocked());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    persistExpenses(expenses);
    if (pendingGoal.current) {
      pendingGoal.current = false;
      sendEventOnce(GOAL_EVENT);
    }
    if (pendingGuardrail.current) {
      pendingGuardrail.current = false;
      sendEventOnce(GUARDRAIL_EVENT);
    }
  }, [expenses]);

  useEffect(() => persistCommitments(commitments), [commitments]);
  useEffect(() => persistIncomes(incomes), [incomes]);
  useEffect(() => persistFunds(fundsMinor), [fundsMinor]);
  useEffect(() => persistSetupSkipped(setupSkipped), [setupSkipped]);
  useEffect(() => setStorageBlocked(storageWriteBlocked()), [expenses, commitments, incomes, fundsMinor]);
  useEffect(() => {
    if (!announcement) return undefined;
    const timer = window.setTimeout(() => setAnnouncement(''), 4000);
    return () => window.clearTimeout(timer);
  }, [announcement]);

  const saveExpense = useCallback((input: ExpenseInput) => {
    const expense: Expense = {
      id: makeId(),
      amountMinor: input.amountMinor,
      category: asCategory(input.category),
      date: input.date,
      note: input.note,
      savedAt: Date.now(),
    };
    if (canMeasure()) pendingGoal.current = true;
    setExpenses((previous) => [expense, ...previous]);
    setToast(expense);
    setSheetOpen(false);
    setEditingExpense(null);
    setAnnouncement('Expense saved. Your ribbon has been updated.');
  }, [canMeasure]);

  const updateExpense = useCallback((id: string, input: ExpenseInput) => {
    setExpenses((previous) => previous.map((expense) => expense.id === id
      ? { ...expense, ...input, category: asCategory(input.category) }
      : expense));
    setEditingExpense(null);
    setAnnouncement('Expense updated.');
  }, []);

  const undoToast = useCallback(() => {
    if (!toast) return;
    const target = toast;
    if (canMeasure() && Date.now() - target.savedAt <= QUICK_UNDO_WINDOW_MS) pendingGuardrail.current = true;
    setExpenses((previous) => previous.filter((expense) => expense.id !== target.id));
    setToast(null);
    setAnnouncement('Expense undone.');
  }, [canMeasure, toast]);

  const updateFunds = useCallback((raw: string) => {
    setFundsDraft(raw);
    const parsed = parseBalance(raw);
    if (parsed !== null) {
      setFundsError('');
      setFundsMinor(parsed);
    } else {
      setFundsError(moneyError('Available funds', true));
    }
  }, []);

  const completeSetup = useCallback((funds: number, commitment: Commitment) => {
    setFundsMinor(funds);
    setFundsDraft(String(funds / 100));
    setFundsError('');
    setCommitments([commitment]);
    setSetupSkipped(false);
    setAnnouncement('Your plan is ready. Add an expense whenever you like.');
  }, []);

  const submitCommitment = (event: FormEvent) => {
    event.preventDefault();
    const amountMinor = parseSpend(commitmentDraft.amount);
    if (!commitmentDraft.name.trim() || amountMinor === null || !commitmentDraft.date) {
      setFormError(`Add a name, ${moneyError('an amount')} and a due date.`);
      return;
    }
    setFormError('');
    const record: Commitment = {
      id: editingCommitment ?? makeId(),
      name: commitmentDraft.name.trim().slice(0, 120),
      amountMinor,
      dueDate: commitmentDraft.date,
      recurrence: commitmentDraft.recurrence,
      paid: commitments.find((item) => item.id === editingCommitment)?.paid ?? false,
    };
    setCommitments((previous) => editingCommitment
      ? previous.map((item) => item.id === editingCommitment ? record : item)
      : [...previous, record]);
    setCommitmentDraft(emptyDraft(today));
    setEditingCommitment(null);
    setAnnouncement(editingCommitment ? 'Bill updated.' : 'Bill added.');
  };

  const submitIncome = (event: FormEvent) => {
    event.preventDefault();
    const amountMinor = parseSpend(incomeDraft.amount);
    if (!incomeDraft.name.trim() || amountMinor === null || !incomeDraft.date) {
      setFormError(`Add a name, ${moneyError('an amount')} and a date.`);
      return;
    }
    setFormError('');
    const record: Income = {
      id: editingIncome ?? makeId(),
      name: incomeDraft.name.trim().slice(0, 120),
      amountMinor,
      date: incomeDraft.date,
      recurrence: incomeDraft.recurrence,
      note: incomeDraft.note.trim().slice(0, 300),
    };
    setIncomes((previous) => editingIncome
      ? previous.map((item) => item.id === editingIncome ? record : item)
      : [...previous, record]);
    setIncomeDraft(emptyDraft(today));
    setEditingIncome(null);
    setAnnouncement(editingIncome ? 'Money in updated.' : 'Money in added.');
  };

  const startEditCommitment = (item: Commitment) => {
    setEditingCommitment(item.id);
    setCommitmentDraft({
      name: item.name,
      amount: String(item.amountMinor / 100),
      date: item.dueDate,
      recurrence: item.recurrence,
      note: '',
    });
  };

  const startEditIncome = (item: Income) => {
    setEditingIncome(item.id);
    setIncomeDraft({
      name: item.name,
      amount: String(item.amountMinor / 100),
      date: item.date,
      recurrence: item.recurrence,
      note: item.note,
    });
  };

  const confirmRemoval = () => {
    if (!pendingRemoval) return;
    const { kind, id, name } = pendingRemoval;
    if (kind === 'expense') setExpenses((previous) => previous.filter((item) => item.id !== id));
    if (kind === 'commitment') setCommitments((previous) => previous.filter((item) => item.id !== id));
    if (kind === 'income') setIncomes((previous) => previous.filter((item) => item.id !== id));
    setPendingRemoval(null);
    setAnnouncement(`${name} removed.`);
  };

  const clearAll = () => {
    clearPlannerData();
    clearSentEventMemory();
    setExpenses([]);
    setCommitments([]);
    setIncomes([]);
    setFundsMinor(0);
    setFundsDraft('0');
    setFundsError('');
    setSetupSkipped(false);
    setScenario(null);
    setToast(null);
    setView('overview');
    setAnnouncement('This browser’s plan has been cleared.');
  };

  const navViews: { id: View; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'commitments', label: 'Bills & money in' },
    ...(spendShadowEnabled ? [{ id: 'shadow' as View, label: 'Spend Shadow' }] : []),
    { id: 'experiment', label: 'Your experience' },
  ];

  const activeView = view === 'shadow' && !spendShadowEnabled ? 'overview' : view;

  const expenseList = (items: Expense[]) => (
    <ul className="entry-list">
      {items.map((expense) => (
        <ExpenseRow
          key={expense.id}
          expense={expense}
          onEdit={() => setEditingExpense(expense)}
          onDelete={() => setPendingRemoval({ kind: 'expense', id: expense.id, name: `${formatMinor(expense.amountMinor)} ${expense.category}` })}
        />
      ))}
    </ul>
  );

  const commitmentForm = (
    <form className="inline-form" onSubmit={submitCommitment} noValidate>
      <label className="field"><span>Name</span><input data-testid="bill-name" value={commitmentDraft.name} onChange={(event) => setCommitmentDraft({ ...commitmentDraft, name: event.target.value })} maxLength={120} placeholder="Rent" /></label>
      <label className="field"><span>Amount</span><input data-testid="bill-amount" type="text" inputMode="decimal" value={commitmentDraft.amount} onChange={(event) => setCommitmentDraft({ ...commitmentDraft, amount: event.target.value })} placeholder="0.00" /></label>
      <label className="field"><span>Due date</span><input data-testid="bill-date" type="date" value={commitmentDraft.date} onChange={(event) => setCommitmentDraft({ ...commitmentDraft, date: event.target.value })} /></label>
      <label className="field"><span>Repeats</span><select data-testid="bill-recurrence" value={commitmentDraft.recurrence} onChange={(event) => setCommitmentDraft({ ...commitmentDraft, recurrence: asRecurrence(event.target.value) })}><option value="none">Once</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
      <div className="form-actions">
        <button type="submit" data-testid="bill-submit">{editingCommitment ? 'Save bill' : 'Add bill'}</button>
        {editingCommitment && <button type="button" className="secondary" onClick={() => { setEditingCommitment(null); setCommitmentDraft(emptyDraft(today)); }}>Cancel</button>}
      </div>
    </form>
  );

  const incomeForm = (
    <form className="inline-form" onSubmit={submitIncome} noValidate>
      <label className="field"><span>Name</span><input data-testid="income-name" value={incomeDraft.name} onChange={(event) => setIncomeDraft({ ...incomeDraft, name: event.target.value })} maxLength={120} placeholder="Salary" /></label>
      <label className="field"><span>Amount</span><input data-testid="income-amount" type="text" inputMode="decimal" value={incomeDraft.amount} onChange={(event) => setIncomeDraft({ ...incomeDraft, amount: event.target.value })} placeholder="0.00" /></label>
      <label className="field"><span>Date</span><input data-testid="income-date" type="date" value={incomeDraft.date} onChange={(event) => setIncomeDraft({ ...incomeDraft, date: event.target.value })} /></label>
      <label className="field"><span>Repeats</span><select data-testid="income-recurrence" value={incomeDraft.recurrence} onChange={(event) => setIncomeDraft({ ...incomeDraft, recurrence: asRecurrence(event.target.value) })}><option value="none">Once</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
      <div className="form-actions">
        <button type="submit" data-testid="income-submit">{editingIncome ? 'Save money in' : 'Add money in'}</button>
        {editingIncome && <button type="button" className="secondary" onClick={() => { setEditingIncome(null); setIncomeDraft(emptyDraft(today)); }}>Cancel</button>}
      </div>
    </form>
  );

  return (
    <div className="app-shell">
      <a className="skip-link" data-testid="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">A</span>
          <div>
            <strong>Spend Shadow</strong>
            <small>See what a purchase does before you make it</small>
          </div>
        </div>
        <span className={`status-chip ${connection}`} data-testid="connection-status" role="status" aria-live="polite">
          <span className="status-dot" aria-hidden="true" />
          {connection === 'connected' ? 'Experiment active' : connection === 'connecting' ? 'Checking experience' : connection === 'unavailable' ? 'Standard form' : 'Local only'}
        </span>
      </header>

      <nav className="nav" aria-label="Main navigation">
        {navViews.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`nav-${item.id}`}
            className={activeView === item.id ? 'active' : ''}
            aria-current={activeView === item.id ? 'page' : undefined}
            onClick={() => setView(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {storageBlocked && (
        <div className="notice" role="alert">Browser storage is blocked here. Changes will disappear when you close this tab.</div>
      )}

      <main id="main-content" tabIndex={-1}>
        {announcement && <div className="app-status visible" role="status" aria-live="polite">{announcement}</div>}

        {activeView === 'overview' && (
          <div className="view-stack">
            {!setupDone && !setupSkipped ? (
              <SetupStep onComplete={completeSetup} onSkip={() => setSetupSkipped(true)} />
            ) : (
              <>
                {setupSkipped && !setupDone && (
                  <div className="notice setup-reminder">
                    <span>Add your funds and one dated bill to see a coverage ribbon.</span>
                    <button type="button" className="link-button" onClick={() => setSetupSkipped(false)}>Set up your plan</button>
                  </div>
                )}
                <section className="hero" aria-labelledby="overview-title">
                  <div className="hero-copy">
                    <span className="eyebrow">Overview</span>
                    <h1 id="overview-title">Know what your money can still cover.</h1>
                    <p className="muted">Every entry is dated. The ribbon shows where listed bills first stop being fully covered.</p>
                  </div>
                  <button type="button" data-testid="open-sheet" onClick={() => setSheetOpen(true)}>Add an expense</button>
                </section>

                <section className="overview-grid" aria-label="Your plan at a glance">
                  <div className="figure-block">
                    <span>Available funds</span>
                    <strong data-testid="funds-total">{formatMinor(fundsMinor)}</strong>
                    <label className="field compact-field">
                      <span>Update funds</span>
                      <input type="text" inputMode="decimal" value={fundsDraft} onChange={(event) => updateFunds(event.target.value)} aria-label="Available funds" aria-invalid={Boolean(fundsError)} aria-describedby={fundsError ? 'funds-error' : undefined} />
                      {fundsError && <small id="funds-error" className="field-error" role="alert">{fundsError}</small>}
                    </label>
                  </div>
                  <div className="figure-block">
                    <span>Bills still to cover</span>
                    <strong data-testid="outstanding-total">{formatMinor(outstandingMinor)}</strong>
                    <small>{sortedCommitments.filter((item) => !item.paid).length} unpaid</small>
                  </div>
                  <div className="figure-block">
                    <span>Recorded spend</span>
                    <strong>{formatMinor(spentMinor)}</strong>
                    <small>{expenses.length} entries</small>
                  </div>
                </section>

                <section className="ribbon-section" aria-labelledby="ribbon-title">
                  <div className="section-head">
                    <div>
                      <h2 id="ribbon-title">Your dated runway</h2>
                      <p className="muted">{baseline.commitmentsHaveData
                        ? baseline.allCovered
                          ? 'Every listed bill stays covered in this window.'
                          : `Bills first stop being fully covered on ${formatDay(baseline.firstCommitmentShortfall?.date ?? null)}.`
                        : 'Add a dated bill to get a coverage date.'}</p>
                    </div>
                  </div>
                  <RunwayRibbon analysis={baseline} />
                </section>

                <section className="recent-section" aria-labelledby="recent-title">
                  <div className="section-head">
                    <h2 id="recent-title">Recent expenses</h2>
                    <button type="button" className="link-button" onClick={() => setView('expenses')}>See all</button>
                  </div>
                  {expenses.length === 0
                    ? <p className="empty">Nothing recorded yet. Add an expense when you are ready.</p>
                    : expenseList(visibleExpenses.slice(0, 3))}
                </section>
              </>
            )}
          </div>
        )}

        {activeView === 'expenses' && (
          <div className="view-stack">
            <header className="view-heading">
              <div>
                <span className="eyebrow">Expenses</span>
                <h1>What you have recorded</h1>
                <p className="muted">Edit or remove an entry. A fresh save also gives you a short undo window.</p>
              </div>
              <button type="button" data-testid="open-sheet-expenses" onClick={() => setSheetOpen(true)}>Add an expense</button>
            </header>
            <label className="field filter-field">
              <span>Filter by category</span>
              <select data-testid="expense-filter" value={expenseFilter} onChange={(event) => setExpenseFilter(asFilter(event.target.value))}>
                <option value="all">All categories</option>
                {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            {expenses.length === 0
              ? <p className="empty">No expenses yet.</p>
              : visibleExpenses.length === 0
                ? <p className="empty">No entries in this category.</p>
                : expenseList(visibleExpenses)}
          </div>
        )}

        {activeView === 'commitments' && (
          <div className="view-stack">
            <header className="view-heading">
              <div>
                <span className="eyebrow">Bills & money in</span>
                <h1>What is already spoken for</h1>
                <p className="muted">Paid bills stop counting against your runway. Edit any entry as plans change.</p>
              </div>
            </header>
            {formError && <p className="field-error" role="alert">{formError}</p>}
            <section className="form-section" aria-labelledby="bill-form-title">
              <h2 id="bill-form-title">{editingCommitment ? 'Edit this bill' : 'Add a bill'}</h2>
              {commitmentForm}
            </section>
            <section aria-labelledby="bill-list-title">
              <h2 id="bill-list-title">Your bills</h2>
              {commitments.length === 0
                ? <p className="empty">No bills yet.</p>
                : (
                  <ul className="entry-list">
                    {sortedCommitments.map((item) => (
                      <li key={item.id} className="entry-row" data-testid="commitment-row" data-commitment-id={item.id}>
                        <div>
                          <strong>{formatMinor(item.amountMinor)}</strong>
                          <span>{item.name} · due {formatDay(item.dueDate)}{item.recurrence !== 'none' ? ` · ${item.recurrence}` : ''}</span>
                        </div>
                        <div className="row-actions">
                          <button type="button" className="link-button" data-testid="toggle-paid" onClick={() => setCommitments((previous) => previous.map((row) => row.id === item.id ? { ...row, paid: !row.paid } : row))}>
                            {item.paid ? 'Mark unpaid' : 'Mark paid'}
                          </button>
                          <button type="button" className="link-button" data-testid="edit-commitment" onClick={() => startEditCommitment(item)}>Edit</button>
                          <button type="button" className="link-button danger-text" data-testid="delete-commitment" onClick={() => setPendingRemoval({ kind: 'commitment', id: item.id, name: item.name })}>Delete</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
            </section>

            <section className="form-section" aria-labelledby="income-form-title">
              <h2 id="income-form-title">{editingIncome ? 'Edit money in' : 'Add money in'}</h2>
              {incomeForm}
            </section>
            <section aria-labelledby="income-list-title">
              <h2 id="income-list-title">Money coming in</h2>
              {incomes.length === 0
                ? <p className="empty">No dated income yet. Add it if you want the ribbon to include it.</p>
                : (
                  <ul className="entry-list">
                    {sortedIncomes.map((item) => (
                      <li key={item.id} className="entry-row" data-testid="income-row">
                        <div>
                          <strong>{formatMinor(item.amountMinor)}</strong>
                          <span>{item.name} · {formatDay(item.date)}{item.recurrence !== 'none' ? ` · ${item.recurrence}` : ''}</span>
                        </div>
                        <div className="row-actions">
                          <button type="button" className="link-button" data-testid="edit-income" onClick={() => startEditIncome(item)}>Edit</button>
                          <button type="button" className="link-button danger-text" data-testid="delete-income" onClick={() => setPendingRemoval({ kind: 'income', id: item.id, name: item.name })}>Delete</button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
            </section>
            <button type="button" className="secondary clear-button" data-testid="clear-plan" onClick={() => setPendingRemoval({ kind: 'expense', id: '__clear__', name: 'your whole plan' })}>Clear this browser’s plan</button>
          </div>
        )}

        {activeView === 'shadow' && spendShadowEnabled && (
          <SpendShadow
            baseline={baseline}
            comparison={comparison}
            commitments={commitments}
            today={today}
            onScenarioChange={setScenario}
            onConfirmSave={saveExpense}
          />
        )}

        {activeView === 'experiment' && <ExperimentPage hasKey={hasFlagsmithKey} connection={connection} />}
      </main>

      <footer className="app-footer">
        <span>Your expense details stay in this browser. No account, no upload.</span>
        <a className="link-button" href="watch.html">Watch demo</a>
        <button type="button" className="link-button" onClick={() => setView('experiment')}>See what is measured</button>
      </footer>

      {toast && (
        <div className="toast" role="status" data-testid="save-toast">
          <span>Saved {formatMinor(toast.amountMinor)}.</span>
          {Date.now() - toast.savedAt <= QUICK_UNDO_WINDOW_MS && (
            <button type="button" data-testid="toast-undo" onClick={undoToast}>Undo</button>
          )}
          <button type="button" className="icon-button" data-testid="dismiss-toast" aria-label="Dismiss" onClick={() => setToast(null)}>Dismiss</button>
        </div>
      )}

      <ExpenseSheet
        open={sheetOpen}
        hasKey={hasFlagsmithKey}
        readiness={readiness}
        connected={connection === 'connected'}
        financeInput={financeInput}
        onClose={() => setSheetOpen(false)}
        onSave={saveExpense}
      />

      {editingExpense && (
        <div className="sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingExpense(null); }}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="edit-expense-title">
            <div className="sheet-head">
              <div>
                <span className="eyebrow">Edit entry</span>
                <h2 id="edit-expense-title">Change this expense</h2>
              </div>
              <button type="button" className="icon-button" onClick={() => setEditingExpense(null)} aria-label="Close editor">Close</button>
            </div>
            <ExpenseForm
              key={editingExpense.id}
              variant={CONTROL_VALUE}
              financeInput={financeInput}
              initial={{
                amountMinor: editingExpense.amountMinor,
                category: editingExpense.category,
                date: editingExpense.date,
                note: editingExpense.note,
              }}
              onSave={(input) => updateExpense(editingExpense.id, input)}
            />
          </div>
        </div>
      )}

      {pendingRemoval && (
        <ConfirmDialog
          title={pendingRemoval.id === '__clear__' ? 'Clear this browser’s plan?' : `Remove ${pendingRemoval.name}?`}
          description={pendingRemoval.id === '__clear__'
            ? 'This removes expenses, bills, money in and funds stored in this browser. It cannot be undone.'
            : 'This entry will be removed and your ribbon recalculated. This cannot be undone.'}
          confirmLabel={pendingRemoval.id === '__clear__' ? 'Clear plan' : 'Remove'}
          danger
          onConfirm={pendingRemoval.id === '__clear__' ? clearAll : confirmRemoval}
          onCancel={() => setPendingRemoval(null)}
        />
      )}
    </div>
  );
}

function asRecurrence(value: string): Recurrence {
  return isRecurrence(value) ? value : 'none';
}

function asFilter(value: string): 'all' | Category {
  return value === 'all' ? 'all' : asCategory(value);
}
