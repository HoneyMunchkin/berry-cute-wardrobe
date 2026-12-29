import { useEffect, useRef, useState, type ReactNode } from 'react';
import { photoUrl } from './lib/photos';
import { isoDate } from './lib/sizes';

export const go = (to: string) => { location.hash = to; };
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
  camera: ['M5 7h1a2 2 0 0 0 2-2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2', 'M9 13a3 3 0 1 0 6 0a3 3 0 0 0-6 0'],
};
export const Icon = ({ name, size = 26, fill }: { name: keyof typeof ICONS; size?: number; fill?: boolean }) =>
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {ICONS[name].map((d) => <path key={d} d={d} />)}</svg>;

export const Strawberry = ({ size = 38 }: { size?: number }) =>
  <svg aria-hidden="true" width={size} height={(size * 44) / 38} viewBox="0 0 38 44">
    <path d="M19 43C10 38 3 27 4 17c1-6 8-8 15-6 7-2 14 0 15 6 1 10-6 21-15 26z" fill="#E4667F" />
    <path d="M19 13c-5 1-9-1-11-4 4-1 7-1 9 0-1-3 0-6 2-8 2 2 3 5 2 8 2-1 5-1 9 0-2 3-6 5-11 4z" fill="#7F9F78" />
    <g fill="#FCE8A8">{[[12, 20], [26, 20], [19, 24], [13, 29], [25, 29], [19, 34]].map(([x, y]) => <ellipse key={`${x}${y}`} cx={x} cy={y} rx="1.3" ry="2" />)}</g></svg>;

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
export const Select = ({ label, hint, value, options, blank = 'Not set', onChange }: { label: string; hint?: ReactNode; value: string | null; options: Record<string, string>; blank?: string; onChange: (v: string | null) => void }) =>
  <Field label={label} hint={hint}><select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}><option value="">{blank}</option>
    {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>;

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
