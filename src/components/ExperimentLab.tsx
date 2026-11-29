import { useFlags } from '@flagsmith/flagsmith/react';
import {
  CONTROL_VALUE,
  EXPERIMENT_DASHBOARD_URL,
  EXPERIMENT_NAME,
  EXPERIMENT_RESULT_URL,
  FLAG_NAME,
  GOAL_EVENT,
  GOAL_METRIC_NAME,
  GUIDED_VALUE,
  GUARDRAIL_EVENT,
  GUARDRAIL_METRIC_NAME,
  HYPOTHESIS,
  RESULT_CHANCE_TO_BEST,
  RESULT_CONTROL_RATE,
  RESULT_CREDIBLE_INTERVAL,
  RESULT_DECISION,
  RESULT_DELIVERY,
  RESULT_ENROLLED,
  RESULT_GUIDED_RATE,
  RESULT_LIFT,
  RESULT_SNAPSHOT_DATE,
  RESULT_STATUS,
  RESULT_SUMMARY,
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
  // is a diagnostic screen and does not create an exposure.
  const flags = useFlags([FLAG_NAME]);
  const observed = flags[FLAG_NAME];
  const assigned = observed?.variant ?? observed?.value;
  const observedArm = assigned === GUIDED_VALUE ? GUIDED_VALUE : CONTROL_VALUE;
  const canObserve = hasKey && connection === 'connected' && Boolean(observed);
  const experienceName = observedArm === GUIDED_VALUE ? 'Guided' : 'Standard';
  const reviewName = previewArm === GUIDED_VALUE ? 'Guided' : 'Standard';
  const reviewNote = previewArm
    ? ` Review mode is showing ${reviewName.toLowerCase()} locally; the live assignment above is unchanged.`
    : '';

  const observationCopy = !hasKey
    ? 'Local mode. No key is configured, so the standard form is shown and nothing is sent to Flagsmith.'
    : connection === 'connecting'
      ? 'Checking your experience with Flagsmith…'
      : connection === 'unavailable'
        ? 'The experiment service did not respond, so the standard form is shown. This visit was not counted.'
        : canObserve
          ? `Flagsmith selected the ${experienceName.toLowerCase()} form for this browser.`
          : 'No live assignment is available in this mode.';

  return (
    <section className="view-stack">
      <header className="view-heading">
        <div>
          <span className="eyebrow">Experiment Lab</span>
          <h1>{EXPERIMENT_NAME}</h1>
          <p className="muted">How Flagsmith chooses the form, and where the result is read.</p>
        </div>
        <span className="read-only-badge">Read-only · no exposure</span>
      </header>

      <div className="card experience-card" data-testid="lab-experience">
        <span className="eyebrow">Your experience</span>
        <div className="experience-line">
          <strong>{canObserve ? experienceName : connection === 'unavailable' ? 'Standard' : 'Not assigned yet'}</strong>
          <span>{canObserve ? (observedArm === GUIDED_VALUE ? 'Guided capture' : 'Standard capture') : 'No live assignment'}</span>
        </div>
        <p>{observationCopy}{reviewNote}</p>
      </div>

      <div className="card">
        <span className="eyebrow">What we are testing</span>
        <h2>One form, two experiences</h2>
        <p className="muted">
          The A/B test compares <strong>Standard</strong> (control) with <strong>Guided</strong>.
          The guided form puts the amount first and updates the dated runway while it is typed.
        </p>
        <p className="target-label">Target being tested — not an observed result</p>
        <p className="hypothesis">{HYPOTHESIS}</p>
        <dl className="contract">
          <div>
            <dt>Primary measure</dt>
            <dd>{GOAL_METRIC_NAME} — did the visitor save an expense?</dd>
          </div>
          <div>
            <dt>Guardrail</dt>
            <dd>{GUARDRAIL_METRIC_NAME} — did the visitor immediately undo it?</dd>
          </div>
        </dl>
        <details className="technical-details">
          <summary>Technical contract</summary>
          <dl className="contract">
            <div>
              <dt>Flag</dt>
              <dd><code>{FLAG_NAME}</code></dd>
            </div>
            <div>
              <dt>Arms</dt>
              <dd><code>{CONTROL_VALUE}</code> / <code>{GUIDED_VALUE}</code></dd>
            </div>
            <div>
              <dt>Events</dt>
              <dd><code>{GOAL_EVENT}</code> and <code>{GUARDRAIL_EVENT}</code>, names only</dd>
            </div>
          </dl>
        </details>
      </div>

      <div className="card">
        <span className="eyebrow">How the experiment runs</span>
        <h2>Assignment to decision</h2>
        <ol className="experiment-flow">
          <li>
            <span>01</span>
            <div>
              <strong>Flagsmith assigns the form</strong>
              <p>A stable, random visitor identifier decides Standard or Guided once.</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <strong>The form records the exposure</strong>
              <p>Only the form being shown records the reserved exposure event. This Lab never does.</p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <strong>Events measure the behaviour</strong>
              <p>Saving and quick undo send two anonymous event names with the same identifier.</p>
            </div>
          </li>
          <li>
            <span>04</span>
            <div>
              <strong>The result is read in Flagsmith</strong>
              <p>Win probability, lift and the 95% credible interval are calculated there, not in this app.</p>
            </div>
          </li>
        </ol>
      </div>

      <div className="card result-card" data-testid="result-inconclusive">
        <div className="card-head">
          <div>
            <span className="eyebrow">Published result snapshot</span>
            <h2>Inconclusive</h2>
          </div>
          <span className="result-badge">{RESULT_STATUS}</span>
        </div>
        <dl className="result-grid">
          <div>
            <dt>Visitors enrolled</dt>
            <dd>{RESULT_ENROLLED}</dd>
          </div>
          <div>
            <dt>Standard form</dt>
            <dd>{RESULT_CONTROL_RATE}</dd>
          </div>
          <div>
            <dt>Guided form</dt>
            <dd>{RESULT_GUIDED_RATE}</dd>
          </div>
          <div>
            <dt>Observed lift</dt>
            <dd>{RESULT_LIFT}</dd>
          </div>
          <div>
            <dt>Chance to be best</dt>
            <dd>{RESULT_CHANCE_TO_BEST}</dd>
          </div>
          <div>
            <dt>95% credible interval</dt>
            <dd>{RESULT_CREDIBLE_INTERVAL}</dd>
          </div>
        </dl>
        <p className="muted">{RESULT_SUMMARY}</p>
        <p className="muted">{RESULT_DELIVERY}</p>
        <p className="decision-line">{RESULT_DECISION}</p>
        <div className="result-links">
          <a href={EXPERIMENT_RESULT_URL} target="_blank" rel="noreferrer">
            Read the full result write-up<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
          <a className="dashboard-link" href={EXPERIMENT_DASHBOARD_URL} target="_blank" rel="noreferrer">
            Open Flagsmith dashboard<span className="sr-only"> (opens in a new tab)</span> ↗
          </a>
        </div>
        <small className="muted">Snapshot read {RESULT_SNAPSHOT_DATE}. The dashboard is authoritative.</small>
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
        <ol>
          <li>The 95% credible interval for the difference must not cross zero.</li>
          <li>Win probability must be high and the primary lift positive.</li>
          <li>The quick-undo guardrail must not be worse, with no sample-ratio mismatch.</li>
          <li>The full four-day hypothesis window must have elapsed.</li>
          <li>Otherwise the test is inconclusive and the standard experience stays.</li>
        </ol>
        <p className="muted">The app does not calculate significance. The local review switch and traffic runner are not evidence.</p>
      </div>

      <div className="card" data-testid="review-mode">
        <span className="eyebrow">Review treatments</span>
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
