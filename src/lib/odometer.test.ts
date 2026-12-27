import { describe, expect, it } from 'vitest';

import type { Odometer, OdometerReading } from '../types';
import { DEFAULT_DAY_START_MIN, getDayStart, setDayStart } from './dayStart';
import { reading, refuel, trip } from './entries.fixtures';
import {
  addDays,
  allPeriodKm,
  comparisonTotals,
  DAY_MS,
  dayMonth,
  distanceBetween,
  elapsedDays,
  formatOdometer,
  issueMessage,
  MAX_ODOMETER_KM,
  odometerPoints,
  parseOdometerKm,
  periodAxisLabel,
  periodKm,
  periodsSincePurchase,
  periodTitle,
  periodYearMark,
  projection,
  purchaseDay,
  readingsNewestFirst,
  shortDate,
  shouldRemindOdometer,
  sincePurchase,
  validateReading,
  validateSetup,
  weeklyComparison,
} from './odometer';

/**
 * Dates in November/December 2026, local time. Mondays: 2, 9, 16, 23, 30 Nov,
 * 7 Dec. Weeks and months start at the default day start, 03:30.
 */
const d = (day: number, h = 12, m = 0, month = 10, year = 2026) =>
  new Date(year, month, day, h, m).getTime();
/** A week boundary: Monday 03:30. */
const mon = (day: number, month = 10) => d(day, 3, 30, month);

const r = (id: string, at: number, km: number): OdometerReading => ({ id, at, km });

const odo = (
  purchasedAt: number,
  purchaseKm: number,
  ...readings: OdometerReading[]
): Odometer => ({
  setup: { purchasedAt, purchaseKm },
  readings,
});

it('runs on the default 03:30 day start', () => {
  expect(getDayStart()).toBe(DEFAULT_DAY_START_MIN);
});

describe('parseOdometerKm', () => {
  it('reads the ways a big number is typed', () => {
    expect(parseOdometerKm('78000')).toBe(78000);
    expect(parseOdometerKm('78 000')).toBe(78000);
    expect(parseOdometerKm('78\u00a0000')).toBe(78000);
    expect(parseOdometerKm('78,000')).toBe(78000);
    expect(parseOdometerKm('78.000')).toBe(78000);
    expect(parseOdometerKm('1,234,567')).toBe(1234567);
    expect(parseOdometerKm('1 234 567 km')).toBe(1234567);
    expect(parseOdometerKm('78,000km')).toBe(78000);
    expect(parseOdometerKm(' 0 ')).toBe(0);
  });

  it('still reads a comma with fewer than three digits after it as a decimal', () => {
    expect(parseOdometerKm('12,5')).toBe(12.5);
    expect(parseOdometerKm('12.5')).toBe(12.5);
  });

  it('refuses what is not a number', () => {
    expect(parseOdometerKm('')).toBeUndefined();
    expect(parseOdometerKm('abc')).toBeUndefined();
    expect(parseOdometerKm('-5')).toBeUndefined();
    expect(parseOdometerKm('1,2,3')).toBeUndefined();
    expect(parseOdometerKm('78,000.5')).toBeUndefined();
  });
});

describe('formatOdometer', () => {
  it('groups whole km', () => {
    expect(formatOdometer(78000)).toBe('78 000 km');
    expect(formatOdometer(1234567.6)).toBe('1 234 568 km');
    expect(formatOdometer(999)).toBe('999 km');
    expect(formatOdometer(0)).toBe('0 km');
    expect(formatOdometer(-1500)).toBe('-1 500 km');
  });
});

describe('shortDate / dayMonth', () => {
  it('labels a week by its Monday', () => {
    expect(shortDate(mon(7, 11))).toBe('7.12');
    expect(dayMonth(mon(7, 11))).toBe('7 Dec');
  });
});

describe('purchaseDay', () => {
  it('is local midnight of the calendar date', () => {
    expect(purchaseDay(d(5, 15, 42))).toBe(d(5, 0, 0));
    expect(purchaseDay(d(5, 1, 0))).toBe(d(5, 0, 0));
  });
});

