/**
 * Reading the log: ordering, the derived "range used", days, and totals.
 *
 * Everything here is a pure function of the entry list, so the screens never hold
 * a second copy of anything that could disagree with the store.
 *
 * ── RANGE USED IS DERIVED, NEVER TYPED ───────────────────────────────────
 *
 * A note said "107km benzin" — the dashboard's estimate of what is left. What a
 * trip COST is the drop from the reading before it, so it is computed here and
 * not stored: edit an earlier entry and every later figure follows. Two things
 * make a drop meaningless, and both are skipped rather than shown as nonsense:
 *
 *  - A refuel between the two readings. Range went up somewhere in between, so
 *    the difference mixes driving with filling. A refuel that recorded its own
 *    range is the clean new starting point instead.
 *  - A negative drop. The dashboard re-estimates from recent consumption and can
 *    tick UP after a gentle stretch; that is not "negative fuel used".
 *
 * ── DAYS ARE LOCAL, AND START AT THE DAY-START TIME ──────────────────────
 *
 * A drive at 23:40 belongs to the evening the user lived, and so does the
 * drive home at 01:30: a day runs from the day-start time (default 03:30, see
 * `dayStart.ts`) to the same time next morning. Day groups, labels and period
 * starts all follow it; day arithmetic goes through `Date` rather than
 * 86,400,000 ms so a DST night does not shift a week boundary.
 * Names are written out by hand (`i18n/strings/lib.ts`) because Hermes' `Intl`
 * is incomplete on Android.
 */

import { t, type StringKey } from '../i18n';
import type { Entry, TripEntry } from '../types';
import { dayStart, logicalDate, monthStart, weekStart } from './dayStart';

import { formatAmd, formatKm } from './numbers';

/** Newest first; equal times fall back to id so a list never reshuffles on re-render. */
export function sortNewestFirst(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => b.at - a.at || compareIds(b.id, a.id));
}

function sortOldestFirst(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => a.at - b.at || compareIds(a.id, b.id));
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Entry id → km of range used since the previous reading. Only meaningful drops appear. */
export function rangeUsedById(entries: Entry[]): Map<string, number> {
  const used = new Map<string, number>();
  let baseline: number | undefined;
  let refuelSinceBaseline = false;

  for (const entry of sortOldestFirst(entries)) {
    if (entry.rangeKm === undefined) {
      if (entry.kind === 'refuel') refuelSinceBaseline = true;
      continue;
    }
    if (entry.kind !== 'refuel' && baseline !== undefined && !refuelSinceBaseline) {
      const drop = baseline - entry.rangeKm;
      if (drop >= 0) used.set(entry.id, drop);
    }
    // Any reading — a refuel's included — is the best estimate from here on.
    baseline = entry.rangeKm;
    refuelSinceBaseline = false;
  }
  return used;
}

/**
 * The range a new entry's "range used" will be measured from, by the same
 * rule as `rangeUsedById`: the latest reading, unless a refuel without range
 * came after it (then there is no clean baseline, and undefined).
 */
export function nextRangeBaseline(entries: Entry[]): number | undefined {
  let baseline: number | undefined;
  for (const entry of sortOldestFirst(entries)) {
    if (entry.rangeKm !== undefined) baseline = entry.rangeKm;
    else if (entry.kind === 'refuel') baseline = undefined;
  }
  return baseline;
}

