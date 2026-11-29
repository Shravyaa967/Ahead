import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultsPanel } from './ResultsPanel';
import type { ExperimentResults } from '../types';

const validResults: ExperimentResults = {
  status: 'running',
  asOf: new Date().toISOString(),
  arms: {
    control: { visitors: 120, saves: 61, rate: 50.8 },
    guided: { visitors: 118, saves: 84, rate: 71.2 },
  },
  winProbability: 96,
  interval: [2, 28],
  lift: 20.4,
  sampleRatioMismatch: false,
};

function mockFetch(payload: unknown, ok = true) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok,
    json: async () => payload,
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ResultsPanel', () => {
  it('shows a truthful unavailable state when no snapshot is published', async () => {
    mockFetch({}, false);
    render(<ResultsPanel />);
    expect(await screen.findByTestId('results-unavailable')).toHaveTextContent('Nothing is estimated or filled in');
  });

  it('shows an unavailable state for a stale snapshot', async () => {
    mockFetch({ ...validResults, asOf: '2020-01-01T00:00:00.000Z' });
    render(<ResultsPanel />);
    expect(await screen.findByTestId('results-unavailable')).toBeInTheDocument();
  });

  it('shows published counts and collecting guidance below the minimum sample', async () => {
    mockFetch({
      ...validResults,
      arms: {
        control: { visitors: 25, saves: 2, rate: 8 },
        guided: { visitors: 30, saves: 5, rate: 16.7 },
      },
    });
    render(<ResultsPanel />);
    expect(await screen.findByTestId('results-panel')).toBeInTheDocument();
    expect(screen.getByTestId('results-control-visitors')).toHaveTextContent('25 visitors');
    expect(screen.getByTestId('results-guided-saves')).toHaveTextContent('5 saves');
    expect(screen.getByTestId('results-collecting')).toHaveTextContent('25 of 50 visitors and 2 of 5 saves');
    expect(screen.queryByTestId('results-win')).toBeNull();
  });

  it('shows snapshot figures without claiming a winner', async () => {
    mockFetch(validResults);
    render(<ResultsPanel />);
    await waitFor(() => expect(screen.getByTestId('results-win')).toHaveTextContent('96%'));
    expect(screen.getByTestId('results-lift')).toHaveTextContent('20.4%');
    expect(screen.getByTestId('results-interval')).toHaveTextContent('2% to 28%');
    expect(screen.queryByText(/winner/i)).toBeNull();
  });

  it('warns about sample ratio mismatch once the minimum sample is met', async () => {
    mockFetch({ ...validResults, sampleRatioMismatch: true });
    render(<ResultsPanel />);
    expect(await screen.findByTestId('results-srm')).toHaveTextContent('traffic split does not look even');
  });
});
