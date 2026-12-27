/**
 * The add/edit form, as data.
 *
 * Every field is the raw string a `TextInput` hands back, because the form has to
 * be able to hold "33," half-typed, or a distance the user cleared on purpose,
 * without the model rounding it away mid-keystroke. Turning that into an `Entry`
 * happens once, on save, in `validateDraft` — the single place that knows which
 * fields each kind needs.
 *
 * One draft serves all three kinds so that switching the kind toggle does not
 * throw away what was typed; validation then takes ONLY the fields that belong to
 * the chosen kind, so a trip that was briefly a refuel never saves with liters.
 *
 * Errors are keyed by field and worded as the question the field asks, because
 * they are shown under the input itself, not in a banner.
 *
 * ── REFUEL: TOTAL ÷ PRICE PER LITRE ──────────────────────────────────────
 *
 * The receipt the user holds says what they paid and what a litre cost; the
 * litres are arithmetic. So the form asks for the total and the price per
 * litre and works the litres out — the stored `RefuelEntry` still holds
 * `liters` and `priceAmd`, nothing downstream changes.
 *
 * `liters` stays on the draft as litres a source already KNOWS: a stored
 * entry being edited, or an AI card. While it is set it wins, so opening an
 * entry and saving it untouched writes back exactly the litres it had (the
 * price per litre on screen is rounded and would drift them). Typing in the
 * total or the price per litre clears it (`setRefuelMoney`), and from then on
 * the litres follow what is on screen.
 */

import { t } from '../i18n';
import type { Entry, EntryKind, TrackPoint } from '../types';
import { latestPricePerLiter } from './fuel';
import { parseNumber } from './numbers';
import { normalizePlace } from './places';

export type Draft = {
  kind: EntryKind;
  at: number;
  from: string;
  stops: string[];
  to: string;
  distance: string;
  range: string;
  /** Litres a source already knows (an edited entry, an AI card); never typed. See top. */
  liters: string;
  /** The TOTAL paid, AMD. */
  price: string;
  /** AMD per litre; with `price` it gives the litres. */
  perLiter: string;
  /** A recorded GPS route rides along untouched; only trips keep it. */
  track?: TrackPoint[];
  /**
   * The street address the app filled into `from` / `to` itself. The saved
   * trip is marked auto-filled at that end only while the field still holds
   * exactly this (see TripEntry.fromAuto): any edit makes it the user's name.
   */
  fromAuto?: string;
  toAuto?: string;
  note: string;
};

export type DraftErrors = Partial<
  Record<'from' | 'to' | 'distance' | 'range' | 'liters' | 'price' | 'perLiter', string>
>;

export function emptyDraft(kind: EntryKind, now: number): Draft {
  return {
    kind,
    at: now,
    from: '',
    stops: [],
    to: '',
    distance: '',
    range: '',
    liters: '',
    price: '',
    perLiter: '',
    note: '',
  };
}

/**
 * A price per litre as the form shows it: two decimals at most, trailing
 * zeros dropped ("530", "528.73"). Pumps price in whole dram, so a "530.0000001"
 * from float division must read as the "530" the user typed.
 */
export function perLiterText(amdPerLiter: number): string {
  const fixed = (Math.round(amdPerLiter * 100) / 100).toFixed(2);
  return fixed.replace(/\.?0+$/, '');
}

/**
 * A new refuel opens with the price per litre of the last priced refuel (by
 * time, not list order): it changes a few times a year, so most refuels are
 * "type the total, done". A refuel with no price says nothing about the price
 * and is skipped (that is `latestPricePerLiter`'s rule too). Only fills an
 * empty field on a draft with no known litres, so it never overrides an edit.
 */
export function withRefuelDefaults(d: Draft, entries: Entry[]): Draft {
  if (d.kind !== 'refuel' || d.perLiter.trim() !== '' || d.liters.trim() !== '') return d;
  const last = latestPricePerLiter(entries);
  return last === undefined ? d : { ...d, perLiter: perLiterText(prefillPrice(last)) };
}

/**
 * Refuels saved before the form asked for the price per litre hold litres as
 * typed off the receipt (two decimals), so their total ÷ litres is a price
 * blurred by that rounding: 15 000 ÷ 28.30 = 530.04, not the 530 on the pump.
 * Pre-filled as is, the first refuel after the update would show "530.04" and
 * carry the blur forward. A price that is NOT a clean two-decimal figure yet
 * lies within 0.05 % of a whole dram (two-decimal litres of 10 L or more blur
 * it by less) is read as that whole dram. A refuel saved by this form reads back
 * as typed to well within that, so a typed 529.5 is left alone.
 */
