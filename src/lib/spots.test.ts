import { describe, expect, it } from 'vitest';

import type { NamedSpot, TrackPoint, TripEntry } from '../types';
import { draftFromEntry, draftFromTrack, validateDraft } from './draft';
import { reading, trip } from './entries.fixtures';
import { haversineM } from './geo';
import { guessEnds } from './placeGuess';
import { sanitizeEntries, sanitizeSpots } from './sanitize';
import { formatAddress, learnSpots, nearestSpot, renameSpot, SPOT_RADIUS_M } from './spots';

/** About 111 m per 0.001° of latitude. */
const HOME = { lat: 40.2075, lon: 44.5352 };
const WORK = { lat: 40.1777, lon: 44.5126 };
const north = (p: { lat: number; lon: number }, deg: number, t = 0): TrackPoint => ({
  lat: p.lat + deg,
  lon: p.lon,
  t,
});
const at = (p: { lat: number; lon: number }, t = 0): TrackPoint => north(p, 0, t);

const spot = (id: string, name: string, p: { lat: number; lon: number }): NamedSpot => ({
  id,
  name,
  ...p,
});

let n = 0;
const ids = () => `s${++n}`;

describe('nearestSpot', () => {
  const home = spot('h', 'Home', HOME);
  const shop = spot('s', 'Shop', north(HOME, 0.0012));

  it('the nearest spot within 200 m wins', () => {
    expect(SPOT_RADIUS_M).toBe(200);
    expect(nearestSpot([home, shop], north(HOME, 0.0004))?.id).toBe('h');
    expect(nearestSpot([home, shop], north(HOME, 0.0009))?.id).toBe('s');
  });

  it('199 m is inside, 201 m is not, and the boundary itself counts', () => {
    expect(nearestSpot([home], north(HOME, 0.00179))?.id).toBe('h');
    expect(nearestSpot([home], north(HOME, 0.00181))).toBeUndefined();
    const p = north(HOME, 0.0015);
    expect(nearestSpot([home], p, haversineM(home, p))?.id).toBe('h');
  });

  it('no point or no spots, no spot', () => {
    expect(nearestSpot([home], undefined)).toBeUndefined();
    expect(nearestSpot([], at(HOME))).toBeUndefined();
  });
});

describe('guessEnds with spots', () => {
  it('a named spot beats the name a previous trip used there', () => {
    const log = [trip('t', 0, 'house', 'work', { track: [at(HOME), at(WORK)] })];
    expect(guessEnds(log, [at(HOME), at(WORK)], [spot('h', 'Home', HOME)])).toEqual({
      from: 'Home',
      to: 'work',
    });
  });

  it('an auto address from a previous trip stays marked auto', () => {
    const log = [
      trip('t', 0, 'Mashtots Ave 5', 'work', { track: [at(HOME), at(WORK)], fromAuto: true }),
    ];
    const g = guessEnds(log, [at(WORK), north(HOME, 0.0005)]);
    expect(g).toEqual({ from: 'work', to: 'Mashtots Ave 5', toAuto: true });
    const d = draftFromTrack([at(WORK), at(HOME)], 5, 0, g);
    const r = validateDraft({ ...d, range: '90' }, 'x');
    expect(r.ok && r.entry.kind === 'trip' && r.entry.toAuto).toBe(true);
  });

  it('the history guess now reaches 200 m, not 250', () => {
    const log = [trip('t', 0, 'house', 'work', { track: [at(HOME), at(WORK)] })];
    expect(guessEnds(log, [north(HOME, 0.0021)]).from).toBeUndefined();
  });
});

