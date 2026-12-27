/**
 * Backup on the phone: one folder granted once, one current file in it.
 *
 * ── ASKED ONCE, THEN SILENT ──────────────────────────────────────────────
 *
 * Android's folder picker (Storage Access Framework) hands back a tree URI
 * with a PERSISTABLE grant: expo-file-system takes it, Android keeps it
 * across restarts and app updates, and every later write needs no prompt.
 * Only uninstalling the app (or the user revoking it in settings) ends it,
 * and then the Summary card says so and offers to pick the folder again.
 *
 * ── AFTER EVERY CHANGE ───────────────────────────────────────────────────
 *
 * The log, chats and settings stores are watched; any change schedules one
 * write a moment later (so typing a chat or a burst of edits is one file, not
 * twenty). Writes are serialised: a new file is created first, and only once
 * it is fully written are the older backup files deleted, so a crash
 * mid-write never leaves the folder with nothing.
 *
 * ── THE 1.7.x SAFETY COPY ────────────────────────────────────────────────
 *
 * On the first run after updating from 1.7.x, the data 2.0 dropped is written
 * once as `fuel-log-pre-2.0.json` (see `lib/legacy`), before any regular
 * backup, as soon as a folder is known. The regular backups never delete it.
 */

import * as DocumentPicker from 'expo-document-picker';
import { readAsStringAsync, StorageAccessFramework as SAF } from 'expo-file-system/legacy';

import pkg from '../../package.json';
import { t } from '../i18n';
import {
  backupFileName,
  buildBackup,
  canPruneBackups,
  importedOdometer,
  importedSpots,
  importedSettings,
  mergeById,
  mergeChats,
  parseBackup,
  serializeBackup,
  staleBackups,
  type Backup,
  type ImportedBackup,
} from '../lib/backup';
import { LEGACY_FILE_NAME, legacyBackup } from '../lib/legacy';
import { resolveModel } from '../lib/models';
import { useChats } from '../state/chats';
import { markLegacyWritten, readLegacy } from '../state/legacyStorage';
import { useSettings } from '../state/settings';
import { useLog } from '../state/store';
import { apiKeyReadFailed, saveApiKey } from './secrets';

const DEBOUNCE_MS = 1500;

function appVersion(): string {
  return pkg.version;
}

function currentBackup(now: number): Backup {
  const s = useSettings.getState();
  return buildBackup({
    entries: useLog.getState().entries,
    odometer: useLog.getState().odometer,
    spots: useLog.getState().spots,
    chats: useChats.getState().chats,
    settings: { consumption: s.consumption, geminiModel: s.geminiModel },
    apiKey: s.apiKey,
    appVersion: appVersion(),
    now,
  });
}

/** Opens Android's folder picker. Returns false if the user backed out. */
export async function chooseBackupFolder(): Promise<boolean> {
  try {
    const res = await SAF.requestDirectoryPermissionsAsync();
    if (!res.granted) return false;
    useSettings.getState().set({ backupDirUri: res.directoryUri });
    await backupNow();
    return true;
  } catch {
    return false;
  }
}

let chain: Promise<unknown> = Promise.resolve();

/** Writes the backup now (queued behind any write in progress). */
export function backupNow(): Promise<boolean> {
  const run = chain.then(writeOnce, writeOnce);
  chain = run;
  return run;
}

/**
 * Creates `name` in `dir` and writes `text` into it. If the write fails the
 * just-created file is deleted, so a retry gets the same name back instead of
 * SAF's "name (1).json", and no empty file is left looking like a backup.
 */
async function writeNewFile(dir: string, name: string, text: string): Promise<string> {
  const uri = await SAF.createFileAsync(dir, name, 'application/json');
  try {
    await SAF.writeAsStringAsync(uri, text);
  } catch (e) {
    await SAF.deleteAsync(uri, { idempotent: true }).catch(() => {});
    throw e;
  }
  return uri;
}

