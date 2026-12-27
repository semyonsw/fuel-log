/**
 * Auto-start: when the phone's Bluetooth link to the chosen car comes up
 * (Android Auto brings it up too, cable or not), a trip starts recording by
 * itself, so the user only has to press End trip.
 *
 * The native receiver does the cheap filtering (on, right car, not recording)
 * so a headset never wakes the JS; the full decision is here so it can be
 * tested. It is re-checked in JS because the JS knows things native cannot:
 * the restored recording (a trip left unsaved by a killed app must not be
 * wiped by a new one) and the settings as stored.
 */

export type AutoStartInput = {
  enabled: boolean;
  /** The car picked in Settings. */
  carAddress?: string;
  /** The device whose link just came up. */
  connectedAddress: string;
  /** A recording is running, or one was left unsaved. */
  recording: boolean;
  /** Epoch ms the last recording stopped, 0 when never. */
  lastStoppedAt: number;
  now: number;
};

export type AutoStartDecision = 'start' | 'off' | 'other-device' | 'recording' | 'just-stopped';

/**
 * A car's Bluetooth link drops and comes back while parked, or when the
 * engine restarts at a fuel stop. A link that comes back this soon after the
 * user pressed End trip is the same stop, not a new drive.
 */
export const RESTART_COOLDOWN_MS = 2 * 60_000;

/** Bluetooth addresses compare case-insensitively ("aa:bb" is "AA:BB"). */
export function sameDevice(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.trim().toUpperCase() === b.trim().toUpperCase();
}

export function decideAutoStart(i: AutoStartInput): AutoStartDecision {
  if (!i.enabled || !i.carAddress) return 'off';
  if (!sameDevice(i.carAddress, i.connectedAddress)) return 'other-device';
  if (i.recording) return 'recording';
  if (
    i.lastStoppedAt > 0 &&
    i.now - i.lastStoppedAt >= 0 &&
    i.now - i.lastStoppedAt < RESTART_COOLDOWN_MS
  ) {
    return 'just-stopped';
  }
  return 'start';
}

/**
 * Paired devices for the picker: named ones first, A–Z, then the unnamed
 * (shown by address), each address once.
 */
export function sortDevices<D extends { name: string; address: string }>(devices: D[]): D[] {
  const seen = new Set<string>();
  const unique = devices.filter((d) => {
    const key = d.address.toUpperCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.sort((a, b) => {
    const an = a.name.trim();
    const bn = b.name.trim();
    if (!an !== !bn) return an ? -1 : 1;
    return (an || a.address).localeCompare(bn || b.address);
  });
}