function prefillPrice(amdPerLiter: number): number {
  const cents = Math.round(amdPerLiter * 100) / 100;
  if (Math.abs(amdPerLiter - cents) <= amdPerLiter * 1e-6) return amdPerLiter;
  const whole = Math.round(amdPerLiter);
  return whole > 0 && Math.abs(amdPerLiter - whole) <= amdPerLiter * 5e-4 ? whole : amdPerLiter;
}

/**
 * The total or the price per litre typed in the form. Either makes the
 * litres follow the screen again (clears the known `liters`) — except the
 * total on a refuel with no price per litre to divide by: that is an old
 * refuel saved without a price, and adding its total keeps its litres.
 */
export function setRefuelMoney(d: Draft, key: 'price' | 'perLiter', value: string): Draft {
  const keepLiters = key === 'price' && d.perLiter.trim() === '';
  return { ...d, [key]: value, liters: keepLiters ? d.liters : '' };
}

/**
 * The kinds a form may switch between. Refuels have their own button (the fuel
 * pump) and their own form, apart from the "+" that logs driving: a trip and a
 * range reading both say what the car did, a refuel says what was bought. So a
 * form opened for one group never offers the other, and editing an entry keeps
 * it in its group.
 */
export function formKinds(kind: EntryKind): EntryKind[] {
  return kind === 'trip' || kind === 'reading' ? ['trip', 'reading'] : [kind];
}

/**
 * Whether the form leads with one big, focused "Range left" field. Only the
 * trip form that opens right after Stop does: the user is parked with the
 * dashboard in front of them, the route is already filled in by GPS, and the
 * one number left to type is what the car says. A manual or edited trip keeps
 * places first; a reading already is just that big field.
 */
export function leadsWithRange(kind: EntryKind, fromGpsStop: boolean): boolean {
  return fromGpsStop && kind === 'trip';
}

/**
 * A new trip from a finished recording. The GPS distance is only a pre-fill:
 * it lands in the same string field the user types into, so whatever they
 * type over it is what validation reads and what gets saved.
 */
export function draftFromTrack(
  track: TrackPoint[],
  distanceKm: number,
  now: number,
  names: { from?: string; to?: string; fromAuto?: true; toAuto?: true } = {},
): Draft {
  return {
    ...emptyDraft('trip', now),
    track,
    distance: track.length > 1 ? String(Math.round(distanceKm * 10) / 10) : '',
    from: names.from ?? '',
    to: names.to ?? '',
    ...(names.fromAuto && names.from ? { fromAuto: names.from } : {}),
    ...(names.toAuto && names.to ? { toAuto: names.to } : {}),
  };
}

function str(n: number | undefined): string {
  return n === undefined ? '' : String(n);
}

/** An entry back into form strings, for editing. */
export function draftFromEntry(e: Entry): Draft {
  const draft = emptyDraft(e.kind, e.at);
  draft.range = str(e.rangeKm);
  draft.note = e.note ?? '';
  if (e.kind === 'trip') {
    draft.from = e.from;
    draft.stops = [...e.stops];
    draft.to = e.to;
    draft.distance = str(e.distanceKm);
    if (e.track) draft.track = e.track;
    if (e.fromAuto) draft.fromAuto = e.from;
    if (e.toAuto) draft.toAuto = e.to;
  } else if (e.kind === 'refuel') {
    draft.liters = str(e.liters);
    // An old refuel saved with no price shows both money fields empty: there
    // is no price per litre to show, and "0" would read as a free tank. It
    // then needs a total to save (its litres are kept: see setRefuelMoney).
    if (e.priceAmd > 0 && e.liters > 0) {
      draft.price = str(e.priceAmd);
      draft.perLiter = perLiterText(e.priceAmd / e.liters);
    }
  }
  return draft;
}

const notANumber = () => t('form.err.notNumber');

type Parsed = { value?: number; error?: string };

/** Empty is fine (`required` decides); typed-but-unreadable never is. */
function optional(raw: string): Parsed {
  if (raw.trim() === '') return {};
  const value = parseNumber(raw);
  return value === undefined ? { error: notANumber() } : { value };
}

/** Required and strictly positive — zero liters or a free tank is a slip, not data. */
function positive(raw: string, missing: string): Parsed {
  const parsed = optional(raw);
  if (parsed.error) return parsed;
  return parsed.value === undefined || parsed.value <= 0 ? { error: missing } : parsed;
}

/**
 * Computed litres are kept to six decimals, not the receipt's two: the price
 * per litre is read back as priceAmd ÷ liters (edit, next refuel's pre-fill,
 * summaries), and two-decimal litres would turn a typed 530 into 530.04.
 * Six keep it exact at two decimals for any real refuel; every screen shows
 * litres rounded anyway.
 */
const LITERS_DECIMALS = 1e6;

type RefuelMoney = { liters?: number; priceAmd?: number; errors: DraftErrors };