/** Writes the pending 1.7.x copy, if any, into `dir`. Failing leaves it pending for next time. */
async function writeLegacyCopy(dir: string): Promise<void> {
  const record = await readLegacy();
  if (!record || record.written) return;
  try {
    await writeNewFile(dir, LEGACY_FILE_NAME, legacyBackup(record.blobs, Date.now()));
    await markLegacyWritten();
  } catch {
    // Folder gone or unwritable: the regular backup reports that; retried next time.
  }
}

async function writeOnce(): Promise<boolean> {
  const dir = useSettings.getState().backupDirUri;
  if (!dir) return false;
  await writeLegacyCopy(dir);
  const now = Date.now();
  const name = backupFileName(now);
  try {
    const uri = await writeNewFile(dir, name, serializeBackup(currentBackup(now)));
    // The new file is safely written by now; failing to tidy the old ones only
    // leaves an extra file, and must not report the backup itself as failed.
    if (canPruneBackups(useSettings.getState().apiKey, apiKeyReadFailed())) {
      const listed = await SAF.readDirectoryAsync(dir).catch(() => [] as string[]);
      for (const old of staleBackups(listed, uri)) {
        await SAF.deleteAsync(old, { idempotent: true }).catch(() => {});
      }
    }
    useSettings.getState().set({ lastBackup: { at: now, ok: true, file: name } });
    return true;
  } catch {
    useSettings.getState().set({
      lastBackup: {
        at: now,
        ok: false,
        error: t('services.backup.writeFailed'),
      },
    });
    return false;
  }
}

let timer: ReturnType<typeof setTimeout> | null = null;
function schedule() {
  if (!useSettings.getState().backupDirUri) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void backupNow();
  }, DEBOUNCE_MS);
}

/** Starts watching the stores. Call once, after they have hydrated. */
export function startAutoBackup(): () => void {
  const dir = useSettings.getState().backupDirUri;
  if (dir) chain = chain.then(() => writeLegacyCopy(dir));
  const unsubs = [
    useLog.subscribe(
      (s, p) =>
        (s.entries !== p.entries || s.odometer !== p.odometer || s.spots !== p.spots) && schedule(),
    ),
    useChats.subscribe((s, p) => s.chats !== p.chats && schedule()),
    useSettings.subscribe(
      (s, p) =>
        (s.consumption !== p.consumption ||
          s.geminiModel !== p.geminiModel ||
          s.apiKey !== p.apiKey) &&
        schedule(),
    ),
  ];
  return () => unsubs.forEach((u) => u());
}

export type PickedBackup = { ok: true; backup: ImportedBackup } | { ok: false; error?: string };

/** Lets the user pick a .json and checks it fully; nothing is changed yet. */
export async function pickBackupFile(): Promise<PickedBackup> {
  try {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain', '*/*'],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return { ok: false };
    const text = await readAsStringAsync(res.assets[0].uri);
    return parseBackup(text);
  } catch {
    return { ok: false, error: t('services.backup.readFailed') };
  }
}

/**
 * Applies a checked backup. Returns the counts for the confirmation. A file
 * without chats (2.0.0) leaves the phone's chats as they are, in both modes,
 * and one without an odometer (older files) leaves the phone's odometer.
 */
export async function applyBackup(b: ImportedBackup, mode: 'merge' | 'replace') {
  const log = useLog.getState();
  const chats = useChats.getState();
  let added = b.entries.length;
  let updated = 0;
  if (mode === 'replace') {
    log.setAll(b.entries);
    if (b.chats) chats.setAll(b.chats);
  } else {
    const m = mergeById(log.entries, b.entries);
    log.setAll(m.items);
    if (b.chats) chats.setAll(mergeChats(chats.chats, b.chats).items);
    added = m.added;
    updated = m.updated;
  }
  log.setOdometer(importedOdometer(log.odometer, b.odometer, mode));
  log.setSpots(importedSpots(log.spots, b.spots, mode));
  const s = useSettings.getState();
  const next = importedSettings(s, b.settings, mode);
  s.set({ ...next, geminiModel: resolveModel(next.geminiModel) });
  if (b.geminiApiKey && (mode === 'replace' || !s.apiKey)) await saveApiKey(b.geminiApiKey);
  return { added, updated, total: useLog.getState().entries.length };
}
