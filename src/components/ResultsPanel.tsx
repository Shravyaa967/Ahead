import { useEffect, useState } from 'react';
import { MIN_ARM_CONVERSIONS, MIN_ARM_VISITORS, RESULTS_FILE } from '../config';
import type { Arm, ExperimentResults } from '../types';

type State =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'ready'; results: ExperimentResults };

function isExperimentResults(value: unknown): value is ExperimentResults {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  if (item.status !== 'running' && item.status !== 'complete') return false;
  if (typeof item.asOf !== 'string' || Number.isNaN(Date.parse(item.asOf))) return false;
  if (typeof item.arms !== 'object' || item.arms === null) return false;
  const arms = item.arms as Record<string, unknown>;
  for (const name of ['control', 'guided'] as Arm[]) {
    const arm = arms[name];
    if (typeof arm !== 'object' || arm === null) return false;
    const record = arm as Record<string, unknown>;
    if (typeof record.visitors !== 'number' || typeof record.saves !== 'number') return false;
    if (record.rate !== null && typeof record.rate !== 'number') return false;
  }
  return true;
}

function fresh(results: ExperimentResults): boolean {
  const age = Date.now() - Date.parse(results.asOf);
  return Number.isFinite(age) && age >= -24 * 60 * 60 * 1000 && age <= 24 * 60 * 60 * 1000;
}

function asOfLabel(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}

function ArmRow({ name, results }: { name: Arm; results: ExperimentResults }) {
  const arm = results.arms[name];
  return (
    <div className="result-row" data-testid={`results-${name}`}>
      <strong>{name === 'guided' ? 'Amount-first form' : 'Standard form'}</strong>
      <span data-testid={`results-${name}-visitors`}>{arm.visitors} visitors</span>
      <span data-testid={`results-${name}-saves`}>{arm.saves} saves</span>
      <span data-testid={`results-${name}-rate`}>{arm.rate === null ? '—' : `${arm.rate}%`}</span>
    </div>
  );
}

export function ResultsPanel() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    const url = `${import.meta.env.BASE_URL}${RESULTS_FILE}`;
    fetch(url, { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error('missing results');
        return response.json();
      })
      .then((data: unknown) => {
        if (!active) return;
        setState(isExperimentResults(data) && fresh(data) ? { kind: 'ready', results: data } : { kind: 'unavailable' });
      })
      .catch(() => {
        if (active) setState({ kind: 'unavailable' });
      });
    return () => { active = false; };
  }, []);

  if (state.kind === 'loading') {
    return <p className="muted" data-testid="results-loading">Checking for published results…</p>;
  }
  if (state.kind === 'unavailable') {
    return (
      <div className="results-unavailable" data-testid="results-unavailable">
        <h2>Results unavailable</h2>
        <p>No current Flagsmith snapshot is published here. Nothing is estimated or filled in.</p>
      </div>
    );
  }

  const { results } = state;
  const minVisitors = Math.min(results.arms.control.visitors, results.arms.guided.visitors);
  const minSaves = Math.min(results.arms.control.saves, results.arms.guided.saves);
  const collecting = minVisitors < MIN_ARM_VISITORS || minSaves < MIN_ARM_CONVERSIONS;

  return (
    <div className="results-panel" data-testid="results-panel">
      <div className="results-meta">
        <span>{results.status === 'running' ? 'Running' : 'Complete'}</span>
        <span>As of {asOfLabel(results.asOf)}</span>
      </div>
      <div className="result-head" aria-hidden="true">
        <span>Version</span><span>Visitors</span><span>Saves</span><span>Rate</span>
      </div>
      <ArmRow name="control" results={results} />
      <ArmRow name="guided" results={results} />

      {collecting ? (
        <p className="results-collecting" data-testid="results-collecting">
          Collecting data: {minVisitors} of {MIN_ARM_VISITORS} visitors and {minSaves} of {MIN_ARM_CONVERSIONS} saves on the smaller arm.
        </p>
      ) : results.sampleRatioMismatch ? (
        <p className="results-warning" data-testid="results-srm">
          The traffic split does not look even. Do not act on these figures yet.
        </p>
      ) : (
        <dl className="results-summary">
          <div>
            <dt>Chance the amount-first form is better</dt>
            <dd data-testid="results-win">{results.winProbability === null ? '—' : `${results.winProbability}%`}</dd>
          </div>
          <div>
            <dt>Lift against the standard form</dt>
            <dd data-testid="results-lift">{results.lift === null ? '—' : `${results.lift}%`}</dd>
          </div>
          <div>
            <dt>95% credible interval</dt>
            <dd data-testid="results-interval">
              {results.interval ? `${results.interval[0]}% to ${results.interval[1]}%` : '—'}
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}
