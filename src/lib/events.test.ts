import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  trackEvent: vi.fn(),
  flushEvents: vi.fn(() => Promise.resolve()),
}));

vi.mock('./flagsmith', () => ({
  hasFlagsmithKey: true,
  client: { trackEvent: mocks.trackEvent, flushEvents: mocks.flushEvents },
}));

import { clearSentEventMemory, hasSentEvent, sendEventOnce } from './events';
import { rotateIdentity } from './identity';
import { clearPlannerData } from './storage';

describe('sendEventOnce', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearPlannerData();
    clearSentEventMemory();
    mocks.trackEvent.mockClear();
    mocks.flushEvents.mockClear();
  });

  it('sends a name-only event once per identity and flushes it', () => {
    expect(sendEventOnce('first_expense_saved')).toBe(true);
    expect(mocks.trackEvent).toHaveBeenCalledTimes(1);
    expect(mocks.trackEvent).toHaveBeenCalledWith('first_expense_saved', { traits: {} });
    expect(mocks.flushEvents).toHaveBeenCalledTimes(1);
    expect(hasSentEvent('first_expense_saved')).toBe(true);

    expect(sendEventOnce('first_expense_saved')).toBe(false);
    expect(mocks.trackEvent).toHaveBeenCalledTimes(1);
  });

  it('allows the same event for a new visitor identity', () => {
    expect(sendEventOnce('first_expense_saved')).toBe(true);
    rotateIdentity();
    clearSentEventMemory();
    expect(sendEventOnce('first_expense_saved')).toBe(true);
    expect(mocks.trackEvent).toHaveBeenCalledTimes(2);
  });
});