describe('validateReading', () => {
  const o = odo(d(1, 0, 0), 50000, r('a', d(8), 50300), r('b', d(15), 50600));
  const now = d(20);

  it('accepts a reading that fits between or after the others', () => {
    expect(validateReading(o, { at: d(10), km: 50400 }, now)).toBeUndefined();
    expect(validateReading(o, { at: d(19), km: 50700 }, now)).toBeUndefined();
    expect(validateReading(o, { at: d(15), km: 50600 }, now)).toBeUndefined();
  });

  it('refuses an odometer going down, naming the reading it clashes with', () => {
    expect(validateReading(o, { at: d(19), km: 50500 }, now)).toEqual({
      code: 'down',
      against: { at: d(15), km: 50600 },
    });
    // Higher than a LATER reading is the same mistake seen from the other side.
    expect(validateReading(o, { at: d(10), km: 50700 }, now)).toEqual({
      code: 'down',
      against: { at: d(15), km: 50600 },
    });
    // Below the purchase.
    expect(validateReading(o, { at: d(3), km: 49000 }, now)).toEqual({
      code: 'down',
      against: { at: d(1, 0, 0), km: 50000 },
    });
  });

  it('names the nearest earlier reading when several are higher', () => {
    expect(validateReading(o, { at: d(19), km: 50100 }, now)).toMatchObject({
      against: { at: d(15) },
    });
  });

  it('does not compare an edited reading with its own old value', () => {
    expect(validateReading(o, { id: 'b', at: d(15), km: 50550 }, now)).toBeUndefined();
    expect(validateReading(o, { id: 'b', at: d(15), km: 50200 }, now)).toMatchObject({
      code: 'down',
      against: { km: 50300 },
    });
  });

  it('refuses bad numbers, huge numbers, the future and before the purchase', () => {
    expect(validateReading(o, { at: d(19), km: NaN }, now)).toEqual({ code: 'number' });
    expect(validateReading(o, { at: d(19), km: -1 }, now)).toEqual({ code: 'number' });
    expect(validateReading(o, { at: d(19), km: MAX_ODOMETER_KM + 1 }, now)).toEqual({
      code: 'tooBig',
    });
    expect(validateReading(o, { at: d(19), km: MAX_ODOMETER_KM }, now)).toBeUndefined();
    expect(validateReading(o, { at: now + 2 * 60_000, km: 51000 }, now)).toEqual({
      code: 'future',
    });
    expect(validateReading(o, { at: now + 30_000, km: 51000 }, now)).toBeUndefined();
    expect(validateReading(o, { at: d(1, 0, 0) - 1, km: 50000 }, now)).toEqual({
      code: 'beforePurchase',
    });
  });

  it('allows equal km at another time (the car stood still)', () => {
    expect(validateReading(o, { at: d(16), km: 50600 }, now)).toBeUndefined();
  });
});

describe('validateSetup', () => {
  const readings = [r('a', d(8), 50300)];
  const now = d(20);

  it('accepts a past date below the readings', () => {
    expect(validateSetup({ purchasedAt: d(1, 0, 0), purchaseKm: 50000 }, readings, now)).toBe(
      undefined,
    );
    expect(validateSetup({ purchasedAt: d(1, 0, 0), purchaseKm: 0 }, [], now)).toBeUndefined();
  });

  it('accepts today', () => {
    expect(validateSetup({ purchasedAt: purchaseDay(now), purchaseKm: 0 }, [], now)).toBe(
      undefined,
    );
  });

  it('refuses a purchase in the future', () => {
    expect(validateSetup({ purchasedAt: d(21, 0, 0), purchaseKm: 0 }, [], now)).toEqual({
      code: 'purchaseFuture',
    });
  });

  it('refuses a date after logged readings, or km above them', () => {
    expect(validateSetup({ purchasedAt: d(9, 0, 0), purchaseKm: 0 }, readings, now)).toEqual({
      code: 'purchaseAfterReadings',
    });
    expect(validateSetup({ purchasedAt: d(1, 0, 0), purchaseKm: 60000 }, readings, now)).toEqual({
      code: 'purchaseAbove',
    });
  });

  it('refuses bad km', () => {
    expect(validateSetup({ purchasedAt: d(1), purchaseKm: -3 }, [], now)).toEqual({
      code: 'number',
    });
    expect(validateSetup({ purchasedAt: d(1), purchaseKm: 1e12 }, [], now)).toEqual({
      code: 'tooBig',
    });
  });
});

