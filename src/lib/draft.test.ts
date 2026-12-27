import { describe, expect, it } from 'vitest';

import {
  draftFromEntry,
  emptyDraft,
  formKinds,
  leadsWithRange,
  perLiterText,
  refuelLiters,
  saveHint,
  setRefuelMoney,
  validateDraft,
  withRefuelDefaults,
  type Draft,
} from './draft';
import { at, reading, refuel, trip } from './entries.fixtures';

/**
 * The form's strings in, an `Entry` out — with only the fields that belong to the
 * kind, and an error under each field that needs one.
 */

const now = at(15, 13, 31);
const draft = (kind: Draft['kind'], fields: Partial<Draft> = {}): Draft => ({
  ...emptyDraft(kind, now),
  ...fields,
});

describe('emptyDraft', () => {
  it('is blank, at the given time', () => {
    expect(emptyDraft('trip', now)).toEqual({
      kind: 'trip',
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
    });
  });
});

describe('draftFromEntry', () => {
  it('turns a trip back into strings', () => {
    const d = draftFromEntry(
      trip('t', now, '4micro', 'charents school', {
        stops: ['Erebuni'],
        distanceKm: 22.5,
        rangeKm: 107,
        note: 'traffic',
      }),
    );
    expect(d).toMatchObject({
      kind: 'trip',
      at: now,
      from: '4micro',
      stops: ['Erebuni'],
      to: 'charents school',
      distance: '22.5',
      range: '107',
      note: 'traffic',
      liters: '',
      price: '',
      perLiter: '',
    });
  });

  it('leaves missing values empty', () => {
    expect(draftFromEntry(trip('t', now, 'a', 'b'))).toMatchObject({ distance: '', range: '' });
    expect(draftFromEntry(refuel('f', now, 30, 15000))).toMatchObject({
      liters: '30',
      price: '15000',
      perLiter: '500',
      range: '',
      note: '',
    });
    expect(draftFromEntry(reading('r', now, 106))).toMatchObject({ range: '106', from: '' });
  });

  it('round-trips through validateDraft', () => {
    const entries = [
      trip('t', now, '4micro', 'school', { stops: ['x'], distanceKm: 22.5, rangeKm: 107 }),
      reading('r', now, 106),
      refuel('f', now, 32.5, 16250, 420),
    ];
    for (const e of entries) {
      expect(validateDraft(draftFromEntry(e), e.id)).toEqual({ ok: true, entry: e });
    }
  });

  it('does not share the stops array with the entry', () => {
    const e = trip('t', now, 'a', 'b', { stops: ['x'] });
    draftFromEntry(e).stops.push('y');
    expect(e.stops).toEqual(['x']);
  });
});

describe('validateDraft — trip', () => {
  it('builds a trip from the note "22.5km 4micro - charents school / 107km"', () => {
    const result = validateDraft(
      draft('trip', {
        from: ' 4micro ',
        to: 'charents   school',
        stops: [' Erebuni ', '  ', ''],
        distance: '22,5km',
        range: '107 km',
        note: '  ',
        liters: '30',
        price: '15000',
      }),
      'id1',
    );
    expect(result).toEqual({
      ok: true,
      entry: {
        id: 'id1',
        at: now,
        kind: 'trip',
        from: '4micro',
        stops: ['Erebuni'],
        to: 'charents school',
        distanceKm: 22.5,
        rangeKm: 107,
      },
    });
  });

  it('needs from and to', () => {
    expect(validateDraft(draft('trip', { from: '  ', to: '' }), 'x')).toEqual({
      ok: false,
      errors: { from: 'Where did you start?', to: 'Where did you end?' },
    });
  });

  it('allows distance and range to be empty, but not unreadable', () => {
    const ok = validateDraft(draft('trip', { from: 'a', to: 'b' }), 'x');
    expect(ok.ok && ok.entry).toEqual({
      id: 'x',
      at: now,
      kind: 'trip',
      from: 'a',
      stops: [],
      to: 'b',
    });

    expect(
      validateDraft(draft('trip', { from: 'a', to: 'b', distance: 'far', range: '-3' }), 'x'),
    ).toEqual({
      ok: false,
      errors: { distance: 'Not a number', range: 'Not a number' },
    });
  });

  it('keeps a trimmed note', () => {
    const r = validateDraft(draft('trip', { from: 'a', to: 'b', note: '  rain ' }), 'x');
    expect(r.ok && r.entry.note).toBe('rain');
  });
});

