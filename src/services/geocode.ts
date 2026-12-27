/**
 * A street address for a trip end, from Android's own Geocoder (through
 * expo-location): no API key, but it needs mobile data. Best effort only. No
 * network, no Geocoder on the phone or a slow answer all come back undefined,
 * and the field is left for the user to type, so Stop is never held up by it.
 */

import * as Location from 'expo-location';

import { formatAddress } from '../lib/spots';
import type { TrackPoint } from '../types';

/** Longer than this and the user has likely typed something already; give up. */
const TIMEOUT_MS = 8000;

export async function addressAt(point: TrackPoint | undefined): Promise<string | undefined> {
  if (!point) return undefined;
  try {
    const lookup = Location.reverseGeocodeAsync({ latitude: point.lat, longitude: point.lon });
    const timeout = new Promise<undefined>((resolve) => setTimeout(resolve, TIMEOUT_MS));
    const results = await Promise.race([lookup, timeout]);
    return formatAddress(results?.[0]);
  } catch {
    return undefined;
  }
}