/**
 * The refuel's litres and whole-AMD total, or what is wrong — known litres
 * when the draft has them (see top), else total ÷ price per litre.
 */
function refuelMoney(d: Draft): RefuelMoney {
  const errors: DraftErrors = {};
  const price = positive(d.price, t('form.err.price'));
  // Money is whole AMD throughout the model; a total that rounds to 0 is no price.
  const priceAmd = price.value === undefined ? undefined : Math.round(price.value);
  if (price.error) errors.price = price.error;
  else if (priceAmd !== undefined && priceAmd < 1) errors.price = t('form.err.price');

  if (d.liters.trim() !== '') {
    const liters = positive(d.liters, t('form.err.liters'));
    if (liters.error) errors.liters = liters.error;
    return { liters: liters.value, priceAmd, errors };
  }

  const perLiter = positive(d.perLiter, t('form.err.perLiter'));
  if (perLiter.error) errors.perLiter = perLiter.error;
  if (priceAmd === undefined || perLiter.value === undefined || errors.price) {
    return { priceAmd, errors };
  }
  const liters = Math.round((priceAmd / perLiter.value) * LITERS_DECIMALS) / LITERS_DECIMALS;
  // A price per litre so big the litres vanish (or overflow) is a slip, not data.
  if (!Number.isFinite(liters) || liters <= 0) {
    errors.perLiter = t('form.err.perLiter');
    return { priceAmd, errors };
  }
  return { liters, priceAmd, errors };
}

/** The litres the refuel would save with, for the form's live "= 24.6 L"; undefined until valid. */
export function refuelLiters(d: Draft): number | undefined {
  const m = refuelMoney(d);
  return Object.keys(m.errors).length === 0 ? m.liters : undefined;
}

export function validateDraft(
  d: Draft,
  id: string,
): { ok: true; entry: Entry } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const note = d.note.trim();
  const base = { id, at: d.at, ...(note ? { note } : {}) };
  const range = optional(d.range);

  if (d.kind === 'trip') {
    const from = normalizePlace(d.from);
    const to = normalizePlace(d.to);
    const distance = optional(d.distance);
    if (!from) errors.from = t('form.err.from');
    if (!to) errors.to = t('form.err.to');
    if (distance.error) errors.distance = distance.error;
    if (range.error) errors.range = range.error;
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return {
      ok: true,
      entry: {
        ...base,
        kind: 'trip',
        from,
        stops: d.stops.map(normalizePlace).filter((s) => s !== ''),
        to,
        ...(distance.value !== undefined ? { distanceKm: distance.value } : {}),
        ...(range.value !== undefined ? { rangeKm: range.value } : {}),
        ...(d.track && d.track.length > 0 ? { track: d.track } : {}),
        ...(d.fromAuto !== undefined && normalizePlace(d.fromAuto) === from
          ? { fromAuto: true as const }
          : {}),
        ...(d.toAuto !== undefined && normalizePlace(d.toAuto) === to
          ? { toAuto: true as const }
          : {}),
      },
    };
  }

  if (d.kind === 'reading') {
    if (range.error) errors.range = range.error;
    else if (range.value === undefined) errors.range = t('form.err.range');
    if (range.value === undefined) return { ok: false, errors };
    return { ok: true, entry: { ...base, kind: 'reading', rangeKm: range.value } };
  }

  const money = refuelMoney(d);
  Object.assign(errors, money.errors);
  if (range.error) errors.range = range.error;
  if (
    Object.keys(errors).length > 0 ||
    money.liters === undefined ||
    money.priceAmd === undefined
  ) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    entry: {
      ...base,
      kind: 'refuel',
      liters: money.liters,
      priceAmd: money.priceAmd,
      ...(range.value !== undefined ? { rangeKm: range.value } : {}),
    },
  };
}

/** The same words as the form's labels, so the hint names what the user sees. */
const FIELD_KEYS = {
  from: 'form.from',
  to: 'form.to',
  distance: 'form.distance',
  range: 'form.rangeLeft',
  liters: 'form.liters',
  price: 'form.totalPaid',
  perLiter: 'form.perLiter',
} as const satisfies Record<keyof DraftErrors, string>;

/**
 * The one line above Save that says why it is dim: what is missing, then what
 * does not read as a number. Empty when the draft is valid.
 */
export function saveHint(errors: DraftErrors): string {
  const keys = Object.keys(errors) as (keyof DraftErrors)[];
  const fieldName = (k: keyof DraftErrors) => t(FIELD_KEYS[k]);
  const nan = notANumber();
  const bad = keys.filter((k) => errors[k] === nan).map(fieldName);
  const need = keys.filter((k) => errors[k] !== nan).map(fieldName);
  return [
    need.length ? t('form.save.need', { fields: need.join(', ') }) : '',
    bad.length ? t('form.save.check', { fields: bad.join(', ') }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
