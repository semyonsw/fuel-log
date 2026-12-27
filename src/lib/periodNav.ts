/**
 * The Summary's ◀ ▶: stepping Today / Week / Month back to an earlier day,
 * week or month. `offset` counts periods from the current one (0 = today,
 * this week, this month; −1 = yesterday, last week, last month).
 *
 * ── LIMITS ───────────────────────────────────────────────────────────────
 *
 * Back no further than the period holding the OLDEST entry (before it there
 * is nothing to show), forward no further than the current period (the
 * future has nothing either). With an empty log both limits are 0, so both
 * arrows are off. An entry dated in the future does not move the forward
 * limit: "next week" is not a period anyone asked to read.
 *
 * ── PERIODS FOLLOW THE DAY START ─────────────────────────────────────────
 *
 * Bounds come from dayStart.ts, so "yesterday" at 02:00 is the day before
 * the evening that is still today, and weeks and months start at the
 * day-start time like everywhere else. The current period stays open-ended
 * (end = Infinity), as the tiles always were, so an entry stepped a few
 * minutes into the future still counts; a past period ends where the next
 * one starts.
 *
 * Offsets are counted between the periods' NAMED dates (`logicalDate`), not
 * by dividing milliseconds, so a DST night or a 31-day month never makes the
 * oldest entry's period unreachable.
 */

import { t, type StringKey } from '../i18n';
import { dayStart, logicalDate, monthStart, weekStart } from './dayStart';
import { dayLabel, logicalDayKey } from './entries';

export type NavPeriod = 'today' | 'week' | 'month';

const DAY = 86_400_000;

function periodStartAt(period: NavPeriod, at: number, offset: number): number {
  if (period === 'today') return dayStart(at, offset);
  if (period === 'week') return weekStart(at, offset);
  return monthStart(at, offset);
}

/** [start, end) of the period `offset` periods from the one containing `now`. */
export function navBounds(period: NavPeriod, now: number, offset: number): [number, number] {
  const start = periodStartAt(period, now, offset);
  return [start, offset >= 0 ? Infinity : periodStartAt(period, now, offset + 1)];
}

/** Whole calendar days from date `a` to date `b` (both local midnights); rounding absorbs DST. */
function daysBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / DAY);
}

/**
 * How far back the arrows go: the offset (≤ 0) of the period that holds the
 * oldest entry. 0 for an empty log or one whose entries are all in the future.
 */
export function minOffset(period: NavPeriod, now: number, oldestAt: number | undefined): number {
  if (oldestAt === undefined) return 0;
  const first = logicalDate(periodStartAt(period, oldestAt, 0));
  const current = logicalDate(periodStartAt(period, now, 0));
  let n: number;
  if (period === 'month') {
    n =
      (first.getFullYear() - current.getFullYear()) * 12 + (first.getMonth() - current.getMonth());
  } else {
    n = daysBetween(current, first) / (period === 'week' ? 7 : 1);
  }
  return Math.min(0, Math.round(n));
}

/** An offset kept within [minOffset, 0]. */
export function clampOffset(offset: number, min: number): number {
  return Math.max(min, Math.min(0, offset));
}

function dm(d: Date): { date: number; month: string } {
  return { date: d.getDate(), month: t(`lib.month.${d.getMonth()}` as StringKey) };
}

/**
 * "21–27 Dec"; "28 Sep – 4 Oct" across months; the year added when the week
 * is not in this year, and on both ends when it spans New Year.
 */
export function weekLabel(start: number, now: number): string {
  const a = logicalDate(start);
  const b = new Date(a.getFullYear(), a.getMonth(), a.getDate() + 6);
  const year = logicalDate(now).getFullYear();
  if (a.getFullYear() !== b.getFullYear()) {
    return t('lib.week.spanYears', {
      from: t('lib.date.dayMonthYear', { ...dm(a), year: a.getFullYear() }),
      to: t('lib.date.dayMonthYear', { ...dm(b), year: b.getFullYear() }),
    });
  }
  const label =
    a.getMonth() === b.getMonth()
      ? t('lib.week.sameMonth', { from: a.getDate(), to: b.getDate(), month: dm(a).month })
      : t('lib.week.spanMonths', {
          from: t('lib.date.dayMonth', dm(a)),
          to: t('lib.date.dayMonth', dm(b)),
        });
  return a.getFullYear() === year ? label : `${label} ${a.getFullYear()}`;
}

/** "November 2026": a month on its own always says its year. */
export function monthLabel(start: number): string {
  const d = logicalDate(start);
  return t('lib.date.monthYear', {
    month: t(`lib.monthFull.${d.getMonth()}` as StringKey),
    year: d.getFullYear(),
  });
}

/**
 * The title between the arrows: "Today" / "This week" / "This month" at 0;
 * otherwise "Yesterday", the day as History names it ("Thu, 24 Dec"), the
 * week's dates or the month and year.
 */
export function navLabel(period: NavPeriod, now: number, offset: number): string {
  const [start] = navBounds(period, now, offset);
  if (period === 'today') return dayLabel(logicalDayKey(start), now);
  if (offset === 0) return t(period === 'week' ? 'lib.nav.thisWeek' : 'lib.nav.thisMonth');
  return period === 'week' ? weekLabel(start, now) : monthLabel(start);
}