describe('auto flags through the form', () => {
  it('kept while the field holds the address, dropped once edited', () => {
    const d = { ...draftFromTrack([at(HOME), at(WORK)], 5, 0), from: 'Mashtots Ave 5' };
    const auto = { ...d, fromAuto: 'Mashtots Ave 5', to: 'work' };
    const kept = validateDraft(auto, 'x');
    expect(kept.ok && kept.entry.kind === 'trip' && kept.entry.fromAuto).toBe(true);
    const typed = validateDraft({ ...auto, from: 'Home' }, 'x');
    expect(typed.ok && typed.entry.kind === 'trip' && 'fromAuto' in typed.entry).toBe(false);
  });

  it('survive editing an entry untouched', () => {
    const e = trip('t', 0, 'Mashtots Ave 5', 'work', {
      track: [at(HOME), at(WORK)],
      fromAuto: true,
    });
    const r = validateDraft(draftFromEntry(e), 't');
    expect(r.ok && r.entry).toEqual(e);
  });

  it('sanitize keeps only a literal true', () => {
    const rows = [
      { ...trip('a', 0, 'x', 'y'), fromAuto: true, toAuto: 'yes' },
      { ...trip('b', 0, 'x', 'y'), toAuto: true },
    ];
    expect(sanitizeEntries(rows)).toEqual([
      trip('a', 0, 'x', 'y', { fromAuto: true }),
      trip('b', 0, 'x', 'y', { toAuto: true }),
    ]);
  });
});

describe('learnSpots', () => {
  const tracked = (id: string, from: string, to: string, extra: Partial<TripEntry> = {}) =>
    trip(id, 0, from, to, { track: [at(HOME), at(WORK)], ...extra });

  it('pins a typed name and renames other trips there only where the name is auto', () => {
    const saved = tracked('new', 'Home', 'work');
    const autoNear = trip('a', 0, 'Mashtots Ave 5', 'x', {
      track: [north(HOME, 0.001), at(WORK)],
      fromAuto: true,
    });
    const autoArrive = trip('b', 0, 'x', 'Mashtots Ave 7', {
      track: [at(WORK), north(HOME, -0.0015)],
      toAuto: true,
    });
    const typedNear = trip('c', 0, 'the shop', 'x', { track: [north(HOME, 0.0005), at(WORK)] });
    const autoFar = trip('d', 0, 'Far St 1', 'x', {
      track: [north(HOME, 0.003), at(WORK)],
      fromAuto: true,
    });
    const untracked = trip('e', 0, 'Mashtots Ave 5', 'x', { fromAuto: true });
    const entries = [
      saved,
      autoNear,
      autoArrive,
      typedNear,
      autoFar,
      untracked,
      reading('r', 0, 9),
    ];

    const learned = learnSpots({
      entries,
      spots: [],
      saved,
      previous: { from: 'Mashtots Ave 5', to: 'work' },
      newId: ids,
    });
    expect(learned?.spots).toEqual([{ id: expect.any(String), name: 'Home', ...HOME }]);
    expect(learned?.renamed).toEqual([
      trip('a', 0, 'Home', 'x', { track: autoNear.track }),
      trip('b', 0, 'x', 'Home', { track: autoArrive.track }),
    ]);
  });

  it('renames the spot already within 200 m instead of adding one', () => {
    const home = spot('h', 'Home', north(HOME, 0.001));
    const saved = tracked('new', "Anna's", 'work');
    const learned = learnSpots({
      entries: [saved],
      spots: [home],
      saved,
      previous: { from: 'Home', to: 'work' },
      newId: ids,
    });
    expect(learned?.spots).toEqual([{ ...home, name: "Anna's" }]);
  });

  it('learns nothing from names left as pre-filled, auto addresses, or untracked trips', () => {
    const base = { entries: [], spots: [], newId: ids };
    expect(
      learnSpots({
        ...base,
        saved: tracked('a', 'Home', 'work'),
        previous: { from: 'home', to: 'work' },
      }),
    ).toBeUndefined();
    expect(
      learnSpots({
        ...base,
        saved: tracked('a', 'Mashtots Ave 5', 'work', { fromAuto: true }),
        previous: { from: '', to: 'work' },
      }),
    ).toBeUndefined();
    expect(
      learnSpots({ ...base, saved: trip('a', 0, 'Home', 'work'), previous: { from: '', to: '' } }),
    ).toBeUndefined();
    expect(
      learnSpots({ ...base, saved: reading('r', 0, 9), previous: { from: '', to: '' } }),
    ).toBeUndefined();
  });

  it('a nearer spot keeps its own trips', () => {
    const shop = spot('s', 'Shop', north(HOME, 0.0025));
    const saved = tracked('new', 'Home', 'work');
    const byShop = trip('a', 0, 'Addr 1', 'x', {
      track: [north(HOME, 0.0017), at(WORK)],
      fromAuto: true,
    });
    const learned = learnSpots({
      entries: [saved, byShop],
      spots: [shop],
      saved,
      previous: { from: '', to: 'work' },
      newId: ids,
    });
    expect(learned?.spots.map((s) => s.name)).toEqual(['Shop', 'Home']);
    expect(learned?.renamed).toEqual([]);
  });
});

