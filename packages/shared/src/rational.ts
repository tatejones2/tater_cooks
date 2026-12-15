/**
 * Exact rational arithmetic for kitchen quantities.
 *
 * Quantities are stored as reduced fractions so that scaling never accumulates
 * floating-point error: 1/3 cup × 3 is exactly 1 cup, and scaling 4 → 6 → 4
 * always returns the original value because we always scale from the canonical
 * stored quantity.
 */
export type Rational = { numerator: number; denominator: number };

const MAX_SAFE = Number.MAX_SAFE_INTEGER;

export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

export function rational(numerator: number, denominator = 1): Rational {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator)) {
    throw new RangeError('Rational parts must be integers');
  }
  if (denominator === 0) throw new RangeError('Denominator cannot be zero');
  if (denominator < 0) {
    numerator = -numerator;
    denominator = -denominator;
  }
  const g = gcd(numerator, denominator);
  const n = numerator / g;
  const d = denominator / g;
  if (Math.abs(n) > MAX_SAFE || d > MAX_SAFE) throw new RangeError('Rational out of range');
  return { numerator: n === 0 ? 0 : n, denominator: d };
}

export const ZERO: Rational = { numerator: 0, denominator: 1 };
export const ONE: Rational = { numerator: 1, denominator: 1 };

export function multiply(a: Rational, b: Rational): Rational {
  // Cross-reduce first to keep numbers small.
  const g1 = gcd(a.numerator, b.denominator);
  const g2 = gcd(b.numerator, a.denominator);
  return rational(
    (a.numerator / g1) * (b.numerator / g2),
    (a.denominator / g2) * (b.denominator / g1),
  );
}

export function divide(a: Rational, b: Rational): Rational {
  if (b.numerator === 0) throw new RangeError('Division by zero');
  return multiply(a, { numerator: b.denominator, denominator: b.numerator });
}

export function add(a: Rational, b: Rational): Rational {
  return rational(a.numerator * b.denominator + b.numerator * a.denominator, a.denominator * b.denominator);
}

export function compare(a: Rational, b: Rational): number {
  return a.numerator * b.denominator - b.numerator * a.denominator;
}

export function toNumber(r: Rational): number {
  return r.numerator / r.denominator;
}

export function isInteger(r: Rational): boolean {
  return r.denominator === 1;
}

/** Convert a finite decimal (e.g. 1.25) to an exact rational (5/4). */
export function fromDecimalString(text: string): Rational {
  const match = /^(\d*)(?:\.(\d+))?$/.exec(text.trim());
  if (!match || (match[1] === '' && !match[2])) throw new RangeError(`Not a decimal: ${text}`);
  const whole = match[1] || '0';
  const frac = (match[2] ?? '').slice(0, 6); // more than 6 decimal places is noise in a kitchen
  const denominator = 10 ** frac.length;
  return rational(Number(whole) * denominator + Number(frac || '0'), denominator);
}

export function isValidRational(r: unknown): r is Rational {
  if (!r || typeof r !== 'object') return false;
  const { numerator, denominator } = r as Rational;
  return Number.isInteger(numerator) && Number.isInteger(denominator) && denominator > 0 && numerator >= 0;
}
