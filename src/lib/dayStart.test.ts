import { afterEach, describe, expect, it } from 'vitest';

import {
  dayRange,
  dayStart,
  dayNamed,
  DEFAULT_DAY_START_MIN,
  formatDayStart,
  getDayStart,
  logicalDate,
  monthStart,
  setDayStart,
  toDayStart,
  weekStart,
} from './dayStart';

const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

afterEach(() => setDayStart(DEFAULT_DAY_START_MIN));

describe('day start', () => {
  it('defaults to 03:30 and rejects values not offered', () => {
    expect(getDayStart()).toBe(210);
    expect(toDayStart(45)).toBe(210);
    expect(toDayStart('x')).toBe(210);
    expect(toDayStart(0)).toBe(0);
    setDayStart(360);
    expect(getDayStart()).toBe(360);
    expect(formatDayStart(210)).toBe('03:30');
    expect(formatDayStart(0)).toBe('00:00');
  });

  it('counts the small hours as the evening before', () => {
    expect(logicalDate(at(2026, 12, 28, 2, 0)).getTime()).toBe(at(2026, 12, 27));
    expect(logicalDate(at(2026, 12, 28, 3, 29)).getTime()).toBe(at(2026, 12, 27));
    expect(logicalDate(at(2026, 12, 28, 3, 30)).getTime()).toBe(at(2026, 12, 28));
    expect(logicalDate(at(2026, 12, 28, 23, 59)).getTime()).toBe(at(2026, 12, 28));
  });

  it('builds day bounds at the day-start time', () => {
    expect(dayStart(at(2026, 12, 28, 1, 0))).toBe(at(2026, 12, 27, 3, 30));
    expect(dayRange(at(2026, 12, 28, 12))).toEqual([
      at(2026, 12, 28, 3, 30),
      at(2026, 12, 29, 3, 30),
    ]);
    expect(dayStart(at(2026, 12, 28, 12), -1)).toBe(at(2026, 12, 27, 3, 30));
    // Across a month and a year end.
    expect(dayStart(at(2027, 1, 1, 2), 0)).toBe(at(2026, 12, 31, 3, 30));
  });

  it('midnight start behaves like the calendar', () => {
    expect(dayStart(at(2026, 12, 28, 1), 0, 0)).toBe(at(2026, 12, 28));
  });

  it('weeks start Monday at day start', () => {
    // 2026-12-28 is a Monday. Mon 02:00 still belongs to the week before.
    expect(weekStart(at(2026, 12, 28, 2))).toBe(at(2026, 12, 21, 3, 30));
    expect(weekStart(at(2026, 12, 28, 4))).toBe(at(2026, 12, 28, 3, 30));
    expect(weekStart(at(2027, 1, 3, 23))).toBe(at(2026, 12, 28, 3, 30));
    expect(weekStart(at(2026, 12, 28, 4), -1)).toBe(at(2026, 12, 21, 3, 30));
  });

  it('months start on the 1st at day start', () => {
    expect(monthStart(at(2027, 1, 1, 2))).toBe(at(2026, 12, 1, 3, 30));
    expect(monthStart(at(2027, 1, 1, 4))).toBe(at(2027, 1, 1, 3, 30));
    expect(monthStart(at(2027, 1, 15), -1)).toBe(at(2026, 12, 1, 3, 30));
    expect(monthStart(at(2027, 1, 15), 1)).toBe(at(2027, 2, 1, 3, 30));
  });

  it('a picked calendar date means the day named after it', () => {
    // A picker returns the date with some time of day; only the date counts.
    expect(dayNamed(new Date(2026, 11, 27, 0, 0))).toBe(at(2026, 12, 27, 3, 30));
    expect(dayNamed(new Date(2026, 11, 27, 23, 0))).toBe(at(2026, 12, 27, 3, 30));
    expect(dayNamed(new Date(2026, 11, 27), 0)).toBe(at(2026, 12, 27));
    // Round trip with logicalDate.
    expect(dayNamed(logicalDate(at(2026, 12, 28, 2)))).toBe(dayStart(at(2026, 12, 28, 2)));
  });
});

/**
 * Every half hour of two years, at every day start Settings offers: the day,
 * week and month containing a moment really contain it, and periods tile with
 * no gap or overlap. Run under a DST zone (TZ=Europe/Berlin, America/New_York,
 * America/Santiago) this is what catches an hour lost on a DST night.
 */
describe('day start sweep', () => {
  const from = at(2026, 1, 1);
  const to = at(2028, 1, 1);
  const STEP = 30 * 60_000;

  it('every moment lies in its own day, week and month', () => {
    for (const startMin of [0, 30, 60, 90, 120, 150, 210, 360]) {
      for (let t = from; t < to; t += STEP) {
        const [a, b] = dayRange(t, 0, startMin);
        if (!(a <= t && t < b)) throw new Error(`day ${startMin} ${new Date(t).toString()}`);
        if (dayStart(t, 1, startMin) !== b) throw new Error(`gap ${startMin} ${t}`);
        const w = weekStart(t, 0, startMin);
        if (!(w <= t && t < weekStart(t, 1, startMin))) throw new Error(`week ${startMin} ${t}`);
        const m = monthStart(t, 0, startMin);
        if (!(m <= t && t < monthStart(t, 1, startMin))) throw new Error(`month ${startMin} ${t}`);
        // The day is named after the date it starts on.
        if (logicalDate(t, startMin).getDate() !== new Date(a).getDate()) {
          throw new Error(`name ${startMin} ${t}`);
        }
      }
    }
  });
});