describe('validateDraft — reading', () => {
  it('needs the range', () => {
    expect(validateDraft(draft('reading'), 'x')).toEqual({
      ok: false,
      errors: { range: 'Enter the range left' },
    });
    expect(validateDraft(draft('reading', { range: 'lots' }), 'x')).toEqual({
      ok: false,
      errors: { range: 'Not a number' },
    });
  });

  it('builds a bare reading, "20:16 / 106km benzin", and nothing else', () => {
    expect(
      validateDraft(draft('reading', { range: '106km', from: 'home', distance: '5' }), 'x'),
    ).toEqual({ ok: true, entry: { id: 'x', at: now, kind: 'reading', rangeKm: 106 } });
  });

  it('accepts a zero range — the tank can be empty', () => {
    const r = validateDraft(draft('reading', { range: '0' }), 'x');
    expect(r.ok && r.entry.rangeKm).toBe(0);
  });
});

describe('validateDraft — refuel', () => {
  // What the form sends: total + price per litre, no known litres.
  const typed = (fields: Partial<Draft>) => draft('refuel', fields);
  /** The saved refuel's money, or a failed test. */
  const saved = (d: Draft) => {
    const r = validateDraft(d, 'x');
    if (!r.ok || r.entry.kind !== 'refuel') throw new Error(JSON.stringify(r));
    return r.entry;
  };
  const readBack = (d: Draft) => {
    const e = saved(d);
    return perLiterText(e.priceAmd / e.liters);
  };

  it('needs the total and the price per litre, above zero', () => {
    expect(validateDraft(typed({}), 'x')).toEqual({
      ok: false,
      errors: { price: 'Enter the price', perLiter: 'Enter the price per litre' },
    });
    expect(validateDraft(typed({ price: '0 amd', perLiter: '0' }), 'x')).toEqual({
      ok: false,
      errors: { price: 'Enter the price', perLiter: 'Enter the price per litre' },
    });
    expect(validateDraft(typed({ price: '15000', perLiter: 'x', range: '?' }), 'x')).toEqual({
      ok: false,
      errors: { perLiter: 'Not a number', range: 'Not a number' },
    });
    expect(validateDraft(typed({ price: '-5', perLiter: '530' }), 'x')).toEqual({
      ok: false,
      errors: { price: 'Not a number' },
    });
  });

  it('a total that rounds to 0 AMD is no price (and never liters 0)', () => {
    expect(validateDraft(typed({ price: '0,4', perLiter: '530' }), 'x')).toEqual({
      ok: false,
      errors: { price: 'Enter the price' },
    });
  });

  it('works the litres out: total ÷ price per litre', () => {
    expect(
      validateDraft(
        typed({ price: '16 250 amd', perLiter: '500', from: 'home', distance: '3' }),
        'x',
      ),
    ).toEqual({
      ok: true,
      entry: { id: 'x', at: now, kind: 'refuel', liters: 32.5, priceAmd: 16250 },
    });
    const withRange = validateDraft(typed({ price: '15000', perLiter: '500', range: '420' }), 'x');
    expect(withRange.ok && withRange.entry).toMatchObject({ liters: 30, rangeKm: 420 });
  });

  it('reads a decimal comma in the price per litre, and rounds the total to whole AMD', () => {
    const e = saved(typed({ price: '10 000,6', perLiter: '530,5' }));
    expect(e.priceAmd).toBe(10001);
    expect(e.liters).toBe(Math.round((10001 / 530.5) * 1e6) / 1e6);
  });

  it('keeps six decimals so the price per litre reads back as typed', () => {
    expect(saved(typed({ price: '15000', perLiter: '530' })).liters).toBe(28.301887);
    // Two-decimal litres (28.3) would read back as 530.04.
    expect(readBack(typed({ price: '15000', perLiter: '530' }))).toBe('530');
    for (const [price, ppl] of [
      ['1000', '599.99'],
      ['50000', '480'],
      ['300', '615.5'],
      ['99999', '1.01'],
    ]) {
      expect(readBack(typed({ price, perLiter: ppl }))).toBe(ppl);
    }
  });

  it('reads back the typed price per litre across a sweep of real refuels', () => {
    for (let price = 1000; price <= 60000; price += 997) {
      for (let cents = 30000; cents <= 90000; cents += 1237) {
        const ppl = perLiterText(cents / 100);
        expect(readBack(typed({ price: String(price), perLiter: ppl }))).toBe(ppl);
      }
    }
  });

  it('a price per litre so large the litres vanish is an error, not liters 0', () => {
    expect(validateDraft(typed({ price: '1', perLiter: '100000000' }), 'x')).toEqual({
      ok: false,
      errors: { perLiter: 'Enter the price per litre' },
    });
  });

  it('a number too long to be finite is unreadable', () => {
    expect(validateDraft(typed({ price: '9'.repeat(400), perLiter: '530' }), 'x')).toEqual({
      ok: false,
      errors: { price: 'Not a number' },
    });
  });

  it('known litres (an AI card, an edit) win over the price per litre', () => {
    const r = validateDraft(draft('refuel', { liters: '32,5 L', price: '16 250,4 amd' }), 'x');
    expect(r.ok && r.entry).toEqual({
      id: 'x',
      at: now,
      kind: 'refuel',
      liters: 32.5,
      priceAmd: 16250,
    });
    expect(validateDraft(draft('refuel', { liters: '0', price: '' }), 'x')).toEqual({
      ok: false,
      errors: { liters: 'Enter liters', price: 'Enter the price' },
    });
    expect(validateDraft(draft('refuel', { liters: '15' }), 'x')).toEqual({
      ok: false,
      errors: { price: 'Enter the price' },
    });
  });
});

