/**
 * The message the Summary's cost estimate sends to the AI chat ("Ask AI").
 *
 * The phone has already done the arithmetic (lib/costEstimate); the model is
 * asked to explain it, not to redo it, so the message carries the exact
 * figures and says so. It is sent as the user's first message of a new chat,
 * so it is written to read sensibly in the thread too. The chat's own context (the whole log, the app's
 * totals) still goes with it, as with any message.
 *
 * English and not through `t()`: like the chat's other model-facing prompts,
 * it is an instruction to the model, not interface copy.
 *
 * Dates are written as calendar dates, not through the app's day labels, so
 * a late-night refuel is dated by the clock (the model reads plain dates).
 */

import type { CostEstimate } from './costEstimate';
import { formatRate } from './costEstimate';

/** A long history is summarised beyond this many rows; the totals still cover every refuel. */
export const PROMPT_MAX_ROWS = 40;

/** The new chat's title in the history list (the message's own first line is longer). */
export const COST_CHAT_TITLE = 'Fuel cost estimate';

const HEADING = 'Explain my fuel cost estimate (AMD per km).';

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-10-15 13:31", local time. */
export function promptDate(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const num = (n: number) => (Number.isInteger(n) ? String(n) : formatRate(n));

/** The prompt for a usable estimate; undefined when there is nothing to explain yet. */
export function costEstimatePrompt(est: CostEstimate): string | undefined {
  if (!est.ok) return undefined;
  const rows = est.points.slice(-PROMPT_MAX_ROWS);
  const older = est.points.length - rows.length;
  const lines = [
    HEADING,
    '',
    'My app estimates what a km of dashboard fuel range costs from my own refuels: for each refuel, ' +
      'the AMD I paid divided by how much the range rose (range just after the refuel minus the last ' +
      'range I logged before it). The overall figure is total AMD divided by total km gained over all ' +
      'usable refuels, so bigger fills weigh more. These figures are already calculated; please use them as given.',
    '',
    `Overall: ≈ ${formatRate(est.amdPerKm)} AMD per km, ≈ ${formatRate(est.kmPer1000Amd)} km per 1000 AMD.`,
    `Based on ${est.refuels} refuel${est.refuels === 1 ? '' : 's'}: ${num(est.totalAmd)} AMD for ${num(est.totalKm)} km of range gained. Last updated ${promptDate(est.updatedAt)}.`,
    `Cheapest refuel: ${formatRate(est.cheapest.amdPerKm)} AMD/km (${promptDate(est.cheapest.at)}). ` +
      `Dearest: ${formatRate(est.dearest.amdPerKm)} AMD/km (${promptDate(est.dearest.at)}).`,
  ];
  if (est.skipped.total > 0) {
    const parts = [
      est.skipped.noRangeAfter ? `${est.skipped.noRangeAfter} without range after` : '',
      est.skipped.noRangeBefore ? `${est.skipped.noRangeBefore} with no range logged before` : '',
      est.skipped.noGain ? `${est.skipped.noGain} where the range did not rise` : '',
    ].filter(Boolean);
    lines.push(`Left out: ${est.skipped.total} priced refuel(s) (${parts.join(', ')}).`);
  }
  lines.push('', 'Refuels (date | AMD paid | range before → after | gained | AMD per km):');
  if (older > 0) lines.push(`(${older} older refuel(s) not listed; they are in the totals above.)`);
  for (const p of rows) {
    lines.push(
      `${promptDate(p.at)} | ${num(p.priceAmd)} AMD | ${num(p.rangeBeforeKm)} → ${num(p.rangeAfterKm)} km | ` +
        `+${num(p.gainedKm)} km | ${formatRate(p.amdPerKm)}`,
    );
  }
  lines.push(
    '',
    'Please: 1) explain the estimate in plain words; 2) say how reliable it is (number of refuels, ' +
      'spread between refuels, any odd ones and their likely cause, e.g. small top-ups and the ' +
      'dashboard rounding range); 3) describe the trend over time; 4) give a few examples, such as ' +
      'what 50 km, 100 km and 300 km cost and how far 5000, 10000 and 20000 AMD go. ' +
      'This is a question only: do not propose any changes to my log.',
  );
  return lines.join('\n');
}
