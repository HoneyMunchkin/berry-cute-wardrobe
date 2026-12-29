import { describe, expect, it } from 'vitest';
import { allowed, guessYours, lineRows, suggest, swaps, warnings, type Ask } from '../../src/lib/outfits';
import * as O from '../../src/lib/options';
import { tidyMask } from '../../src/lib/mask';
import type { Item } from '../../src/lib/types';
import { picture, readWeather, sky as words, type Weather } from '../../src/lib/weather';

let n = 0;
const it_ = (name: string, type: string, more: Partial<Item> = {}): Item => ({ id: `i${String(++n).padStart(2, '0')}`, household_id: 'h', child_id: null, name, type, description: null, nz_size: '000', label_size: null, layer: null, warmth: null, tog: null,
  room_min: null, room_max: null, seasons: [], colours: [], pattern: null, fabric: null, occasions: [], fit: 'fits_now', condition: 'good', source: null, giver: null, cost: null, storage_location: null, brand: null, quantity: 1, set_id: null, favourite: false,
  keepsake: false, has_cords: false, is_bulky: false, status: 'in_use', status_date: '2026-12-01', status_note: null, archived_at: null, created_at: '', ...more });
const drawer = [it_('White singlet', 'singlet', { warmth: 'light' }), it_('Stripe bodysuit', 'bodysuit', { warmth: 'light' }), it_('Plain bodysuit', 'bodysuit', { warmth: 'light' }), it_('Floral romper', 'romper', { warmth: 'light' }), it_('Sage footless sleepsuit', 'sleepsuit', { warmth: 'medium' }),
  it_('Mustard jumper', 'top', { warmth: 'warm' }), it_('Merino cardigan', 'top', { warmth: 'medium' }), it_('Leggings', 'bottoms'), it_('Puffer', 'outerwear', { warmth: 'warm', is_bulky: true }), it_('Rain suit', 'outerwear', { warmth: 'medium' }),
  it_('Sunhat', 'hat', { warmth: 'light' }), it_('Wool beanie', 'hat', { warmth: 'warm' }), it_('Bib', 'bib'), it_('Muslin wrap', 'blanket'), it_('Sample pram', 'pram'), it_('Sample toy', 'toy'), it_('Headband', 'accessory'), it_('Booties', 'socks'), it_('Mittens', 'mittens'),
  it_('Cotton sleepsuit', 'sleepwear', { warmth: 'light' }), it_('Fleece sleepsuit', 'sleepwear', { fabric: 'Polar fleece', warmth: 'warm' }), it_('Ribbon nightie', 'sleepwear', { has_cords: true }),
  it_('Light bag', 'sleep_bag', { tog: 1, room_min: 20, room_max: 24 }), it_('Warm bag', 'sleep_bag', { tog: 2.5, room_min: 16, room_max: 20 }),
  it_('In the wash top', 'top', { status: 'in_wash' }), it_('Donated dress', 'dress', { status: 'donated' }), it_('Too big romper', 'romper', { fit: 'too_big' }), it_('Outgrown romper', 'romper', { fit: 'outgrown' })];
const sky = (o: Partial<Weather>): Weather => ({ feels: 16, high: 20, low: 14, uv: 1, wind: 10, rain: false, code: 1, night: false, at: 0, ...o });
const ask = (o: Partial<Ask>): Ask => { const q = { where: 'outdoors', feels: 16, weather: sky({}), months: 4, nickname: 'Pip', items: drawer, month: 11, ...o } as Ask; return { ...q, yours: o.yours ?? guessYours(q.where, q.feels) }; };
const names = (q: Ask) => suggest(q).ideas.map((i) => i.pieces.map((p) => p.item.name));
const types = (q: Ask) => suggest(q).ideas.map((i) => i.pieces.map((p) => p.item.type));
const torso = (t: string[]) => t.filter((x) => ['singlet', 'bodysuit', 'romper', 'sleepsuit', 'sleepwear', 'dress', 'top', 'outerwear'].includes(x)).length;

