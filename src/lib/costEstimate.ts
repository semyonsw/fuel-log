/**
 * The refuel-based cost estimate: what a km of dashboard range costs in AMD,
 * learned from the log itself, with no litres or consumption involved.
 *
 * ── ONE POINT PER REFUEL ─────────────────────────────────────────────────
 *
 * The user looks at the range before a fill-up, pays some AMD, and looks at
 * the range after. Paid ÷ range gained is what that fill-up says a km costs.
 * "Range before" is the last range logged before the refuel (any kind of
 * entry), the same pairing `kmPerLiterPoints` (lib/fuel) uses, so there is no
 * extra field to type. Same-instant entries are ordered by id there and here,
 * so the two never disagree about which reading came first.
 *
 * A priced refuel gives no point when it recorded no range after, has no
 * range anywhere before it, or the range did not rise (a typo, or a few
 * hundred AMD the dashboard did not register). Those are counted as skipped,
 * by reason, so the screen can say how many were left out instead of hiding
 * them. A refuel saved with no price says nothing about cost and is not
 * counted at all.
 *
 * ── RATIO OF SUMS, NO OUTLIER FILTERING ──────────────────────────────────
 *
 * The estimate is total AMD ÷ total km gained over ALL points (the user chose
 * all refuels over a recent window). Not the average of the per-refuel
 * figures: the dashboard rounds range to whole km and re-estimates it after a
 * fill, so a 2 000 AMD top-up that "added 3 km" can read as 667 AMD/km, while
 * a full tank's figure is barely touched by the same error. Summing first
 * weights every refuel by how much it bought, so small noisy fills count for
 * little on their own. That is also why nothing is filtered: with the ratio
 * of sums an odd small fill cannot drag the figure far, and dropping points
 * by a rule the user cannot see would make the number harder to trust. The
 * per-refuel figures are still shown (trend line, low / high) so an odd one
 * is visible and can be fixed in the log.
 */

import { t } from '../i18n';
import type { Entry } from '../types';
import { formatAmd } from './numbers';

export type CostPoint = {
  id: string;
  at: number;
  priceAmd: number;
  rangeBeforeKm: number;
  rangeAfterKm: number;
  gainedKm: number;
  /** This refuel alone: priceAmd ÷ gainedKm. */
  amdPerKm: number;
};

export type SkippedRefuels = {
  /** Priced refuels saved without "range after". */
  noRangeAfter: number;
  /** Priced refuels with no range logged anywhere before them. */
  noRangeBefore: number;
  /** The range did not rise across the refuel. */
  noGain: number;
  total: number;
};

export type CostStats = {
  /** Oldest first. */
  points: CostPoint[];
  /** Total AMD ÷ total km gained. */
  amdPerKm: number;
  kmPer1000Amd: number;
  /** Number of refuels the estimate is based on. */
  refuels: number;
  totalAmd: number;
  totalKm: number;
  latest: CostPoint;
  /** When the estimate last changed: the newest refuel it uses. */
  updatedAt: number;
  /** The refuel with the lowest / highest AMD per km (earliest wins a tie). */
  cheapest: CostPoint;
  dearest: CostPoint;
};

export type CostEstimate =
  ({ ok: true; skipped: SkippedRefuels } & CostStats) | { ok: false; skipped: SkippedRefuels };

const finitePos = (n: number | undefined): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n > 0;

function sortedAsc(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Every usable refuel as a point, oldest first, and how many priced refuels were not usable. */
export function costPoints(entries: Entry[]): { points: CostPoint[]; skipped: SkippedRefuels } {
  const skipped: SkippedRefuels = { noRangeAfter: 0, noRangeBefore: 0, noGain: 0, total: 0 };
  const points: CostPoint[] = [];
  let lastRange: number | undefined;
  for (const e of sortedAsc(entries)) {
    const before = lastRange;
    if (e.rangeKm !== undefined && Number.isFinite(e.rangeKm)) lastRange = e.rangeKm;
    if (e.kind !== 'refuel' || !finitePos(e.priceAmd)) continue;
    if (e.rangeKm === undefined || !Number.isFinite(e.rangeKm)) {
      skipped.noRangeAfter++;
    } else if (before === undefined) {
      skipped.noRangeBefore++;
    } else if (!(e.rangeKm - before > 0)) {
      skipped.noGain++;
    } else {
      const gainedKm = e.rangeKm - before;
      points.push({
        id: e.id,
        at: e.at,
        priceAmd: e.priceAmd,
        rangeBeforeKm: before,
        rangeAfterKm: e.rangeKm,
        gainedKm,
        amdPerKm: e.priceAmd / gainedKm,
      });
      continue;
    }
    skipped.total++;
  }
  return { points, skipped };
}

/** The estimate over all usable refuels; `ok: false` when there is none yet. */
export function costEstimate(entries: Entry[]): CostEstimate {
  const { points, skipped } = costPoints(entries);
  if (points.length === 0) return { ok: false, skipped };
  const totalAmd = points.reduce((s, p) => s + p.priceAmd, 0);
  const totalKm = points.reduce((s, p) => s + p.gainedKm, 0);
  let cheapest = points[0];
  let dearest = points[0];
  for (const p of points) {
    if (p.amdPerKm < cheapest.amdPerKm) cheapest = p;
    if (p.amdPerKm > dearest.amdPerKm) dearest = p;
  }
  const latest = points[points.length - 1];
  return {
    ok: true,
    skipped,
    points,
    amdPerKm: totalAmd / totalKm,
    kmPer1000Amd: (1000 * totalKm) / totalAmd,
    refuels: points.length,
    totalAmd,
    totalKm,
    latest,
    updatedAt: latest.at,
    cheapest,
    dearest,
  };
}

/** How far `amd` takes the car at `amdPerKm`. Whole km; undefined for a missing or non-positive input. */
export function amdToKm(amdPerKm: number | undefined, amd: number | undefined): number | undefined {
  if (!finitePos(amdPerKm) || !finitePos(amd)) return undefined;
  return Math.round(amd / amdPerKm);
}

/** What `km` costs at `amdPerKm`. Whole AMD; undefined for a missing or non-positive input. */
export function kmToAmd(amdPerKm: number | undefined, km: number | undefined): number | undefined {
  if (!finitePos(amdPerKm) || !finitePos(km)) return undefined;
  return Math.round(km * amdPerKm);
}

/** "46.3", "120", "0.8": one decimal, trailing zero dropped, for AMD per km and km per 1 000 AMD. */
export function formatRate(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const fixed = (Math.round(n * 10) / 10).toFixed(1);
  return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
}

/** The AMD per km to price driven km with; undefined while no refuel gives one. */
export function rateOf(est: CostEstimate): number | undefined {
  return est.ok && finitePos(est.amdPerKm) ? est.amdPerKm : undefined;
}

/**
 * "≈ 1 500 AMD": what `km` of driving costs at the refuel-based rate, for the
 * odometer averages and bars. Undefined without a rate or a km figure, so the
 * screen shows nothing rather than a made-up 0. Zero km is a real figure
 * (a week parked) and costs "≈ 0 AMD".
 */
export function approxCost(
  amdPerKm: number | undefined,
  km: number | undefined,
): string | undefined {
  if (!finitePos(amdPerKm) || typeof km !== 'number' || !Number.isFinite(km) || km < 0) {
    return undefined;
  }
  return t('estimate.approx', { amd: formatAmd(km * amdPerKm) });
}
