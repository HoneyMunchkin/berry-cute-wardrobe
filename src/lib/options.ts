// Every choice in the app. The database has matching checks, so change both together.
type Opts = Record<string, string>;
export const SIZES = ['0000000','000000','00000','0000','000','00','0','1','2','3','4','5','6','7','8','9','10','12','14','16'];
export const TYPE: Opts = { bodysuit: 'Bodysuit', singlet: 'Singlet', top: 'Top', bottoms: 'Bottoms', dress: 'Dress', onesie: 'Onesie',
  sleepwear: 'Sleepwear', sleep_bag: 'Sleep bag', outerwear: 'Outerwear', swimwear: 'Swimwear', socks: 'Socks', shoes: 'Shoes', hat: 'Hat',
  bib: 'Bib', mittens: 'Mittens', accessory: 'Accessory', blanket: 'Baby blanket' };
export const LAYER: Opts = { base: 'Base', middle: 'Middle', outer: 'Outer' };
export const WARMTH: Opts = { light: 'Light', medium: 'Medium', warm: 'Warm' };
export const SEASON: Opts = { summer: 'Summer', autumn: 'Autumn', winter: 'Winter', spring: 'Spring' };
export const COLOUR: Opts = { white: 'White', cream: 'Cream', grey: 'Grey', black: 'Black', brown: 'Brown', pink: 'Pink', red: 'Red',
  orange: 'Orange', yellow: 'Yellow', green: 'Green', blue: 'Blue', purple: 'Purple', multi: 'Multi' };
export const PATTERN: Opts = { plain: 'Plain', stripes: 'Stripes', spots: 'Spots', gingham: 'Gingham', floral: 'Floral', animals: 'Animals',
  fruit: 'Fruit', print: 'Print', other: 'Other' };
export const OCCASION: Opts = { everyday: 'Everyday', sleep: 'Sleep', outing: 'Outing', special: 'Special', daycare: 'Daycare' };
export const FIT: Opts = { too_big: 'Too big', fits_now: 'Fits now', nearly_outgrown: 'Nearly outgrown', outgrown: 'Outgrown' };
export const CONDITION: Opts = { new: 'New', good: 'Good', worn: 'Worn', stained: 'Stained', needs_repair: 'Needs repair' };
export const SOURCE: Opts = { bought: 'Bought', gift: 'Gift', hand_me_down: 'Hand-me-down', handmade: 'Handmade' };
export const OWNED: Opts = { in_use: 'In use', stored: 'Stored for later', in_wash: 'In the wash', lent_out: 'Lent out' };
export const PAST: Opts = { given_away: 'Given away', donated: 'Donated', sold: 'Sold', thrown_away: 'Thrown away', lost: 'Lost' };
export const STATUS: Opts = { ...OWNED, ...PAST };
export const isPast = (status: string) => status in PAST;