describe('refuel editing', () => {
  it('shows the price per litre of a stored refuel, rounded to 2 decimals', () => {
    expect(draftFromEntry(refuel('f', now, 28.37, 15000))).toMatchObject({
      price: '15000',
      perLiter: '528.73',
      liters: '28.37',
    });
  });

  it('saving an untouched edit keeps the exact litres (no rounding drift)', () => {
    const e = refuel('f', now, 28.37, 15000, 400);
    const r = validateDraft(draftFromEntry(e), e.id);
    expect(r).toEqual({ ok: true, entry: e });
  });

  it('touching only the note or time keeps the litres too', () => {
    const e = refuel('f', now, 28.37, 15000);
    const r = validateDraft({ ...draftFromEntry(e), note: 'Gazprom', at: now + 60_000 }, e.id);
    expect(r.ok && r.entry).toMatchObject({ liters: 28.37, priceAmd: 15000, note: 'Gazprom' });
  });

  it('a new total makes the litres follow the price per litre on screen', () => {
    const d = setRefuelMoney(draftFromEntry(refuel('f', now, 30, 15000)), 'price', '20000');
    expect(d.liters).toBe('');
    const r = validateDraft(d, 'f');
    expect(r.ok && r.entry).toMatchObject({ priceAmd: 20000, liters: 40 });
  });

  it('a new price per litre makes the litres follow it', () => {
    const d = setRefuelMoney(draftFromEntry(refuel('f', now, 30, 15000)), 'perLiter', '600');
    const r = validateDraft(d, 'f');
    expect(r.ok && r.entry).toMatchObject({ priceAmd: 15000, liters: 25 });
  });

  it('an old refuel saved with no price shows empty money fields and needs a total', () => {
    const e = refuel('f', now, 30, 0);
    const d = draftFromEntry(e);
    expect(d).toMatchObject({ price: '', perLiter: '', liters: '30' });
    expect(validateDraft(d, 'f')).toEqual({ ok: false, errors: { price: 'Enter the price' } });
    // Adding just the total keeps its known litres.
    const priced = setRefuelMoney(d, 'price', '15000');
    expect(priced.liters).toBe('30');
    const r = validateDraft(priced, 'f');
    expect(r.ok && r.entry).toMatchObject({ liters: 30, priceAmd: 15000 });
    // Typing a price per litre instead hands the litres to the arithmetic.
    const viaPpl = setRefuelMoney(d, 'perLiter', '500');
    expect(validateDraft(viaPpl, 'f')).toEqual({ ok: false, errors: { price: 'Enter the price' } });
    const r2 = validateDraft(setRefuelMoney(viaPpl, 'price', '15000'), 'f');
    expect(r2.ok && r2.entry).toMatchObject({ liters: 30, priceAmd: 15000 });
  });
});

