import { describe, expect, it } from 'vitest';

import appJson from '../../app.json';
import pkg from '../../package.json';
import { versionLabel } from './appVersion';

describe('versionLabel', () => {
  it('shows the version name and build number from app.json', () => {
    expect(versionLabel()).toBe(`${appJson.expo.version} (${appJson.expo.android.versionCode})`);
  });

  it('agrees with package.json, so a release bumped in one place is caught', () => {
    expect(appJson.expo.version).toBe(pkg.version);
  });

  it('copes with a missing build number', () => {
    expect(versionLabel({ expo: { version: '1.0.0' } })).toBe('1.0.0');
  });
});
