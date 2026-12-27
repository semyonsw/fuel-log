import { afterEach, describe, expect, it } from 'vitest';

import { DEFAULT_DAY_START_MIN, setDayStart } from './dayStart';
import { clampOffset, minOffset, monthLabel, navBounds, navLabel, weekLabel } from './periodNav';

/**
 * The Summary's ◀ ▶. Times are built with local constructors (1-based month
 * here), so the tests hold in any time zone. 2026-12-27 is a Sunday; the day
 * starts at 03:30 unless a test says otherwise.
 */
const at = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(y, m - 1, d, h, min).getTime();

afterEach(() => setDayStart(DEFAULT_DAY_START_MIN));

const NOW = at(2026, 12, 27, 15, 0); // Sun 27 Dec 2026, 15:00

describe('navBounds', () => {
  it('the current period is open-ended, like the tiles always were', () => {
    expect(navBounds('today', NOW, 0)).toEqual([at(2026, 12, 27, 3, 30), Infinity]);
    expect(navBounds('week', NOW, 0)).toEqual([at(2026, 12, 21, 3, 30), Infinity]);
    expect(navBounds('month', NOW, 0)).toEqual([at(2026, 12, 1, 3, 30), Infinity]);
  });

  it('a past period ends where the next starts', () => {
    expect(navBounds('today', NOW, -1)).toEqual([at(2026, 12, 26, 3, 30), at(2026, 12, 27, 3, 30)]);
    expect(navBounds('week', NOW, -1)).toEqual([at(2026, 12, 14, 3, 30), at(2026, 12, 21, 3, 30)]);
    expect(navBounds('month', NOW, -1)).toEqual([at(2026, 11, 1, 3, 30), at(2026, 12, 1, 3, 30)]);
  });

  it('crosses a year end by calendar', () => {
    expect(navBounds('month', NOW, -12)[0]).toBe(at(2025, 12, 1, 3, 30));
    expect(navBounds('today', at(2027, 1, 1, 12), -1)[0]).toBe(at(2026, 12, 31, 3, 30));
  });

  it('at 02:00 "today" is still the evening before, and yesterday is the day before that', () => {
    const late = at(2026, 12, 28, 2, 0); // Mon 28 Dec, 02:00
    expect(navBounds('today', late, 0)[0]).toBe(at(2026, 12, 27, 3, 30));
    expect(navBounds('today', late, -1)).toEqual([
      at(2026, 12, 26, 3, 30),
      at(2026, 12, 27, 3, 30),
    ]);
    // Monday 02:00 is still the week that started on the 21st.
    expect(navBounds('week', late, 0)[0]).toBe(at(2026, 12, 21, 3, 30));
  });

  it('with the day starting at 00:00, periods are calendar ones', () => {
    setDayStart(0);
    expect(navBounds('today', at(2026, 12, 28, 2), -1)).toEqual([
      at(2026, 12, 27),
      at(2026, 12, 28),
    ]);
    expect(navBounds('week', at(2026, 12, 28, 2), 0)[0]).toBe(at(2026, 12, 28));
  });
});

describe('minOffset', () => {
  it('is 0 with no entries, so both arrows are off', () => {
    expect(minOffset('today', NOW, undefined)).toBe(0);
    expect(minOffset('week', NOW, undefined)).toBe(0);
    expect(minOffset('month', NOW, undefined)).toBe(0);
  });

  it('is 0 when everything is in the current period', () => {
    expect(minOffset('today', NOW, at(2026, 12, 27, 9))).toBe(0);
    expect(minOffset('week', NOW, at(2026, 12, 21, 9))).toBe(0);
    expect(minOffset('month', NOW, at(2026, 12, 1, 9))).toBe(0);
  });

  it('reaches back exactly to the period of the oldest entry', () => {
    const oldest = at(2026, 10, 15, 12); // Thu 15 Oct
    expect(minOffset('today', NOW, oldest)).toBe(-73);
    expect(navBounds('today', NOW, -73)[0]).toBe(at(2026, 10, 15, 3, 30));
    expect(minOffset('week', NOW, oldest)).toBe(-10);
    expect(navBounds('week', NOW, -10)[0]).toBe(at(2026, 10, 12, 3, 30));
    expect(minOffset('month', NOW, oldest)).toBe(-2);
  });

  it('an oldest entry in the small hours counts for the day before', () => {
    // Tue 1 Dec 02:00 is Mon 30 Nov's day, in November, and in the week of 30 Nov.
    const oldest = at(2026, 12, 1, 2, 0);
    expect(minOffset('today', NOW, oldest)).toBe(-27);
    expect(navBounds('today', NOW, -27)[0]).toBe(at(2026, 11, 30, 3, 30));
    expect(minOffset('month', NOW, oldest)).toBe(-1);
    expect(minOffset('week', NOW, oldest)).toBe(-3);
    // Mon 21 Dec 02:00 is Sunday the 20th: last week.
    expect(minOffset('week', NOW, at(2026, 12, 21, 2))).toBe(-1);
  });

  it('counts whole days across a DST change and years', () => {
    // Late March has a DST night in most zones that have one.
    expect(minOffset('today', at(2026, 4, 5, 12), at(2026, 3, 20, 12))).toBe(-16);
    expect(minOffset('month', NOW, at(2024, 12, 31, 12))).toBe(-24);
    expect(minOffset('week', at(2027, 1, 6, 12), at(2026, 12, 27, 12))).toBe(-2);
  });

  it('an entry dated in the future does not open the forward arrow', () => {
    expect(minOffset('today', NOW, at(2026, 12, 30))).toBe(0);
  });
});

