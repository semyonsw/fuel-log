/**
 * Recording a trip with GPS, with the screen off and the app in the background.
 *
 * ── HOW IT KEEPS RUNNING ─────────────────────────────────────────────────
 *
 * expo-location's background updates run as an Android foreground service
 * with a persistent notification ("Recording your trip"), which is what lets
 * them survive the screen turning off in the car. Fixes arrive at a task
 * defined at module scope (TaskManager needs it registered before the app
 * mounts, also when Android wakes the JS headless), and the task appends
 * them to AsyncStorage, so a recording survives the app being swiped away.
 *
 * ── BATTERY ──────────────────────────────────────────────────────────────
 *
 * High accuracy, a fix every 5 s or 10 m, whichever comes later. At city
 * speeds that is a point every 40–80 m — plenty for a route line and for a
 * distance accurate to well under 1% — without GPS running flat out.
 *
 * ── AUTO-START ───────────────────────────────────────────────────────────
 *
 * When the car connects, the native trip service (modules/car-autostart)
 * is already in the foreground and runs `startTracking({ auto: true })` from
 * a headless task. expo-location will not start its own foreground service
 * without an Activity on screen, so an auto start asks for none and the
 * native service holds the foreground instead; it also cannot show
 * permission dialogs, so it only checks them. Every start and stop is
 * mirrored to native code so the receiver never starts a second trip.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { create } from 'zustand';

import { markAutoRecording, setNativeRecording } from '../../modules/car-autostart';

import { t } from '../i18n';
import { processTrack, trackDistanceKm, filterJitter, type RawFix } from '../lib/geo';
import { colors } from '../theme';
import type { TrackPoint } from '../types';

export const TRACK_TASK = 'fuel-log-track';
const BUFFER_KEY = 'fuel-log/track-buffer/v1';
const STARTED_KEY = 'fuel-log/track-started/v1';

type TrackingState = {
  /** Epoch ms the recording started, or null when not recording. */
  startedAt: number | null;
  /** Filtered points so far, for the live km on the Log card. */
  points: TrackPoint[];
};

export const useTracking = create<TrackingState>(() => ({ startedAt: null, points: [] }));