describe('refuelLiters', () => {
  it('is the litres the save would use, once both money fields are valid', () => {
    expect(refuelLiters(draft('refuel', { price: '15000', perLiter: '500' }))).toBe(30);
    expect(refuelLiters(draft('refuel', { price: '15000' }))).toBeUndefined();
    expect(refuelLiters(draft('refuel', { price: '15000', perLiter: '0' }))).toBeUndefined();
    expect(refuelLiters(draft('refuel', { price: 'abc', perLiter: '500' }))).toBeUndefined();
    expect(refuelLiters(draftFromEntry(refuel('f', now, 28.37, 15000)))).toBe(28.37);
  });

  it('ignores the range (an unreadable range does not hide the litres)', () => {
    expect(refuelLiters(draft('refuel', { price: '15000', perLiter: '500', range: '?' }))).toBe(30);
  });
});

describe('perLiterText', () => {
  it('two decimals at most, no trailing zeros', () => {
    expect(perLiterText(530)).toBe('530');
    expect(perLiterText(530.0000001)).toBe('530');
    expect(perLiterText(528.7275)).toBe('528.73');
    expect(perLiterText(530.5)).toBe('530.5');
    expect(perLiterText(0.004)).toBe('0');
  });
});

describe('withRefuelDefaults', () => {
  const blank = () => emptyDraft('refuel', now);

  it('leaves the price per litre empty with no refuels', () => {
    expect(withRefuelDefaults(blank(), [reading('r', now, 100)]).perLiter).toBe('');
  });

  it('fills it from the newest priced refuel by time, not list order', () => {
    const log = [refuel('new', at(14, 9, 0), 20, 11000), refuel('old', at(10, 9, 0), 30, 15000)];
    expect(withRefuelDefaults(blank(), log).perLiter).toBe('550');
  });

  it('skips a refuel saved without a price', () => {
    const log = [refuel('priced', at(10, 9, 0), 30, 15000), refuel('free', at(14, 9, 0), 20, 0)];
    expect(withRefuelDefaults(blank(), log).perLiter).toBe('500');
  });

  it('never touches a filled field, known litres, or another kind', () => {
    const log = [refuel('a', at(10, 9, 0), 30, 15000)];
    expect(withRefuelDefaults({ ...blank(), perLiter: '600' }, log).perLiter).toBe('600');
    expect(withRefuelDefaults({ ...blank(), liters: '20' }, log).perLiter).toBe('');
    expect(withRefuelDefaults(emptyDraft('trip', now), log).perLiter).toBe('');
  });

  it('reads an old refuel blurred by two-decimal litres as the whole-dram pump price', () => {
    // 15 000 AMD for 28.30 L (litres typed off the receipt) = 530.035…
    expect(withRefuelDefaults(blank(), [refuel('a', at(10, 9, 0), 28.3, 15000)]).perLiter).toBe(
      '530',
    );
    // 7 000 AMD at 489 AMD/L is 14.3149 L, typed 14.31: 489.17…
    expect(withRefuelDefaults(blank(), [refuel('b', at(10, 9, 0), 14.31, 7000)]).perLiter).toBe(
      '489',
    );
  });

  it('keeps a price this form saved exactly as it was typed, decimals included', () => {
    for (const [total, typed] of [
      ['15000', '529.5'],
      ['15000', '530'],
      ['15000', '528.73'],
      ['15000', '499.9'],
      ['1000', '529.99'],
      ['600', '599.99'],
    ]) {
      const saved = validateDraft({ ...blank(), price: total, perLiter: typed }, 'x');
      if (!saved.ok) throw new Error('expected a valid refuel');
      expect(withRefuelDefaults(blank(), [saved.entry]).perLiter).toBe(typed);
    }
  });

  it('leaves a blurred price far from a whole dram as it is', () => {
    // 15 000 ÷ 27.5 = 545.45: 0.45 off 545 is more than litres' rounding explains.
    expect(withRefuelDefaults(blank(), [refuel('a', at(10, 9, 0), 27.5, 15000)]).perLiter).toBe(
      '545.45',
    );
  });

  it('the pre-filled price saves like a typed one', () => {
    const log = [refuel('a', at(10, 9, 0), 30, 15000)];
    const d = { ...withRefuelDefaults(blank(), log), price: '10000' };
    const r = validateDraft(d, 'x');
    expect(r.ok && r.entry).toMatchObject({ liters: 20, priceAmd: 10000 });
  });
});