describe('issueMessage', () => {
  it('says what clashes', () => {
    expect(issueMessage({ code: 'down', against: { at: d(15, 12), km: 50600 } }, d(20))).toBe(
      "Odometer can't go down: it said 50 600 km on Sun, 15 Nov.",
    );
    expect(issueMessage({ code: 'future' }, d(20))).toBe('That time is in the future.');
    for (const code of [
      'number',
      'tooBig',
      'future',
      'beforePurchase',
      'purchaseFuture',
      'purchaseAfterReadings',
      'purchaseAbove',
    ] as const) {
      const msg = issueMessage({ code }, d(20));
      expect(msg, code).not.toContain('odometer.');
      expect(msg.length, code).toBeGreaterThan(5);
    }
  });
});

describe('odometerPoints', () => {
  it('is empty when not set up', () => {
    expect(odometerPoints({ readings: [r('a', d(8), 100)] })).toEqual([]);
  });

  it('puts the purchase first and sorts unsorted readings', () => {
    const o = odo(d(1), 10, r('c', d(20), 300), r('a', d(5), 100), r('b', d(10), 200));
    expect(odometerPoints(o).map((p) => p.km)).toEqual([10, 100, 200, 300]);
  });

  it('leaves out readings from before the purchase', () => {
    expect(odometerPoints(odo(d(10), 500, r('a', d(5), 100))).map((p) => p.km)).toEqual([500]);
  });

  it('readingsNewestFirst', () => {
    expect(
      readingsNewestFirst([r('a', d(5), 1), r('c', d(20), 3), r('b', d(10), 2)]).map((x) => x.id),
    ).toEqual(['c', 'b', 'a']);
  });
});

describe('distanceBetween', () => {
  const points = [
    { at: mon(2), km: 1000 },
    { at: mon(23), km: 1300 },
  ];

  it('splits a pair spanning three weeks by time', () => {
    expect(distanceBetween(points, mon(2), mon(9)).km).toBeCloseTo(100);
    expect(distanceBetween(points, mon(9), mon(16)).km).toBeCloseTo(100);
    expect(distanceBetween(points, mon(16), mon(23)).km).toBeCloseTo(100);
    expect(distanceBetween(points, 0, Number.MAX_SAFE_INTEGER).km).toBeCloseTo(300);
  });

  it('never extrapolates beyond the first and last point', () => {
    expect(distanceBetween(points, mon(23), mon(30))).toEqual({ km: 0, coveredMs: 0 });
    expect(distanceBetween(points, mon(2) - 7 * DAY_MS, mon(2))).toEqual({ km: 0, coveredMs: 0 });
    // Half covered: only the covered half is counted.
    const half = distanceBetween(points, mon(23) - 3.5 * DAY_MS, mon(23) + 3.5 * DAY_MS);
    expect(half.km).toBeCloseTo(50);
    expect(half.coveredMs).toBe(3.5 * DAY_MS);
  });

  it('counts a pair that goes down as 0, not negative', () => {
    expect(
      distanceBetween(
        [
          { at: d(1), km: 500 },
          { at: d(5), km: 400 },
          { at: d(9), km: 600 },
        ],
        0,
        d(30),
      ).km,
      // 100, not 0 + 200: the climb from 400 back to 500 was driven already.
      // Whichever reading is the typo, the pairs then add up to max − first.
    ).toBe(100);
  });

  it('puts two readings at the same moment at that moment', () => {
    const same = [
      { at: d(1), km: 100 },
      { at: d(5), km: 200 },
      { at: d(5), km: 250 },
    ];
    expect(distanceBetween(same, d(5), d(6)).km).toBe(50);
    expect(distanceBetween(same, d(4), d(5)).km).toBeCloseTo(25);
  });

  it('nothing with fewer than two points', () => {
    expect(distanceBetween([], 0, 1e15)).toEqual({ km: 0, coveredMs: 0 });
    expect(distanceBetween([{ at: d(1), km: 5 }], 0, 1e15)).toEqual({ km: 0, coveredMs: 0 });
  });
});

