/**
 * Whatever is read back — from AsyncStorage or from a backup file someone
 * picked — is trusted only this far. One bad row is dropped, not the whole log.
 *
 * Two levels of "bad":
 *
 *  - A row missing what its kind is *about* is dropped: a refuel without
 *    positive liters, a reading without a range. Keeping it would put NaN into
 *    every summary that adds it up, which is worse than losing one row. Rows
 *    of kinds this build no longer has (services and expenses, written by
 *    1.7.x) are dropped the same way: the app no longer shows or counts them.
 *  - An optional field of the wrong type is dropped from its row and the row
 *    kept (the rest was typed and is still worth having): a malformed GPS
 *    track, a range that is not a number. The
 *    screens call string methods and do arithmetic on these without checking,
 *    because everything written by the app itself is already well-formed.
 */

import type { Entry, NamedSpot, Odometer, OdometerReading, TrackPoint } from '../types';

/** Refuel fields 1.7.x recorded and this build dropped; stripped so they do not ride along forever. */
const RETIRED_REFUEL_KEYS = ['station', 'address', 'grade', 'odometerKm'];

type Row = Record<string, unknown>;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function isPoint(p: unknown): p is TrackPoint {
  const q = p as TrackPoint;
  return typeof q === 'object' && q !== null && finite(q.lat) && finite(q.lon) && finite(q.t);
}

/** Drops each listed key whose value fails `ok`; absent keys stay absent. */
function keepIf(r: Row, keys: string[], ok: (v: unknown) => boolean): void {
  for (const k of keys) if (k in r && !ok(r[k])) delete r[k];
}

const isString = (v: unknown) => typeof v === 'string';
const nonNegative = (v: unknown) => finite(v) && v >= 0;

function sanitizeEntry(raw: unknown): Entry | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const r: Row = { ...(raw as Row) };
  if (typeof r.id !== 'string' || !finite(r.at)) return undefined;
  keepIf(r, ['rangeKm'], nonNegative);
  keepIf(r, ['note'], isString);

  switch (r.kind) {
    case 'trip':
      r.from = typeof r.from === 'string' ? r.from : '';
      r.to = typeof r.to === 'string' ? r.to : '';
      r.stops = Array.isArray(r.stops) ? r.stops.filter(isString) : [];
      keepIf(r, ['distanceKm'], nonNegative);
      keepIf(r, ['track'], (t) => Array.isArray(t) && t.every(isPoint));
      keepIf(r, ['fromAuto', 'toAuto'], (v) => v === true);
      return r as unknown as Entry;
    case 'reading':
      return nonNegative(r.rangeKm) ? (r as unknown as Entry) : undefined;
    case 'refuel':
      // Zero liters would make price-per-litre infinite in every summary.
      if (!finite(r.liters) || r.liters <= 0 || !nonNegative(r.priceAmd)) return undefined;
      for (const k of RETIRED_REFUEL_KEYS) delete r[k];
      return r as unknown as Entry;
    default:
      return undefined;
  }
}

export function sanitizeEntries(raw: unknown): Entry[] {
  if (!Array.isArray(raw)) return [];
  const out: Entry[] = [];
  for (const x of raw) {
    const e = sanitizeEntry(x);
    if (e) out.push(e);
  }
  return out;
}

/**
 * The odometer as read back. A purchase without a usable date or km is no
 * purchase (the feature reads as off), and a reading without a time or a
 * non-negative km is dropped. Order is not checked here: lib/odometer never
 * counts a reading that goes down as negative driving.
 */
export function sanitizeOdometer(raw: unknown): Odometer {
  const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Row;
  const s = o.setup as Row | undefined;
  const setup =
    typeof s === 'object' && s !== null && finite(s.purchasedAt) && nonNegative(s.purchaseKm)
      ? { purchasedAt: s.purchasedAt, purchaseKm: s.purchaseKm as number }
      : undefined;
  const readings: OdometerReading[] = [];
  // Ids are list keys and what edits and merges match on: a repeated id
  // (a hand-edited file) keeps its first row only.
  const seen = new Set<string>();
  if (Array.isArray(o.readings)) {
    for (const r of o.readings as Row[]) {
      if (typeof r !== 'object' || r === null) continue;
      if (typeof r.id !== 'string' || !finite(r.at) || !nonNegative(r.km)) continue;
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      readings.push({ id: r.id, at: r.at, km: r.km as number });
    }
  }
  return setup ? { setup, readings } : { readings };
}

/**
 * Named spots as read back: each needs an id, a non-blank name and real
 * coordinates, or it is dropped (a spot nobody can be matched to is noise).
 * A repeated id keeps its first row, as with odometer readings.
 */
export function sanitizeSpots(raw: unknown): NamedSpot[] {
  if (!Array.isArray(raw)) return [];
  const out: NamedSpot[] = [];
  const seen = new Set<string>();
  for (const r of raw as Row[]) {
    if (typeof r !== 'object' || r === null) continue;
    if (typeof r.id !== 'string' || typeof r.name !== 'string' || r.name.trim() === '') continue;
    if (!finite(r.lat) || !finite(r.lon) || Math.abs(r.lat) > 90 || Math.abs(r.lon) > 180) continue;
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push({ id: r.id, name: r.name.trim(), lat: r.lat, lon: r.lon });
  }
  return out;
}