describe('removing a background', () => {
  const draw = (f: (x: number, y: number) => number) => Float32Array.from({ length: 400 }, (_, p) => f(p % 20, Math.floor(p / 20)));
  it('keeps the item, drops stray patches, and trims to its edges', () => {
    const r = tidyMask(draw((x, y) => (x >= 5 && x < 15 && y >= 4 && y < 16 ? 1 : x === 19 && y === 0 ? 0.9 : 0.1)), 20)!;
    expect(r.box).toEqual([0.25, 0.2, 0.75, 0.8]); expect(r.alpha[10 * 20 + 10]).toBe(255); expect(r.alpha[19]).toBe(0); expect(r.alpha[0]).toBe(0);
  });
  it('gives up when nothing stands out', () => { for (const f of [() => 0.2, () => 1, (x: number, y: number) => Number(x === 3 && y === 3)]) expect(tidyMask(draw(f), 20)).toBeNull(); });
});
describe('the four situations you asked for', () => {
  it('newborn sleep: bedroom only, no hat, bib, headband, cords, fleece or bulky clothes', () => {
    const q = ask({ where: 'sleep', feels: 20, months: 0, weather: sky({ feels: -2, rain: true }) }), r = suggest(q);
    expect(r.ideas).toHaveLength(3);
    for (const i of r.ideas) for (const { item } of i.pieces) { expect(['hat', 'bib', 'accessory', 'blanket', 'pram', 'toy', 'outerwear', 'mittens', 'top']).not.toContain(item.type); expect(['Fleece sleepsuit', 'Ribbon nightie']).not.toContain(item.name); }
    for (const t of types(q)) { expect(t).toContain('sleep_bag'); expect(torso(t)).toBe(1); }
    expect(r.why).toContain('20° bedroom, not the weather'); expect(r.source).toBe('sleep');
    // Freezing or boiling outside makes no difference.
    expect(suggest({ ...q, weather: sky({ feels: 35 }) })).toEqual(r);
    expect(names(ask({ where: 'sleep', feels: 18, months: 0 })).every((x) => x.includes('Warm bag'))).toBe(true);
    expect(names(ask({ where: 'sleep', feels: 27, months: 0 })).flat()).not.toContain('Warm bag'); expect(names(ask({ where: 'sleep', feels: 27, months: 0 })).flat()).not.toContain('Light bag');
  });
  it('hot day: one light layer, a sunhat, and nothing warm', () => {
    const q = ask({ feels: 29, weather: sky({ feels: 29, high: 31, low: 17, uv: 11 }) }), r = suggest(q);
    expect(r.layers).toBe(1);
    for (const i of r.ideas) { expect(torso(i.pieces.map((p) => p.item.type))).toBe(1); expect(i.pieces.map((p) => p.item.name)).toContain('Sunhat'); expect(i.pieces.some((p) => p.item.warmth === 'warm')).toBe(false); expect(i.missing).toEqual([]); }
    expect(r.why).toBe('It feels like 29°, so one light layer, plus a sunhat for UV 11.');
  });
  it('cold wet day: one layer more than you, something for the rain, and a warm hat', () => {
    const q = ask({ feels: 4, weather: sky({ feels: 4, high: 8, low: 1, rain: true, uv: 1 }), month: 6 }), r = suggest(q);
    expect(r.layers).toBe(4);
    for (const i of r.ideas) { const t = i.pieces.map((p) => p.item.type); expect(torso(t)).toBe(4); expect(t).toContain('outerwear'); expect(i.pieces.map((p) => p.item.name)).toContain('Wool beanie'); expect(t).toContain('mittens'); }
  });
  it('empty wardrobe: says what is missing and invents nothing', () => {
    for (const where of ['indoors', 'outdoors', 'car', 'sleep'] as const) { const r = suggest(ask({ where, items: [], weather: sky({ uv: 9 }) })); expect(r.ideas).toHaveLength(1); expect(r.ideas[0].pieces).toEqual([]); expect(r.ideas[0].missing[0]).toMatch(/Something clean/); }
  });
});
describe('other rules', () => {
  it('car: never a bulky or outer layer, whatever the weather', () => {
    const r = suggest(ask({ where: 'car', feels: 2 })); expect(r.ideas.flatMap((i) => i.pieces).some((p) => p.item.type === 'outerwear' || p.item.is_bulky)).toBe(false); expect(r.tips.some((t) => t.source === 'car' && /blanket over the top/.test(t.text))).toBe(true);
  });
  it('only clean, owned clothes that fit now', () => {
    const seen = (['indoors', 'outdoors', 'car', 'sleep'] as const).flatMap((where) => [0, 8, 14, 20, 28].flatMap((feels) => names(ask({ where, feels })).flat()));
    for (const bad of ['In the wash top', 'Donated dress', 'Too big romper', 'Outgrown romper', 'Bib', 'Headband']) expect(seen).not.toContain(bad);
  });
  it('babies get one more than you; from their first birthday, the same as you', () => { expect(suggest(ask({ feels: 12, months: 4 })).layers).toBe(3); expect(suggest(ask({ feels: 12, months: 14 })).layers).toBe(2); });
  it('your own answer beats the estimate', () => expect(suggest(ask({ feels: 16, yours: 2 })).layers).toBe(3));
  it('gives three different ideas', () => { const r = suggest(ask({})); expect(new Set(r.ideas.map((i) => i.key)).size).toBe(3); });
  it('says what is short', () => { const r = suggest(ask({ feels: 5, items: [drawer[1]], weather: sky({ feels: 5, rain: true }) })); expect(r.ideas[0].missing).toEqual(['3 more layers for warmth', 'Bottoms', 'A rain layer', 'A warm hat', 'Socks or booties']); });
  it('swaps follow the same safety rules', () => {
    const q = ask({ where: 'sleep', feels: 20 }), i = suggest(q).ideas[0]; i.pieces.forEach((_, k) => { for (const s of swaps(q, i.pieces, k)) { expect(s.has_cords).toBe(false); expect(s.type).not.toBe('hat'); expect(s.name).not.toBe('Fleece sleepsuit'); } });
  });
  it('never swaps an inner layer for a coat, or a coat for an inner layer', () => {
    for (const q of [ask({}), ask({ feels: 4, weather: sky({ feels: 4, rain: true }) })]) for (const idea of suggest(q).ideas) idea.pieces.forEach((p, k) => { if (p.slot === 'torso') for (const s of swaps(q, idea.pieces, k)) expect(s.type === 'outerwear').toBe(p.item.type === 'outerwear'); });
  });
  it('covers legs from strong sun, even when hot', () => expect(names(ask({ feels: 29, weather: sky({ feels: 29, uv: 11 }) }))[0]).toContain('Floral romper'));
  it('keeps a set together when it suits, but never past a safety rule', () => {
    const set = { set_id: 's', warmth: 'light' }, mine = [...drawer, it_('Zebra set top', 'top', set), it_('Zebra set leggings', 'bottoms', set), it_('Zebra set hat', 'hat', { ...set, has_cords: true })];
    const first = names(ask({ items: mine, feels: 18 }))[0]; if (first.includes('Zebra set top')) expect(first).toContain('Zebra set leggings');
    expect(names(ask({ items: mine, feels: 18 })).some((x) => x.includes('Zebra set top') && x.includes('Zebra set leggings'))).toBe(true);
    expect(names(ask({ items: mine, where: 'sleep', feels: 18 })).flat()).not.toContain('Zebra set hat');
    expect(names(ask({ items: mine.map((i) => (i.name === 'Zebra set leggings' ? { ...i, status: 'lost' } : i)), feels: 18 })).flat()).not.toContain('Zebra set leggings');
  });
  it('sends plain, worn clothes to daycare, and never keepsakes or special ones', () => {
    const mine = [it_('Old plain top', 'top', { pattern: 'plain', condition: 'worn' }), it_('New floral top', 'top', { pattern: 'floral', condition: 'new' }), it_('Best top', 'top', { occasions: ['special'], favourite: true }), it_('Nana top', 'top', { keepsake: true }),
      it_('Plain bodysuit', 'bodysuit', { pattern: 'plain', condition: 'stained' }), it_('Leggings', 'bottoms', { pattern: 'plain' }), it_('Puffer', 'outerwear', { is_bulky: true, condition: 'worn' })];
    const got = names(ask({ items: mine, where: 'daycare', feels: 14, weather: sky({}) })); expect(got[0]).toContain('Old plain top'); expect(got.flat()).not.toContain('Best top'); expect(got.flat()).not.toContain('Nana top');
    expect(names(ask({ items: [it_('Best top', 'top', { occasions: ['special'] })], where: 'daycare', feels: 18 })).flat()).toEqual([]);
    expect(swaps(ask({ items: mine, where: 'daycare', feels: 14 }), [{ slot: 'torso', item: mine[0] }], 0).map((i) => i.name)).not.toContain('Nana top');
    // Weather and sun rules are the same as outdoors.
    expect(suggest(ask({ items: mine, where: 'daycare', feels: 18, weather: sky({ uv: 9 }) })).ideas[0].missing).toContain('A sunhat');
  });
  it('reminds you to take bulky layers off in the car', () => {
    const puffer = { slot: 'torso' as const, item: it_('Puffer', 'outerwear', { is_bulky: true }) }, top = { slot: 'torso' as const, item: it_('Top', 'top') };
    for (const where of ['outdoors', 'daycare', 'indoors'] as const) expect(warnings([top, puffer], where).some((t) => t.source === 'car' && t.text.includes('Take off Puffer'))).toBe(true);
    expect(warnings([top], 'outdoors').some((t) => t.source === 'car')).toBe(false);
  });
  it('hangs pieces in even rows on the washing line', () => {
    for (const [n, want] of [[1, [1]], [3, [3]], [4, [2, 2]], [5, [3, 2]], [7, [3, 2, 2]]] as const) { const rows = lineRows([...Array(n).keys()]); expect(rows.map((r) => r.length)).toEqual(want); expect(rows.flat()).toEqual([...Array(n).keys()]); }
  });
  it('warns about cords and fleece that are showing', () => expect(warnings([{ slot: 'torso', item: it_('Ribbon dress', 'dress', { has_cords: true, fabric: 'polyester' }) }])).toHaveLength(2));
});
it('sorts old onesies by name, and knows when feet are covered', () => {
  const as = (name: string) => O.retype({ name, type: 'onesie' }).type;
  for (const n of ['Zip onesie', 'Footless onesie', 'Pink sleepsuit', 'Winter PJs']) expect(as(n)).toBe('sleepsuit'); expect(as('Floral onesie')).toBe('romper'); expect(O.retype({ name: 'Sleepy top', type: 'top' }).type).toBe('top'); expect(O.TYPE.onesie).toBeUndefined();
  for (const [n, f] of [['Striped sleepsuit', true], ['Footless sleepsuit', false], ['foot-less zip suit', false], ['Sleepsuit without feet', false]] as [string, boolean][]) expect(O.hasFeet({ name: n, type: 'sleepsuit' })).toBe(f);
  const cold = (n: string) => suggest({ ...ask({ feels: 9, weather: sky({ feels: 9 }) }), items: [it_(n, 'sleepsuit'), it_('Socks', 'socks')] }).ideas[0].pieces.some((p) => p.item.type === 'socks');
  expect(cold('Striped sleepsuit')).toBe(false); expect(cold('Footless sleepsuit')).toBe(true);
  expect(allowed(it_('Romper', 'romper'), 'sleep')).toBe(false); expect(allowed(it_('Sleepsuit', 'sleepsuit'), 'sleep')).toBe(true);
});
it('picks a picture that agrees with the words', () => {
  for (const [o, p, w] of [[{ code: 0 }, 'sun', 'Dry'], [{ code: 2 }, 'suncloud', 'Dry'], [{ code: 3 }, 'cloud', 'Dry'], [{ code: 0, night: true }, 'moon', 'Dry'], [{ code: 2, night: true }, 'mooncloud', 'Dry'], [{ code: 1, wind: 45 }, 'wind', 'Dry, very windy'],
    [{ code: 45 }, 'fog', 'Foggy'], [{ code: 0, rain: true }, 'rain', 'Rain about'], [{ code: 61 }, 'rain', 'Rain about'], [{ code: 81, night: true }, 'rain', 'Rain about'], [{ code: 73, rain: true }, 'snow', 'Snow about'], [{ code: 86 }, 'snow', 'Snow about'], [{ code: 95, rain: true, wind: 60 }, 'storm', 'Thunder about']] as [Partial<Weather>, string, string][]) {
    expect(picture(sky(o))).toBe(p); expect(words(sky(o))).toMatch(new RegExp('^' + w)); }
});
it('reads the forecast and looks four hours ahead', () => {
  const now = 1_798_000_000_000, h = Array.from({ length: 48 }, (_, k) => now / 1000 - 7200 + k * 3600);
  const j = { current: { apparent_temperature: 15.6, precipitation: 0, weather_code: 3, wind_speed_10m: 12, is_day: 0 }, daily: { temperature_2m_max: [21.7], temperature_2m_min: [10.8] },
    hourly: { time: h, uv_index: h.map((_, k) => (k === 5 ? 8.7 : k === 12 ? 11 : 1)), precipitation_probability: h.map((_, k) => (k === 12 ? 90 : 10)), wind_speed_10m: h.map(() => 20) } };
  expect(readWeather(j, now)).toMatchObject({ feels: 16, high: 22, low: 11, uv: 9, rain: false, wind: 20, night: true }); expect(() => readWeather({ ...j, current: {} }, now)).toThrow();
});
