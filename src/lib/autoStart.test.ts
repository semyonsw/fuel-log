import { describe, expect, it } from 'vitest';

import { decideAutoStart, RESTART_COOLDOWN_MS, sameDevice, sortDevices } from './autoStart';

const CAR = 'AA:BB:CC:DD:EE:FF';
const NOW = 1_700_000_000_000;
const base = {
  enabled: true,
  carAddress: CAR,
  connectedAddress: CAR,
  recording: false,
  lastStoppedAt: 0,
  now: NOW,
};

describe('decideAutoStart', () => {
  it('starts when the chosen car connects and nothing is recording', () => {
    expect(decideAutoStart(base)).toBe('start');
  });

  it('does nothing when off or no car is chosen', () => {
    expect(decideAutoStart({ ...base, enabled: false })).toBe('off');
    expect(decideAutoStart({ ...base, carAddress: undefined })).toBe('off');
  });

  it('ignores other devices, matching the address case-insensitively', () => {
    expect(decideAutoStart({ ...base, connectedAddress: '11:22:33:44:55:66' })).toBe(
      'other-device',
    );
    expect(decideAutoStart({ ...base, connectedAddress: CAR.toLowerCase() })).toBe('start');
  });

  it('never replaces a running or unsaved recording', () => {
    expect(decideAutoStart({ ...base, recording: true })).toBe('recording');
  });

  it('treats a reconnect right after End trip as the same stop', () => {
    expect(decideAutoStart({ ...base, lastStoppedAt: NOW - 30_000 })).toBe('just-stopped');
    expect(decideAutoStart({ ...base, lastStoppedAt: NOW - RESTART_COOLDOWN_MS })).toBe('start');
    // A clock moved backwards does not block auto-start forever.
    expect(decideAutoStart({ ...base, lastStoppedAt: NOW + 60_000 })).toBe('start');
  });
});

describe('sameDevice', () => {
  it('needs both addresses', () => {
    expect(sameDevice(undefined, CAR)).toBe(false);
    expect(sameDevice(CAR, '')).toBe(false);
    expect(sameDevice(` ${CAR.toLowerCase()} `, CAR)).toBe(true);
  });
});

describe('sortDevices', () => {
  it('lists named devices A–Z, then unnamed, without duplicates', () => {
    const sorted = sortDevices([
      { name: '', address: '00:00:00:00:00:02' },
      { name: 'Toyota', address: '00:00:00:00:00:03' },
      { name: 'Buds', address: '00:00:00:00:00:04' },
      { name: 'Buds', address: '00:00:00:00:00:04' },
    ]);
    expect(sorted.map((d) => d.name || d.address)).toEqual(['Buds', 'Toyota', '00:00:00:00:00:02']);
  });
});
