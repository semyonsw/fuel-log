/**
 * Auto-start, JS side: the headless task the native trip service runs when
 * the chosen car connects, the mirror of the settings into native code, and
 * the hand-over of a "Start trip" tap on the fallback notification.
 *
 * Imported by App.tsx for its side effect, like services/tracking: the
 * headless task must be registered when the bundle loads, because Android
 * may run the JS for it with no Activity at all.
 */

import { AppRegistry, AppState } from 'react-native';

import {
  addStartRequestListener,
  CAR_AUTOSTART_TASK,
  configureCarAutoStart,
  consumeStartRequest,
  lastStoppedAt,
  showStartPrompt,
  type CarAutoStartStrings,
} from '../../modules/car-autostart';
import { t } from '../i18n';
import { decideAutoStart } from '../lib/autoStart';
import { useSettings } from '../state/settings';
import { restoreTracking, startTracking, useTracking } from './tracking';

function notificationStrings(): CarAutoStartStrings {
  return {
    channelRecording: t('autostart.n.channelRecording'),
    channelPrompt: t('autostart.n.channelPrompt'),
    startingTitle: t('autostart.n.startingTitle'),
    startingBody: t('autostart.n.startingBody'),
    recordingTitle: t('autostart.n.recordingTitle'),
    recordingBody: t('autostart.n.recordingBody'),
    promptTitle: t('autostart.n.promptTitle'),
    promptBody: t('autostart.n.promptBody'),
    promptAction: t('autostart.n.promptAction'),
  };
}

function pushSettings(): void {
  const s = useSettings.getState();
  configureCarAutoStart(
    s.autoStartEnabled && !!s.autoStartCarAddress,
    s.autoStartCarAddress,
    notificationStrings(),
  );
}

/** Keeps native code's copy of the settings current; returns the unsubscribe. */
export function startCarAutoStartSync(): () => void {
  pushSettings();
  return useSettings.subscribe(
    (s, p) =>
      (s.autoStartEnabled !== p.autoStartEnabled ||
        s.autoStartCarAddress !== p.autoStartCarAddress) &&
      pushSettings(),
  );
}

function settingsHydrated(): Promise<void> {
  if (useSettings.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsub = useSettings.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });
}

/**
 * The car connected. Any start that does not happen for a reason the user
 * would not expect (permission gone, Android refused) ends in the "Start
 * trip" prompt, so a drive is never silently unrecorded. The native service
 * stops by itself when this returns without a recording.
 */
async function onCarConnected(data: { address?: string } | undefined): Promise<void> {
  try {
    await settingsHydrated();
    pushSettings();
    // A recording left unsaved by a killed app must not be wiped by a new one.
    await restoreTracking();
    const s = useSettings.getState();
    const decision = decideAutoStart({
      enabled: s.autoStartEnabled,
      carAddress: s.autoStartCarAddress,
      connectedAddress: data?.address ?? '',
      recording: useTracking.getState().startedAt !== null,
      lastStoppedAt: lastStoppedAt(),
      now: Date.now(),
    });
    if (decision !== 'start') return;
    const r = await startTracking({ auto: true });
    if (r !== 'started') showStartPrompt();
  } catch {
    showStartPrompt();
  }
}

AppRegistry.registerHeadlessTask(CAR_AUTOSTART_TASK, () => onCarConnected);

/**
 * Calls `onRequest` once per tap on the notification's "Start trip": the tap
 * that launched the app, and any that reach it while running.
 */
export function watchStartRequests(onRequest: () => void): () => void {
  const check = () => {
    if (consumeStartRequest()) onRequest();
  };
  check();
  const off = addStartRequestListener(check);
  // A cold launch can mount before the Activity is attached; look again when
  // the app comes to the front.
  const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
  return () => {
    off();
    sub.remove();
  };
}
