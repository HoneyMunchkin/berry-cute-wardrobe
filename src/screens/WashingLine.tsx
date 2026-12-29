import type { CSSProperties, ReactNode } from 'react';
import { Strawberry } from '../ui';

/** Splits pieces into even rows of up to three, so nothing hangs alone unless it has to. */
export function lineRows<T>(xs: T[]): T[][] {
  const out: T[][] = [], rows = Math.ceil(xs.length / 3);
  for (let r = 0, at = 0; r < rows; r++) { const n = Math.ceil((xs.length - at) / (rows - r)); out.push(xs.slice(at, at + n)); at += n; }
  return out;
}
const SAG = 14, sag = (t: number) => SAG * 4 * t * (1 - t);

/** A strawberry peg. */
const Peg = () => <span className="peg"><Strawberry size={28} /></span>;

const Leaf = ({ x, flip }: { x: number; flip?: boolean }) => <svg className="leaf" aria-hidden="true" width="22" height="14" viewBox="0 0 22 14" style={{ left: `${x * 100}%`, top: 8 + sag(x) - (flip ? 0 : 12), transform: `translateX(-50%)${flip ? ' scaleY(-1)' : ''}` }}>
  <path d="M11 14C5 13 1 9 1 3c6 0 9 4 10 11zM11 14c6-1 10-5 10-11-6 0-9 4-10 11z" fill="#7F9F78" /></svg>;
const Blossom = ({ x }: { x: number }) => <svg className="leaf" aria-hidden="true" width="18" height="18" viewBox="-9 -9 18 18" style={{ left: `${x * 100}%`, top: 8 + sag(x) - 9, transform: 'translateX(-50%)' }}>
  {[0, 72, 144, 216, 288].map((a) => <circle key={a} r="3.6" cy="-4.4" transform={`rotate(${a})`} fill="#fff" stroke="#F0B9C5" strokeWidth=".8" />)}<circle r="2.6" fill="#F5CF5B" /></svg>;

/** Hangs a row of pieces from a strawberry vine. */
export function WashingLine({ items }: { items: { key: string; view: ReactNode }[] }) {
  return <div className="lines-out">{lineRows(items).map((row, r) => <div className="vine" key={r}>
    <svg className="string" aria-hidden="true" viewBox="0 0 100 32" preserveAspectRatio="none"><path d={`M0 8Q50 ${8 + SAG * 2} 100 8`} fill="none" stroke="#6E8F67" strokeWidth="3" vectorEffect="non-scaling-stroke" /></svg>
    {Array.from({ length: row.length - 1 }, (_, k) => (k + 1) / row.length).map((x, k) => (k + r) % 2 ? <Leaf key={x} x={x} /> : <Blossom key={x} x={x} />)}<Leaf x={.045} flip={r % 2 > 0} /><Leaf x={.955} flip={r % 2 === 0} />
    <div className="pieces hung" style={{ '--n': row.length } as CSSProperties}>{row.map((x, k) => <div className="pegged" key={x.key} style={{ marginTop: sag((k + .5) / row.length), '--tilt': `${[-1.6, 1.2, -.8][(k + r) % 3]}deg`, '--wait': `${(k + r) * 70}ms` } as CSSProperties}><Peg />{x.view}</div>)}</div>
  </div>)}</div>;
}