async function readBuffer(): Promise<RawFix[]> {
  try {
    const raw = await AsyncStorage.getItem(BUFFER_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

// Appends are serialised so two batches arriving together cannot overwrite each other.
// The chain never rejects: one failed write (storage full) loses that batch, but
// a rejected link would make every later append skip, ending the recording
// silently, and would make stopTracking throw with the Stop button stuck busy.
let writing: Promise<void> = Promise.resolve();
function append(fixes: RawFix[]) {
  writing = writing
    .then(async () => {
      const all = [...(await readBuffer()), ...fixes];
      await AsyncStorage.setItem(BUFFER_KEY, JSON.stringify(all));
      useTracking.setState({ points: filterJitter(all) });
    })
    .catch(() => {});
  return writing;
}

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  TRACK_TASK,
  async ({ data, error }) => {
    if (error || !data?.locations) return;
    await append(
      data.locations.map((l) => ({
        lat: l.coords.latitude,
        lon: l.coords.longitude,
        t: l.timestamp,
        accuracy: l.coords.accuracy,
      })),
    );
  },
);

/** On launch: pick up a recording that was running when the app was closed. */
export async function restoreTracking(): Promise<void> {
  try {
    // Even if the service died (phone restart), what was recorded is kept and
    // the card shows, so the user can stop and save it.
    const started = Number(await AsyncStorage.getItem(STARTED_KEY));
    const recording = Number.isFinite(started) && started > 0;
    if (recording) {
      useTracking.setState({
        startedAt: started,
        points: filterJitter(await readBuffer()),
      });
    }
    // A recording this JS already started (the car's auto start, racing this
    // launch) counts too: telling native "not recording" then would stop the
    // trip service under it.
    setNativeRecording(recording || useTracking.getState().startedAt !== null);
  } catch {
    // Not recording.
  }
}

export type StartResult = 'started' | 'no-permission' | 'no-background' | 'failed';

// Starts are serialised: the car's auto start (headless task) and a tap on
// Start can run at once, and the second must see the first's recording
// instead of wiping its buffer and starting location updates over it.
let starting: Promise<unknown> = Promise.resolve();

/**
 * Thrown by a start that failed after writing its own start marker, which
 * must then go. A sentinel, not an Error subclass: `instanceof` on transpiled
 * subclasses of built-ins is not dependable.
 */
const START_FAILED = Symbol('start failed');

export async function startTracking({ auto = false } = {}): Promise<StartResult> {
  try {
    const fg = await (auto
      ? Location.getForegroundPermissionsAsync()
      : Location.requestForegroundPermissionsAsync());
    if (fg.status !== 'granted') return 'no-permission';
    const bg = await (auto
      ? Location.getBackgroundPermissionsAsync()
      : Location.requestBackgroundPermissionsAsync());
    if (bg.status !== 'granted') return 'no-background';
    const turn = starting.then(() => begin(auto));
    starting = turn.catch(() => {});
    await turn;
    return 'started';
  } catch (e) {
    // The start marker may already be written; left behind, the next launch
    // would restore a recording that never began. Only this call's own
    // marker: one already there is another recording's, and holds its route.
    if (e !== START_FAILED) return 'failed';
    if (auto) await Location.stopLocationUpdatesAsync(TRACK_TASK).catch(() => {});
    await AsyncStorage.multiRemove([BUFFER_KEY, STARTED_KEY]).catch(() => {});
    return 'failed';
  }
}

/**
 * Inside the serialised section. A recording already running, or left in
 * storage by a killed app and not restored yet (a cold launch from the
 * notification can get here first), is kept and counts as started.
 * Throws START_FAILED once its own marker is written, so the caller knows
 * the cleanup is its own.
 */
async function begin(auto: boolean): Promise<'existing' | 'wrote'> {
  const stored = Number(await AsyncStorage.getItem(STARTED_KEY));
  if (useTracking.getState().startedAt !== null || (Number.isFinite(stored) && stored > 0)) {
    await restoreTracking();
    return 'existing';
  }
  const now = Date.now();
  try {
    await AsyncStorage.setItem(BUFFER_KEY, '[]');
    await AsyncStorage.setItem(STARTED_KEY, String(now));
    await Location.startLocationUpdatesAsync(TRACK_TASK, {
      accuracy: Location.Accuracy.High,
      timeInterval: 5000,
      distanceInterval: 10,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.AutomotiveNavigation,
      ...(auto
        ? {}
        : {
            foregroundService: {
              notificationTitle: t('services.tracking.title'),
              notificationBody: t('services.tracking.body'),
              notificationColor: colors.accent,
              killServiceOnDestroy: false,
            },
          }),
    });
    // Without the native service in the foreground an auto start would be
    // throttled to a few fixes an hour; better to say it failed.
    if (auto && !markAutoRecording()) throw new Error('trip service not running');
    useTracking.setState({ startedAt: now, points: [] });
    setNativeRecording(true);
    return 'wrote';
  } catch {
    throw START_FAILED;
  }
}

/** Stops recording and hands back the cleaned, simplified track and its distance. */
export async function stopTracking(): Promise<{
  track: TrackPoint[];
  distanceKm: number;
  startedAt: number;
}> {
  const startedAt = useTracking.getState().startedAt ?? Date.now();
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) {
      await Location.stopLocationUpdatesAsync(TRACK_TASK);
    }
  } catch {
    // Already stopped.
  }
  await writing;
  const result = processTrack(await readBuffer());
  await AsyncStorage.multiRemove([BUFFER_KEY, STARTED_KEY]).catch(() => {});
  useTracking.setState({ startedAt: null, points: [] });
  // Also ends the native trip service of an auto-started recording.
  setNativeRecording(false);
  return { ...result, startedAt };
}

/** Live distance of the recording so far. */
export function liveDistanceKm(points: TrackPoint[]): number {
  return trackDistanceKm(points);
}
