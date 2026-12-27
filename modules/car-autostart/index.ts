/**
 * JS face of the local `CarAutoStart` native module (android/…/carautostart):
 * a Bluetooth receiver that starts a trip when the chosen car connects.
 *
 * Every call is a no-op when the native module is missing (tests under Node,
 * an old dev client), so callers never need to check.
 */

import { requireOptionalNativeModule, type NativeModule } from 'expo-modules-core';

export type PairedDevice = { name: string; address: string };

/** Notification texts, kept in src/i18n and handed to native code. */
export type CarAutoStartStrings = {
  channelRecording: string;
  channelPrompt: string;
  startingTitle: string;
  startingBody: string;
  recordingTitle: string;
  recordingBody: string;
  promptTitle: string;
  promptBody: string;
  promptAction: string;
};

type Events = { onStartRequest: () => void };

declare class CarAutoStartNative extends NativeModule<Events> {
  configure(enabled: boolean, address: string | null, strings: Record<string, string>): void;
  getPairedDevices(): Promise<PairedDevice[]>;
  setRecording(recording: boolean): void;
  getLastStoppedAt(): number;
  markAutoRecording(): boolean;
  showStartPrompt(): void;
  consumeStartRequest(): boolean;
  isIgnoringBatteryOptimizations(): boolean;
}

const native = requireOptionalNativeModule<CarAutoStartNative>('CarAutoStart');

export const carAutoStartAvailable = native !== null;

/** Name of the headless JS task the native trip service runs. */
export const CAR_AUTOSTART_TASK = 'FuelLogCarAutoStart';

export function configureCarAutoStart(
  enabled: boolean,
  address: string | undefined,
  strings: CarAutoStartStrings,
): void {
  native?.configure(enabled, address ?? null, strings);
}

/** Throws (code ERR_BLUETOOTH_PERMISSION) without the Nearby devices permission. */
export async function getPairedDevices(): Promise<PairedDevice[]> {
  return native ? native.getPairedDevices() : [];
}

/** Every recording start/stop, so the receiver never starts a second trip. */
export function setNativeRecording(recording: boolean): void {
  native?.setRecording(recording);
}

/** Epoch ms of the last stop, 0 when never. */
export function lastStoppedAt(): number {
  return native?.getLastStoppedAt() ?? 0;
}

/** The auto-started recording is running: keep the native service and say so. */
export function markAutoRecording(): boolean {
  return native?.markAutoRecording() ?? false;
}

export function showStartPrompt(): void {
  native?.showStartPrompt();
}

/** True once per tap on the notification's "Start trip". */
export function consumeStartRequest(): boolean {
  return native?.consumeStartRequest() ?? false;
}

export function addStartRequestListener(listener: () => void): () => void {
  if (!native) return () => {};
  const sub = native.addListener('onStartRequest', listener);
  return () => sub.remove();
}

/** True when battery use is "Unrestricted" (no background limits). */
export function isIgnoringBatteryOptimizations(): boolean {
  return native?.isIgnoringBatteryOptimizations() ?? true;
}
