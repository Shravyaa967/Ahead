import { useFlags } from '@flagsmith/flagsmith/react';
import {
  CONTROL_VALUE,
  EXPERIMENT_DASHBOARD_URL,
  EXPERIMENT_NAME,
  FLAG_NAME,
  GOAL_EVENT,
  GOAL_METRIC_NAME,
  GUIDED_VALUE,
  GUARDRAIL_EVENT,
  GUARDRAIL_METRIC_NAME,
  HYPOTHESIS,
} from '../config';
import type { Arm } from '../types';

interface ExperimentLabProps {
  identity: string;
  hasKey: boolean;
  previewAllowed: boolean;
  previewArm: Arm | null;
  onPreviewArmChange: (arm: Arm | null) => void;
  onNewVisitor: () => void;
  onOpenForm: () => void;
}

export function ExperimentLab({
  identity,
  hasKey,
  previewAllowed,
  previewArm,
  onPreviewArmChange,
  onNewVisitor,
  onOpenForm,
}: ExperimentLabProps) {
  // Read-only observation. This hook must not be the experiment hook: the Lab
  // is a diagnostic screen and does not create an exposure.
  const flags = useFlags([FLAG_NAME]);
  const observed = flags[FLAG_NAME];
  const value = observed?.value === GUIDED_VALUE ? GUIDED_VALUE : CONTROL_VALUE;
  const experiment = observed?.experiment;

  return (
    <section className="view-stack">
      <header className="view-heading">
        <div>
          <span className="eyebrow">Experiment Lab</span>
          <h1>{EXPERIMENT_NAME}</h1>
        </div>
        <button type="button" className="secondary" onClick={onNewVisitor}>
          Start as a new visitor
        </button>
      </header>

      <div className="card">
        <h2>Hypothesis</h2>
        <p className="hypothesis">{HYPOTHESIS}</p>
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
            <dt>Primary metric</dt>
            <dd>{GOAL_METRIC_NAME} — occurrence up on <code>{GOAL_EVENT}</code></dd>
          </div>
          <div>
            <dt>Guardrail</dt>
            <dd>{GUARDRAIL_METRIC_NAME} — occurrence down on <code>{GUARDRAIL_EVENT}</code></dd>
          </div>
        </dl>
      </div>

      <div className="card">
        <h2>Experiment flow</h2>
        <ol className="experiment-flow">
          <li>
            <span>01</span>
            <div>
              <strong>Flag decides the form</strong>
              <p><code>{FLAG_NAME}</code> resolves to <code>{value}</code> for this visitor.</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <strong>Exposure follows the form</strong>
              <p>Only the expense form records the reserved exposure event; this Lab never does.</p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <strong>Events measure behaviour</strong>
              <p><code>{GOAL_EVENT}</code> and <code>{GUARDRAIL_EVENT}</code> are sent by name only.</p>
            </div>
          </li>
          <li>
            <span>04</span>
            <div>
              <strong>Flagsmith decides the winner</strong>
              <p>The configured experiment compares both arms with a Bayesian model.</p>
            </div>
          </li>
        </ol>
        <a className="dashboard-link" href={EXPERIMENT_DASHBOARD_URL} target="_blank" rel="noreferrer">
          Open the live experiment in Flagsmith ↗
        </a>
      </div>

      <div className="card">
        <h2>Live flag state</h2>
        <p className="muted">Observed with a read-only flag read. Opening this screen does not record an exposure.</p>
        <div className="flag-grid">
          <div><span>Identity</span><code>{identity}</code></div>
          <div><span>Value</span><code>{value}</code></div>
          <div><span>Enabled</span><code>{String(Boolean(observed?.enabled))}</code></div>
          <div><span>Experiment</span><code>{experiment ? `#${experiment.id}` : 'none'}</code></div>
          <div><span>Enrolled</span><code>{String(Boolean(experiment?.inExperiment))}</code></div>
          <div><span>Key configured</span><code>{String(hasKey)}</code></div>
        </div>
      </div>

      <div className="card">
        <h2>Local preview</h2>
        {previewAllowed ? (
          <>
            <p className="muted">Available here because no key is configured or this is a dev build. It sends no events and records no exposure.</p>
            <div className="preview-buttons">
              <button type="button" onClick={() => onPreviewArmChange(CONTROL_VALUE)} aria-pressed={previewArm === CONTROL_VALUE}>
                Control
              </button>
              <button type="button" onClick={() => onPreviewArmChange(GUIDED_VALUE)} aria-pressed={previewArm === GUIDED_VALUE}>
                Guided
              </button>
              <button type="button" onClick={() => onPreviewArmChange(null)} aria-pressed={previewArm === null}>
                Off
              </button>
              <button type="button" className="secondary" onClick={onOpenForm}>
                Open expense form
              </button>
            </div>
          </>
        ) : (
          <p className="muted">Unavailable in a production build with a Flagsmith key. Live assignments come from Flagsmith only.</p>
        )}
      </div>

      <div className="card">
        <h2>Decision rule</h2>
        <ol>
          <li>Ship <code>guided</code> only if the win probability is high, the primary lift is positive, and the quick-undo guardrail is not worse.</li>
          <li>Otherwise keep <code>control</code> and call the result inconclusive. Do not round a weak result into a win.</li>
          <li>Judge the configured experiment in Flagsmith; the local preview and traffic runner are not evidence.</li>
        </ol>
      </div>
    </section>
  );
}
