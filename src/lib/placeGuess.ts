/**
 * Naming a recorded track's ends from what the app already knows, before
 * asking the geocoder.
 *
 * First the user's named spots (lib/spots): a name pinned on purpose. Then the
 * log: every tracked trip pairs coordinates with names, its first point is
 * `from`, its last is `to`, so a new track that starts or ends within a short
 * walk of one of those points is very likely the same place. The nearest
 * known point wins. An address that was itself auto-filled is passed on still
 * marked auto, so naming the spot later renames this trip too. Nothing within
 * the radius means no guess, and the caller asks the geocoder.
 */

import type { Entry, NamedSpot, TrackPoint } from '../types';
import { haversineM } from './geo';
import { normalizePlace } from './places';
import { nearestSpot, SPOT_RADIUS_M } from './spots';

/** The same radius as a named spot, so the two never disagree about "here". */
export const PLACE_RADIUS_M = SPOT_RADIUS_M;

type Known = { name: string; auto: boolean; lat: number; lon: number };

function knownPoints(entries: Entry[]): Known[] {
  const out: Known[] = [];
  for (const e of entries) {
    if (e.kind !== 'trip' || !e.track || e.track.length === 0) continue;
    const first = e.track[0];
    const last = e.track[e.track.length - 1];
    if (normalizePlace(e.from))
      out.push({ name: normalizePlace(e.from), auto: !!e.fromAuto, ...first });
    if (normalizePlace(e.to)) out.push({ name: normalizePlace(e.to), auto: !!e.toAuto, ...last });
  }
  return out;
}

export type PlaceGuess = { name: string; auto: boolean };

/** A named spot, else the log's nearest known end; with whether it is an auto address. */
export function guessPlaceFull(
  entries: Entry[],
  point: TrackPoint | undefined,
  spots: NamedSpot[] = [],
  radiusM = PLACE_RADIUS_M,
): PlaceGuess | undefined {
  if (!point) return undefined;
  const spot = nearestSpot(spots, point, radiusM);
  if (spot) return { name: spot.name, auto: false };
  let best: (PlaceGuess & { d: number }) | undefined;
  for (const k of knownPoints(entries)) {
    const d = haversineM(k, point);
    if (d <= radiusM && (!best || d < best.d)) best = { name: k.name, auto: k.auto, d };
  }
  return best && { name: best.name, auto: best.auto };
}

export function guessPlace(
  entries: Entry[],
  point: TrackPoint | undefined,
  radiusM = PLACE_RADIUS_M,
): string | undefined {
  return guessPlaceFull(entries, point, [], radiusM)?.name;
}

export type EndGuesses = { from?: string; to?: string; fromAuto?: true; toAuto?: true };

/** From/To guesses for a whole track. */
export function guessEnds(
  entries: Entry[],
  track: TrackPoint[],
  spots: NamedSpot[] = [],
): EndGuesses {
  const from = guessPlaceFull(entries, track[0], spots);
  const to = guessPlaceFull(entries, track[track.length - 1], spots);
  return {
    from: from?.name,
    to: to?.name,
    ...(from?.auto ? { fromAuto: true as const } : {}),
    ...(to?.auto ? { toAuto: true as const } : {}),
  };
}
