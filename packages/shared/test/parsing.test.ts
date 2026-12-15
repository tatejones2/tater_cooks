import { describe, expect, it } from 'vitest';
import { findTimers, parseHumanDuration, parseIsoDuration, parseYield, stepMentionsQuantity, mapCategory, formatMinutes } from '../src';

describe('durations', () => {
  it('parses ISO 8601', () => {
    expect(parseIsoDuration('PT1H30M')).toBe(90);
    expect(parseIsoDuration('P0DT0H20M')).toBe(20);
    expect(parseIsoDuration('PT90S')).toBe(2);
    expect(parseIsoDuration('PT0M')).toBeNull();
    expect(parseIsoDuration('nonsense')).toBeNull();
    expect(parseIsoDuration(undefined)).toBeNull();
  });
  it('parses human durations', () => {
    expect(parseHumanDuration('1 hr 30 mins')).toBe(90);
    expect(parseHumanDuration('45 minutes')).toBe(45);
    expect(parseHumanDuration('1 1/2 hours')).toBe(90);
    expect(parseHumanDuration('20-25 minutes')).toBe(25);
    expect(parseHumanDuration('about an hour')).toBeNull();
  });
  it('formats minutes', () => {
    expect(formatMinutes(45)).toBe('45 min');
    expect(formatMinutes(90)).toBe('1 hr 30 min');
    expect(formatMinutes(null)).toBeNull();
  });
});

describe('yields', () => {
  it('reads people yields', () => {
    expect(parseYield('4')).toMatchObject({ baseServings: 4, yieldUnit: null });
    expect(parseYield('Serves 4')).toMatchObject({ baseServings: 4, yieldUnit: null });
    expect(parseYield('4 servings')).toMatchObject({ baseServings: 4, yieldUnit: null });
    expect(parseYield(['4', '4 servings'])).toMatchObject({ baseServings: 4, yieldUnit: null });
    expect(parseYield(6)).toMatchObject({ baseServings: 6 });
  });
  it('keeps non-person yield units', () => {
    expect(parseYield('24 cookies')).toMatchObject({ baseServings: 24, yieldUnit: 'cookies' });
    expect(parseYield('Makes 1 loaf (10 slices)')).toMatchObject({ baseServings: 1, yieldUnit: 'loaf' });
  });
  it('leaves ranges and unknowns unset with a warning', () => {
    const r = parseYield('4-6');
    expect(r.baseServings).toBeNull();
    expect(r.warning).toMatch(/range/);
    expect(parseYield('a crowd')).toMatchObject({ baseServings: null });
    expect(parseYield(null)).toMatchObject({ baseServings: null, originalYield: null });
  });
});

describe('steps', () => {
  it('finds timers', () => {
    expect(findTimers('Bake for 25–30 minutes until golden.')).toEqual([{ label: '25–30 minutes', seconds: 1500, index: 9 }]);
    expect(findTimers('Simmer 1 1/2 hours, then rest 10 min.').map((t) => t.seconds)).toEqual([5400, 600]);
    expect(findTimers('Preheat to 350°F.')).toEqual([]);
  });
  it('flags fixed quantities in steps', () => {
    expect(stepMentionsQuantity('Add 1/2 cup of the stock.')).toBe(true);
    expect(stepMentionsQuantity('Whisk in 2 eggs')).toBe(true);
    expect(stepMentionsQuantity('Bake at 350°F for 20 minutes.')).toBe(false);
  });
});

describe('categories', () => {
  it('maps imported labels', () => {
    expect(mapCategory('Main Course')).toBe('dinner');
    expect(mapCategory('Side Dish')).toBe('sides');
    expect(mapCategory('Dessert')).toBe('desserts');
    expect(mapCategory('Appetizer')).toBe('snacks');
    expect(mapCategory('Italian')).toBeUndefined();
  });
});

describe('fractional yields', () => {
  it('does not turn "1/2 cup" or "1.5 quarts" into servings', () => {
    expect(parseYield('Makes 1/2 cup')).toMatchObject({ baseServings: null });
    expect(parseYield('1.5 quarts')).toMatchObject({ baseServings: null });
    expect(parseYield('½ cup')).toMatchObject({ baseServings: null });
  });
});
