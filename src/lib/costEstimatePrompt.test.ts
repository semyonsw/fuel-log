import { describe, expect, it } from 'vitest';

import { costEstimate } from './costEstimate';
import { costEstimatePrompt, PROMPT_MAX_ROWS, promptDate } from './costEstimatePrompt';
import { at, reading, refuel } from './entries.fixtures';
import type { Entry } from '../types';

const log: Entry[] = [
  reading('r', at(10, 9, 0), 40),
  refuel('full', at(10, 10, 5), 40, 20000, 440),
  reading('r2', at(12, 9, 0), 100),
  refuel('tiny', at(12, 23, 50), 4, 2000, 104),
];

describe('promptDate', () => {
  it('is the local calendar date and 24-hour time', () => {
    expect(promptDate(at(5, 3, 7))).toBe('2026-10-05 03:07');
  });
});

describe('costEstimatePrompt', () => {
  it('is undefined when there is no estimate', () => {
    expect(costEstimatePrompt(costEstimate([]))).toBeUndefined();
  });

  it('carries the overall figures, totals, extremes and every refuel', () => {
    const p = costEstimatePrompt(costEstimate(log)) ?? '';
    expect(p.split('\n')[0]).toBe('Explain my fuel cost estimate (AMD per km).');
    expect(p).toContain('≈ 54.5 AMD per km, ≈ 18.4 km per 1000 AMD.');
    expect(p).toContain('Based on 2 refuels: 22000 AMD for 404 km of range gained.');
    expect(p).toContain('Last updated 2026-10-12 23:50.');
    expect(p).toContain('Cheapest refuel: 50 AMD/km (2026-10-10 10:05). Dearest: 500 AMD/km');
    expect(p).toContain('2026-10-10 10:05 | 20000 AMD | 40 → 440 km | +400 km | 50');
    expect(p).toContain('2026-10-12 23:50 | 2000 AMD | 100 → 104 km | +4 km | 500');
    expect(p).not.toContain('Left out');
    expect(p).not.toContain('NaN');
  });

  it('asks for an explanation, reliability, trend and examples, and no log changes', () => {
    const p = costEstimatePrompt(costEstimate(log)) ?? '';
    expect(p).toMatch(/explain the estimate/);
    expect(p).toMatch(/reliable/);
    expect(p).toMatch(/trend/);
    expect(p).toMatch(/100 km/);
    expect(p).toMatch(/do not propose any changes/);
  });

  it('says one refuel, singular', () => {
    const p = costEstimatePrompt(costEstimate(log.slice(0, 2))) ?? '';
    expect(p).toContain('Based on 1 refuel: 20000 AMD for 400 km');
  });

  it('lists what was left out, by reason', () => {
    const p =
      costEstimatePrompt(
        costEstimate([
          ...log,
          refuel('noAfter', at(13, 9, 0), 10, 5000),
          refuel('noGain', at(13, 10, 0), 1, 500, 90),
        ]),
      ) ?? '';
    expect(p).toContain(
      'Left out: 2 priced refuel(s) (1 without range after, 1 where the range did not rise).',
    );
  });

  it('lists only the newest rows of a long history, and says so', () => {
    const many: Entry[] = [];
    for (let i = 0; i < PROMPT_MAX_ROWS + 5; i++) {
      many.push(reading(`r${i}`, at(1, 0, 0) + i * 3_600_000, 50));
      many.push(refuel(`f${i}`, at(1, 0, 30) + i * 3_600_000, 10, 5000, 150));
    }
    const p = costEstimatePrompt(costEstimate(many)) ?? '';
    expect(p).toContain('(5 older refuel(s) not listed; they are in the totals above.)');
    expect(p.split('\n').filter((l) => l.includes('| 5000 AMD |'))).toHaveLength(PROMPT_MAX_ROWS);
    expect(p).toContain(`Based on ${PROMPT_MAX_ROWS + 5} refuels`);
  });
});