describe('periodKm', () => {
  it('weeks: covered ones get their share, others none', () => {
    const o = odo(mon(2), 1000, r('a', mon(23), 1300));
    const weeks = periodKm(o, 'week', d(25), 5);
    expect(weeks.map((w) => w.start)).toEqual([mon(26, 9), mon(2), mon(9), mon(16), mon(23)]);
    expect(weeks.map((w) => (w.km === undefined ? undefined : Math.round(w.km)))).toEqual([
      undefined,
      100,
      100,
      100,
      undefined,
    ]);
    expect(weeks.map((w) => w.full)).toEqual([false, true, true, true, false]);
    expect(weeks[4].end).toBe(mon(30));
  });

  it('a week only partly covered is marked so', () => {
    const o = odo(mon(2), 1000, r('a', d(5, 15, 30), 1100));
    const [w] = periodKm(o, 'week', d(5, 16), 1);
    expect(w.km).toBeCloseTo(100);
    expect(w.full).toBe(false);
  });

  it('weeks start at 03:30 Monday: Monday 02:00 is still last week', () => {
    const o = odo(mon(2), 0, r('a', d(9, 2, 0), 70), r('b', d(9, 5, 0), 100));
    const weeks = periodKm(o, 'week', d(10), 2);
    expect(weeks[0].km).toBeCloseTo(70 + (30 * 1.5) / 3);
    expect(weeks[1].km).toBeCloseTo((30 * 1.5) / 3);
  });

  it('months split a pair across the boundary by time', () => {
    // 20 Nov 03:30 → 11 Dec 03:30 is 21 days: 11 in November (to 1 Dec 03:30), 10 in December.
    const o = odo(d(20, 3, 30), 0, r('a', d(11, 3, 30, 11), 2100));
    const months = periodKm(o, 'month', d(20, 12, 0, 11), 3);
    expect(months.map((m) => m.start)).toEqual([d(1, 3, 30, 9), d(1, 3, 30), d(1, 3, 30, 11)]);
    expect(months[0].km).toBeUndefined();
    expect(months[1].km).toBeCloseTo(1100);
    expect(months[2].km).toBeCloseTo(1000);
  });

  it('always returns at least the current period', () => {
    expect(periodKm({ readings: [] }, 'week', d(10), 0)).toHaveLength(1);
  });
});

describe('allPeriodKm', () => {
  /** With another day start for one test; the module default is restored after. */
  const withDayStart = (min: number, fn: () => void) => {
    setDayStart(min);
    try {
      fn();
    } finally {
      setDayStart(DEFAULT_DAY_START_MIN);
    }
  };

  it('is empty when not set up', () => {
    expect(allPeriodKm({ readings: [] }, 'week', d(10))).toEqual([]);
    expect(periodsSincePurchase({ readings: [] }, 'month', d(10))).toBe(0);
  });

  it('every week from the purchase week to the current one, oldest first', () => {
    // Bought Monday 2 Nov (stored at midnight); now Wednesday 25 Nov.
    const o = odo(d(2, 0, 0), 1000, r('a', d(23, 12), 1300));
    const weeks = allPeriodKm(o, 'week', d(25));
    expect(weeks.map((w) => w.start)).toEqual([mon(2), mon(9), mon(16), mon(23)]);
    expect(weeks[weeks.length - 1].end).toBe(mon(30));
  });

  it('the purchase DATE picks the first period, not the midnight it is stored at', () => {
    // Monday 00:00 is still Sunday's app day at 03:30, but a car bought on
    // Monday has no km in the week before.
    expect(periodsSincePurchase(odo(d(2, 0, 0), 0), 'week', d(4))).toBe(1);
    // Bought on Sunday 1 Nov: that week (from Monday 26 Oct) is the first.
    const sun = allPeriodKm(odo(d(1, 0, 0), 0), 'week', d(4));
    expect(sun.map((w) => w.start)).toEqual([mon(26, 9), mon(2)]);
    // Bought on the 1st: that month, not the one before.
    const months = allPeriodKm(odo(d(1, 0, 0), 0), 'month', d(20, 12, 0, 11));
    expect(months.map((m) => m.start)).toEqual([d(1, 3, 30), d(1, 3, 30, 11)]);
  });

  it('follows the day start: Monday 02:00 is last week at 03:30, this week at midnight', () => {
    const o = odo(d(2, 0, 0), 0);
    expect(periodsSincePurchase(o, 'week', d(30, 2, 0))).toBe(4);
    withDayStart(0, () => {
      expect(periodsSincePurchase(o, 'week', d(30, 2, 0))).toBe(5);
      expect(allPeriodKm(o, 'week', d(30, 2, 0))[0].start).toBe(d(2, 0, 0));
    });
  });

  it('months across a year boundary', () => {
    const o = odo(d(20, 0, 0, 8, 2025), 0);
    const months = allPeriodKm(o, 'month', d(27, 12, 0, 11, 2026));
    expect(months).toHaveLength(16);
    expect(months[0].start).toBe(d(1, 3, 30, 8, 2025));
    expect(months[15].start).toBe(d(1, 3, 30, 11, 2026));
  });

  it('a car bought this week has just the current week', () => {
    expect(allPeriodKm(odo(d(24, 0, 0), 0), 'week', d(25))).toHaveLength(1);
  });

  it('the bars add up to the km since purchase (midnight day start, nothing cut)', () => {
    withDayStart(0, () => {
      const o = odo(d(3, 0, 0), 500, r('a', d(11, 18), 900), r('b', d(5, 7, 0, 11), 2100));
      const total = (p: { km?: number }[]) => p.reduce((s, x) => s + (x.km ?? 0), 0);
      expect(total(allPeriodKm(o, 'week', d(20, 12, 0, 11)))).toBeCloseTo(1600);
      expect(total(allPeriodKm(o, 'month', d(20, 12, 0, 11)))).toBeCloseTo(1600);
    });
  });

  // Meaningful under a DST zone (CI runs it in the local zone; try
  // TZ=America/New_York): 2026's spring and autumn changes fall inside.
  it('a whole year of weeks: every start Monday at day start, tiling with no gap', () => {
    const o = odo(new Date(2026, 0, 1).getTime(), 0);
    const weeks = allPeriodKm(o, 'week', new Date(2026, 11, 27, 12).getTime());
    expect(weeks).toHaveLength(52);
    for (let i = 0; i < weeks.length; i++) {
      const s = new Date(weeks[i].start);
      expect([s.getDay(), s.getHours(), s.getMinutes()], s.toString()).toEqual([1, 3, 30]);
      if (i > 0) expect(weeks[i].start).toBe(weeks[i - 1].end);
    }
    expect(weeks[0].start).toBe(new Date(2025, 11, 29, 3, 30).getTime());
  });

  it('stops at a guard for an absurd purchase date', () => {
    const o = odo(new Date(1900, 0, 1).getTime(), 0);
    expect(periodsSincePurchase(o, 'week', d(10))).toBe(2000);
  });
});

