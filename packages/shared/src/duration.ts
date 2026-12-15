import { normalizeFractions, parseNumber } from './quantity';
import { toNumber } from './rational';

/**
 * Parse an ISO 8601 duration ("PT1H30M", "P0DT0H20M", "PT90S") into whole minutes.
 * Returns null for missing, malformed or zero durations (sites often emit PT0M for "unknown").
 */
export function parseIsoDuration(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(value.trim());
  if (!m || value.trim().toUpperCase() === 'P' || value.trim().toUpperCase() === 'PT') return null;
  const [, d, h, min, s] = m;
  const total = Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(min ?? 0) + Number(s ?? 0) / 60;
  const rounded = Math.round(total);
  return Number.isFinite(rounded) && rounded > 0 && rounded < 60 * 24 * 30 ? rounded : null;
}

/** Parse human durations: "1 hr 30 mins", "45 minutes", "1 1/2 hours", "1h20m", "20-25 minutes" (upper bound). */
export function parseHumanDuration(value: string): number | null {
  const text = normalizeFractions(value.toLowerCase()).replace(/(\d)\s*-\s*(\d)/g, '$1-$2');
  let total = 0;
  let found = false;
  const re = /(\d+(?:\s+\d+\/\d+)?|\d+\/\d+|\d*\.\d+)(?:-(\d+(?:\.\d+)?))?\s*(days?|d\b|hours?|hrs?|h\b|minutes?|mins?|m\b)/g;
  for (const m of text.matchAll(re)) {
    const n = parseNumber(m[2] ?? m[1]!);
    if (!n) continue;
    const unit = m[3]!;
    const mult = unit.startsWith('d') ? 1440 : unit.startsWith('h') ? 60 : 1;
    total += toNumber(n) * mult;
    found = true;
  }
  if (!found) {
    const iso = parseIsoDuration(value.trim());
    return iso;
  }
  const rounded = Math.round(total);
  return rounded > 0 ? rounded : null;
}

export function formatMinutes(minutes: number | null | undefined): string | null {
  if (minutes == null || minutes <= 0) return null;
  if (minutes < 60) return `${minutes} min`;
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days} d`);
  if (hours) parts.push(`${hours} hr`);
  if (mins) parts.push(`${mins} min`);
  return parts.join(' ');
}

/** Total time if known, otherwise prep + cook when both are known. Never invented. */
export function displayTotalMinutes(r: { totalMinutes: number | null; prepMinutes: number | null; cookMinutes: number | null }): number | null {
  if (r.totalMinutes) return r.totalMinutes;
  if (r.prepMinutes && r.cookMinutes) return r.prepMinutes + r.cookMinutes;
  return null;
}
