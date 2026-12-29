import { isGear, OWNED } from './options';
import type { Item } from './types';
import type { Weather } from './weather';

// Fixed rules. No AI is involved in warmth or safety. Every source below was read on 28 December 2026.
const PLUNKET = 'https://www.plunket.org.nz/';
export const SOURCES = {
  layers: { label: 'Plunket on layers', url: `${PLUNKET}caring-for-your-child/hygiene-and-daily-care/clothing/` },
  heat: { label: 'Plunket on hot days', url: `${PLUNKET}caring-for-your-child/safety-outdoors/heat-and-dehydration/` },
  sun: { label: 'Plunket on sun safety', url: `${PLUNKET}caring-for-your-child/safety-outdoors/sun-safety/` },
  car: { label: 'Plunket on car seats', url: `${PLUNKET}being-a-parent/preparing-for-your-baby/car-seats/about-child-restraints/` },
  sleep: { label: 'Raising Children on bedtime', url: 'https://raisingchildren.net.au/babies/sleep/sleep-safety/dressing-for-bed' },
};
export type Source = keyof typeof SOURCES;
export type Where = 'indoors' | 'outdoors' | 'daycare' | 'car' | 'sleep';
export type Slot = 'torso' | 'legs' | 'feet' | 'head' | 'hands' | 'bag';
export type Piece = { slot: Slot; item: Item };
export type Idea = { key: string; pieces: Piece[]; missing: string[] };
export type Tip = { text: string; source?: Source };
export type Ask = { where: Where; feels: number; weather: Weather | null; yours: number; months: number | null; nickname: string; items: Item[]; recent?: Set<string>; month?: number };
export type Answer = { ideas: Idea[]; why: string; source: Source; tips: Tip[]; layers: number };

// The app's own estimates, not from a health source. The parent can always change "your layers".
export const HOT = 25, COLD = 12;
export const guessYours = (where: Where, t: number) => where === 'sleep' ? (t >= 24 ? 1 : t >= 20 ? 2 : 3) : t >= 16 ? 1 : t >= 10 ? 2 : 3;

const isBaby = (months: number | null) => months === null || months < 12;
const isSynthetic = (i: Item) => /fleece|polyester|nylon|rayon|acrylic/i.test(i.fabric ?? '');
const DEFAULT_LAYER: Record<string, number> = { singlet: 1, bodysuit: 1, sleepwear: 2, sleepsuit: 2, onesie: 2, romper: 2, dress: 2, top: 2, outerwear: 4 };
const NEARNESS = ['singlet', 'bodysuit', 'sleepwear', 'sleepsuit', 'onesie', 'romper', 'dress', 'top', 'outerwear'];
const base = (i: Item) => (i.layer ? { base: 1, middle: 2, outer: 4 }[i.layer]! : DEFAULT_LAYER[i.type]);
const rank = (i: Item) => base(i) + NEARNESS.indexOf(i.type) / 10;
const isTorso = (i: Item) => i.type in DEFAULT_LAYER;
const isOuter = (i: Item) => i.type === 'outerwear' || i.layer === 'outer';
const WHOLE = ['romper', 'sleepsuit', 'onesie', 'sleepwear', 'dress'], LEGS_IN = ['romper', 'sleepsuit', 'onesie', 'sleepwear'];
// A sleepsuit covers the feet. A onesie is the same thing without them.
const hasFeet = (i: Item) => i.type === 'sleepsuit';
const NEUTRAL = ['white', 'cream', 'grey', 'black', 'brown'];

