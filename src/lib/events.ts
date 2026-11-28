import { SENT_EVENT_PREFIX } from '../config';
import { client, hasFlagsmithKey } from './flagsmith';
import { getIdentity } from './identity';
import { safeGet, safeSet } from './storage';

const memorySent = new Set<string>();

function marker(name: string): string {
  return `${SENT_EVENT_PREFIX}${getIdentity()}.${name}`;
}

export function hasSentEvent(name: string): boolean {
  const key = marker(name);
  return memorySent.has(key) || safeGet(key) === '1';
}

/**
 * The SDK types flushEvents as void but some builds return a promise. Handle
 * both so a rejected network flush never becomes an unhandled rejection.
 */
export function flushEventsSafely(): void {
  if (!hasFlagsmithKey) return;
  const pending = client.flushEvents() as unknown;
  if (pending instanceof Promise) void pending.catch(() => undefined);
}

/** Send an event name only, at most once per identity. */
export function sendEventOnce(name: string): boolean {
  if (!hasFlagsmithKey || hasSentEvent(name)) return false;
  const key = marker(name);
  memorySent.add(key);
  safeSet(key, '1');
  // Name only: no value, traits, metadata or financial fields. An empty traits
  // object also prevents inherited identity traits from being attached.
  client.trackEvent(name, { traits: {} });
  // The marker stays set if the flush fails: the SDK keeps the queued event for
  // the next lifecycle flush, and we never send a duplicate event name.
  flushEventsSafely();
  return true;
}

export function clearSentEventMemory(): void {
  memorySent.clear();
}