describe('period labels', () => {
  it('axis: Monday as day.month for weeks, short month for months', () => {
    expect(periodAxisLabel({ start: mon(7, 11) }, 'week')).toBe('7.12');
    expect(periodAxisLabel({ start: d(1, 3, 30, 11) }, 'month')).toBe('Dec');
  });

  it('marks the first bar and each new year only', () => {
    const p = [d(1, 3, 30, 10, 2025), d(1, 3, 30, 11, 2025), d(1, 3, 30, 0, 2026)].map((start) => ({
      start,
    }));
    expect(p.map((_, i) => periodYearMark(p, i))).toEqual([2025, undefined, 2026]);
    expect(periodYearMark([], 0)).toBeUndefined();
  });

  it('title: week of, with the year only when it is not this year; months in full', () => {
    expect(periodTitle({ start: mon(7, 11) }, 'week', d(10, 12, 0, 11))).toBe('Week of 7 Dec');
    expect(periodTitle({ start: mon(7, 11) }, 'week', d(10, 12, 0, 0, 2027))).toBe(
      'Week of 7 Dec 2026',
    );
    expect(periodTitle({ start: d(1, 3, 30, 11) }, 'month', d(10))).toBe('December 2026');
  });
});

describe('sincePurchase', () => {
  it('is undefined when not set up', () => {
    expect(sincePurchase({ readings: [] }, d(10))).toBeUndefined();
  });

  it('totals and averages up to the latest reading, not up to now', () => {
    const o = odo(d(1, 0, 0), 78000, r('a', d(11, 0, 0), 78500), r('b', d(21, 0, 0), 79000));
    const s = sincePurchase(o, d(30, 12))!;
    expect(s.totalKm).toBe(1000);
    expect(s.latestKm).toBe(79000);
    expect(s.latestAt).toBe(d(21, 0, 0));
    expect(s.daysOwned).toBe(29);
    expect(s.perDay).toBeCloseTo(50);
    expect(s.perWeek).toBeCloseTo(350);
    expect(s.perMonth).toBeCloseTo((50 * 365.25) / 12);
  });

  it('has no pace without a reading, and owns the car at least one day', () => {
    const s = sincePurchase(odo(purchaseDay(d(10, 9)), 0), d(10, 9))!;
    expect(s.totalKm).toBe(0);
    expect(s.daysOwned).toBe(1);
    expect(s.perDay).toBeUndefined();
  });

  it('a reading on the purchase day divides by one day, not by zero', () => {
    const s = sincePurchase(odo(d(10, 0, 0), 0, r('a', d(10, 6, 0), 40)), d(10, 7))!;
    expect(s.perDay).toBe(40);
    expect(Number.isFinite(s.perWeek)).toBe(true);
  });

  it('copes with huge numbers', () => {
    const s = sincePurchase(odo(d(1, 0, 0), 9_000_000, r('a', d(11, 0, 0), 9_999_999)), d(12))!;
    expect(s.totalKm).toBe(999_999);
    expect(s.perDay).toBeCloseTo(99_999.9);
  });

  it('never shows a negative total from a merged reading that went down', () => {
    const s = sincePurchase(odo(d(1, 0, 0), 5000, r('a', d(11, 0, 0), 4000)), d(12))!;
    expect(s.totalKm).toBe(0);
  });
});

