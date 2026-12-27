import { afterEach, describe, expect, it } from 'vitest';

import { DEFAULT_DAY_START_MIN, setDayStart } from './dayStart';
import { at, reading, refuel, trip } from './entries.fixtures';
import { periodStart, rangeUsedById } from './entries';
import {
  calculate,
  clampCustomRange,
  customPeriod,
  effectiveKmPerLiter,
  fuelCost,
  kmForMoney,
  kmPerLiterFromRefuels,
  kmPerLiterPoints,
  latestPricePerLiter,
  periodFuelCost,
  shiftDay,
  tripCostKm,
  tripEstimates,
  tripFuelEstimate,
} from './fuel';
import { formatAmd } from './numbers';

afterEach(() => setDayStart(DEFAULT_DAY_START_MIN));

describe('latestPricePerLiter', () => {
  it('is undefined with no refuels', () => {
    expect(latestPricePerLiter([reading('r', 0, 100)])).toBeUndefined();
  });

  it('takes the most recent refuel', () => {
    const log = [refuel('a', at(10, 9, 0), 30, 15000), refuel('b', at(12, 9, 0), 20, 10400)];
    expect(latestPricePerLiter(log)).toBe(520);
  });

  it('skips a refuel saved without a price', () => {
    const log = [refuel('a', at(10, 9, 0), 30, 15000), refuel('b', at(12, 9, 0), 20, 0)];
    expect(latestPricePerLiter(log)).toBe(500);
  });

  it('can be limited to refuels at or before a time', () => {
    const log = [refuel('a', at(10, 9, 0), 30, 15000), refuel('b', at(12, 9, 0), 20, 10400)];
    expect(latestPricePerLiter(log, at(11, 9, 0))).toBe(500);
    expect(latestPricePerLiter(log, at(12, 9, 0))).toBe(520);
    expect(latestPricePerLiter(log, at(9, 9, 0))).toBeUndefined();
  });
});

describe('kmPerLiterFromRefuels', () => {
  it('range gained / litres, from the latest reading before the refuel', () => {
    const log = [reading('r', at(10, 8, 0), 50), refuel('f', at(10, 9, 0), 30, 15000, 290)];
    expect(kmPerLiterFromRefuels(log)).toBe(8);
  });

  it('averages several refuels', () => {
    const log = [
      reading('r1', at(10, 8, 0), 50),
      refuel('f1', at(10, 9, 0), 30, 15000, 290), // 8 km/L
      reading('r2', at(12, 8, 0), 100),
      refuel('f2', at(12, 9, 0), 20, 10000, 300), // 10 km/L
    ];
    expect(kmPerLiterFromRefuels(log)).toBe(9);
  });

  it('skips a refuel without "range after"', () => {
    const log = [reading('r', at(10, 8, 0), 50), refuel('f', at(10, 9, 0), 30, 15000)];
    expect(kmPerLiterFromRefuels(log)).toBeUndefined();
  });

  it('skips a refuel with no reading before it (a reading after does not count)', () => {
    const log = [refuel('f', at(10, 9, 0), 30, 15000, 290), reading('r', at(10, 10, 0), 280)];
    expect(kmPerLiterFromRefuels(log)).toBeUndefined();
  });

  it('skips a refuel the range did not rise across', () => {
    const log = [reading('r', at(10, 8, 0), 300), refuel('f', at(10, 9, 0), 5, 2500, 290)];
    expect(kmPerLiterFromRefuels(log)).toBeUndefined();
  });
});

describe('kmPerLiterPoints', () => {
  it('is one point per qualifying refuel, oldest first, whatever the input order', () => {
    const log = [
      refuel('f2', at(12, 9, 0), 20, 10000, 300), // 10 km/L
      reading('r2', at(12, 8, 0), 100),
      refuel('f0', at(9, 9, 0), 10, 5000), // no range after: skipped
      refuel('f1', at(10, 9, 0), 30, 15000, 290), // 8 km/L
      reading('r1', at(10, 8, 0), 50),
    ];
    expect(kmPerLiterPoints(log)).toEqual([
      { id: 'f1', at: at(10, 9, 0), kmPerL: 8 },
      { id: 'f2', at: at(12, 9, 0), kmPerL: 10 },
    ]);
  });

  it('is empty for an empty log', () => {
    expect(kmPerLiterPoints([])).toEqual([]);
  });
});

