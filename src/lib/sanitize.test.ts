import { describe, expect, it } from 'vitest';

import { reading, refuel, trip } from './entries.fixtures';
import { sanitizeEntries, sanitizeOdometer } from './sanitize';

/**
 * What survives a read-back: rows the app wrote come through unchanged; rows
 * that would put NaN into a summary or crash a string method do not.
 */

/** What 1.7.x wrote for the two kinds this build no longer has. */
const service = (extra: Record<string, unknown> = {}) => ({
  id: 's',
  at: 1,
  kind: 'service',
  category: 'oil',
  costAmd: 25000,
  ...extra,
});

const expense = (extra: Record<string, unknown> = {}) => ({
  id: 'x',
  at: 1,
  kind: 'expense',
  category: 'wash',
  amountAmd: 3000,
  ...extra,
});

describe('sanitizeEntries', () => {
  it('passes well-formed rows of every kind through unchanged', () => {
    const rows = [
      reading('r', 1, 100),
      // Price rounded to whole AMD can be 0; it must not vanish on load.
      refuel('f', 2, 30, 0, 400),
      { ...refuel('n', 2, 0.5, 300), note: 'canister' },
      trip('t', 3, 'a', 'b', { stops: ['c'], distanceKm: 5, track: [{ lat: 1, lon: 2, t: 3 }] }),
    ];
    expect(sanitizeEntries(JSON.parse(JSON.stringify(rows)))).toEqual(rows);
  });

  it('keeps every row shape that versions 1.0-1.6 wrote, as written', () => {
    // As JSON from AsyncStorage / a 1.x backup: optional fields simply absent;
    // a refuel with its price rounded to 0 and a trip with nothing but its places.
    const old = [
      { id: 'r1', at: 1, kind: 'reading', rangeKm: 0 },
      { id: 't1', at: 2, kind: 'trip', from: '', stops: [], to: '' },
      {
        id: 't2',
        at: 3,
        kind: 'trip',
        from: 'a',
        stops: ['b'],
        to: 'c',
        distanceKm: 0,
        rangeKm: 90,
        note: 'n',
      },
      { id: 'f1', at: 4, kind: 'refuel', liters: 0.5, priceAmd: 0 },
      {
        id: 'f2',
        at: 5,
        kind: 'refuel',
        liters: 30,
        priceAmd: 15000,
        rangeKm: 400,
      },
    ];
    expect(sanitizeEntries(JSON.parse(JSON.stringify(old)))).toEqual(old);
  });

  it('drops rows without an id, a finite time or a known kind', () => {
    expect(
      sanitizeEntries([
        null,
        'x',
        [],
        { id: 1, at: 0, kind: 'reading', rangeKm: 5 },
        { id: 'a', at: null, kind: 'reading', rangeKm: 5 },
        { id: 'b', at: 0, kind: 'boat', rangeKm: 5 },
      ]),
    ).toEqual([]);
  });

  it('drops a refuel whose liters or price would break the sums', () => {
    expect(
      sanitizeEntries([
        { id: 'a', at: 0, kind: 'refuel', liters: '30', priceAmd: 15000 },
        { id: 'b', at: 0, kind: 'refuel', liters: 0, priceAmd: 15000 },
        { id: 'c', at: 0, kind: 'refuel', liters: 30 },
        { id: 'd', at: 0, kind: 'refuel', liters: 30, priceAmd: -1 },
      ]),
    ).toEqual([]);
  });

  it('drops a reading without a range', () => {
    expect(sanitizeEntries([{ id: 'a', at: 0, kind: 'reading', rangeKm: 'full' }])).toEqual([]);
  });

  it('keeps a row but drops an optional field of the wrong type', () => {
    expect(
      sanitizeEntries([
        { ...reading('r', 0, 100), note: 5 },
        { ...refuel('f', 0, 30, 15000), rangeKm: 'x' },
        { ...trip('t', 0, 'a', 'b'), rangeKm: -1, note: null },
      ]),
    ).toEqual([reading('r', 0, 100), refuel('f', 0, 30, 15000), trip('t', 0, 'a', 'b')]);
  });

  it('repairs a trip with missing places or stops instead of losing it', () => {
    expect(
      sanitizeEntries([
        { id: 't', at: 0, kind: 'trip', to: 'b', stops: ['x', 3], distanceKm: 'x' },
      ]),
    ).toEqual([trip('t', 0, '', 'b', { stops: ['x'] })]);
  });

  it('drops a malformed track but keeps the trip', () => {
    const bad = { ...trip('t', 0, 'a', 'b'), track: [{ lat: 1, lon: 'x', t: 0 }] };
    expect(sanitizeEntries([bad])).toEqual([trip('t', 0, 'a', 'b')]);
  });

  it('turns anything that is not an array into []', () => {
    expect(sanitizeEntries(undefined)).toEqual([]);
    expect(sanitizeEntries({})).toEqual([]);
  });
});

