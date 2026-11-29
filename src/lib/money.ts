/** Money is stored and calculated as integer paise. Never use binary floats for totals. */

export const MAX_MINOR = 999_999_999; // ₹9,999,999.99
// International groups (1,234,567) and Indian groups (1,23,45,678).
const MONEY_FORMAT = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/;

export interface ParseOptions {
  allowZero?: boolean;
}

function toMinor(raw: string, options: ParseOptions): number | null {
  const text = raw.trim();
  if (!text || !MONEY_FORMAT.test(text)) return null;
  const normalized = text.replace(/,/g, '');
  const [whole, fraction = ''] = normalized.split('.');
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(minor) || minor > MAX_MINOR) return null;
  if (options.allowZero ? minor < 0 : minor <= 0) return null;
  return minor;
}

/** Parses a positive spend. Rejects hex, exponents, more than two decimals and huge values. */
export function parseSpend(raw: string): number | null {
  return toMinor(raw, { allowZero: false });
}

/** Parses a non-negative balance. */
export function parseBalance(raw: string): number | null {
  return toMinor(raw, { allowZero: true });
}

/** Converts a stored legacy rupee amount into paise. New data already has amountMinor. */
export function legacyAmountToMinor(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const minor = Math.round(value * 100);
  return Number.isSafeInteger(minor) && minor <= MAX_MINOR ? minor : null;
}

export function isValidMinor(value: unknown, allowZero = false): value is number {
  return (
    Number.isSafeInteger(value) &&
    (value as number) >= 0 &&
    (value as number) <= MAX_MINOR &&
    (allowZero || (value as number) > 0)
  );
}

/** Formats a signed balance. Negative balances are shortfalls, not invalid data. */
export function formatMinor(minor: number): string {
  const safe = Number.isSafeInteger(minor) && Math.abs(minor) <= MAX_MINOR ? minor : 0;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(safe / 100);
}

export function moneyError(label: string, allowZero = false): string {
  return `${label} must be ${allowZero ? 'zero or more' : 'more than zero'}, with up to two decimals and no symbols.`;
}
