import { normalizeFractions, parseNumber } from './quantity';
import { toNumber } from './rational';

export type TimerSuggestion = { label: string; seconds: number; index: number };

/**
 * Find time references in a step ("bake for 25–30 minutes", "simmer 1 1/2 hours") that the cook
 * can start as a timer. Ranges suggest the lower bound so nothing overcooks; the label keeps the range.
 */
export function findTimers(text: string): TimerSuggestion[] {
  const normalized = normalizeFractions(text);
  const re = /(\d+(?:\s+\d+\/\d+)?|\d+\/\d+|\d*\.\d+)(?:\s*(?:-|–|—|to)\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|minutes?|mins?|seconds?|secs?)\b/gi;
  const out: TimerSuggestion[] = [];
  for (const m of normalized.matchAll(re)) {
    const n = parseNumber(m[1]!);
    if (!n) continue;
    const unit = m[3]!.toLowerCase();
    const mult = unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1;
    const seconds = Math.round(toNumber(n) * mult);
    if (seconds < 10 || seconds > 48 * 3600) continue;
    out.push({ label: m[0].trim(), seconds, index: m.index ?? 0 });
  }
  return out;
}

const STEP_UNITS = String.raw`(?:cups?|c\.|tablespoons?|tbsps?|tbs|teaspoons?|tsps?|ounces?|oz|pounds?|lbs?|grams?|g|kg|kilograms?|ml|millilit(?:er|re)s?|lit(?:er|re)s?|l|pinch(?:es)?|cloves?|cans?|sticks?|eggs?)`;
const STEP_QUANTITY_RE = new RegExp(String.raw`(?:^|[\s(])(?:\d+(?:\s+\d+/\d+)?|\d+/\d+|\d*\.\d+)\s*${STEP_UNITS}(?![a-z])`, 'i');

/** True when a step mentions a fixed amount ("add 1/2 cup of the stock") that won't follow scaling. */
export function stepMentionsQuantity(text: string): boolean {
  return STEP_QUANTITY_RE.test(normalizeFractions(text));
}
