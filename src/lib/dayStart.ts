/**
 * When a "day" begins. Driving home at 01:30 still belongs to the evening it
 * started in, so the app's day runs from the day-start time (default 03:30)
 * to the same time the next morning, not midnight to midnight. Every
 * day/week/month boundary in the app (History's Today/Yesterday, Summary
 * periods, By day, month charts, odometer weeks) goes through here, so they
 * all agree. Times on entries are still shown as the real clock.
 *
 * A logical day is NAMED after the calendar date it starts on: Thursday's day
 * runs Thu 03:30 → Fri 03:30, and Fri 02:00 is still "Thursday".
 *
 * Like the language, the current setting is module state set by the App on
 * render (`setDayStart`), so the many pure functions that need it keep their
 * signatures. Boundaries are built with Date setters, so a DST change never
 * shifts them by an hour.
 */

/** Minutes after midnight. 03:30. */
export const DEFAULT_DAY_START_MIN = 3 * 60 + 30;

/** The choices Settings offers: midnight to 06:00 in half hours. */
export const DAY_START_CHOICES: number[] = Array.from({ length: 13 }, (_, i) => i * 30);

let current = DEFAULT_DAY_START_MIN;

/** A stored value this build does not offer reads back as the default. */
export function toDayStart(v: unknown): number {
  return typeof v === 'number' && DAY_START_CHOICES.includes(v) ? v : DEFAULT_DAY_START_MIN;
}

export function setDayStart(min: number): void {
  current = toDayStart(min);
}

export function getDayStart(): number {
  return current;
}

/** "03:30" */
export function formatDayStart(min: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

function atStart(y: number, m: number, d: number, startMin: number): number {
  return new Date(y, m, d, Math.floor(startMin / 60), startMin % 60, 0, 0).getTime();
}

/** Local midnight of the calendar date the logical day containing `at` is named after. */
export function logicalDate(at: number, startMin = current): Date {
  const d = new Date(at);
  const startToday = atStart(d.getFullYear(), d.getMonth(), d.getDate(), startMin);
  if (at < startToday) d.setDate(d.getDate() - 1);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Start of the logical day containing `at`, moved `days` days. */
export function dayStart(at: number, days = 0, startMin = current): number {
  const d = logicalDate(at, startMin);
  return atStart(d.getFullYear(), d.getMonth(), d.getDate() + days, startMin);
}

/** [start, end) of the logical day containing `at`, moved `days` days. */
export function dayRange(at: number, days = 0, startMin = current): [number, number] {
  return [dayStart(at, days, startMin), dayStart(at, days + 1, startMin)];
}

/** Start of the logical week (Monday, as in Armenia) containing `at`, moved `weeks` weeks. */
export function weekStart(at: number, weeks = 0, startMin = current): number {
  const d = logicalDate(at, startMin);
  const back = (d.getDay() + 6) % 7;
  return atStart(d.getFullYear(), d.getMonth(), d.getDate() - back + weeks * 7, startMin);
}

/** Start of the logical month (the 1st at day start) containing `at`, moved `months` months. */
export function monthStart(at: number, months = 0, startMin = current): number {
  const d = logicalDate(at, startMin);
  return atStart(d.getFullYear(), d.getMonth() + months, 1, startMin);
}

/**
 * Start of the logical day NAMED after `date`'s calendar date (the inverse of
 * `logicalDate`), for a date a calendar picker returned: the 27th means
 * 27th 03:30, not the day containing 27th 00:00 (which is the 26th).
 */
export function dayNamed(date: Date, startMin = current): number {
  return atStart(date.getFullYear(), date.getMonth(), date.getDate(), startMin);
}
