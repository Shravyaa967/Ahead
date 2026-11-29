import { useFlags } from '@flagsmith/flagsmith/react';
import {
  CONTROL_VALUE,
  EXPERIMENT_DASHBOARD_URL,
  EXPERIMENT_NAME,
  EXPERIMENT_QUESTION,
  FLAG_NAME,
  GUIDED_VALUE,
} from '../config';
import type { Arm, ConnectionStatus } from '../types';

interface ExperimentLabProps {
  hasKey: boolean;
  connection: ConnectionStatus;
  previewArm: Arm | null;
  onPreviewArmChange: (arm: Arm | null) => void;
  onNewVisitor: () => void;
  onOpenForm: () => void;
}

export function ExperimentLab({
  hasKey,
  connection,
  previewArm,
  onPreviewArmChange,
  onNewVisitor,
  onOpenForm,
}: ExperimentLabProps) {
  // Read-only observation. This hook must not be the experiment hook: the Lab
  // is an explanation screen and does not create an exposure.
  const flags = useFlags([FLAG_NAME]);
  const observed = flags[FLAG_NAME];
  const assigned = observed?.variant ?? observed?.value;
  const observedArm = assigned === GUIDED_VALUE ? GUIDED_VALUE : CONTROL_VALUE;
  const canObserve = hasKey && connection === 'connected' && Boolean(observed);
  const experienceName = observedArm === GUIDED_VALUE ? 'Guided' : 'Standard';

  const observationCopy = !hasKey
    ? 'Local mode. No experiment is configured here, so the standard form is shown and nothing is sent.'
    : connection === 'connecting'
      ? 'Checking your experience…'
      : connection === 'unavailable'
        ? 'The experiment service did not respond, so the standard form is shown. This visit was not counted.'
        : canObserve
          ? `Flagsmith selected the ${experienceName.toLowerCase()} form for this browser.`
          : 'No live form choice is available in this mode.';

  return (
    <section className="view-stack">
      <header className="view-heading">
        <div>
          <span className="eyebrow">Experiment Lab</span>
          <h1>{EXPERIMENT_NAME}</h1>
          <p className="muted">How the form is chosen, what is measured, and where to read the result.</p>
        </div>
        <span className="read-only-badge">Read-only · no exposure</span>
      </header>

      <div className="card experience-card" data-testid="lab-experience">
        <span className="eyebrow">Your experience</span>
        <div className="experience-line">
          <strong>{canObserve ? experienceName : connection === 'unavailable' ? 'Standard' : 'Not assigned yet'}</strong>
          <span>{canObserve ? (observedArm === GUIDED_VALUE ? 'Guided capture' : 'Standard capture') : 'No live assignment'}</span>
        </div>
        <p>{observationCopy}</p>
      </div>

      <div className="card">
        <span className="eyebrow">What we are testing</span>
        <h2>One form, two experiences</h2>
        <p className="muted">
          The test compares <strong>Standard</strong> with <strong>Guided</strong>.
          The guided form puts the amount first and updates the dated runway while it is typed.
        </p>
        <p className="hypothesis">{EXPERIMENT_QUESTION}</p>
      </div>

      <div className="card">
        <span className="eyebrow">How the experiment runs</span>
        <h2>A quiet, one-time choice</h2>
        <p className="muted">
          Flagsmith chooses Standard or Guided once for each browser. The form that appears records that
          choice; opening this Lab does not. Saving and undoing send only anonymous names, and the result is
          read in Flagsmith rather than calculated here.
        </p>
      </div>

      <div className="card result-card" data-testid="result-inconclusive">
        <div className="card-head">
          <div>
            <span className="eyebrow">Experiment status</span>
            <h2>Pipeline test, not a result</h2>
          </div>
          <span className="result-badge">Simulated traffic</span>
        </div>
        <p className="muted">
          The current Flagsmith experiment is a pipeline test with simulated visitors, not a result.
          It checks that assignment, exposure, events and reporting work end to end.
        </p>
        <p className="muted">
          No visitor decision should be taken from it. When real traffic exists, read the result in Flagsmith.
        </p>
        <p className="decision-line">Keep the standard experience until a real experiment reaches a decision.</p>
        <div className="result-links">
          <a className="dashboard-link" href={EXPERIMENT_DASHBOARD_URL} target="_blank" rel="noreferrer">
            Open Flagsmith dashboard<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
        </div>
        <small className="muted">The dashboard is authoritative. This app never calculates a winner.</small>
      </div>

      <div className="card">
        <span className="eyebrow">Data boundary</span>
        <h2>What leaves this browser</h2>
        <div className="boundary-grid">
          <div>
            <h3>Sent to Flagsmith</h3>
            <ul>
              <li>A stable random visitor identifier</li>
              <li>The exposure from the form that was actually shown</li>
              <li>Two anonymous event names</li>
            </ul>
          </div>
          <div>
            <h3>Never sent</h3>
            <ul>
              <li>Amounts, categories, notes and dates</li>
              <li>Expense or commitment records</li>
              <li>Financial traits, values or account details</li>
            </ul>
          </div>
        </div>
        <p className="muted">Planner data stays in this browser. Opening this Lab reads a flag; it does not create an exposure.</p>
      </div>

      <div className="card">
        <span className="eyebrow">Decision rule</span>
        <h2>What would justify a change</h2>
        <p className="muted">
          A change needs a clear result from real visitors: a 95% credible interval that does not cross zero,
          a positive lift, and no worse quick undo. Until then the standard experience stays. This app does not
          calculate significance, and the local review switch is not evidence.
        </p>
      </div>

      <div className="card" data-testid="review-mode">
        <span className="eyebrow">Compare forms</span>
        <h2>See both forms without changing the test</h2>
        <p className="muted">
          Follow Flagsmith by default. Choose Standard or Guided for a local visual check: no new exposure,
          no events, and saves still work in this browser.
        </p>
        <div className="preview-buttons">
          <button type="button" data-testid="review-off" onClick={() => onPreviewArmChange(null)} aria-pressed={previewArm === null}>
            Follow Flagsmith
          </button>
          <button type="button" data-testid="review-standard" onClick={() => onPreviewArmChange(CONTROL_VALUE)} aria-pressed={previewArm === CONTROL_VALUE}>
            Standard
          </button>
          <button type="button" data-testid="review-guided" onClick={() => onPreviewArmChange(GUIDED_VALUE)} aria-pressed={previewArm === GUIDED_VALUE}>
            Guided
          </button>
          <button type="button" className="secondary" data-testid="review-open-form" onClick={onOpenForm}>Open expense form</button>
        </div>
      </div>

      <div className="card">
        <span className="eyebrow">Visitor reset</span>
        <h2>Start as a new visitor</h2>
        <div className="visitor-control">
          <p className="muted">Clears local planner data and assigns a new random identifier for a fresh Flagsmith view.</p>
          <button type="button" className="secondary" onClick={onNewVisitor}>Start as a new visitor</button>
        </div>
      </div>
    </section>
  );
}
