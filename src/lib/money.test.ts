import { describe, expect, it } from 'vitest';
import { formatMinor, isValidMinor, legacyAmountToMinor, MAX_MINOR, parseBalance, parseSpend } from './money';

describe('shared money parser', () => {
  it('accepts plain decimals and grouped commas', () => {
    expect(parseSpend('12.50')).toBe(1250);
    expect(parseSpend('1,250')).toBe(125000);
    expect(parseSpend('1,00,000.75')).toBe(10000075);
    expect(parseBalance('0')).toBe(0);
    expect(parseBalance(' 9.99 ')).toBe(999);
  });

  it('rejects ambiguous, negative, empty and oversized inputs', () => {
    expect(parseSpend('0')).toBeNull();
    expect(parseSpend('-1')).toBeNull();
    expect(parseSpend('0x10')).toBeNull();
    expect(parseSpend('1e3')).toBeNull();
    expect(parseSpend('12.345')).toBeNull();
    expect(parseSpend('1,2,3')).toBeNull();
    expect(parseSpend('')).toBeNull();
    expect(parseSpend(String(MAX_MINOR / 100 + 1))).toBeNull();
  });

  it('converts legacy rupee values and validates integer paise', () => {
    expect(legacyAmountToMinor(0.1)).toBe(10);
    expect(legacyAmountToMinor(12.5)).toBe(1250);
    expect(legacyAmountToMinor(-1)).toBeNull();
    expect(legacyAmountToMinor('12.5')).toBeNull();
    expect(isValidMinor(10)).toBe(true);
    expect(isValidMinor(0)).toBe(false);
    expect(isValidMinor(0, true)).toBe(true);
  });

  it('formats paise as Indian rupees', () => {
    expect(formatMinor(1250)).toContain('12.50');
    expect(formatMinor(10000075)).toContain('1,00,000.75');
  });
});
