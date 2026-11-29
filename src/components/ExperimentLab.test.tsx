import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ExperimentLab } from './ExperimentLab';

const mocks = vi.hoisted(() => ({
  useFlags: vi.fn(),
}));

vi.mock('@flagsmith/flagsmith/react', () => ({
  useFlags: (...args: unknown[]) => mocks.useFlags(...args),
}));

function renderLab(connection: 'connected' | 'unavailable', onPreviewArmChange = () => undefined) {
  return render(
    <ExperimentLab
      hasKey
      connection={connection}
      previewArm={null}
      onPreviewArmChange={onPreviewArmChange}
      onNewVisitor={() => undefined}
      onOpenForm={() => undefined}
    />,
  );
}

describe('ExperimentLab', () => {
  beforeEach(() => {
    mocks.useFlags.mockReturnValue({
      expense_capture_flow: {
        enabled: true,
        value: 'guided',
        variant: 'guided',
        experiment: { inExperiment: true },
      },
    });
  });

  afterEach(cleanup);

  it('explains the experience without raw identifiers or invented results', () => {
    renderLab('connected');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Guided');
    expect(text).toContain('One form, two experiences');
    expect(text).toContain('Pipeline test, not a result');
    expect(text).toContain('simulated visitors, not a result');
    expect(text).toContain('95% credible interval');
    expect(text).not.toContain('71.6%');
    expect(text).not.toContain('60.8%');
    expect(text).not.toContain('1734');
    expect(text).not.toMatch(/ahead_[0-9a-f-]{36}/i);
  });

  it('does not present the fallback as a live assignment', () => {
    renderLab('unavailable');
    const text = document.body.textContent ?? '';
    expect(text).toContain('The experiment service did not respond');
    expect(text).toContain('This visit was not counted');
    expect(screen.getByTestId('result-inconclusive')).toBeInTheDocument();
  });

  it('offers a working local review switch for both treatments', () => {
    const onPreviewArmChange = vi.fn();
    renderLab('connected', onPreviewArmChange);
    expect(screen.getByTestId('review-mode')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('review-standard'));
    expect(onPreviewArmChange).toHaveBeenCalledWith('control');
    fireEvent.click(screen.getByTestId('review-guided'));
    expect(onPreviewArmChange).toHaveBeenCalledWith('guided');
    fireEvent.click(screen.getByTestId('review-off'));
    expect(onPreviewArmChange).toHaveBeenCalledWith(null);
  });
});