describe('projection', () => {
  it('needs at least a week of readings', () => {
    expect(projection(odo(d(1, 0, 0), 0), d(20))).toBeUndefined();
    expect(projection(odo(d(1, 0, 0), 0, r('a', d(7, 23, 0), 300)), d(20))).toBeUndefined();
    expect(projection({ readings: [] }, d(20))).toBeUndefined();
  });

  it('projects a year and the next round 10 000 at the current pace', () => {
    // 50 km a day for 20 days, 78 000 → 79 000.
    const o = odo(d(1, 0, 0), 78000, r('a', d(21, 0, 0), 79000));
    const p = projection(o, d(21, 0, 0))!;
    expect(p.perDay).toBeCloseTo(50);
    expect(p.perYear).toBeCloseTo(50 * 365.25);
    expect(p.basisDays).toBeCloseTo(20);
    expect(p.nextMilestoneKm).toBe(80000);
    expect(p.milestoneAt).toBe(d(21, 0, 0) + 20 * DAY_MS);
    expect(p.estimatedNowKm).toBe(79000);
    // 21 Nov → 1 Jan is 41 days.
    expect(p.endOfYearKm).toBeCloseTo(79000 + 41 * 50, 0);
  });

  it('carries the pace forward to now for "odometer today"', () => {
    const o = odo(d(1, 0, 0), 0, r('a', d(11, 0, 0), 1000));
    expect(projection(o, d(13, 0, 0))!.estimatedNowKm).toBeCloseTo(1200);
  });

  it('measures the pace over the last 90 days only', () => {
    // A slow first year (10 km/day), then 90 days at 100 km/day.
    // Calendar dates, not `+ n * DAY_MS`: 90 days of 24 h are not 90 calendar
    // days when the spring DST change falls inside them.
    const start = new Date(2025, 0, 1).getTime();
    const mid = new Date(2026, 0, 1).getTime();
    const end = new Date(2026, 3, 1).getTime(); // 1 Jan → 1 Apr 2026: 90 days
    const o = odo(start, 0, r('a', mid, 3650), r('b', end, 3650 + 9000));
    const p = projection(o, end)!;
    expect(p.perDay).toBeCloseTo(100);
    expect(p.basisDays).toBeCloseTo(90);
  });

  it('exactly on a round number aims at the next one', () => {
    const o = odo(d(1, 0, 0), 0, r('a', d(11, 0, 0), 10000));
    expect(projection(o, d(11))!.nextMilestoneKm).toBe(20000);
  });

  it('a car that has not moved gets no milestone date', () => {
    const o = odo(d(1, 0, 0), 5000, r('a', d(11, 0, 0), 5000));
    const p = projection(o, d(12))!;
    expect(p.perDay).toBe(0);
    expect(p.milestoneAt).toBeUndefined();
    expect(p.endOfYearKm).toBe(5000);
  });
});

