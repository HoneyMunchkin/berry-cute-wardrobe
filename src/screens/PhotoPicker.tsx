import { useEffect, useRef, useState } from 'react';
import { preparePhoto, type NewPhoto } from '../lib/photos';
import { Icon, Photo } from '../ui';

const MAX_PHOTOS = 3;
export const AI_OFF = 'The AI draft isn’t available right now. Fill in the details below instead.', AI_LIMIT = 'You’ve used today’s or this minute’s AI drafts. Fill it in below, or try later.';

export function usePhotos(kept: number, setError: (s: string) => void) {
  const [fresh, setFresh] = useState<NewPhoto[]>([]), [reading, setReading] = useState(false), live = useRef(fresh);
  live.current = fresh;
  useEffect(() => () => live.current.forEach((p) => URL.revokeObjectURL(p.preview)), []);
  const choose = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS - kept - fresh.length, picked = [...files];
    setReading(true); setError('');
    const ready = await Promise.allSettled(picked.slice(0, room).map(preparePhoto));
    setFresh((o) => [...o, ...ready.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))]);
    setReading(false);
    if (ready.some((r) => r.status === 'rejected')) setError('A photo couldn’t be read. Use a JPEG, PNG or WebP photo.');
    else if (picked.length > room) setError(`Up to ${MAX_PHOTOS} photos. The extra ones were left out.`);
  };
  return { fresh, reading, choose, drop: (p: NewPhoto) => { URL.revokeObjectURL(p.preview); setFresh(fresh.filter((x) => x !== p)); }, left: MAX_PHOTOS - kept - fresh.length };
}
export function PhotoPicker({ pics, kept, onHide }: { pics: ReturnType<typeof usePhotos>; kept: { id: string; path: string }[]; onHide?: (id: string) => void }) {
  return <div className="shots">
    {kept.map((p) => <div key={p.id}><Photo path={p.path} alt="Saved photo" />{onHide && <button type="button" className="round x" aria-label="Remove photo" onClick={() => onHide(p.id)}><Icon name="close" size={18} /></button>}</div>)}
    {pics.fresh.map((p) => <div key={p.key}><span className="photo"><img src={p.preview} alt="New photo" /></span><button type="button" className="round x" aria-label="Remove photo" onClick={() => pics.drop(p)}><Icon name="close" size={18} /></button></div>)}
    {pics.left > 0 && <label className="photo pick"><Icon name="camera" size={32} />{pics.reading ? 'Reading…' : kept.length + pics.fresh.length ? 'Add another' : 'Add photos'}
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={pics.reading} onChange={(e) => { void pics.choose(e.target.files); e.target.value = ''; }} /></label>}
  </div>;
}
