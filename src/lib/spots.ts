/**
 * Named spots: the user's own names for places, pinned to coordinates, so a
 * recorded trip is filled in with "Home" instead of a street address.
 *
 * ── HOW A TRIP END GETS ITS NAME ─────────────────────────────────────────
 *
 * On Stop each end of the track is named, in order of trust: the nearest named
 * spot within SPOT_RADIUS_M; else the name a previous tracked trip used there
 * (lib/placeGuess); else the street address the phone's geocoder returns,
 * marked as auto-filled (`fromAuto` / `toAuto` on the trip). So the user can
 * log a trip with Start, Stop and the range, and name places later.
 *
 * ── HOW A SPOT IS LEARNT ─────────────────────────────────────────────────
 *
 * When a tracked trip is saved with an end the user CHANGED on the form (not
 * the auto address, not left as it was pre-filled or saved before), that name
 * is pinned at the track's end: the nearest spot within the radius is renamed,
 * or a new spot is made. Saving a trip untouched never moves a name, so fixing
 * the range on an old trip cannot quietly rename a place.
 *
 * Then the other trips that ended there with an auto-filled address take the
 * name too. A name the user typed on another trip is never overwritten: it
 * may be a different place next door ("the shop" beside "Home").
 *
 * The anchor is where the spot was first pinned; renaming it does not move it,
 * so a spot cannot drift across town one 200 m step at a time.
 */

import type { Entry, NamedSpot, TrackPoint, TripEntry } from '../types';
import { haversineM } from './geo';
import { normalizePlace } from './places';

/** A car park and the street outside it, plus GPS error at the moment of starting. */
export const SPOT_RADIUS_M = 200;

export type End = 'from' | 'to';
const ENDS: End[] = ['from', 'to'];
const AUTO = { from: 'fromAuto', to: 'toAuto' } as const;

const sameName = (a: string, b: string) =>
  normalizePlace(a).toLowerCase() === normalizePlace(b).toLowerCase();

/** The nearest spot within the radius (the boundary counts as inside), or none. */
export function nearestSpot(
  spots: NamedSpot[],
  point: { lat: number; lon: number } | undefined,
  radiusM = SPOT_RADIUS_M,
): NamedSpot | undefined {
  if (!point) return undefined;
  let best: { spot: NamedSpot; d: number } | undefined;
  for (const spot of spots) {
    const d = haversineM(spot, point);
    if (d <= radiusM && (!best || d < best.d)) best = { spot, d };
  }
  return best?.spot;
}

/** Where a trip's end is on the map: the first or last point of its track. */
export function tripEndPoint(e: TripEntry, end: End): TrackPoint | undefined {
  if (!e.track || e.track.length === 0) return undefined;
  return end === 'from' ? e.track[0] : e.track[e.track.length - 1];
}

/**
 * Renames, on every trip but `skipId`, each auto-filled end whose nearest spot
 * is `spot` — the nearest-wins rule a new track would get, so two spots next
 * door each keep their own trips. With `alsoName`, ends still carrying that old
 * spot name are renamed too (an explicit rename in Settings). The renamed end
 * is the user's name now, so its auto flag goes.
 */
function renameNear(
  entries: Entry[],
  spots: NamedSpot[],
  spot: NamedSpot,
  skipId?: string,
  alsoName?: string,
): TripEntry[] {
  const out: TripEntry[] = [];
  for (const e of entries) {
    if (e.kind !== 'trip' || e.id === skipId) continue;
    let next: TripEntry | undefined;
    for (const end of ENDS) {
      const point = tripEndPoint(e, end);
      if (nearestSpot(spots, point)?.id !== spot.id) continue;
      const cur = next ?? e;
      const matches =
        cur[AUTO[end]] === true || (alsoName !== undefined && sameName(cur[end], alsoName));
      if (!matches || (cur[end] === spot.name && !cur[AUTO[end]])) continue;
      next = { ...cur, [end]: spot.name };
      delete next[AUTO[end]];
    }
    if (next) out.push(next);
  }
  return out;
}