/** Owned, clean, fits now, and allowed for this place. */
export function allowed(i: Item, where: Where, hot = false): boolean {
  if (i.status !== 'in_use' || !(i.status in OWNED) || i.archived_at || !['fits_now', 'nearly_outgrown'].includes(i.fit ?? '') || i.condition === 'needs_repair') return false;
  if (isGear(i) || ['bib', 'accessory', 'swimwear', 'blanket'].includes(i.type)) return false;
  if (hot && i.warmth === 'warm') return false;
  if (where === 'sleep') return (['singlet', 'bodysuit', 'sleepsuit', 'onesie', 'sleepwear', 'bottoms', 'sleep_bag', 'socks'].includes(i.type) || i.type === 'romper' && i.occasions.includes('sleep')) && !i.has_cords && !i.is_bulky && !isSynthetic(i);
  if (i.type === 'sleep_bag' || i.type === 'sleepwear' && !i.occasions.some((o) => o !== 'sleep')) return false;
  if (where === 'car') return i.type !== 'outerwear' && !i.is_bulky && i.layer !== 'outer';
  // Daycare clothes get messy or lost, so keepsakes and special clothes stay home.
  if (where === 'daycare' && (i.keepsake || i.occasions.includes('special') && !i.occasions.includes('daycare'))) return false;
  if (where === 'indoors') return !isOuter(i) && i.type !== 'hat';
  return true;
}
export const slotOf = (i: Item): Slot => isTorso(i) ? 'torso' : ({ bottoms: 'legs', socks: 'feet', shoes: 'feet', hat: 'head', mittens: 'hands', sleep_bag: 'bag' } as Record<string, Slot>)[i.type];
const isSunhat = (i: Item) => i.type === 'hat' && i.warmth !== 'warm' && i.warmth !== 'medium';

const choose = <T,>(xs: T[], n: number): T[][] => n === 0 ? [[]] : xs.flatMap((x, k) => choose(xs.slice(k + 1), n - 1).map((r) => [x, ...r]));
const stacks = (s: Item[]) => s.every((i, k) => !k || (rank(i) > rank(s[k - 1]) && i.type !== s[k - 1].type || base(i) > base(s[k - 1])))
  && s.every((i, k) => s.every((j, m) => m <= k || !(WHOLE.includes(i.type) && WHOLE.includes(j.type)) || base(i) !== base(j)));

