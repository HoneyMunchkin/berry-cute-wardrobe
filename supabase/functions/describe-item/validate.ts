// Pure checks shared by the Edge Function and its tests. Everything the model
// returns is untrusted: only known values and short plain text get through.

export const TYPES = ['bodysuit','romper','sleepsuit','onesie','singlet','top','bottoms','dress','sleepwear','sleep_bag','outerwear',
  'swimwear','socks','shoes','hat','bib','mittens','accessory','blanket',
  'pram','car_seat','carrier','cot','chair','feeding','bathing','safety','toy','book','other'];
export const LAYERS = ['base', 'middle', 'outer'];
export const WARMTHS = ['light', 'medium', 'warm'];
export const SEASONS = ['summer', 'autumn', 'winter', 'spring'];
export const COLOURS = ['white','cream','grey','black','brown','pink','red','orange','yellow','green','blue','purple','multi'];
export const PATTERNS = ['plain','stripes','spots','gingham','floral','animals','fruit','print','other'];
export const NZ_SIZES = ['0000000','000000','00000','0000','000','00','0','1','2','3','4','5','6','7','8','9','10','12','14','16'];

export const MAX_IMAGES = 3;
export const MAX_IMAGE_BYTES = 600_000;
export const MAX_BODY_BYTES = 2_600_000;

export type InputImage = { mime: string; data: string };
export type Draft = {
  name: string; description: string; type: string | null; layer: string | null; warmth: string | null;
  seasons: string[]; colours: string[]; pattern: string | null;
  label_readable: boolean; label_size: string | null; nz_size: string | null; fabric: string | null; brand: string | null;
  has_cords: boolean; is_bulky: boolean;
};

function sniff(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  const s = String.fromCharCode(...b.slice(0, 12));
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export type Piece = Pick<Draft, 'name' | 'description' | 'type' | 'layer' | 'warmth' | 'has_cords' | 'is_bulky'>;
export type SetDraft = Pick<Draft, 'name' | 'seasons' | 'colours' | 'pattern' | 'label_readable' | 'label_size' | 'nz_size' | 'fabric' | 'brand'> & { pieces: Piece[] };
export const MAX_PIECES = 8;

/** Accepts only {images: [base64, ...]}, with real JPEG, PNG or WebP bytes, and an optional set: true. */
export function readImages(body: unknown): InputImage[] | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  if ('set' in body && (body as { set: unknown }).set !== true) return null;
  const keys = Object.keys(body).filter((k) => k !== 'set');
  const images = (body as { images?: unknown }).images;
  if (keys.length !== 1 || !Array.isArray(images) || images.length < 1 || images.length > MAX_IMAGES) return null;
  const out: InputImage[] = [];
  for (const data of images) {
    if (typeof data !== 'string' || data.length < 16 || data.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) return null;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4) return null;
    const mime = sniff(Uint8Array.from(atob(data.slice(0, 24)), (c) => c.charCodeAt(0)));
    if (!mime) return null;
    out.push({ mime, data });
  }
  return out;
}

/** One line of plain text: no control or invisible characters, no angle brackets, no links. */
export function plain(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029]/gu, ' ').replace(/[<>]/g, '')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}
const one = (v: unknown, list: string[]) => (typeof v === 'string' && list.includes(v) ? v : null);
const many = (v: unknown, list: string[]) => (Array.isArray(v) ? [...new Set(v.filter((x) => list.includes(x)))] : []);

export function cleanDraft(raw: unknown): Draft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const name = plain(r.name, 80);
  if (!name) return null;
  // Size, fabric and brand are never guessed: without a readable label they stay blank.
  const label = r.label_readable === true;
  const labelSize = label ? plain(r.label_size, 30) || null : null;
  return {
    name, description: plain(r.description, 400),
    type: one(r.type, TYPES), layer: one(r.layer, LAYERS), warmth: one(r.warmth, WARMTHS),
    seasons: many(r.seasons, SEASONS), colours: many(r.colours, COLOURS), pattern: one(r.pattern, PATTERNS),
    label_readable: label, label_size: labelSize, nz_size: labelSize ? one(labelSize, NZ_SIZES) : null,
    fabric: label ? plain(r.fabric, 80) || null : null, brand: label ? plain(r.brand, 60) || null : null,
    has_cords: r.has_cords === true, is_bulky: r.is_bulky === true,
  };
}

/** A set: shared details, then one short entry per piece, each held to the same rules as a single item. */
export function cleanSet(raw: unknown): SetDraft | null {
  const d = cleanDraft(raw), list = (raw as { pieces?: unknown } | null)?.pieces;
  if (!d || !Array.isArray(list)) return null;
  const pieces = list.slice(0, MAX_PIECES).map(cleanDraft).filter((p) => p !== null)
    .map(({ name, description, type, layer, warmth, has_cords, is_bulky }) => ({ name, description, type, layer, warmth, has_cords, is_bulky }));
  const { name, seasons, colours, pattern, label_readable, label_size, nz_size, fabric, brand } = d;
  return pieces.length ? { name, seasons, colours, pattern, label_readable, label_size, nz_size, fabric, brand, pieces } : null;
}
