/**
 * The few things the app remembers that are not the log.
 *
 *   consumption   the typed L/100 km. The per-trip cost estimate and the
 *                 calculator use it; blank = derive from the log.
 *   geminiModel   the chat's chosen model. A stored id this build no longer
 *                 offers reads back as the default (`resolveModel`).
 *   backupDirUri  the folder the user granted once for auto-backup (an SAF
 *                 tree URI; Android keeps the grant across app updates).
 *   onboarded     the welcome/permissions screen has been answered.
 *   dayStartMin   when the app's day begins, minutes after midnight (lib/dayStart;
 *                 default 03:30, so a late drive home counts for the evening).
 *   odoSnoozedUntil  the History odometer reminder stays hidden until then
 *                 (epoch ms), after the user dismisses it.
 *   autoStart…    start recording when this paired Bluetooth device (the car)
 *                 connects (lib/autoStart). The name is only for showing;
 *                 the address is what matches. Mirrored to native code by
 *                 services/carAutoStart, since the receiver runs without JS.
 *
 * Keys 1.7.x stored that this build dropped (budgets, language) are left out
 * of `partialize`, so the next write drops them.
 *
 * The Gemini API key is NOT persisted here: it lives in the Android keystore
 * via expo-secure-store (`services/secrets`) and is only mirrored in memory
 * (`apiKey`) so screens and the backup can read it synchronously.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { DEFAULT_DAY_START_MIN, toDayStart } from '../lib/dayStart';
import { DEFAULT_MODEL, resolveModel } from '../lib/models';
import { persistStorage, SETTINGS_KEY } from './legacyStorage';

export { SETTINGS_KEY };

export type BackupStatus =
  { at: number; ok: true; file: string } | { at: number; ok: false; error: string };

interface SettingsState {
  consumption: string;
  geminiModel: string;
  backupDirUri?: string;
  onboarded: boolean;
  dayStartMin: number;
  odoSnoozedUntil?: number;
  autoStartEnabled: boolean;
  autoStartCarAddress?: string;
  autoStartCarName?: string;
  lastBackup?: BackupStatus;
  apiKey: string;
  hydrated: boolean;
  set: (patch: Partial<Omit<SettingsState, 'set' | 'hydrated'>>) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      consumption: '',
      geminiModel: DEFAULT_MODEL,
      onboarded: false,
      dayStartMin: DEFAULT_DAY_START_MIN,
      autoStartEnabled: false,
      apiKey: '',
      hydrated: false,
      set: (patch) => set(patch),
    }),
    {
      name: SETTINGS_KEY,
      version: 1,
      storage: persistStorage,
      partialize: (s) => ({
        consumption: s.consumption,
        geminiModel: s.geminiModel,
        backupDirUri: s.backupDirUri,
        onboarded: s.onboarded,
        dayStartMin: s.dayStartMin,
        odoSnoozedUntil: s.odoSnoozedUntil,
        autoStartEnabled: s.autoStartEnabled,
        autoStartCarAddress: s.autoStartCarAddress,
        autoStartCarName: s.autoStartCarName,
        lastBackup: s.lastBackup,
      }),
      // Only known keys are taken, so a 1.7.x blob's budgets/language never
      // reach the state.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          ...(typeof p.consumption === 'string' ? { consumption: p.consumption } : {}),
          ...(typeof p.geminiModel === 'string'
            ? { geminiModel: resolveModel(p.geminiModel) }
            : {}),
          ...(typeof p.backupDirUri === 'string' ? { backupDirUri: p.backupDirUri } : {}),
          ...(typeof p.onboarded === 'boolean' ? { onboarded: p.onboarded } : {}),
          ...(p.dayStartMin !== undefined ? { dayStartMin: toDayStart(p.dayStartMin) } : {}),
          ...(typeof p.odoSnoozedUntil === 'number' ? { odoSnoozedUntil: p.odoSnoozedUntil } : {}),
          ...(typeof p.autoStartEnabled === 'boolean'
            ? { autoStartEnabled: p.autoStartEnabled }
            : {}),
          ...(typeof p.autoStartCarAddress === 'string'
            ? { autoStartCarAddress: p.autoStartCarAddress }
            : {}),
          ...(typeof p.autoStartCarName === 'string'
            ? { autoStartCarName: p.autoStartCarName }
            : {}),
          ...(typeof p.lastBackup === 'object' &&
          p.lastBackup !== null &&
          typeof p.lastBackup.at === 'number'
            ? { lastBackup: p.lastBackup }
            : {}),
        };
      },
      onRehydrateStorage: () => () => {
        useSettings.setState({ hydrated: true });
      },
    },
  ),
);