export function suggest(q: Ask): Answer {
  const { where, feels, weather: w, nickname: n } = q, sleep = where === 'sleep', daycare = where === 'daycare', out = where === 'outdoors' || daycare, baby = isBaby(q.months);
  const hot = feels >= HOT, wet = out && !!w?.rain, sunny = out && (w?.uv ?? 0) >= 3, chilly = !sleep && feels < COLD;
  const season = ['summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter', 'winter', 'winter', 'spring', 'spring', 'spring', 'summer'][q.month ?? new Date().getMonth()];
  // Awake babies start one layer above the adult. Asleep: similar to the adult. On hot days nothing is added.
  let layers = sleep ? q.yours : hot ? 1 : q.yours + (baby ? 1 : 0);
  layers = Math.min(layers, where === 'car' ? 3 : 4);

  const score = (i: Item) => {
    let s = i.favourite ? (daycare ? -3 : 1) : 0;
    if (q.recent?.has(i.id)) s -= 3;
    if (i.seasons.length) s += i.seasons.includes(season) ? 1 : -2;
    if (i.warmth) s += hot || (sleep && feels >= 22) ? { light: 3, medium: -2, warm: -6 }[i.warmth]! : chilly ? { light: -1, medium: 1, warm: 2 }[i.warmth]! : { light: 1, medium: 1, warm: -2 }[i.warmth]!;
    if (sleep) s += ['sleepwear', 'sleepsuit', 'onesie'].includes(i.type) ? 3 : i.occasions.includes('sleep') ? 2 : 0;
    else if (i.occasions.length && i.occasions.every((o) => o === 'special')) s -= 4;
    if (out && i.occasions.includes('outing')) s += 1;
    if (hot && sunny && LEGS_IN.includes(i.type)) s += 3; // Covers more skin from the sun.
    if (i.has_cords) s -= 8;
    if (isSynthetic(i)) s -= 5;
    // Plain, already-worn clothes go first for daycare, and new or patterned ones last.
    if (daycare) s += (i.occasions.includes('daycare') ? 5 : 0) + (i.pattern === 'plain' ? 2 : i.pattern ? -1 : 0) + ({ new: -3, good: 0, worn: 2, stained: 2 }[i.condition ?? 'good'] ?? 0);
    else if (i.condition === 'stained') s -= 1;
    return s;
  };
  const pool = q.items.filter((i) => allowed(i, where, hot)).map((i) => ({ i, s: score(i) })).sort((x, y) => y.s - x.s || x.i.id.localeCompare(y.i.id));
  const best = (test: (i: Item) => boolean) => pool.filter((x) => test(x.i)).map((x) => x.i);
  const value = new Map(pool.map((x) => [x.i.id, x.s]));

  // A sleep bag needs its maker's room temperatures to be picked with confidence.
  const suits = (i: Item) => (i.room_min === null || feels >= i.room_min) && (i.room_max === null || feels <= i.room_max);
  const labelled = (i: Item) => i.room_min !== null || i.room_max !== null;
  const bags = sleep ? best((i) => i.type === 'sleep_bag' && suits(i) && (labelled(i) || !hot)).sort((x, y) => Number(labelled(y)) - Number(labelled(x))) : [];
  const under = bags.length ? Math.max(1, layers - 1) : layers; // The bag counts as one layer.

  const torso = best(isTorso).slice(0, 14).sort((x, y) => rank(x) - rank(y));
  let sets: Item[][] = [], size = under;
  for (; size > 0 && !sets.length; size--) sets = choose(torso, size).filter((s) => stacks(s) && !(s.length === 1 && s[0].type === 'singlet' && !hot && !(sleep && feels >= 24)) && !(isOuter(s[0])));
  size++;
  const legs = best((i) => i.type === 'bottoms'), hats = best((i) => i.type === 'hat' && (sunny ? isSunhat(i) : !isSunhat(i)));
  const socks = best((i) => i.type === 'socks'), shoes = best((i) => i.type === 'shoes'), mitts = best((i) => i.type === 'mittens');

  const looks = (xs: Item[]) => {
    const bright = new Set(xs.flatMap((i) => i.colours.filter((c) => !NEUTRAL.includes(c)))), prints = xs.filter((i) => i.pattern && i.pattern !== 'plain').length;
    return (bright.size <= 1 ? 2 : bright.size === 2 ? 1 : -bright.size) - Math.max(0, prints - 1) * 2;
  };
  // Pieces of one set are kept together when they suit the conditions, but never ahead of the rules above.
  const together = (xs: Item[]) => xs.filter((i, k) => i.set_id && xs.some((j, m) => m < k && j.set_id === i.set_id)).length * 3;
  const mates = (xs: Item[], s: Item[]) => xs.filter((i) => i.set_id && !i.has_cords && !isSynthetic(i) && s.some((j) => j.set_id === i.set_id));
  const wantLegs = (s: Item[]) => !s.some((i) => LEGS_IN.includes(i.type)) && !hot && !(s.some((i) => i.type === 'dress') && feels >= 20) && !(sleep && feels >= 24);
  const ranked = sets.flatMap((s) => (wantLegs(s) && legs.length ? [...new Set([...mates(legs, s), ...legs.slice(0, 5)])].map((l) => [...s, l]) : [s]))
    .map((s) => ({ s, v: s.reduce((t, i) => t + (value.get(i.id) ?? 0), 0) + looks(s) + together(s) + (s.some((i) => LEGS_IN.includes(i.type)) || legs.length || !wantLegs(s) ? 0 : -6) + (wet && size > 1 && s.some((i) => i.type === 'outerwear') ? 8 : 0) + (size === under && !wet && s.some(isOuter) && !chilly ? -3 : 0) }))
    .sort((x, y) => y.v - x.v || x.s.map((i) => i.id).join().localeCompare(y.s.map((i) => i.id).join()));
  // Three ideas that differ as much as the drawer allows.
  const picked: Item[][] = [];
  while (picked.length < 3 && ranked.length) {
    const next = ranked.map((r) => ({ ...r, v: r.v - picked.reduce((t, p) => t + r.s.filter((i) => p.includes(i)).length * 4, 0) })).sort((x, y) => y.v - x.v)[0].s;
    picked.push(next); ranked.splice(ranked.findIndex((r) => r.s === next), 1);
  }

  const extras = (k: number, s: Item[]): Piece[] => {
    const at = (slot: Slot, xs: Item[]): Piece[] => xs.length ? [{ slot, item: mates(xs, s)[0] ?? xs[k % xs.length] }] : [];
    if (sleep) return at('bag', bags);
    return [...(sunny || (out && chilly) ? at('head', hats) : []), ...(feels < 20 && !s.some(hasFeet) ? at('feet', socks) : []), ...(out && (q.months ?? 0) >= 10 ? at('feet', shoes) : []), ...(out && feels < 8 ? at('hands', mitts) : [])];
  };
  const gaps = (s: Item[]): string[] => {
    const m: string[] = [], have = s.filter(isTorso).length;
    if (!have) m.push(sleep ? 'Something clean to sleep in that fits' : 'Something clean to wear that fits');
    else if (have < under) m.push(`${under - have === 1 ? 'One more layer' : `${under - have} more layers`} for warmth${where === 'car' ? ' that isn’t bulky' : ''}`);
    if (have && wantLegs(s) && !s.some((i) => i.type === 'bottoms')) m.push('Bottoms');
    if (wet && !s.some((i) => i.type === 'outerwear')) m.push('A rain layer');
    if (sunny && !hats.length) m.push('A sunhat');
    if (out && chilly && !sunny && !hats.length) m.push('A warm hat');
    if (!sleep && chilly && !socks.length && !s.some(hasFeet)) m.push('Socks or booties');
    return m;
  };
  const ideas = (picked.length ? picked : [[]]).map((s, k): Idea => {
    const pieces = [...s.map((item) => ({ slot: slotOf(item), item })), ...extras(k, s)];
    return { key: pieces.map((p) => p.item.id).join('.') || 'none', pieces, missing: gaps(s) };
  });

  const L = (c: number) => `${['no', 'one', 'two', 'three', 'four', 'five'][c]} layer${c === 1 ? '' : 's'}`;
  const plus = [sunny && `a sunhat for UV ${w!.uv}`, wet && 'something for the rain'].filter(Boolean).join(' and ');
  const why = sleep ? `Chosen for a ${feels}° bedroom, not the weather. You’d wear ${L(q.yours)}, so ${n} has about the same${bags.length ? ', counting the sleep bag' : ''}.`
    : hot ? `It feels like ${feels}°, so one light layer${plus && `, plus ${plus}`}.`
    : where === 'car' ? `Thin layers only under the harness. You’d wear ${L(q.yours)}, so ${n} starts with ${L(layers)}.`
    : `${out ? `It feels like ${feels}°` : `It’s ${feels}° inside`} and you’d wear ${L(q.yours)}, so ${n} ${baby ? `starts with ${L(layers)}` : 'wears the same'}${plus && `, plus ${plus}`}.`;

  const tips: Tip[] = [];
  if (daycare) tips.push({ text: 'Plain and well-worn clothes come first. Keepsakes and special clothes are left out. Pack a spare set, and name everything.' });
  if (sleep) {
    tips.push({ text: `Feel ${n}’s tummy or back. It should be warm, not hot. If ${n} is hot or sweaty, take a layer off.`, source: 'sleep' }, { text: 'Keep the head bare: no hats or beanies. This app also leaves out bibs and headbands, to be extra careful.', source: 'sleep' });
    if (bags.length) tips.push({ text: bags.every(labelled) ? 'Picked from the room temperatures you copied from the bag. Check the label for what goes underneath. TOG is a guide, not a safety standard.' : `Check your sleep bag’s own guide for a ${feels}° room before using it. TOG is a guide, not a safety standard.`, source: 'sleep' });
    else tips.push({ text: q.items.some((i) => i.type === 'sleep_bag' && i.status === 'in_use') ? `No sleep bag here is a match for ${feels}°. A thin, light blanket tucked in firmly at chest level is another option.` : 'No sleep bag chosen. A thin, light blanket tucked in firmly at chest level is another option.', source: 'sleep' });
  } else {
    tips.push({ text: `Slip two fingers down the back of the neck, between the shoulder blades. If ${n} is hot and sweaty, take a layer off. If cold, add one.`, source: 'layers' });
    if (where === 'car') tips.push({ text: 'Take jackets and bulky clothes off first. If it’s cold, put a blanket over the top once the harness is done up.', source: 'car' });
    if (hot) tips.push({ text: 'Light, breathable clothes, and stay in the cool or shade.', source: 'heat' });
    if (sunny) tips.push({ text: `UV ${w!.uv} needs protection. Use shade first, cover skin, and check the hat has a broad brim.`, source: 'sun' });
    if (out && w && w.high - w.low >= 8) tips.push({ text: `Today runs from ${w.low}° to ${w.high}°, so take a spare layer.` });
  }
  if (q.months !== null && q.months < 3) tips.push({ text: 'Young babies can’t control their temperature well yet, so check often.', source: 'layers' });
  return { ideas, why, source: sleep ? 'sleep' : hot ? 'heat' : where === 'car' ? 'car' : 'layers', tips, layers };
}

