import { isGear, isPast, SIZES } from '../lib/options';
import { gaps, maybeOutgrown } from '../lib/planning';
import { suggestSize } from '../lib/sizes';
import { useStore } from '../lib/store';

/** Counts by size, and anything that needs a look. */
export function Drawers() {
  const { child, items, measurements } = useStore();
  const size = child && suggestSize(child, measurements.find((m) => m.child_id === child.id));
  const owned = items.filter((i) => !isGear(i) && !isPast(i.status) && (!child || !i.child_id || i.child_id === child.id));
  const bySize = SIZES.map((s) => ({ s, n: owned.filter((i) => i.nz_size === s).reduce((n, i) => n + i.quantity, 0) })).filter((x) => x.n || x.s === size?.size);
  const near = owned.filter((i) => i.fit === 'nearly_outgrown').length, wash = owned.filter((i) => i.status === 'in_wash').length, unsized = owned.filter((i) => !i.nz_size && i.type !== 'blanket').length;
  const nowAt = size ? SIZES.indexOf(size.size) : -1;
  const word = (s: string) => { const d = SIZES.indexOf(s) - nowAt; return nowAt < 0 ? '' : d < 0 ? 'Smaller' : d === 0 ? 'Fits now' : d === 1 ? 'Next up' : 'Later'; };
  const check = size ? maybeOutgrown(owned, size.size).length : 0, g = size && gaps(owned, size.size);
  const Row = ({ to, strong, rest, act }: { to: string; strong: string; rest: string; act: string }) =>
    <a className="row" href={`#${to}`}><span><strong>{strong}</strong> {rest}</span><b>{act}</b></a>;
  if (!owned.length) return null;
  return <section><h2>In the drawers</h2>
    <div className="tags">{bySize.map(({ s, n }) => <a key={s} href={`#/clothes?size=${s}`} className={s === size?.size ? 'now' : ''} aria-label={`Size ${s}, ${n} items${word(s) && `, ${word(s)}`}`}>
      <span className="size">{s}</span><b>{n} {n === 1 ? 'item' : 'items'}</b><small>{word(s)}</small></a>)}</div>
    {size && <p className="hint">Size {size.size} is a guide from {child!.nickname}’s {size.by === 'age' ? 'age. Add a height and weight for a better one' : 'height and weight'}. Brands vary. <a href="https://www.postie.co.nz/size-guide/baby" target="_blank" rel="noreferrer">Postie size guide</a></p>}
    {near > 0 && <Row to="/clothes?fit=nearly_outgrown" strong={`${near} nearly outgrown.`} rest="Check what still fits." act="Review" />}
    {check > 0 && <Row to="/next" strong={`${check} may be too small.`} rest={`Labelled under size ${size!.size}.`} act="Check" />}
    {g && g.rows.length > 0 && <Row to="/next" strong={`Size ${g.next} is short.`} rest={`Fewer of ${g.rows.length} ${g.rows.length === 1 ? 'type' : 'types'} than size ${size!.size}.`} act="See gaps" />}
    {wash > 0 && <Row to="/clothes?status=in_wash" strong={`${wash} in the wash.`} rest="Mark them clean when they’re dry." act="Open" />}
    {unsized > 0 && <Row to="/clothes?marks=no_size" strong={`${unsized} without a size.`} rest="Check the label." act="Fix" />}
  </section>;
}
