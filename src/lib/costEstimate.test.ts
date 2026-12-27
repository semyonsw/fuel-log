import { describe, expect, it } from 'vitest';

import {
  amdToKm,
  approxCost,
  costEstimate,
  costPoints,
  formatRate,
  kmToAmd,
  rateOf,
} from './costEstimate';
import { at, reading, refuel, trip } from './entries.fixtures';
import { kmPerLiterPoints } from './fuel';

const none = { noRangeAfter: 0, noRangeBefore: 0, noGain: 0, total: 0 };

describe('costPoints', () => {
  it('is empty for an empty log', () => {
    expect(costPoints([])).toEqual({ points: [], skipped: none });
  });

  it('pairs a refuel with the last range logged before it', () => {
    const log = [reading('r', at(10, 9, 0), 50), refuel('f', at(10, 10, 0), 20, 10000, 250)];
    expect(costPoints(log).points).toEqual([
      {
        id: 'f',
        at: at(10, 10, 0),
        priceAmd: 10000,
        rangeBeforeKm: 50,
        rangeAfterKm: 250,
        gainedKm: 200,
        amdPerKm: 50,
      },
    ]);
  });

  it('takes the range before from any kind of entry, the latest one', () => {
    const log = [
      reading('r', at(10, 8, 0), 120),
      trip('t', at(10, 9, 0), 'a', 'b', { rangeKm: 90 }),
      trip('t2', at(10, 9, 30), 'b', 'c'), // no range: does not count
      refuel('f', at(10, 10, 0), 10, 6000, 150),
    ];
    expect(costPoints(log).points[0]).toMatchObject({ rangeBeforeKm: 90, gainedKm: 60 });
  });

  it('a previous refuel’s range after is the next one’s range before', () => {
    const log = [
      reading('r', at(10, 8, 0), 40),
      refuel('a', at(10, 9, 0), 10, 5000, 140),
      refuel('b', at(11, 9, 0), 10, 5000, 240),
    ];
    expect(costPoints(log).points.map((p) => [p.id, p.rangeBeforeKm, p.gainedKm])).toEqual([
      ['a', 40, 100],
      ['b', 140, 100],
    ]);
  });

  it('sorts unsorted input first', () => {
    const log = [
      refuel('b', at(12, 9, 0), 10, 6000, 200),
      refuel('a', at(11, 9, 0), 10, 5000, 150),
      reading('r', at(10, 9, 0), 50),
    ];
    const { points } = costPoints(log);
    expect(points.map((p) => p.id)).toEqual(['a', 'b']);
    expect(points.map((p) => p.gainedKm)).toEqual([100, 50]);
  });

  it('orders equal timestamps by id, the same as kmPerLiterPoints', () => {
    const same = at(10, 9, 0);
    const log = [refuel('b', same, 10, 5000, 200), reading('a', same, 80)];
    expect(costPoints(log).points).toMatchObject([{ id: 'b', rangeBeforeKm: 80, gainedKm: 120 }]);
    expect(kmPerLiterPoints(log)).toMatchObject([{ id: 'b', kmPerL: 12 }]);
    // Reversed ids: the refuel now comes first and has nothing before it.
    const flipped = [refuel('a', same, 10, 5000, 200), reading('b', same, 80)];
    expect(costPoints(flipped).points).toEqual([]);
    expect(costPoints(flipped).skipped.noRangeBefore).toBe(1);
    expect(kmPerLiterPoints(flipped)).toEqual([]);
  });

  it('agrees with kmPerLiterPoints on which refuels have a range jump', () => {
    const log = [
      reading('r1', at(10, 8, 0), 30),
      refuel('a', at(10, 9, 0), 20, 10000, 230),
      trip('t', at(11, 9, 0), 'x', 'y', { rangeKm: 180 }),
      refuel('b', at(12, 9, 0), 15, 7500, 300),
      refuel('c', at(13, 9, 0), 5, 2500, 290),
    ];
    expect(costPoints(log).points.map((p) => p.id)).toEqual(kmPerLiterPoints(log).map((p) => p.id));
  });

  it('skips and counts a refuel without range after', () => {
    const log = [reading('r', at(10, 9, 0), 50), refuel('f', at(10, 10, 0), 20, 10000)];
    expect(costPoints(log)).toEqual({
      points: [],
      skipped: { ...none, noRangeAfter: 1, total: 1 },
    });
  });

  it('skips and counts a refuel with nothing logged before it', () => {
    const log = [refuel('f', at(10, 10, 0), 20, 10000, 250), reading('r', at(10, 11, 0), 240)];
    expect(costPoints(log)).toEqual({
      points: [],
      skipped: { ...none, noRangeBefore: 1, total: 1 },
    });
  });

  it('skips and counts a refuel the range did not rise across (gain 0 or negative)', () => {
    const log = [
      reading('r', at(10, 9, 0), 100),
      refuel('same', at(10, 10, 0), 2, 1000, 100),
      refuel('down', at(10, 11, 0), 2, 1000, 90),
    ];
    expect(costPoints(log)).toEqual({ points: [], skipped: { ...none, noGain: 2, total: 2 } });
  });

  it('ignores refuels with no price entirely (not used, not skipped)', () => {
    const log = [
      reading('r', at(10, 9, 0), 50),
      refuel('free', at(10, 10, 0), 20, 0, 250),
      refuel('neg', at(10, 11, 0), 20, -5, 260),
    ];
    expect(costPoints(log)).toEqual({ points: [], skipped: none });
  });

  it('an unpriced refuel’s range still serves as the next refuel’s range before', () => {
    const log = [
      reading('r', at(10, 9, 0), 50),
      refuel('free', at(10, 10, 0), 20, 0, 250),
      refuel('paid', at(11, 10, 0), 10, 5000, 350),
    ];
    expect(costPoints(log).points).toMatchObject([{ id: 'paid', rangeBeforeKm: 250 }]);
  });

  it('does not need litres', () => {
    const log = [reading('r', at(10, 9, 0), 50), refuel('f', at(10, 10, 0), 0, 3000, 110)];
    expect(costPoints(log).points).toMatchObject([{ amdPerKm: 50 }]);
  });

  it('does not change the input array', () => {
    const log = [refuel('b', at(12, 9, 0), 10, 6000, 200), reading('a', at(10, 9, 0), 50)];
    const copy = [...log];
    costPoints(log);
    expect(log).toEqual(copy);
  });
});

