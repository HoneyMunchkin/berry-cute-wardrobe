import { useEffect, useRef, useState, type ReactNode } from 'react';
import { photoUrl } from './lib/photos';
import { isoDate } from './lib/sizes';

export const go = (to: string) => { location.hash = to; };
/** Opens the edit page and notes that the item page is right behind it, so leaving goes back to it and never adds a second copy. */
export const edit = (id: string) => { go(`/edit/${id}`); history.replaceState({ item: id }, ''); };
export const toItem = (id: string) => { if (history.state?.item === id) history.back(); else location.replace(`#/item/${id}`); };
export const back = () => (history.length > 1 ? history.back() : go('/'));

// Outline icons are from Tabler Icons (MIT licence).
const ICONS = {
  home: ['M5 12H3l9-9l9 9h-2M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7', 'M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6'],
  shirt: ['m15 4l6 2v5h-3v8a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-8H3V6l6-2a3 3 0 0 0 6 0'],
  plus: ['M12 5v14m-7-7h14'], menu: ['M4 6h16M4 12h16M4 18h16'], back: ['M15 6l-6 6l6 6'], close: ['M18 6L6 18M6 6l12 12'],
  search: ['M3 10a7 7 0 1 0 14 0a7 7 0 1 0-14 0', 'm21 21l-6-6'],
  heart: ['M19.5 12.572l-7.5 7.428l-7.5-7.428a5 5 0 1 1 7.5-6.566a5 5 0 1 1 7.5 6.572'],
  hanger: ['M14 6a2 2 0 1 0-4 0c0 1.667.67 3 2 4h-.008l7.971 4.428a2 2 0 0 1 1.029 1.749V17a2 2 0 0 1-2 2h-14a2 2 0 0 1-2-2v-.823a2 2 0 0 1 1.029-1.749L11.992 10'],
  save: ['M18 7v14l-6-4l-6 4V7a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4z'], refresh: ['M20 11A8.1 8.1 0 0 0 4.5 9M4 5v4h4', 'M4 13a8.1 8.1 0 0 0 15.5 2M20 19v-4h-4'],
  wind: ['M5 8h8.5a2.5 2.5 0 1 0-2.34-3.24', 'M3 12h15.5a2.5 2.5 0 1 1-2.34 3.24', 'M4 16h5.5a2.5 2.5 0 1 1-2.34 3.24'],
  basket: ['M10 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M5 8h14a2 2 0 0 1 2 2.3l-1.3 7.2a3 3 0 0 1-3 2.5H7.300a3 3 0 0 1-3-2.500L3 10.300A2 2 0 0 1 5 8z', 'M17 10l-2-6', 'M7 10l2-6'],
  disk: ['M6 4h10l4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2', 'M10 14a2 2 0 1 0 4 0a2 2 0 1 0-4 0', 'M14 4v4H8V4'],
  camera: ['M5 7h1a2 2 0 0 0 2-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2', 'M9 13a3 3 0 1 0 6 0a3 3 0 0 0-6 0'],
};
export const Icon = ({ name, size = 26, fill }: { name: keyof typeof ICONS; size?: number; fill?: boolean }) =>
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {ICONS[name].map((d) => <path key={d} d={d} />)}</svg>;

/** The app's strawberry. A background, so it never waits on a photo. */
export const Strawberry = ({ size = 38 }: { size?: number }) => <span className="berry" aria-hidden="true" style={{ width: size, height: Math.round((size * 44) / 38) }} />;

export function Photo({ path, alt, none = 'No photo yet' }: { path?: string; alt: string; none?: string }) {
  const box = useRef<HTMLSpanElement>(null), tries = useRef(0);
  const [src, setSrc] = useState(''), [failed, setFailed] = useState(false);
  useEffect(() => {
    setSrc(''); setFailed(false); tries.current = 0;
    if (!path) return;
    let live = true;
    const seen = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      photoUrl(path).then((u) => live && setSrc(u), () => live && setFailed(true));
    }, { rootMargin: '300px' });
    seen.observe(box.current!);
    return () => { live = false; seen.disconnect(); };
  }, [path]);
  const retry = () => { if (!path || tries.current++) return setFailed(true); photoUrl(path, true).then(setSrc, () => setFailed(true)); };
  return <span ref={box} className={`photo${path ? '' : ' none'}`}>
    {src && !failed ? <img src={src} alt={alt} onError={retry} referrerPolicy="no-referrer" /> : !path ? <span>{none}</span> : failed ? <span>Photo didn’t load</span> : null}
  </span>;
}

export const Top = ({ title, action }: { title: string; action?: ReactNode }) =>
  <header className="gingham"><div className="bar"><button className="round" aria-label="Back" onClick={back}><Icon name="back" /></button><h1>{title}</h1>{action}</div></header>;

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return <label className="field"><span className="label">{label}</span>{children}{hint && <span className="hint">{hint}</span>}</label>;
}
export const Select = ({ label, hint, value, options, blank = 'Not set', onChange }: { label: string; hint?: ReactNode; value: string | null; options: Record<string, string>; blank?: string | null; onChange: (v: string | null) => void }) =>
  <Field label={label} hint={hint}><select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>{blank !== null && <option value="">{blank}</option>}
    {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>;

// iPhone's own Reset puts the saved date back instead of emptying the box, so each date has a Clear button.
export const DateBox = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => <div>
  <Field label={label}><input type="date" min="2000-01-01" value={value} onChange={(e) => onChange(e.target.value)} /></Field>
  {value && <button type="button" className="link start" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange('')}>Clear</button>}</div>;

export function Chips({ label, options, value, onChange }: { label: string; options: Record<string, string>; value: string[]; onChange: (v: string[]) => void }) {
  return <fieldset className="chips"><legend>{label}</legend><div>{Object.entries(options).map(([k, v]) =>
    <button type="button" key={k} aria-pressed={value.includes(k)} onClick={() => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k])}>{v}</button>)}</div></fieldset>;
}
export const Check = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) =>
  <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />{label}</label>;

export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} className="sheet" aria-label={title} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
    {open && <div className="sheet-in"><div className="sheet-top"><h2>{title}</h2><button className="round" aria-label="Close" onClick={onClose}><Icon name="close" /></button></div>{children}</div>}
  </dialog>;
}
export const today = isoDate;
