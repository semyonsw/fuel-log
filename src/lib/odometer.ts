/**
 * The odometer: the car's total km, typed about once a week, and everything
 * worked out from it.
 *
 * ── THE POINTS ───────────────────────────────────────────────────────────
 *
 * The purchase (date + what the clock said that day) is the first point;
 * every reading after it is another. Readings dated before the purchase can
 * only arrive from an odd import and are left out rather than bending the
 * "since purchase" figures.
 *
 * ── BETWEEN READINGS: A STRAIGHT LINE, NEVER BEYOND ─────────────────────
 *
 * Nobody reads the odometer on Monday at 03:30, so a week's or a month's km
 * is worked out by assuming the car was driven evenly between two readings:
 * a pair spanning three weeks gives each week its share by time. Outside the
 * first and last point nothing is known, so nothing is invented: a period no
 * pair covers has no figure (`undefined`), which the screen shows as "no
 * data", not as 0 km. A pair that goes DOWN (only possible from merged
 * imports; the forms refuse it) counts as 0, never as negative driving, and
 * the climb back up to the earlier high is not counted twice.
 *
 * ── PACE ─────────────────────────────────────────────────────────────────
 *
 * "Since purchase" averages divide by the time up to the LATEST READING, not
 * up to now: a reading three weeks old says nothing about the three weeks
 * since, and dividing by them would understate the pace. The yearly
 * projection uses the last 90 days of readings instead of the whole history,
 * so a changed commute shows within a season while one long road trip is
 * still smoothed out; with less than a week of readings there is no
 * projection at all.
 *
 * Weeks and months come from lib/dayStart, so they start at the app's day
 * start (03:30 by default) like every other period in the app.
 */

import { t, type StringKey } from '../i18n';
import type { Entry, Odometer, OdometerReading, OdometerSetup } from '../types';
import { dayNamed, logicalDate, monthStart, weekStart } from './dayStart';
import { dayLabel, logicalDayKey, rangeUsedById } from './entries';
import { parseGrouped } from './numbers';

export const DAY_MS = 86_400_000;
/** The History card asks for a new reading once this many days have passed. */
export const REMIND_AFTER_DAYS = 7;
/** The projection's pace is measured over at most this many recent days. */
export const PACE_WINDOW_DAYS = 90;
/** Less than this much history and the projection is not shown. */
export const MIN_PROJECTION_DAYS = 7;
/** The round number the projection counts towards. */
export const MILESTONE_KM = 10_000;
/** No car's odometer shows more; anything above is a typo (an extra digit). */
export const MAX_ODOMETER_KM = 9_999_999;
/** Clock skew allowance: a reading "now" must not fail as "in the future". */
const FUTURE_SLACK_MS = 60_000;

export const EMPTY_ODOMETER: Odometer = { readings: [] };

export type OdoPoint = { at: number; km: number };

// ── INPUT ────────────────────────────────────────────────────────────────

/** An odometer as typed: "78,000" is seventy-eight thousand (see `parseGrouped`). */
export function parseOdometerKm(input: string): number | undefined {
  return parseGrouped(input);
}

/**
 * "78 000 km": whole km, grouped like `formatAmd`. An odometer has no
 * decimals, and `formatKm`'s "78000 km" is hard to read at this size.
 */
