import type { CSSProperties, ReactNode, Ref } from 'react';
import { lineRows } from '../lib/outfits';

const SAG = 14, sag = (t: number) => SAG * 4 * t * (1 - t);

/** A strawberry peg. */
const Peg = () => <span className="peg"><span className="paint peg-art" /></span>;

const at = (x: number, top: number) => ({ left: `${x * 100}%`, top: 8 + sag(x) + top });
const Leaf = ({ x, flip }: { x: number; flip?: boolean }) => <span className={`leaf${flip ? ' flip' : ''}`} aria-hidden="true" style={at(x, flip ? -1 : -15)} />;
const Blossom = ({ x }: { x: number }) => <span className="leaf flower" aria-hidden="true" style={at(x, -12)} />;

/** Hangs a row of pieces from a strawberry vine. */
export function WashingLine({ items, line }: { items: { key: string; view: ReactNode }[]; line?: Ref<HTMLDivElement> }) {
  return <div className="lines-out" ref={line}>{lineRows(items).map((row, r) => <div className="vine" key={r}>
    <svg className="string" aria-hidden="true" viewBox="0 0 100 32" preserveAspectRatio="none"><path d={`M0 8Q50 ${8 + SAG * 2} 100 8`} fill="none" stroke="#8CBDA9" strokeWidth="4" vectorEffect="non-scaling-stroke" /><path d={`M0 9Q50 ${9 + SAG * 2} 100 9`} fill="none" stroke="#4C8472" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>
    {Array.from({ length: row.length - 1 }, (_, k) => (k + 1) / row.length).map((x, k) => (k + r) % 2 ? <Leaf key={x} x={x} /> : <Blossom key={x} x={x} />)}<Leaf x={.045} flip={r % 2 > 0} /><Leaf x={.955} flip={r % 2 === 0} />
    <div className="pieces hung" style={{ '--n': row.length } as CSSProperties}>{row.map((x, k) => <div className="pegged" key={x.key} style={{ marginTop: sag((k + .5) / row.length), '--tilt': `${[-1.6, 1.2, -.8][(k + r) % 3]}deg`, '--wait': `${(k + r) * 70}ms` } as CSSProperties}><Peg />{x.view}</div>)}</div>
  </div>)}</div>;
}