describe('shouldRemindOdometer', () => {
  const o = odo(d(1, 0, 0), 0, r('a', d(10, 12), 100));

  it('never when not set up', () => {
    expect(shouldRemindOdometer({ readings: [r('a', d(1), 1)] }, undefined, d(30))).toBe(false);
  });

  it('after seven days since the latest reading', () => {
    expect(shouldRemindOdometer(o, undefined, d(17, 11, 59))).toBe(false);
    expect(shouldRemindOdometer(o, undefined, d(17, 12))).toBe(true);
    expect(shouldRemindOdometer(o, undefined, d(25))).toBe(true);
  });

  it('counts from the purchase while there are no readings', () => {
    expect(shouldRemindOdometer(odo(d(1, 0, 0), 0), undefined, d(7, 23))).toBe(false);
    expect(shouldRemindOdometer(odo(d(1, 0, 0), 0), undefined, d(8, 0))).toBe(true);
  });

  it('uses the newest reading whatever the order', () => {
    const unsorted = odo(d(1, 0, 0), 0, r('b', d(20), 300), r('a', d(10), 100));
    expect(shouldRemindOdometer(unsorted, undefined, d(25))).toBe(false);
  });

  it('stays hidden while snoozed, and comes back after', () => {
    const until = d(26, 3, 30);
    expect(shouldRemindOdometer(o, until, d(26, 3, 29))).toBe(false);
    expect(shouldRemindOdometer(o, until, until)).toBe(true);
  });

  it('a purchase date in the future (bad import) does not remind', () => {
    expect(shouldRemindOdometer(odo(d(30), 0), undefined, d(10))).toBe(false);
  });
});

describe('weeklyComparison', () => {
  // Odometer: 1000 on Mon 2 Nov 03:30, 1140 on Mon 9 Nov 03:30 → 140 km that week.
  const o = odo(mon(2), 1000, r('a', mon(9), 1140));
  const entries = [
    reading('r0', d(1, 20), 300), // the Sunday before: the baseline
    trip('t1', d(3, 9), 'a', 'b', { rangeKm: 250 }), // 50 used
    trip('t2', d(5, 9), 'b', 'c', { rangeKm: 150 }), // 100 used
    refuel('f', d(6, 9), 30, 15000, 500),
    reading('r1', d(8, 20), 480), // 20 used
    trip('t3', d(10, 9), 'c', 'd', { rangeKm: 400 }), // next week: outside
  ];

  it('compares odometer km with range used over the same week', () => {
    const rows = weeklyComparison(o, entries, d(10), 4);
    expect(rows).toHaveLength(1);
    const [w] = rows;
    expect(w.start).toBe(mon(2));
    expect(w.odoKm).toBeCloseTo(140);
    expect(w.rangeUsedKm).toBe(170);
    expect(w.ratio).toBeCloseTo(170 / 140);
    expect(w.diff).toBeCloseTo(30);
    expect(w.full).toBe(true);
  });

  it('counts range used only over the part of the week the readings cover', () => {
    // Readings stop on Wednesday 4 Nov 12:00, so Friday-on trips are not compared.
    const partial = odo(mon(2), 1000, r('a', d(4, 12), 1100));
    const [w] = weeklyComparison(partial, entries, d(10), 2);
    expect(w.full).toBe(false);
    expect(w.odoKm).toBeCloseTo(100);
    expect(w.rangeUsedKm).toBe(50);
  });

  it('includes an entry at the very moment of the last reading', () => {
    const atEnd = odo(mon(2), 1000, r('a', d(5, 9), 1100));
    const [w] = weeklyComparison(atEnd, entries, d(10), 2);
    expect(w.rangeUsedKm).toBe(150);
  });

  it('nothing to compare without two points', () => {
    expect(weeklyComparison(odo(mon(2), 1000), entries, d(10), 4)).toEqual([]);
    expect(weeklyComparison({ readings: [] }, entries, d(10), 4)).toEqual([]);
  });

  it('a week the car did not move has no ratio, not Infinity', () => {
    const still = odo(mon(2), 1000, r('a', mon(9), 1000));
    const [w] = weeklyComparison(still, entries, d(10), 2);
    expect(w.odoKm).toBe(0);
    expect(w.ratio).toBeUndefined();
    expect(w.diff).toBe(170);
  });

  it('totals', () => {
    expect(
      comparisonTotals([
        { start: 0, end: 1, odoKm: 100, rangeUsedKm: 110, full: true, diff: 10 },
        { start: 1, end: 2, odoKm: 100, rangeUsedKm: 90, full: true, diff: -10 },
      ]),
    ).toEqual({ odoKm: 200, rangeUsedKm: 200, ratio: 1 });
    expect(comparisonTotals([])).toEqual({ odoKm: 0, rangeUsedKm: 0 });
  });
});