export function formatOdometer(km: number): string {
  const rounded = Math.round(km);
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${rounded < 0 ? '-' : ''}${digits} ${t('lib.unit.km')}`;
}

/** "7.12": a week's Monday under a bar; day.month as the notes write dates. */
export function shortDate(at: number): string {
  const d = new Date(at);
  return `${d.getDate()}.${d.getMonth() + 1}`;
}

/** "7 Dec". */
export function dayMonth(at: number): string {
  const d = new Date(at);
  return `${d.getDate()} ${t(`lib.month.${d.getMonth()}` as StringKey)}`;
}

/** Local midnight of the calendar date `at` falls on: what the purchase is stored as. */
export function purchaseDay(at: number): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// ── VALIDATION ───────────────────────────────────────────────────────────

export type OdoIssue =
  | { code: 'number' | 'tooBig' | 'future' | 'beforePurchase' }
  | { code: 'down'; against: OdoPoint }
  | { code: 'purchaseFuture' | 'purchaseAfterReadings' | 'purchaseAbove' };

const finite = (n: number) => typeof n === 'number' && Number.isFinite(n);

function kmIssue(km: number): OdoIssue | undefined {
  if (!finite(km) || km < 0) return { code: 'number' };
  if (km > MAX_ODOMETER_KM) return { code: 'tooBig' };
  return undefined;
}

/**
 * Whether a new or edited reading fits. The odometer only goes up, so it must
 * not be below anything read before it nor above anything read after it
 * (the purchase included). `r.id` is the reading being edited, which is not
 * compared with its own old value.
 */
export function validateReading(
  odo: Odometer,
  r: { id?: string; at: number; km: number },
  now: number,
): OdoIssue | undefined {
  const bad = kmIssue(r.km);
  if (bad) return bad;
  if (!finite(r.at) || r.at > now + FUTURE_SLACK_MS) return { code: 'future' };
  if (odo.setup && r.at < odo.setup.purchasedAt) return { code: 'beforePurchase' };
  const others = odometerPoints({
    ...odo,
    readings: odo.readings.filter((x) => x.id !== r.id),
  });
  // Nearest offenders first, so the message names the reading that clashes.
  const earlierHigher = others.filter((p) => p.at <= r.at && p.km > r.km).pop();
  if (earlierHigher) return { code: 'down', against: earlierHigher };
  const laterLower = others.find((p) => p.at >= r.at && p.km < r.km);
  if (laterLower) return { code: 'down', against: laterLower };
  return undefined;
}

/** Whether a purchase date + km fits, against the readings already logged. */
export function validateSetup(
  setup: OdometerSetup,
  readings: OdometerReading[],
  now: number,
): OdoIssue | undefined {
  const bad = kmIssue(setup.purchaseKm);
  if (bad) return bad;
  if (!finite(setup.purchasedAt) || setup.purchasedAt > now) return { code: 'purchaseFuture' };
  if (readings.some((r) => r.at < setup.purchasedAt)) return { code: 'purchaseAfterReadings' };
  if (readings.some((r) => r.km < setup.purchaseKm)) return { code: 'purchaseAbove' };
  return undefined;
}

/** The line under the field. */
export function issueMessage(issue: OdoIssue, now: number): string {
  if (issue.code === 'down') {
    return t('odometer.error.down', {
      km: formatOdometer(issue.against.km),
      day: dayLabel(logicalDayKey(issue.against.at), now),
    });
  }
  return t(`odometer.error.${issue.code}`);
}

// ── CALENDAR DAYS ────────────────────────────────────────────────────────

/** `t` as if the local clock were UTC: every local day is exactly DAY_MS long. */
const wallMs = (t: number) => t - new Date(t).getTimezoneOffset() * 60_000;

/**
 * Days from `a` to `b` as the clock on the wall counts them. Dividing a raw
 * ms difference by DAY_MS would make a span across a DST change 20 days and
 * an hour, which turns "a week since" into 6 days 23 h and nudges every
 * average; the user counts calendar days.
 */
export function elapsedDays(a: number, b: number): number {
  return (wallMs(b) - wallMs(a)) / DAY_MS;
}

/** `at` moved `days` (may be fractional or negative) calendar days, wall clock kept. */
export function addDays(at: number, days: number): number {
  const d = new Date(at);
  d.setMilliseconds(d.getMilliseconds() + days * DAY_MS);
  return d.getTime();
}

// ── POINTS AND DISTANCE ──────────────────────────────────────────────────

/** Purchase first, then the readings since, oldest first. Empty when not set up. */
export function odometerPoints(odo: Odometer): OdoPoint[] {
  const { setup } = odo;
  if (!setup) return [];
  const points: OdoPoint[] = [{ at: setup.purchasedAt, km: setup.purchaseKm }];
  for (const r of odo.readings) if (r.at >= setup.purchasedAt) points.push({ at: r.at, km: r.km });
  return points.sort((a, b) => a.at - b.at || a.km - b.km);
}

/** Readings newest first, for the Settings list. */
export function readingsNewestFirst(readings: OdometerReading[]): OdometerReading[] {
  return [...readings].sort((a, b) => b.at - a.at || b.km - a.km);
}

/**
 * km driven in `from <= t < to`, spreading each pair of points evenly over the
 * time between them, plus how much of the window any pair covers (ms). Two
 * readings at the same moment put their whole difference at that moment.
 */
export function distanceBetween(
  points: OdoPoint[],
  from: number,
  to: number,
): { km: number; coveredMs: number } {
  let km = 0;
  // Measured against the highest km so far, not the previous point: after a
  // merged reading that went down (1000, 900, 1100) the climb back to 1000
  // is not driving, so the pairs add up to 100, not 200.
  let high = points[0]?.km ?? 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const delta = Math.max(0, b.km - Math.max(high, a.km));
    high = Math.max(high, b.km);
    if (b.at === a.at) {
      if (a.at >= from && a.at < to) km += delta;
      continue;
    }
    const lo = Math.max(a.at, from);
    const hi = Math.min(b.at, to);
    if (hi > lo) km += (delta * (hi - lo)) / (b.at - a.at);
  }
  const first = points[0]?.at ?? 0;
  const last = points[points.length - 1]?.at ?? 0;
  const coveredMs = points.length < 2 ? 0 : Math.max(0, Math.min(last, to) - Math.max(first, from));
  return { km, coveredMs };
}

// ── SINCE PURCHASE ───────────────────────────────────────────────────────

export type SincePurchase = {
  purchasedAt: number;
  purchaseKm: number;
  /** The newest reading, or the purchase if there is none. */
  latestKm: number;
  latestAt: number;
  totalKm: number;
  /** Whole days from the purchase day to today, at least 1. */
  daysOwned: number;
  /** Undefined until there is a reading after the purchase to measure from. */
  perDay?: number;
  perWeek?: number;
  perMonth?: number;
};

/**
 * Days from the purchase DATE to today's app day. The purchase is a calendar
 * date stored at midnight, which the 03:30 day start would otherwise file
 * under the evening before. Rounded, so a DST night's 23 h still counts as one.
 */
function daysOwnedSince(purchasedAt: number, now: number): number {
  return Math.round((logicalDate(now).getTime() - purchaseDay(purchasedAt)) / DAY_MS);
}

export function sincePurchase(odo: Odometer, now: number): SincePurchase | undefined {
  const points = odometerPoints(odo);
  if (!odo.setup || points.length === 0) return undefined;
  const { purchasedAt, purchaseKm } = odo.setup;
  const latest = points[points.length - 1];
  const totalKm = Math.max(0, latest.km - purchaseKm);
  const base: SincePurchase = {
    purchasedAt,
    purchaseKm,
    latestKm: latest.km,
    latestAt: latest.at,
    totalKm,
    daysOwned: Math.max(1, daysOwnedSince(purchasedAt, now)),
  };
  if (points.length < 2) return base;
  // At least one day, so a reading taken on the purchase day is not km/0.
  const perDay = totalKm / Math.max(1, elapsedDays(purchasedAt, latest.at));
  return { ...base, perDay, perWeek: perDay * 7, perMonth: (perDay * 365.25) / 12 };
}

// ── PER WEEK / MONTH ─────────────────────────────────────────────────────

export type PeriodKm = {
  start: number;
  end: number;
  /** Undefined when no pair of points covers any of the period. */
  km?: number;
  coveredMs: number;
  /** The readings cover the whole period (not just part of it). */
  full: boolean;
};

/** The last `count` weeks or months up to and including the current one, oldest first. */
export function periodKm(
  odo: Odometer,
  unit: 'week' | 'month',
  now: number,
  count: number,
): PeriodKm[] {
  const points = odometerPoints(odo);
  const bound = unit === 'week' ? weekStart : monthStart;
  const out: PeriodKm[] = [];
  for (let i = 1 - Math.max(1, Math.floor(count)); i <= 0; i++) {
    const start = bound(now, i);
    const end = bound(now, i + 1);
    const { km, coveredMs } = distanceBetween(points, start, end);
    out.push({
      start,
      end,
      ...(coveredMs > 0 ? { km } : {}),
      coveredMs,
      full: coveredMs >= end - start,
    });
  }
  return out;
}

/** A guard against a looping enumeration: 2 000 weeks is 38 years. */
const MAX_PERIODS = 2000;

/**
 * How many weeks or months the full-screen chart shows: from the one the
 * purchase falls in to the current one, both included (at least 1).
 *
 * The purchase is a calendar DATE stored at midnight, which the 03:30 day
 * start would file under the evening before; bought on a Monday, that would
 * open the chart with a sliver of the previous week. So the first period is
 * the one containing the logical day NAMED after the purchase date, the same
 * reading `sincePurchase` gives it. The few hours of interpolated km before
 * that day start are the only thing the full chart leaves out.
 */
export function periodsSincePurchase(odo: Odometer, unit: 'week' | 'month', now: number): number {
  if (!odo.setup || !finite(odo.setup.purchasedAt)) return 0;
  const bound = unit === 'week' ? weekStart : monthStart;
  const first = bound(dayNamed(new Date(odo.setup.purchasedAt)));
  let n = 1;
  while (n < MAX_PERIODS && bound(now, 1 - n) > first) n++;
  return n;
}

/** Every week or month since the purchase, oldest first; empty when not set up. */
export function allPeriodKm(odo: Odometer, unit: 'week' | 'month', now: number): PeriodKm[] {
  const n = periodsSincePurchase(odo, unit, now);
  return n === 0 ? [] : periodKm(odo, unit, now, n);
}

/**
 * Under a bar: "7.12" for a week (its Monday), "Dec" for a month. The year
 * is not repeated under every bar; `periodYearMark` says where it changes.
 */
export function periodAxisLabel(p: { start: number }, unit: 'week' | 'month'): string {
  return unit === 'week'
    ? shortDate(p.start)
    : t(`lib.month.${new Date(p.start).getMonth()}` as StringKey);
}

/**
 * The year to print under a bar where a scrolled chart enters a new year (or
 * at its first bar), so a long strip of weeks can be placed; else undefined.
 */
export function periodYearMark(periods: { start: number }[], i: number): number | undefined {
  const year = new Date(periods[i]?.start ?? NaN).getFullYear();
  if (!Number.isFinite(year)) return undefined;
  if (i === 0) return year;
  return new Date(periods[i - 1].start).getFullYear() !== year ? year : undefined;
}

/** "Week of 7 Dec" / "December 2026": the selected bar's name. Weeks of other years add the year. */
export function periodTitle(p: { start: number }, unit: 'week' | 'month', now: number): string {
  const d = new Date(p.start);
  if (unit === 'month')
    return `${t(`lib.monthFull.${d.getMonth()}` as StringKey)} ${d.getFullYear()}`;
  const day = dayMonth(p.start);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return t('odometer.stats.weekOf', { day: sameYear ? day : `${day} ${d.getFullYear()}` });
}

// ── PROJECTION ───────────────────────────────────────────────────────────

export type Projection = {
  perDay: number;
  perYear: number;
  /** How many days the pace was measured over. */
  basisDays: number;
  /** The newest reading carried forward at that pace to `now`. */
  estimatedNowKm: number;
  /** What the odometer will say when the current year ends (31 Dec → 1 Jan). */
  endOfYearKm: number;
  nextMilestoneKm: number;
  /** Undefined when the car has not moved over the window (pace 0). */
  milestoneAt?: number;
};

export function projection(odo: Odometer, now: number): Projection | undefined {
  const points = odometerPoints(odo);
  if (points.length < 2) return undefined;
  const first = points[0];
  const last = points[points.length - 1];
  if (elapsedDays(first.at, last.at) < MIN_PROJECTION_DAYS) return undefined;
  const windowStart = Math.max(first.at, addDays(last.at, -PACE_WINDOW_DAYS));
  // `+ 1` so a jump recorded at the very last moment is inside the window.
  const { km } = distanceBetween(points, windowStart, last.at + 1);
  const basisDays = elapsedDays(windowStart, last.at);
  const perDay = km / basisDays;
  const nextMilestoneKm = (Math.floor(last.km / MILESTONE_KM) + 1) * MILESTONE_KM;
  const yearEnd = new Date(new Date(now).getFullYear() + 1, 0, 1).getTime();
  // A pace of a few metres a day puts the milestone past the end of time
  // (an Invalid Date on screen); such a date means nothing, so none is shown.
  const milestoneAt =
    perDay > 0 ? addDays(last.at, (nextMilestoneKm - last.km) / perDay) : Number.NaN;
  const at = (time: number) => last.km + perDay * Math.max(0, elapsedDays(last.at, time));
  return {
    perDay,
    perYear: perDay * 365.25,
    basisDays,
    estimatedNowKm: at(now),
    endOfYearKm: at(yearEnd),
    nextMilestoneKm,
    ...(Number.isFinite(milestoneAt) ? { milestoneAt } : {}),
  };
}

// ── REMINDER ─────────────────────────────────────────────────────────────

/**
 * Whether History should ask for a new reading: set up, a week since the last
 * reading (or the purchase, if none yet), and not dismissed for today. Not set
 * up means the user never asked for this, so it never nags.
 */
export function shouldRemindOdometer(
  odo: Odometer,
  snoozedUntil: number | undefined,
  now: number,
): boolean {
  if (!odo.setup) return false;
  if (snoozedUntil !== undefined && now < snoozedUntil) return false;
  const latest = Math.max(odo.setup.purchasedAt, ...odo.readings.map((r) => r.at));
  return elapsedDays(latest, now) >= REMIND_AFTER_DAYS;
}

// ── ODOMETER VS DASHBOARD RANGE ──────────────────────────────────────────

export type WeekCompare = {
  start: number;
  end: number;
  /** km on the odometer over the covered part of the week. */
  odoKm: number;
  /** Dashboard range used (lib/entries) over the SAME covered part. */
  rangeUsedKm: number;
  full: boolean;
  /** rangeUsed / odometer: 1.1 = the dashboard lost 10% more range than was driven. */
  ratio?: number;
  /** rangeUsed − odometer. */
  diff: number;
};

/**
 * Per week, km the odometer moved vs range the dashboard says was used. Both
 * are taken over the same stretch — the part of the week the readings cover —
 * so a week whose readings stop on Wednesday is not compared against a whole
 * week of fuel. Weeks the readings do not reach are left out. Oldest first.
 */
export function weeklyComparison(
  odo: Odometer,
  entries: Entry[],
  now: number,
  count: number,
): WeekCompare[] {
  const points = odometerPoints(odo);
  if (points.length < 2) return [];
  const firstAt = points[0].at;
  const lastAt = points[points.length - 1].at;
  // Once, over the full list: a week's first drop is measured from an earlier reading.
  const used = rangeUsedById(entries);
  const out: WeekCompare[] = [];
  for (const w of periodKm(odo, 'week', now, count)) {
    if (w.km === undefined) continue;
    const lo = Math.max(w.start, firstAt);
    const hi = Math.min(w.end, lastAt);
    // The last reading's own moment belongs to the window it closes.
    const inside = (at: number) => at >= lo && (at < hi || (hi === lastAt && at === hi));
    let rangeUsedKm = 0;
    for (const e of entries) if (inside(e.at)) rangeUsedKm += used.get(e.id) ?? 0;
    out.push({
      start: w.start,
      end: w.end,
      odoKm: w.km,
      rangeUsedKm,
      full: w.full,
      ...(w.km > 0 ? { ratio: rangeUsedKm / w.km } : {}),
      diff: rangeUsedKm - w.km,
    });
  }
  return out;
}

/** The comparison rows added up, for the line under them. */
export function comparisonTotals(rows: WeekCompare[]): {
  odoKm: number;
  rangeUsedKm: number;
  ratio?: number;
} {
  const odoKm = rows.reduce((s, r) => s + r.odoKm, 0);
  const rangeUsedKm = rows.reduce((s, r) => s + r.rangeUsedKm, 0);
  return { odoKm, rangeUsedKm, ...(odoKm > 0 ? { ratio: rangeUsedKm / odoKm } : {}) };
}