/** What the dashboard said most recently, if anything ever recorded it. */
export function currentRangeKm(entries: Entry[]): number | undefined {
  return sortNewestFirst(entries).find((e) => e.rangeKm !== undefined)?.rangeKm;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * The CALENDAR date of a moment, `YYYY-MM-DD` in local time — sortable,
 * comparable, usable as a key. This is the date written on a timestamp (the
 * AI's facts, the entry form); a day the app counts in is `logicalDayKey`.
 */
export function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The app's DAY a moment belongs to, named after the date it starts on: with
 * the day starting at 03:30, Fri 02:00 is still Thursday's key.
 */
export function logicalDayKey(at: number): string {
  return dayKey(logicalDate(at).getTime());
}

/**
 * "Today", "Yesterday", "Thu, 15 Oct", or "Thu, 15 Oct 2025" for another year.
 * Today and yesterday are the app's days (`logicalDayKey(now)`), so at 02:00
 * the evening's trips are still "Today".
 */
export function dayLabel(key: string, now: number): string {
  return labelFor(key, logicalDate(now));
}

/**
 * The date written on a timestamp (the entry form's date, a backup's time),
 * against the CALENDAR today: an entry at 01:00 on the 28th says "Today"
 * at 01:00 on the 28th, as the calendar the date opens on does. Day groups
 * and periods use `dayLabel` instead.
 */
export function dateLabel(at: number, now: number): string {
  const d = new Date(now);
  return labelFor(dayKey(at), new Date(d.getFullYear(), d.getMonth(), d.getDate()));
}

function labelFor(key: string, today: Date): string {
  const y = today.getFullYear();
  if (key === dayKey(today.getTime())) return t('common.today');
  if (key === dayKey(new Date(y, today.getMonth(), today.getDate() - 1).getTime())) {
    return t('common.yesterday');
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return key;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const label = t('lib.date.day', {
    weekday: t(`lib.weekday.${date.getDay()}` as StringKey),
    date: date.getDate(),
    month: t(`lib.month.${date.getMonth()}` as StringKey),
  });
  return date.getFullYear() === y ? label : `${label} ${date.getFullYear()}`;
}

/** "13:31" — 24-hour, as the notes were written. */
export function formatTime(at: number): string {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface DayGroup {
  key: string;
  label: string;
  entries: Entry[];
}

/**
 * The log as the list shows it: newest day first, newest entry first inside
 * it. Days are the app's days, so the 01:30 drive home sits with the evening.
 */
export function groupByDay(entries: Entry[], now: number): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const entry of sortNewestFirst(entries)) {
    const key = logicalDayKey(entry.at);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.entries.push(entry);
    else groups.push({ key, label: dayLabel(key, now), entries: [entry] });
  }
  return groups;
}

/** `spentAmd` is money paid at refuels, the only spending the log records. */
export type Summary = {
  trips: number;
  distanceKm: number;
  rangeUsedKm: number;
  refuels: number;
  liters: number;
  spentAmd: number;
};

/** Totals for `fromMs <= at < toMs`. */
export function summarize(entries: Entry[], fromMs: number, toMs: number): Summary {
  // Over the FULL list: the first trip of the week still used fuel even though
  // the reading it is measured from was taken last Sunday.
  const used = rangeUsedById(entries);
  const summary: Summary = {
    trips: 0,
    distanceKm: 0,
    rangeUsedKm: 0,
    refuels: 0,
    liters: 0,
    spentAmd: 0,
  };
  for (const entry of entries) {
    if (entry.at < fromMs || entry.at >= toMs) continue;
    summary.rangeUsedKm += used.get(entry.id) ?? 0;
    if (entry.kind === 'trip') {
      summary.trips += 1;
      summary.distanceKm += tripKm(entry, used);
    } else if (entry.kind === 'refuel') {
      summary.refuels += 1;
      summary.liters += entry.liters;
      summary.spentAmd += entry.priceAmd;
    }
  }
  return summary;
}

/**
 * How far a trip went: its own distance, or, when it has none, the range it
 * used, so a trip logged with only a dashboard reading still counts as
 * driving. The Log's Today line and the Summary both count km this way, so
 * they agree. Its cost is priced from range used instead (see lib/fuel).
 */
export function tripKm(trip: TripEntry, used: Map<string, number>): number {
  return trip.distanceKm !== undefined && trip.distanceKm > 0
    ? trip.distanceKm
    : (used.get(trip.id) ?? 0);
}

/** km driven in `fromMs <= at < toMs` (see `tripKm`). */
export function drivenKm(entries: Entry[], fromMs: number, toMs: number): number {
  return summarize(entries, fromMs, toMs).distanceKm;
}

/**
 * Dashboard range the trips in `fromMs <= at < toMs` used. Trips only, like
 * the cost beside it on the Today line: a reading's drop is not a trip.
 */
export function tripRangeUsedKm(entries: Entry[], fromMs: number, toMs: number): number {
  const used = rangeUsedById(entries);
  let km = 0;
  for (const e of entries) {
    if (e.kind !== 'trip' || e.at < fromMs || e.at >= toMs) continue;
    km += used.get(e.id) ?? 0;
  }
  return km;
}

/**
 * The Log header's "Today: 38.9 km driven · 45 km range used · ≈ 2 160 AMD".
 * Length and range used both show because the cost follows the range, not
 * the length; a part with nothing to say (no range drop, no estimate) is left
 * out rather than shown as 0.
 */
export function todayLine(today: { driven: number; used: number; amd?: number }): string {
  const parts = [t('app.log.today', { driven: formatKm(today.driven) })];
  if (today.used > 0) parts.push(t('app.log.todayUsed', { used: formatKm(today.used) }));
  if (today.amd !== undefined) parts.push(t('app.log.todayCost', { cost: formatAmd(today.amd) }));
  return parts.join(' · ');
}

/**
 * Local start of the period containing `now`, at the day-start time: today,
 * Monday (as in Armenia), the 1st, or 0 for all time.
 */
export function periodStart(period: 'today' | 'week' | 'month' | 'all', now: number): number {
  if (period === 'all') return 0;
  if (period === 'today') return dayStart(now);
  if (period === 'week') return weekStart(now);
  return monthStart(now);
}