describe('costEstimate', () => {
  it('is not ok with no usable refuels, and still reports what was skipped', () => {
    expect(costEstimate([])).toEqual({ ok: false, skipped: none });
    const log = [refuel('f', at(10, 10, 0), 20, 10000, 250)];
    expect(costEstimate(log)).toEqual({
      ok: false,
      skipped: { ...none, noRangeBefore: 1, total: 1 },
    });
  });

  it('one refuel: its own figure', () => {
    const est = costEstimate([
      reading('r', at(10, 9, 0), 50),
      refuel('f', at(10, 10, 0), 20, 10000, 250),
    ]);
    if (!est.ok) throw new Error('expected an estimate');
    expect(est.amdPerKm).toBe(50);
    expect(est.kmPer1000Amd).toBe(20);
    expect(est.refuels).toBe(1);
    expect(est.totalAmd).toBe(10000);
    expect(est.totalKm).toBe(200);
    expect(est.latest.id).toBe('f');
    expect(est.cheapest.id).toBe('f');
    expect(est.dearest.id).toBe('f');
    expect(est.updatedAt).toBe(at(10, 10, 0));
  });

  it('is the ratio of sums, so a small noisy fill counts for little', () => {
    const log = [
      reading('r', at(10, 9, 0), 40),
      refuel('full', at(10, 10, 0), 40, 20000, 440), // 400 km → 50 AMD/km
      reading('r2', at(12, 9, 0), 100),
      refuel('tiny', at(12, 10, 0), 4, 2000, 104), // 4 km → 500 AMD/km
    ];
    const est = costEstimate(log);
    if (!est.ok) throw new Error('expected an estimate');
    // 22 000 / 404, not (50 + 500) / 2 = 275.
    expect(est.amdPerKm).toBeCloseTo(22000 / 404, 10);
    expect(est.kmPer1000Amd).toBeCloseTo(404000 / 22000, 10);
    expect(est.amdPerKm * est.kmPer1000Amd).toBeCloseTo(1000, 10);
    expect(est.cheapest.id).toBe('full');
    expect(est.dearest.id).toBe('tiny');
    expect(est.latest.id).toBe('tiny');
    expect(est.updatedAt).toBe(at(12, 10, 0));
  });

  it('uses every usable refuel and reports skipped ones alongside', () => {
    const log = [
      reading('r', at(1, 9, 0), 50),
      refuel('a', at(1, 10, 0), 20, 10000, 250),
      refuel('noAfter', at(5, 10, 0), 20, 10000),
      reading('r2', at(9, 9, 0), 60),
      refuel('b', at(9, 10, 0), 20, 12000, 260),
      refuel('noGain', at(9, 11, 0), 1, 500, 260),
    ];
    const est = costEstimate(log);
    if (!est.ok) throw new Error('expected an estimate');
    expect(est.refuels).toBe(2);
    expect(est.amdPerKm).toBe(22000 / 400);
    expect(est.skipped).toEqual({ noRangeAfter: 1, noRangeBefore: 0, noGain: 1, total: 2 });
    // The newest USED refuel, not the newest refuel.
    expect(est.updatedAt).toBe(at(9, 10, 0));
  });

  it('the earliest refuel wins a tie for cheapest / dearest', () => {
    const log = [
      reading('r', at(1, 9, 0), 0),
      refuel('a', at(1, 10, 0), 10, 5000, 100),
      reading('r2', at(2, 9, 0), 0),
      refuel('b', at(2, 10, 0), 10, 5000, 100),
    ];
    const est = costEstimate(log);
    if (!est.ok) throw new Error('expected an estimate');
    expect(est.cheapest.id).toBe('a');
    expect(est.dearest.id).toBe('a');
  });

  it('never yields NaN or Infinity, whatever the log', () => {
    const log = [
      reading('r', at(1, 9, 0), 0),
      refuel('a', at(1, 10, 0), 0, 1, 1),
      refuel('b', at(1, 11, 0), 0, 999999, 1000000),
    ];
    const est = costEstimate(log);
    if (!est.ok) throw new Error('expected an estimate');
    for (const n of [est.amdPerKm, est.kmPer1000Amd, est.totalAmd, est.totalKm]) {
      expect(Number.isFinite(n)).toBe(true);
      expect(n).toBeGreaterThan(0);
    }
  });
});

