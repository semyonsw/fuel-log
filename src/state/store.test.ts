import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { at, reading, realNotes, trip } from '../lib/entries.fixtures';
import { sanitizeEntries } from '../lib/sanitize';
import { STORAGE_KEY, useLog } from './store';

/**
 * The log store, run for real against the in-memory AsyncStorage stub: the three
 * edits, a write and read back across a "relaunch", and the blobs a phone can
 * actually have on disk — nothing, garbage, or a half-valid list.
 */

/** Let the persist middleware's async write land. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const stored = (state: unknown) =>
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, state }));

beforeEach(async () => {
  await flush();
  useLog.setState({ entries: [], odometer: { readings: [] }, spots: [], hydrated: false });
  await AsyncStorage.removeItem(STORAGE_KEY);
});

afterEach(async () => {
  await flush();
  await AsyncStorage.removeItem(STORAGE_KEY);
});

describe('edits', () => {
  it('adds', () => {
    useLog.getState().add(reading('r1', at(15, 12, 49), 122));
    useLog.getState().add(reading('r2', at(15, 20, 16), 106));
    expect(useLog.getState().entries.map((e) => e.id)).toEqual(['r2', 'r1']);
  });

  it('adding an existing id replaces it rather than duplicating', () => {
    useLog.getState().add(reading('r1', 0, 122));
    useLog.getState().add(reading('r1', 0, 120));
    expect(useLog.getState().entries).toEqual([reading('r1', 0, 120)]);
  });

  it('updates in place by id', () => {
    useLog.getState().add(reading('r1', 0, 122));
    useLog.getState().add(trip('t1', 1, 'a', 'b'));
    useLog.getState().update(trip('t1', 1, 'a', 'c', { rangeKm: 107 }));
    expect(useLog.getState().entries).toEqual([
      trip('t1', 1, 'a', 'c', { rangeKm: 107 }),
      reading('r1', 0, 122),
    ]);
  });

  it('ignores an update for an unknown id, without a new array', () => {
    useLog.getState().add(reading('r1', 0, 122));
    const before = useLog.getState().entries;
    useLog.getState().update(reading('nope', 0, 1));
    expect(useLog.getState().entries).toBe(before);
  });

  it('removes by id', () => {
    useLog.getState().add(reading('r1', 0, 122));
    useLog.getState().add(reading('r2', 1, 106));
    useLog.getState().remove('r1');
    useLog.getState().remove('missing');
    expect(useLog.getState().entries.map((e) => e.id)).toEqual(['r2']);
  });
});

describe('persistence', () => {
  it('writes only the entries, the odometer and the spots, under fuel-log/v1, version 1', async () => {
    useLog.getState().add(reading('r1', 0, 122));
    await flush();
    const blob = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY))!);
    expect(blob).toEqual({
      version: 1,
      state: { entries: [reading('r1', 0, 122)], odometer: { readings: [] }, spots: [] },
    });
  });

  it('reads the real notes back after a relaunch', async () => {
    for (const e of realNotes) useLog.getState().add(e);
    await flush();
    const written = useLog.getState().entries;

    // A relaunch: memory is empty, the disk is not. Resetting memory goes through
    // the persist middleware and would overwrite the disk, so put the blob back.
    const blob = (await AsyncStorage.getItem(STORAGE_KEY))!;
    useLog.setState({ entries: [], hydrated: false });
    await flush();
    await AsyncStorage.setItem(STORAGE_KEY, blob);
    await useLog.persist.rehydrate();
    expect(useLog.getState().entries).toEqual(written);
    expect(useLog.getState().hydrated).toBe(true);
  });

  it('is hydrated with nothing stored, keeping what is in memory', async () => {
    useLog.setState({ entries: [reading('r1', 0, 1)], hydrated: false });
    await AsyncStorage.removeItem(STORAGE_KEY);
    await useLog.persist.rehydrate();
    expect(useLog.getState().hydrated).toBe(true);
    expect(useLog.getState().entries).toEqual([reading('r1', 0, 1)]);
  });

  it('recovers to an empty log when entries is not an array', async () => {
    useLog.setState({ entries: [reading('r1', 0, 1)] });
    await stored({ entries: 'oops' });
    await useLog.persist.rehydrate();
    expect(useLog.getState().entries).toEqual([]);
    expect(useLog.getState().hydrated).toBe(true);
  });

  it('recovers from a blob that is not JSON at all', async () => {
    await AsyncStorage.setItem(STORAGE_KEY, '{"version":1,"state":{"entr');
    await useLog.persist.rehydrate();
    expect(useLog.getState().hydrated).toBe(true);
    expect(Array.isArray(useLog.getState().entries)).toBe(true);
  });

  it('keeps the valid rows of a half-valid list', async () => {
    await stored({
      entries: [reading('ok', 0, 5), null, { id: 1 }, { id: 'x', at: 0, kind: 'boat' }],
    });
    await useLog.persist.rehydrate();
    expect(useLog.getState().entries).toEqual([reading('ok', 0, 5)]);
  });
});

describe('odometer', () => {
  const setup = { purchasedAt: 100, purchaseKm: 78000 };
  const o1 = { id: 'o1', at: 200, km: 78100 };
  const o2 = { id: 'o2', at: 300, km: 78200 };

  it('starts not set up', () => {
    expect(useLog.getState().odometer).toEqual({ readings: [] });
  });

  it('sets up, adds, edits and removes readings', () => {
    const s = useLog.getState();
    s.setOdometerSetup(setup);
    s.saveOdometerReading(o1);
    s.saveOdometerReading(o2);
    s.saveOdometerReading({ ...o1, km: 78150 });
    expect(useLog.getState().odometer).toEqual({
      setup,
      readings: [{ ...o1, km: 78150 }, o2],
    });
    useLog.getState().removeOdometerReading('o2');
    useLog.getState().removeOdometerReading('missing');
    expect(useLog.getState().odometer.readings).toEqual([{ ...o1, km: 78150 }]);
  });

  it('editing the purchase keeps the readings; removing it drops them too', () => {
    useLog.getState().setOdometerSetup(setup);
    useLog.getState().saveOdometerReading(o1);
    useLog.getState().setOdometerSetup({ ...setup, purchaseKm: 77000 });
    expect(useLog.getState().odometer).toEqual({
      setup: { ...setup, purchaseKm: 77000 },
      readings: [o1],
    });
    useLog.getState().setOdometerSetup(undefined);
    expect(useLog.getState().odometer).toEqual({ readings: [] });
  });

  it('does not touch the entries', () => {
    useLog.getState().add(reading('r1', 0, 122));
    useLog.getState().setOdometerSetup(setup);
    expect(useLog.getState().entries).toEqual([reading('r1', 0, 122)]);
  });

  it('survives a relaunch', async () => {
    useLog.getState().setOdometerSetup(setup);
    useLog.getState().saveOdometerReading(o1);
    await flush();
    const blob = (await AsyncStorage.getItem(STORAGE_KEY))!;
    useLog.setState({ odometer: { readings: [] }, hydrated: false });
    await flush();
    await AsyncStorage.setItem(STORAGE_KEY, blob);
    await useLog.persist.rehydrate();
    expect(useLog.getState().odometer).toEqual({ setup, readings: [o1] });
  });

  it('a blob from before the odometer loads its entries and reads as not set up', async () => {
    useLog.setState({ odometer: { setup, readings: [o1] } });
    await stored({ entries: [reading('r1', 0, 122)] });
    await useLog.persist.rehydrate();
    expect(useLog.getState().entries).toEqual([reading('r1', 0, 122)]);
    expect(useLog.getState().odometer).toEqual({ readings: [] });
    expect(useLog.getState().hydrated).toBe(true);
  });

  it('a garbled odometer is cleaned, not a crash', async () => {
    await stored({
      entries: [reading('r1', 0, 122)],
      odometer: { setup: { purchasedAt: 'x' }, readings: [o1, { id: 'bad' }] },
    });
    await useLog.persist.rehydrate();
    expect(useLog.getState().entries).toEqual([reading('r1', 0, 122)]);
    expect(useLog.getState().odometer).toEqual({ readings: [o1] });
  });
});

describe('sanitizeEntries', () => {
  it('turns anything that is not an array into []', () => {
    expect(sanitizeEntries(undefined)).toEqual([]);
    expect(sanitizeEntries({})).toEqual([]);
    expect(sanitizeEntries('[]')).toEqual([]);
  });
});

describe('named spots', () => {
  const home = { id: 'h', name: 'Home', lat: 40.2, lon: 44.5 };

  it('applies learnt spots and renamed trips in one write', () => {
    useLog.getState().add(reading('r1', 0, 122));
    useLog.getState().add(trip('t1', 1, 'Mashtots Ave 5', 'b', { fromAuto: true }));
    useLog.getState().applyLearned({
      spots: [home],
      renamed: [trip('t1', 1, 'Home', 'b')],
    });
    expect(useLog.getState().spots).toEqual([home]);
    expect(useLog.getState().entries.find((e) => e.id === 't1')).toEqual(
      trip('t1', 1, 'Home', 'b'),
    );
    expect(useLog.getState().entries).toHaveLength(2);
    useLog.getState().removeSpot('h');
    expect(useLog.getState().spots).toEqual([]);
  });

  it('a blob from before spots reads as none; spots survive a relaunch', async () => {
    useLog.setState({ spots: [home] });
    await stored({ entries: [reading('r1', 0, 122)] });
    await useLog.persist.rehydrate();
    expect(useLog.getState().spots).toEqual([]);

    await stored({ entries: [], spots: [home, { id: 'bad', name: 'x' }] });
    await useLog.persist.rehydrate();
    expect(useLog.getState().spots).toEqual([home]);
  });
});