/**
 * Each span below crosses every DST change of the zones the suite is run in
 * (US 8 Mar / 1 Nov, EU 29 Mar / 25 Oct, Lord Howe 5 Apr / 4 Oct 2026), so
 * with TZ set to any of them a 23 h or 25 h day sits inside.
 */
describe('calendar days across DST', () => {
  const spring = [new Date(2026, 2, 1).getTime(), new Date(2026, 3, 10).getTime()];
  const autumn = [new Date(2026, 9, 1).getTime(), new Date(2026, 10, 10).getTime()];

  it('elapsedDays counts the days on the calendar, not 24 h blocks', () => {
    expect(elapsedDays(spring[0], spring[1])).toBe(40);
    expect(elapsedDays(autumn[0], autumn[1])).toBe(40);
    expect(elapsedDays(spring[1], spring[0])).toBe(-40);
    expect(
      elapsedDays(new Date(2026, 2, 1, 6).getTime(), new Date(2026, 3, 10, 18).getTime()),
    ).toBe(40.5);
  });

  it('addDays keeps the wall clock', () => {
    expect(addDays(spring[0], 40)).toBe(spring[1]);
    expect(addDays(autumn[1], -40)).toBe(autumn[0]);
    expect(addDays(spring[0], 40.5)).toBe(new Date(2026, 3, 10, 12).getTime());
  });

  it('averages and projections use calendar days', () => {
    // 4000 km over 40 calendar days is 100 a day, whatever the clocks did.
    for (const [a, b] of [spring, autumn]) {
      const o = odo(a, 0, r('x', b, 4000));
      expect(sincePurchase(o, b)!.perDay).toBeCloseTo(100, 9);
      const p = projection(o, b)!;
      expect(p.perDay).toBeCloseTo(100, 9);
      expect(p.basisDays).toBe(40);
      expect(p.milestoneAt).toBe(addDays(b, 60));
    }
  });

  it('a week of readings is enough even when that week had a 23 h day', () => {
    const a = new Date(2026, 2, 3).getTime();
    const o = odo(a, 0, r('x', new Date(2026, 2, 10).getTime(), 700));
    expect(projection(o, new Date(2026, 2, 10).getTime())).toBeDefined();
  });

  it('the reminder comes back seven calendar days later, at the same clock time', () => {
    for (const day of [new Date(2026, 2, 5), new Date(2026, 2, 26), new Date(2026, 3, 1)].concat([
      new Date(2026, 9, 1),
      new Date(2026, 9, 22),
      new Date(2026, 9, 29),
    ])) {
      const y = day.getFullYear();
      const m = day.getMonth();
      const dd = day.getDate();
      const o = odo(
        new Date(y, m, dd - 30).getTime(),
        0,
        r('x', new Date(y, m, dd, 12).getTime(), 5),
      );
      expect(shouldRemindOdometer(o, undefined, new Date(y, m, dd + 7, 11, 59).getTime())).toBe(
        false,
      );
      expect(shouldRemindOdometer(o, undefined, new Date(y, m, dd + 7, 12).getTime())).toBe(true);
    }
  });
});

describe('odd data', () => {
  it('a merged reading that went down is not counted again on the climb back', () => {
    // 1000 → 900 (bad import) → 1100: 100 km driven, not 200.
    const pts = [
      { at: d(1), km: 1000 },
      { at: d(2), km: 900 },
      { at: d(3), km: 1100 },
    ];
    expect(distanceBetween(pts, d(1), d(4)).km).toBeCloseTo(100);
    const o = odo(d(1), 1000, r('a', d(2), 900), r('b', d(3), 1100));
    const weekKm = periodKm(o, 'week', d(3), 1).reduce((s, p) => s + (p.km ?? 0), 0);
    expect(weekKm).toBeCloseTo(sincePurchase(o, d(3))!.totalKm);
  });

  it('a crawl of a few metres a day gives no milestone date instead of an invalid one', () => {
    const o = odo(d(1, 0, 0), 0, r('a', d(21, 0, 0), 0.000001));
    const p = projection(o, d(21))!;
    expect(p.perDay).toBeGreaterThan(0);
    expect(p.milestoneAt).toBeUndefined();
    expect(Number.isFinite(p.endOfYearKm)).toBe(true);
  });
});