describe('effectiveKmPerLiter', () => {
  const log = [reading('r', at(10, 8, 0), 50), refuel('f', at(10, 9, 0), 30, 15000, 290)];

  it('typed L/100 km wins over the log', () => {
    expect(effectiveKmPerLiter(log, '8')).toBe(12.5);
    expect(effectiveKmPerLiter(log, '7,5')).toBeCloseTo(13.333, 3);
  });

  it('falls back to the log when blank, zero or unreadable', () => {
    expect(effectiveKmPerLiter(log, '')).toBe(8);
    expect(effectiveKmPerLiter(log, '0')).toBe(8);
    expect(effectiveKmPerLiter(log, 'abc')).toBe(8);
    expect(effectiveKmPerLiter(log, undefined)).toBe(8);
  });

  it('is undefined with neither', () => {
    expect(effectiveKmPerLiter([], '')).toBeUndefined();
  });
});

describe('fuelCost / kmForMoney', () => {
  it('cost = km ÷ kmPerL × price, whole dram', () => {
    expect(fuelCost(100, 8, 500)).toEqual({ liters: 12.5, amd: 6250 });
    expect(fuelCost(22.5, 7.9, 497)!.amd).toBe(Math.round((22.5 / 7.9) * 497));
  });

  it('km = AMD ÷ price × kmPerL, whole km', () => {
    expect(kmForMoney(10000, 8, 500)).toEqual({ liters: 20, km: 160 });
    expect(kmForMoney(1000, 7.9, 497)!.km).toBe(16);
  });

  it('missing or zero inputs give no answer', () => {
    expect(fuelCost(undefined, 8, 500)).toBeUndefined();
    expect(fuelCost(100, undefined, 500)).toBeUndefined();
    expect(fuelCost(100, 8, undefined)).toBeUndefined();
    expect(fuelCost(0, 8, 500)).toBeUndefined();
    expect(kmForMoney(1000, 0, 500)).toBeUndefined();
    expect(kmForMoney(1000, 8, 0)).toBeUndefined();
  });

  it('formats big sums with spaces', () => {
    expect(formatAmd(fuelCost(19920, 8, 500)!.amd)).toBe('1 245 000 AMD');
  });
});

