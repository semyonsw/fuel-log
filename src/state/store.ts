/**
 * The log, persisted.
 *
 * One store, one list. Everything the screens show — range used, day groups,
 * weekly totals — is derived from `entries` by `src/lib`, so the only thing that
 * can ever be out of date is this array, and AsyncStorage holds exactly that.
 *
 * ── HYDRATION ────────────────────────────────────────────────────────────
 *
 * AsyncStorage is asynchronous, so for the first frames the store is empty
 * whether or not the user has a year of history. `hydrated` lets the UI tell
 * "empty log" from "not read yet" and avoid flashing the empty state. It flips
 * on success, on a first launch with nothing stored, and on a failed read too —
 * a spinner that never ends is worse than an empty list.
 *
 * `hydrated` is session state and is left out of what is written (`partialize`):
 * persisting `true` would make the next launch claim it had read before it had.
 *
 * ── A BAD BLOB IS AN EMPTY LOG, NOT A CRASH ──────────────────────────────
 *
 * A write cut off by the OS killing the app can leave anything on disk. `merge`
 * keeps only an array of objects that at least carry an id, a time and a kind;
 * the rest is dropped so one bad row does not cost the whole log.
 *
 * ── THE ODOMETER RIDES ALONG ─────────────────────────────────────────────
 *
 * The odometer (purchase + weekly readings) lives in the same blob as the
 * log: it is the user's data like the entries, backed up with them. A blob
 * written before it existed has no `odometer` key and reads as "not set up";
 * a bad one is cleaned by `sanitizeOdometer` the same way.
 *
 * Named spots (the user's names for places, lib/spots) ride along the same
 * way: a blob without `spots` reads as none.
 *
 * ── SELECTORS MUST BE STABLE ─────────────────────────────────────────────
 *
 * zustand 5 on React 19 compares selector results by identity, and a selector
 * that builds a new array every call (`s.entries.filter(...)`) re-renders
 * forever. Select `s.entries` itself and derive with `useMemo` in the component.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { sanitizeEntries, sanitizeOdometer, sanitizeSpots } from '../lib/sanitize';
import type { Learned } from '../lib/spots';
import type { Entry, NamedSpot, Odometer, OdometerReading, OdometerSetup } from '../types';
import { LOG_KEY, persistStorage } from './legacyStorage';

export const STORAGE_KEY = LOG_KEY;

interface LogState {
  /** In no particular order — readers sort with `sortNewestFirst`. */
  entries: Entry[];
  hydrated: boolean;
  add: (e: Entry) => void;
  /** Replaces the entry with the same id; an unknown id is a no-op. */
  update: (e: Entry) => void;
  remove: (id: string) => void;
  /** Wholesale, for "Import → Replace" and "Import → Merge" (already merged by lib/backup). */
  setAll: (entries: Entry[]) => void;
  odometer: Odometer;
  /** Sets (or, with undefined, removes) the purchase; removing also drops the readings. */
  setOdometerSetup: (setup: OdometerSetup | undefined) => void;
  /** Adds a reading, or replaces the one with the same id (an edit). */
  saveOdometerReading: (r: OdometerReading) => void;
  removeOdometerReading: (id: string) => void;
  /** Wholesale, for backup import. */
  setOdometer: (odometer: Odometer) => void;
  spots: NamedSpot[];
  /** Spots and the trips renamed with them, in one write (from lib/spots). */
  applyLearned: (learned: Learned) => void;
  removeSpot: (id: string) => void;
  /** Wholesale, for backup import. */
  setSpots: (spots: NamedSpot[]) => void;
}

export const useLog = create<LogState>()(
  persist(
    (set) => ({
      entries: [],
      hydrated: false,
      add: (e) => set((s) => ({ entries: [e, ...s.entries.filter((x) => x.id !== e.id)] })),
      update: (e) =>
        set((s) =>
          s.entries.some((x) => x.id === e.id)
            ? { entries: s.entries.map((x) => (x.id === e.id ? e : x)) }
            : s,
        ),
      remove: (id) => set((s) => ({ entries: s.entries.filter((x) => x.id !== id) })),
      setAll: (entries) => set({ entries }),
      odometer: { readings: [] },
      setOdometerSetup: (setup) =>
        set((s) => ({
          odometer: setup ? { ...s.odometer, setup } : { readings: [] },
        })),
      saveOdometerReading: (r) =>
        set((s) => ({
          odometer: {
            ...s.odometer,
            readings: [r, ...s.odometer.readings.filter((x) => x.id !== r.id)],
          },
        })),
      removeOdometerReading: (id) =>
        set((s) => ({
          odometer: { ...s.odometer, readings: s.odometer.readings.filter((x) => x.id !== id) },
        })),
      setOdometer: (odometer) => set({ odometer }),
      spots: [],
      applyLearned: ({ spots, renamed }) =>
        set((s) => {
          const byId = new Map<string, Entry>(renamed.map((e) => [e.id, e]));
          return {
            spots,
            entries: byId.size ? s.entries.map((e) => byId.get(e.id) ?? e) : s.entries,
          };
        }),
      removeSpot: (id) => set((s) => ({ spots: s.spots.filter((x) => x.id !== id) })),
      setSpots: (spots) => set({ spots }),
    }),
    {
      name: STORAGE_KEY,
      version: 1,
      storage: persistStorage,
      partialize: (state) => ({
        entries: state.entries,
        odometer: state.odometer,
        spots: state.spots,
      }),
      // Nothing stored (first launch) keeps what is in memory; anything stored is
      // trusted only as far as `sanitizeEntries` vouches for it.
      merge: (persisted, current) =>
        persisted === undefined || persisted === null
          ? current
          : {
              ...current,
              entries: sanitizeEntries((persisted as { entries?: unknown }).entries),
              odometer: sanitizeOdometer((persisted as { odometer?: unknown }).odometer),
              spots: sanitizeSpots((persisted as { spots?: unknown }).spots),
            },
      // Called after every rehydrate — with nothing stored, and after an error too.
      onRehydrateStorage: () => () => {
        useLog.setState({ hydrated: true });
      },
    },
  ),
);