export type Learned = { spots: NamedSpot[]; renamed: TripEntry[] };

/**
 * What saving `saved` teaches: the spots after pinning each end the user
 * changed, and the other trips renamed because of it. `previous` is what each
 * end held when the form opened (the pre-fill, or the entry as stored).
 * Undefined when there is nothing to learn.
 */
export function learnSpots(input: {
  entries: Entry[];
  spots: NamedSpot[];
  saved: Entry;
  previous: { from: string; to: string };
  newId: () => string;
}): Learned | undefined {
  const { entries, saved, previous, newId } = input;
  if (saved.kind !== 'trip') return undefined;
  let spots = input.spots;
  const touched: NamedSpot[] = [];
  for (const end of ENDS) {
    const name = normalizePlace(saved[end]);
    const point = tripEndPoint(saved, end);
    if (!point || !name || saved[AUTO[end]] || sameName(name, previous[end])) continue;
    const near = nearestSpot(spots, point);
    if (near && near.name === name) {
      touched.push(near);
      continue;
    }
    const spot = near ? { ...near, name } : { id: newId(), name, lat: point.lat, lon: point.lon };
    spots = near ? spots.map((s) => (s.id === near.id ? spot : s)) : [...spots, spot];
    touched.push(spot);
  }
  if (touched.length === 0) return undefined;
  const byId = new Map<string, TripEntry>();
  for (const spot of touched) {
    // Later passes see earlier renames, so a trip ending at both spots keeps both.
    const current = entries.map((e) => byId.get(e.id) ?? e);
    for (const r of renameNear(current, spots, spot, saved.id)) byId.set(r.id, r);
  }
  return { spots, renamed: [...byId.values()] };
}

/**
 * A rename from the Settings list. Trips there with an auto-filled address,
 * or still carrying the spot's old name, follow: the user renamed the place
 * itself, not one trip. Other names nearby are left alone.
 */
export function renameSpot(
  entries: Entry[],
  spots: NamedSpot[],
  id: string,
  name: string,
): Learned | undefined {
  const old = spots.find((s) => s.id === id);
  const clean = normalizePlace(name);
  if (!old || !clean) return undefined;
  const spot = { ...old, name: clean };
  const next = spots.map((s) => (s.id === id ? spot : s));
  return { spots: next, renamed: renameNear(entries, next, spot, undefined, old.name) };
}

/** The fields of an Android geocoder result this app reads; all may be null. */
export type GeocodedAddress = Partial<
  Record<
    'name' | 'street' | 'streetNumber' | 'district' | 'city' | 'subregion' | 'region',
    string | null
  > & { formattedAddress: string | null }
>;

/** "8FW4V75V+8Q": Google returns these as a `name` where there is no address. */
const PLUS_CODE = /^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]*$/i;

function usable(s: string | null | undefined): string {
  const v = normalizePlace(s ?? '');
  // A bare house number or a plus code says nothing on its own.
  return v === '' || /^\d+\w?$/.test(v) || PLUS_CODE.test(v) ? '' : v;
}

/**
 * A short address for a trip end: "Tigran Mets Ave 12", the way an address is
 * said in Yerevan. Without a street, the place's own name, then the first part
 * of the full address, then the district, then the city. Undefined when the
 * result holds nothing readable, so the field is left empty.
 */
export function formatAddress(a: GeocodedAddress | undefined): string | undefined {
  if (!a) return undefined;
  const street = usable(a.street);
  if (street) {
    const no = normalizePlace(a.streetNumber ?? '');
    return no && !street.endsWith(` ${no}`) ? `${street} ${no}` : street;
  }
  const first = usable((a.formattedAddress ?? '').split(',')[0]);
  return (
    usable(a.name) ||
    first ||
    usable(a.district) ||
    usable(a.city) ||
    usable(a.subregion) ||
    usable(a.region) ||
    undefined
  );
}
