import { beforeEach, describe, expect, it } from 'vitest';
import { IDENTITY_KEY } from '../config';
import { getIdentity } from './identity';

describe('getIdentity', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('creates and persists an ahead_<uuid> identity', () => {
    const identity = getIdentity();
    expect(identity).toMatch(/^ahead_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(window.localStorage.getItem(IDENTITY_KEY)).toBe(identity);
    expect(getIdentity()).toBe(identity);
  });
});
