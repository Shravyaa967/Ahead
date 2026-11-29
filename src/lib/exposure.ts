import { EXPOSED_ARM_PREFIX } from '../config';
import type { Arm } from '../types';
import { getIdentity } from './identity';
import { safeGet, safeSet } from './storage';

function key(): string {
  return `${EXPOSED_ARM_PREFIX}${getIdentity()}`;
}

/** Read the arm this identity was first exposed to, without evaluating a flag. */
export function getExposedArm(): Arm | null {
  const value = safeGet(key());
  return value === 'control' || value === 'guided' ? value : null;
}

/** Remember the arm after the live form has recorded its one exposure. */
export function rememberExposure(arm: Arm): void {
  safeSet(key(), arm);
}