/** Warnings for the clothes actually showing, including after a swap. */
export function warnings(pieces: Piece[], where?: Where): Tip[] {
  const out: Tip[] = [], cords = pieces.filter((p) => p.item.has_cords), fleece = pieces.filter((p) => isSynthetic(p.item));
  const bulky = pieces.filter((p) => isOuter(p.item) || p.item.is_bulky);
  if (bulky.length && where !== 'car' && where !== 'sleep') out.push({ text: `Going in the car? Take off ${bulky.map((p) => p.item.name).join(' and ')} before doing up the harness. If it’s cold, put a blanket over the top once it’s done up.`, source: 'car' });
  if (cords.length) out.push({ text: `${cords.map((p) => p.item.name).join(' and ')}: marked as having cords, ties or loose ends. Nothing should tie around the neck, and loose threads can catch fingers and toes.`, source: 'layers' });
  if (fleece.length) out.push({ text: `${fleece.map((p) => p.item.name).join(' and ')}: fleece and synthetic fabric doesn’t breathe well, so watch for overheating. Cotton or wool is better.`, source: 'layers' });
  return out;
}
/** What could take this piece's place, under the same safety rules. */
export function swaps(q: Ask, pieces: Piece[], at: number): Item[] {
  const old = pieces[at], rest = pieces.filter((_, k) => k !== at), hot = q.feels >= HOT;
  return q.items.filter((i) => allowed(i, q.where, hot) && slotOf(i) === old.slot && !pieces.some((p) => p.item.id === i.id)
    && (old.slot !== 'bag' || ((i.room_min === null || q.feels >= i.room_min) && (i.room_max === null || q.feels <= i.room_max)))
    && (old.slot !== 'head' || isSunhat(i) === isSunhat(old.item)) && (old.slot !== 'feet' || i.type === old.item.type)
    && (old.slot !== 'torso' || (stacks([...rest.filter((p) => p.slot === 'torso').map((p) => p.item), i].sort((x, y) => rank(x) - rank(y)))
      && !(LEGS_IN.includes(old.item.type) && !LEGS_IN.includes(i.type)) && isOuter(old.item) === isOuter(i))));
}

/** Splits pieces into even rows of up to three, so nothing hangs alone unless it has to. */
export function lineRows<T>(xs: T[]): T[][] {
  const out: T[][] = [], rows = Math.ceil(xs.length / 3);
  for (let r = 0, at = 0; r < rows; r++) { const n = Math.ceil((xs.length - at) / (rows - r)); out.push(xs.slice(at, at + n)); at += n; }
  return out;
}