describe('tripFuelEstimate', () => {
  const base = [
    reading('r0', at(10, 8, 0), 50),
    refuel('f', at(10, 9, 0), 30, 15000, 290), // 500 AMD/L, 8 km/L
  ];

  it('prices the range used, not the trip length', () => {
    // 16 km driven but the range fell 290 → 270: 20 km ÷ 8 = 2.5 L × 500.
    const t = trip('t', at(11, 9, 0), 'a', 'b', { distanceKm: 16, rangeKm: 270 });
    const log = [...base, t];
    const est = tripFuelEstimate(t, log, rangeUsedById(log).get('t'), 8);
    expect(est).toEqual({ liters: 2.5, amd: 1250 });
  });

  it('the same length costs more in traffic than on the highway', () => {
    const traffic = trip('t', at(11, 9, 0), 'a', 'b', { distanceKm: 20, rangeKm: 260 }); // 30 used
    const highway = trip('h', at(11, 9, 0), 'a', 'b', { distanceKm: 20, rangeKm: 278 }); // 12 used
    const cost = (t: typeof traffic) => {
      const log = [...base, t];
      return tripFuelEstimate(t, log, rangeUsedById(log).get(t.id), 8)!.amd;
    };
    expect(cost(traffic)).toBe(1875);
    expect(cost(highway)).toBe(750);
  });

  it('falls back to the trip length when it has no range used', () => {
    // No range reading on the trip, so no drop to price.
    const t = trip('t', at(11, 9, 0), 'a', 'b', { distanceKm: 16 });
    const log = [...base, t];
    expect(rangeUsedById(log).get('t')).toBeUndefined();
    expect(tripFuelEstimate(t, log, undefined, 8)).toEqual({ liters: 2, amd: 1000 });
  });

  it('falls back to the trip length when the range did not drop', () => {
    const t = trip('t', at(11, 9, 0), 'a', 'b', { distanceKm: 16, rangeKm: 290 });
    const log = [...base, t];
    expect(rangeUsedById(log).get('t')).toBe(0);
    expect(tripFuelEstimate(t, log, 0, 8)).toEqual({ liters: 2, amd: 1000 });
  });

  it('prices range used without a distance', () => {
    const t = trip('t', at(11, 9, 0), 'a', 'b', { rangeKm: 274 });
    const log = [...base, t];
    expect(tripFuelEstimate(t, log, rangeUsedById(log).get('t'), 8)).toEqual({
      liters: 2,
      amd: 1000,
    });
  });

  it('is absent with neither distance nor range used', () => {
    const t = trip('t', at(11, 9, 0), 'a', 'b');
    expect(tripFuelEstimate(t, [...base, t], undefined, 8)).toBeUndefined();
  });

  it('is absent before any refuel (no price yet)', () => {
    const t = trip('t', at(9, 9, 0), 'a', 'b', { distanceKm: 10 });
    expect(tripFuelEstimate(t, [...base, t], undefined, 8)).toBeUndefined();
  });

  it('uses the price of the fuel in the tank at the time, not a later one', () => {
    const t = trip('t', at(11, 9, 0), 'a', 'b', { distanceKm: 16 });
    const later = refuel('g', at(12, 9, 0), 10, 6000);
    expect(tripFuelEstimate(t, [...base, t, later], undefined, 8)!.amd).toBe(1000);
  });

  it('is absent without consumption', () => {
    const t = trip('t', at(11, 9, 0), 'a', 'b', { distanceKm: 16 });
    expect(tripFuelEstimate(t, [...base, t], undefined, undefined)).toBeUndefined();
  });
});

describe('customPeriod', () => {
  // Days start at 03:30 by default (lib/dayStart).
  it('one day is [03:30, next 03:30)', () => {
    const [s, e] = customPeriod(at(16, 15, 0), at(16, 15, 0));
    expect(s).toBe(at(16, 3, 30));
    expect(e).toBe(at(17, 3, 30));
  });

  it('spans months', () => {
    const [s, e] = customPeriod(at(28, 12, 0, 8), at(3, 12, 0, 9));
    expect(s).toBe(at(28, 3, 30, 8));
    expect(e).toBe(at(4, 3, 30, 9));
  });

  it('swapped ends still make a valid range', () => {
    const [s, e] = customPeriod(at(5, 12, 0), at(1, 12, 0));
    expect(s).toBe(at(1, 3, 30));
    expect(e).toBe(at(6, 3, 30));
  });

  it('a moment in the small hours belongs to the day before', () => {
    const [s, e] = customPeriod(at(16, 2, 0), at(16, 2, 0));
    expect(s).toBe(at(15, 3, 30));
    expect(e).toBe(at(16, 3, 30));
  });

  it('shiftDay crosses month ends by calendar, not by 24 h', () => {
    expect(shiftDay(at(31, 23, 0, 9), 1)).toBe(at(1, 3, 30, 10));
    expect(shiftDay(at(1, 5, 0, 2), -1)).toBe(at(28, 3, 30, 1));
    expect(shiftDay(at(1, 2, 0, 2), 0)).toBe(at(28, 3, 30, 1));
  });

  it('with the day starting at 00:00, days are calendar days', () => {
    setDayStart(0);
    const [s, e] = customPeriod(at(16, 2, 0), at(16, 2, 0));
    expect(s).toBe(at(16, 0, 0));
    expect(e).toBe(at(17, 0, 0));
  });
});