describe('converters', () => {
  it('amdToKm: whole km', () => {
    expect(amdToKm(50, 10000)).toBe(200);
    expect(amdToKm(46.3, 5000)).toBe(108); // 107.99…
    expect(amdToKm(3, 10)).toBe(3); // 3.33…
  });

  it('kmToAmd: whole AMD', () => {
    expect(kmToAmd(50, 200)).toBe(10000);
    expect(kmToAmd(46.37, 10)).toBe(464); // 463.7
    expect(kmToAmd(54.4554, 22.5)).toBe(1225); // 1225.2
  });

  it('round-trips roughly', () => {
    const rate = 22000 / 404;
    expect(amdToKm(rate, kmToAmd(rate, 300))).toBe(300);
  });

  it('is undefined for a missing, zero, negative or non-finite input', () => {
    for (const bad of [undefined, 0, -5, NaN, Infinity]) {
      expect(amdToKm(bad, 1000)).toBeUndefined();
      expect(amdToKm(50, bad)).toBeUndefined();
      expect(kmToAmd(bad, 100)).toBeUndefined();
      expect(kmToAmd(50, bad)).toBeUndefined();
    }
  });
});

describe('formatRate', () => {
  it('shows one decimal and drops a trailing zero', () => {
    expect(formatRate(46.333)).toBe('46.3');
    expect(formatRate(54.4554)).toBe('54.5');
    expect(formatRate(120)).toBe('120');
    expect(formatRate(19.96)).toBe('20');
    expect(formatRate(0.84)).toBe('0.8');
  });

  it('shows a dash rather than NaN', () => {
    expect(formatRate(NaN)).toBe('—');
    expect(formatRate(Infinity)).toBe('—');
  });
});

describe('pricing driven km', () => {
  it('rateOf: the estimate, or nothing while there is none', () => {
    expect(rateOf(costEstimate([]))).toBeUndefined();
    const est = costEstimate([
      reading('r', at(10, 9, 0), 50),
      refuel('f', at(10, 10, 0), 20, 10000, 250),
    ]);
    expect(rateOf(est)).toBe(50);
  });

  it('approxCost: "≈" whole AMD, grouped like the rest of the app', () => {
    expect(approxCost(25, 60)).toBe('≈ 1 500 AMD');
    expect(approxCost(46.3, 420)).toBe('≈ 19 446 AMD');
    expect(approxCost(46.3, 12.4)).toBe('≈ 574 AMD');
    expect(approxCost(30, 0)).toBe('≈ 0 AMD');
  });

  it('approxCost: no rate or no km figure shows nothing, never a fake 0', () => {
    expect(approxCost(undefined, 60)).toBeUndefined();
    expect(approxCost(0, 60)).toBeUndefined();
    expect(approxCost(Number.NaN, 60)).toBeUndefined();
    expect(approxCost(25, undefined)).toBeUndefined();
    expect(approxCost(25, -5)).toBeUndefined();
    expect(approxCost(25, Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});