describe('renameSpot', () => {
  it('renames trips with the old name or an auto address there, not other typed names', () => {
    const home = spot('h', 'Home', HOME);
    const t1 = trip('a', 0, 'home', 'x', { track: [at(HOME), at(WORK)] });
    const t2 = trip('b', 0, 'Addr 1', 'x', { track: [at(HOME), at(WORK)], fromAuto: true });
    const t3 = trip('c', 0, 'the shop', 'x', { track: [at(HOME), at(WORK)] });
    const r = renameSpot([t1, t2, t3], [home], 'h', '  My   home ');
    expect(r?.spots).toEqual([{ ...home, name: 'My home' }]);
    expect(r?.renamed.map((e) => [e.id, e.from, e.fromAuto])).toEqual([
      ['a', 'My home', undefined],
      ['b', 'My home', undefined],
    ]);
    expect(renameSpot([t1], [home], 'h', '   ')).toBeUndefined();
    expect(renameSpot([t1], [home], 'missing', 'x')).toBeUndefined();
  });
});

describe('formatAddress', () => {
  it('street and number', () => {
    expect(formatAddress({ street: 'Tigran Mets Ave', streetNumber: '12', city: 'Yerevan' })).toBe(
      'Tigran Mets Ave 12',
    );
    expect(formatAddress({ street: 'Tigran Mets Ave', streetNumber: null })).toBe(
      'Tigran Mets Ave',
    );
    expect(formatAddress({ street: 'Abovyan St 3', streetNumber: '3' })).toBe('Abovyan St 3');
  });

  it('without a street: name, then the first part of the full address, then district, city', () => {
    expect(formatAddress({ name: 'Dalma Garden Mall', city: 'Yerevan' })).toBe('Dalma Garden Mall');
    expect(formatAddress({ name: '12', formattedAddress: '12 Komitas Ave, Yerevan' })).toBe(
      '12 Komitas Ave',
    );
    expect(formatAddress({ name: '8FW4V75V+8Q', district: 'Arabkir', city: 'Yerevan' })).toBe(
      'Arabkir',
    );
    expect(formatAddress({ city: 'Yerevan', region: 'Yerevan' })).toBe('Yerevan');
    expect(formatAddress({ region: 'Kotayk' })).toBe('Kotayk');
  });

  it('nothing readable, nothing', () => {
    expect(formatAddress(undefined)).toBeUndefined();
    expect(formatAddress({})).toBeUndefined();
    expect(formatAddress({ name: ' ', street: null, city: null })).toBeUndefined();
  });
});

describe('sanitizeSpots', () => {
  it('keeps good spots, drops broken or out-of-range ones', () => {
    expect(
      sanitizeSpots([
        { id: 'a', name: 'Home', lat: 40, lon: 44, extra: 1 },
        { id: 'b', name: 'x', lat: 91, lon: 0 },
        { id: 'c', name: 'x', lat: NaN, lon: 0 },
        'nope',
      ]),
    ).toEqual([{ id: 'a', name: 'Home', lat: 40, lon: 44 }]);
    expect(sanitizeSpots('nope')).toEqual([]);
  });
});