describe('clampCustomRange', () => {
  it('TO never passes today, FROM never passes TO', () => {
    const now = at(16, 19, 5);
    expect(clampCustomRange(at(1, 12, 0), at(20, 12, 0), now)).toEqual([
      at(1, 3, 30),
      at(16, 3, 30),
    ]);
    expect(clampCustomRange(at(15, 12, 0), at(10, 12, 0), now)).toEqual([
      at(10, 3, 30),
      at(10, 3, 30),
    ]);
  });

  it("today is the app's today: at 02:00 TO stops at yesterday's date", () => {
    const now = at(17, 2, 0);
    expect(clampCustomRange(at(1, 12, 0), at(17, 12, 0), now)).toEqual([
      at(1, 3, 30),
      at(16, 3, 30),
    ]);
  });
});

describe('calculate', () => {
  const log = [reading('r', at(10, 8, 0), 50), refuel('f', at(10, 9, 0), 30, 15000, 290)]; // 500 AMD/L, 8 km/L
  const base = { mode: 'km' as const, amount: '100', price: '', consumption: '', entries: log };

  it('cost of km with price and consumption from the log', () => {
    expect(calculate(base)).toEqual({
      ok: true,
      result: 6250,
      unit: 'AMD',
      liters: 12.5,
      price: 500,
    });
  });

  it('km for AMD', () => {
    expect(calculate({ ...base, mode: 'amd', amount: '10 000' })).toMatchObject({
      result: 160,
      unit: 'km',
    });
  });

  it('typed price and consumption win', () => {
    expect(calculate({ ...base, price: '520', consumption: '10' })).toMatchObject({
      result: 5200,
      price: 520,
    });
  });

  it('names the first missing input', () => {
    expect(calculate({ ...base, amount: '' })).toEqual({ ok: false, missing: 'Enter a distance' });
    expect(calculate({ ...base, mode: 'amd', amount: 'x' })).toEqual({
      ok: false,
      missing: 'Enter an amount',
    });
    expect(calculate({ ...base, entries: [] })).toEqual({
      ok: false,
      missing: 'Enter the price per litre',
    });
    expect(calculate({ ...base, entries: [refuel('f', 0, 30, 15000)] })).toEqual({
      ok: false,
      missing: 'Set consumption in Settings to calculate',
    });
    expect(
      calculate({ ...base, entries: [refuel('f', 0, 30, 15000)], consumption: '8' }),
    ).toMatchObject({ ok: true, result: 4000 });
  });
});

describe('tripEstimates', () => {
  it('matches tripFuelEstimate for every trip', () => {
    const log = [
      reading('r0', at(10, 8, 0), 50),
      refuel('f', at(10, 9, 0), 30, 15000, 290),
      trip('a', at(9, 9, 0), 'x', 'y', { distanceKm: 10 }), // before any refuel
      trip('b', at(11, 9, 0), 'x', 'y', { distanceKm: 16, rangeKm: 270 }),
      trip('c', at(11, 10, 0), 'y', 'x', { rangeKm: 262 }), // range used only
      refuel('g', at(12, 9, 0), 10, 6000),
      trip('d', at(12, 9, 0), 'x', 'z', { distanceKm: 8 }), // same instant as refuel g
    ];
    const used = rangeUsedById(log);
    const all = tripEstimates(log, used, 8);
    for (const t of log) {
      if (t.kind !== 'trip') continue;
      expect(all.get(t.id)).toEqual(tripFuelEstimate(t, log, used.get(t.id), 8));
    }
    expect(all.has('a')).toBe(false);
    expect(all.get('b')!.amd).toBe(1250); // 20 km of range, not 16 km of length
    expect(all.get('d')!.amd).toBe(600);
  });
});

