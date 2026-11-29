import type { FinanceAnalysis } from '../types';
import { formatDay } from '../lib/finance';

interface RunwayRibbonProps {
  analysis: FinanceAnalysis;
  label?: string;
  compact?: boolean;
}

interface Tick {
  date: string;
  label: string;
  percent: number;
  kind: 'bill' | 'money-in' | 'spend';
}

function percentBetween(date: string, start: string, end: string): number {
  const from = new Date(`${start}T00:00:00Z`).getTime();
  const to = new Date(`${end}T00:00:00Z`).getTime();
  const at = new Date(`${date}T00:00:00Z`).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return 0;
  return Math.min(100, Math.max(0, ((at - from) / (to - from)) * 100));
}

export function RunwayRibbon({ analysis, label = 'Your dated runway', compact = false }: RunwayRibbonProps) {
  const ticks: Tick[] = [];
  const seen = new Set<string>();

  analysis.timeline.forEach((entry) => {
    entry.commitmentIds.forEach((id, index) => {
      const key = `bill:${id}:${entry.date}`;
      if (seen.has(key)) return;
      seen.add(key);
      ticks.push({
        date: entry.date,
        label: entry.commitmentLabels[index] ?? 'Bill',
        percent: percentBetween(entry.date, analysis.today, analysis.horizon),
        kind: 'bill',
      });
    });
    entry.incomeIds.forEach((id, index) => {
      const key = `income:${id}:${entry.date}`;
      if (seen.has(key)) return;
      seen.add(key);
      ticks.push({
        date: entry.date,
        label: entry.incomeLabels[index] ?? 'Money in',
        percent: percentBetween(entry.date, analysis.today, analysis.horizon),
        kind: 'money-in',
      });
    });
    entry.expenseIds.forEach((id, index) => {
      const key = `spend:${id}:${entry.date}`;
      if (seen.has(key)) return;
      seen.add(key);
      ticks.push({
        date: entry.date,
        label: entry.expenseLabels[index] ?? 'Spend',
        percent: percentBetween(entry.date, analysis.today, analysis.horizon),
        kind: 'spend',
      });
    });
  });

  const breakDate = analysis.firstCommitmentShortfall?.date ?? null;
  const breakPercent = breakDate ? percentBetween(breakDate, analysis.today, analysis.horizon) : null;
  const summary = breakDate
    ? `${label}. Bills stop being fully covered on ${formatDay(breakDate)}.`
    : `${label}. Every listed bill stays covered in this window.`;

  return (
    <div className={`runway-ribbon ${compact ? 'compact' : ''}`} data-testid="runway-ribbon">
      <div className="ribbon-caption">
        <span>{label}</span>
        <strong>{breakDate ? `Coverage ends ${formatDay(breakDate)}` : 'All bills covered'}</strong>
      </div>
      <div className="ribbon-track" role="img" aria-label={summary}>
        <span className="ribbon-base" aria-hidden="true" />
        <span className="ribbon-start" aria-hidden="true">Today</span>
        <span className="ribbon-end" aria-hidden="true">{formatDay(analysis.horizon)}</span>
        {ticks.map((tick) => (
          <span
            key={`${tick.kind}:${tick.date}:${tick.label}`}
            className={`ribbon-tick ${tick.kind}`}
            style={{ left: `${tick.percent}%` }}
            title={`${tick.label} on ${formatDay(tick.date)}`}
            aria-hidden="true"
          />
        ))}
        {breakPercent !== null && (
          <span className="ribbon-break" style={{ left: `${breakPercent}%` }} aria-hidden="true" />
        )}
      </div>
      <p className="ribbon-legend" aria-hidden="true">
        <span><i className="legend-bill" /> Bill</span>
        <span><i className="legend-spend" /> Spend</span>
        <span><i className="legend-break" /> First uncovered day</span>
      </p>
    </div>
  );
}