describe('saveHint', () => {
  it('lists what is missing, then what is unreadable', () => {
    expect(
      saveHint({
        from: 'Where did you start?',
        to: 'Where did you end?',
        distance: 'Not a number',
      }),
    ).toBe('To save, fill in: From, To · Check: Distance');
    expect(saveHint({ liters: 'Enter liters' })).toBe('To save, fill in: Liters');
    expect(saveHint({ price: 'Enter the price', perLiter: 'Not a number' })).toBe(
      'To save, fill in: Total paid · Check: Price per litre',
    );
    expect(saveHint({ range: 'Not a number' })).toBe('Check: Range left');
    expect(saveHint({})).toBe('');
  });
});

describe('formKinds', () => {
  it('keeps refuel on its own form (the fuel button)', () => {
    expect(formKinds('refuel')).toEqual(['refuel']);
  });

  it('offers only Trip and Range on the "+" form, never Refuel', () => {
    expect(formKinds('trip')).toEqual(['trip', 'reading']);
    expect(formKinds('reading')).toEqual(['trip', 'reading']);
    expect(formKinds(emptyDraft('trip', now).kind)).not.toContain('refuel');
  });

  it('opens the fuel button’s form on refuel, with nothing else to switch to', () => {
    const d = emptyDraft('refuel', now);
    expect(formKinds(d.kind)).toEqual([d.kind]);
  });

  it('keeps an edited entry in its own group', () => {
    expect(formKinds(draftFromEntry(refuel('f', now, 30, 15000)).kind)).toEqual(['refuel']);
    expect(formKinds(draftFromEntry(trip('t', now, 'a', 'b')).kind)).toEqual(['trip', 'reading']);
    expect(formKinds(draftFromEntry(reading('r', now, 300)).kind)).toEqual(['trip', 'reading']);
  });

  it('a refuel saved from the refuel-only form keeps liters and price', () => {
    const r = validateDraft(draft('refuel', { perLiter: '500', price: '15000' }), 'f');
    expect(r.ok && r.entry).toEqual({
      id: 'f',
      at: now,
      kind: 'refuel',
      liters: 30,
      priceAmd: 15000,
    });
  });
});

describe('leadsWithRange', () => {
  it('leads with range on the trip form opened by a GPS stop', () => {
    expect(leadsWithRange('trip', true)).toBe(true);
  });

  it('keeps the usual layout for a manual or edited trip', () => {
    expect(leadsWithRange('trip', false)).toBe(false);
  });

  it('leaves readings and refuels alone even after a GPS stop', () => {
    expect(leadsWithRange('reading', true)).toBe(false);
    expect(leadsWithRange('refuel', true)).toBe(false);
  });
});