describe('tripCostKm', () => {
  const t = trip('t', 0, 'a', 'b', { distanceKm: 16 });

  it('is the range used when there is some', () => {
    expect(tripCostKm(t, 25)).toBe(25);
  });

  it('is the trip length when range used is missing or zero', () => {
    expect(tripCostKm(t, undefined)).toBe(16);
    expect(tripCostKm(t, 0)).toBe(16);
  });

  it('is undefined with neither', () => {
    expect(tripCostKm(trip('x', 0, 'a', 'b'), undefined)).toBeUndefined();
  });
});

describe('periodFuelCost', () => {
  // Fri 16 Oct 2026; 500 AMD/L from the refuel on the 15th, 10 km per litre.
  const now = at(16, 19, 0);
  const today = periodStart('today', now);
  const log = [
    reading('r0', at(15, 8, 0), 300),
    refuel('f', at(15, 9, 0), 20, 10000),
    trip('y', at(15, 18, 0), 'x', 'y', { distanceKm: 40 }), // yesterday
    // The refuel had no "range after", so a's drop is unknown: its 20 km length stands in.
    trip('a', at(16, 8, 0), 'x', 'y', { distanceKm: 20, rangeKm: 280 }),
    trip('b', at(16, 18, 0), 'y', 'x', { distanceKm: 9, rangeKm: 265 }), // range used 15 km wins
    reading('r1', at(16, 19, 0), 265),
  ];

  it("sums today's trip estimates: km ÷ km/L × the price before each trip", () => {
    // (20 + 15) km / 10 = 3.5 L × 500 = 1750 AMD; yesterday's 40 km is left out.
    expect(periodFuelCost(log, today, Infinity, 10)).toEqual({ amd: 1750, liters: 3.5, trips: 2 });
  });

  it('equals the per-trip figures the Log shows', () => {
    const per = tripEstimates(log, rangeUsedById(log), 10);
    expect(periodFuelCost(log, today, Infinity, 10)!.amd).toBe(
      per.get('a')!.amd + per.get('b')!.amd,
    );
  });

  it('covers any window, e.g. the whole log', () => {
    expect(periodFuelCost(log, 0, Infinity, 10)).toEqual({ amd: 3750, liters: 7.5, trips: 3 });
  });

  it('counts a trip at the start of the window and not one at its end', () => {
    expect(periodFuelCost(log, at(16, 8, 0), at(16, 18, 0), 10)!.trips).toBe(1);
  });

  it('is undefined without consumption, so the tile shows "—" rather than 0 AMD', () => {
    expect(periodFuelCost(log, today, Infinity, undefined)).toBeUndefined();
  });

  it('is undefined with no refuel price yet', () => {
    const noPrice = [trip('a', at(16, 8, 0), 'x', 'y', { distanceKm: 20 })];
    expect(periodFuelCost(noPrice, today, Infinity, 10)).toBeUndefined();
  });

  it('is undefined on a day with no trips, even with a refuel that day', () => {
    const quiet = [refuel('f', at(16, 9, 0), 20, 10000)];
    expect(periodFuelCost(quiet, today, Infinity, 10)).toBeUndefined();
  });

  it('skips a trip it cannot price and still counts the rest', () => {
    const mixed = [
      trip('early', at(16, 7, 0), 'x', 'y', { distanceKm: 10 }), // before any refuel
      refuel('f', at(16, 9, 0), 20, 10000),
      trip('late', at(16, 10, 0), 'y', 'x', { distanceKm: 10 }),
    ];
    expect(periodFuelCost(mixed, today, Infinity, 10)).toEqual({ amd: 500, liters: 1, trips: 1 });
  });

  it('prices each trip at the refuel before it', () => {
    const two = [
      refuel('f1', at(16, 7, 0), 10, 5000), // 500 AMD/L
      trip('a', at(16, 8, 0), 'x', 'y', { distanceKm: 10 }),
      refuel('f2', at(16, 9, 0), 10, 6000), // 600 AMD/L
      trip('b', at(16, 10, 0), 'y', 'x', { distanceKm: 10 }),
    ];
    expect(periodFuelCost(two, today, Infinity, 10)!.amd).toBe(1100);
  });
});
