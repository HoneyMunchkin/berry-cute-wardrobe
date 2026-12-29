import { BUCKET, db } from './supabase';

export type NewPhoto = { key: string; file: Blob; ai: Blob; preview: string; path?: string };

async function draw(source: ImageBitmap, max: number, limit: number): Promise<Blob> {
  const scale = Math.min(1, max / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale)); canvas.height = Math.max(1, Math.round(source.height * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  for (const q of [0.82, 0.7, 0.55, 0.4]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= limit) return blob;
  }
  throw new Error('too_big');
}

/** Redraws the picture on the phone. Only the pixels are copied, so location and camera details are left behind. */
export async function preparePhoto(file: File): Promise<NewPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const [big, small] = [await draw(bitmap, 1100, 1_500_000), await draw(bitmap, 768, 550_000)];
    return { key: crypto.randomUUID(), file: big, ai: small, preview: URL.createObjectURL(big) };
  } finally { bitmap.close(); }
}

export async function toBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer()); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function uploadPhoto(p: NewPhoto, household: string) {
  if (p.path) return;
  const path = `${household}/${crypto.randomUUID()}.jpg`;
  const { error } = await db.storage.from(BUCKET).upload(path, p.file, { contentType: 'image/jpeg', cacheControl: '300' });
  if (error) throw error;
  p.path = path;
}

// Private links last five minutes. They are held in memory only and renewed after four.
const links = new Map<string, { url: Promise<string>; at: number }>();
let queue: { path: string; done: (u: string) => void; fail: (e: unknown) => void }[] = [];
async function flush() {
  const batch = queue; queue = [];
  const { data, error } = await db.storage.from(BUCKET).createSignedUrls(batch.map((b) => b.path), 300);
  batch.forEach((b, i) => { const url = data?.[i]?.signedUrl; if (url) b.done(url); else { links.delete(b.path); b.fail(error ?? new Error('no_link')); } });
}
export function photoUrl(path: string, fresh = false): Promise<string> {
  const kept = links.get(path);
  if (kept && !fresh && Date.now() - kept.at < 240_000) return kept.url;
  const url = new Promise<string>((done, fail) => { queue.push({ path, done, fail }); if (queue.length === 1) setTimeout(flush, 15); });
  links.set(path, { url, at: Date.now() });
  return url;
}

/** Saves a second copy of a photo under a new name. */
export async function copyPhoto(from: string, household: string): Promise<string> {
  const { data, error } = await db.storage.from(BUCKET).download(from); if (error) throw error;
  const ext = from.split('.').pop()!, type = `image/${ext === 'jpg' ? 'jpeg' : ext}`, path = `${household}/${crypto.randomUUID()}.${ext}`;
  const up = await db.storage.from(BUCKET).upload(path, new Blob([data], { type }), { contentType: type, cacheControl: '300' }); if (up.error) throw up.error;
  return path;
}

export async function savedPhoto(path: string): Promise<Blob> {
  const { data, error } = await db.storage.from(BUCKET).download(path); if (error) throw error;
  return data;
}
/** Saves a photo without its background, next to the original. */
export async function uploadCutout(file: Blob, household: string): Promise<string> {
  const path = `${household}/${crypto.randomUUID()}.png`, { error } = await db.storage.from(BUCKET).upload(path, file, { contentType: 'image/png', cacheControl: '300' }); if (error) throw error;
  return path;
}

/** Makes the small copy the AI helper needs from a photo that is already saved. */
export async function savedForAi(path: string): Promise<Blob> {
  const bitmap = await createImageBitmap(await savedPhoto(path));
  try { return await draw(bitmap, 768, 550_000); } finally { bitmap.close(); }
}
