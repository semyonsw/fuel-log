/**
 * The version line at the bottom of Settings, so the user can tell which
 * APK is installed. Read from app.json, the same file the build stamps into
 * the APK (versionName / versionCode), so the two can never disagree.
 */

import appJson from '../../app.json';

type AppConfig = { expo: { version?: string; android?: { versionCode?: number } } };

/** "2.2.0 (12)": versionName, and the build number Android compares on update. */
export function versionLabel(config: AppConfig = appJson as AppConfig): string {
  const name = config.expo.version ?? '?';
  const code = config.expo.android?.versionCode;
  return code === undefined ? name : `${name} (${code})`;
}