describe('clampOffset', () => {
  it('keeps an offset between the oldest period and now', () => {
    expect(clampOffset(-5, -3)).toBe(-3);
    expect(clampOffset(1, -3)).toBe(0);
    expect(clampOffset(-2, -3)).toBe(-2);
    expect(clampOffset(-1, 0)).toBe(0);
  });
});

describe('labels', () => {
  it('days: Today, Yesterday, then the date as History writes it', () => {
    expect(navLabel('today', NOW, 0)).toBe('Today');
    expect(navLabel('today', NOW, -1)).toBe('Yesterday');
    expect(navLabel('today', NOW, -3)).toBe('Thu, 24 Dec');
    expect(navLabel('today', NOW, -365)).toBe('Sat, 27 Dec 2025');
  });

  it('at 02:00 the labels still follow the day start', () => {
    const late = at(2026, 12, 28, 2, 0);
    expect(navLabel('today', late, 0)).toBe('Today');
    expect(navLabel('today', late, -2)).toBe('Fri, 25 Dec');
  });

  it('weeks: This week, then their dates', () => {
    expect(navLabel('week', NOW, 0)).toBe('This week');
    expect(navLabel('week', NOW, -1)).toBe('14–20 Dec');
    expect(navLabel('week', NOW, -4)).toBe('23–29 Nov');
    expect(navLabel('week', NOW, -5)).toBe('16–22 Nov');
    expect(navLabel('week', NOW, -9)).toBe('19–25 Oct');
  });

  it('a week across two months names both', () => {
    // Mon 26 Oct – Sun 1 Nov 2026.
    expect(navLabel('week', NOW, -8)).toBe('26 Oct – 1 Nov');
  });

  it('a week across New Year gives both years; an earlier year is named', () => {
    expect(weekLabel(at(2026, 12, 28, 3, 30), at(2027, 1, 20))).toBe('28 Dec 2026 – 3 Jan 2027');
    expect(weekLabel(at(2025, 12, 1, 3, 30), NOW)).toBe('1–7 Dec 2025');
    expect(weekLabel(at(2025, 9, 29, 3, 30), NOW)).toBe('29 Sep – 5 Oct 2025');
  });

  it('months: This month, then the month and year', () => {
    expect(navLabel('month', NOW, 0)).toBe('This month');
    expect(navLabel('month', NOW, -1)).toBe('November 2026');
    expect(navLabel('month', NOW, -12)).toBe('December 2025');
    expect(monthLabel(at(2026, 1, 1, 3, 30))).toBe('January 2026');
  });

  it('on the 1st at 01:00 "last month" is the month before the one still running', () => {
    const late = at(2027, 1, 1, 1, 0); // still December's last day
    expect(navLabel('month', late, -1)).toBe('November 2026');
    expect(navLabel('week', late, 0)).toBe('This week');
  });
});

describe('minOffset sweep', () => {
  it('the oldest period reached always holds the oldest entry, and one step on does not', () => {
    const now = at(2026, 12, 27, 15);
    for (const startMin of [0, 120, 210]) {
      setDayStart(startMin);
      // Every 7 h 10 min back over 15 months: all hours, both DST nights.
      for (let oldest = now; oldest > at(2025, 9, 1); oldest -= 430 * 60_000) {
        for (const p of ['today', 'week', 'month'] as const) {
          const n = minOffset(p, now, oldest);
          const [a, b] = navBounds(p, now, n);
          if (!(a <= oldest && oldest < b)) {
            throw new Error(`${p} ${startMin} ${new Date(oldest).toString()} → ${n}`);
          }
        }
      }
    }
  });
});