describe('sanitizeEntries on a 1.7.x log', () => {
  it('drops service and expense rows, however well-formed', () => {
    const log = [
      reading('r', 1, 100),
      service({ odometerKm: 81000, place: 'Garage', remindKm: 10000, remindMonths: 12 }),
      service({ id: 's0', costAmd: 0 }),
      expense(),
      expense({ id: 'x0', amountAmd: 0, rangeKm: 90 }),
      trip('t', 2, 'a', 'b'),
    ];
    expect(sanitizeEntries(JSON.parse(JSON.stringify(log)))).toEqual([
      reading('r', 1, 100),
      trip('t', 2, 'a', 'b'),
    ]);
  });

  it('keeps a refuel but strips its station, address, grade and odometer', () => {
    const old = {
      ...refuel('f', 2, 30, 15000, 400),
      note: 'full tank',
      station: 'Max Petrol',
      address: 'Komitas 5',
      grade: '95',
      odometerKm: 81000,
    };
    expect(sanitizeEntries([old])).toEqual([
      { ...refuel('f', 2, 30, 15000, 400), note: 'full tank' },
    ]);
  });

  it('strips retired refuel keys even when they were malformed', () => {
    const old = { ...refuel('f', 2, 30, 15000), station: 7, grade: '80', odometerKm: NaN };
    const [kept] = sanitizeEntries([old]);
    expect(kept).toEqual(refuel('f', 2, 30, 15000));
    expect(Object.keys(kept!)).not.toContain('station');
  });

  it('leaves a trip that happens to carry a "station" key alone', () => {
    // Only refuels had these fields; nothing else is rewritten.
    const t = { ...trip('t', 0, 'a', 'b'), station: 'x' };
    expect(sanitizeEntries([t])).toEqual([t]);
  });
});

describe('sanitizeOdometer', () => {
  it('keeps what the app wrote', () => {
    const o = {
      setup: { purchasedAt: 5, purchaseKm: 78000 },
      readings: [{ id: 'a', at: 10, km: 78100 }],
    };
    expect(sanitizeOdometer(o)).toEqual(o);
    expect(sanitizeOdometer({ setup: { purchasedAt: 5, purchaseKm: 0 }, readings: [] })).toEqual({
      setup: { purchasedAt: 5, purchaseKm: 0 },
      readings: [],
    });
  });

  it('reads nothing, or garbage, as "not set up"', () => {
    expect(sanitizeOdometer(undefined)).toEqual({ readings: [] });
    expect(sanitizeOdometer(null)).toEqual({ readings: [] });
    expect(sanitizeOdometer('x')).toEqual({ readings: [] });
    expect(sanitizeOdometer({ readings: 'x' })).toEqual({ readings: [] });
  });

  it('drops a purchase without a usable date or km', () => {
    expect(sanitizeOdometer({ setup: { purchasedAt: NaN, purchaseKm: 1 } })).toEqual({
      readings: [],
    });
    expect(sanitizeOdometer({ setup: { purchasedAt: 1, purchaseKm: -1 } })).toEqual({
      readings: [],
    });
    expect(sanitizeOdometer({ setup: { purchasedAt: 1 } })).toEqual({ readings: [] });
  });

  it('drops bad readings and extra keys, keeps the good ones', () => {
    expect(
      sanitizeOdometer({
        readings: [
          { id: 'a', at: 1, km: 2, extra: true },
          { id: 3, at: 1, km: 2 },
          { id: 'b', at: '1', km: 2 },
          { id: 'c', at: 1, km: Infinity },
          null,
          [],
        ],
      }),
    ).toEqual({ readings: [{ id: 'a', at: 1, km: 2 }] });
  });

  it('keeps only the first of readings sharing an id', () => {
    expect(
      sanitizeOdometer({
        readings: [
          { id: 'a', at: 1, km: 2 },
          { id: 'a', at: 5, km: 9 },
        ],
      }),
    ).toEqual({ readings: [{ id: 'a', at: 1, km: 2 }] });
  });
});
