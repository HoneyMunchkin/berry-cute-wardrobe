import { useStore } from '../lib/store';
import { isGear, isPast } from '../lib/options';
import { ageText, suggestSize } from '../lib/sizes';
import { Today } from './Today';
import { go, Icon, Strawberry } from '../ui';

export function Home() {
  const { child, children, pickChild, items, measurements } = useStore();
  const size = child && suggestSize(child, measurements.find((m) => m.child_id === child.id));
  const owned = items.filter((i) => !isGear(i) && !isPast(i.status) && (!child || !i.child_id || i.child_id === child.id));
  return <>
    <header className="gingham"><div className="bar brand"><Strawberry /><div><h1>Berry Cute Wardrobe</h1>
      <p>{child ? `${child.nickname}, ${ageText(child)}${size ? `, size ${size.size}` : ''}` : 'Add your child to begin'}</p></div>
      <button className="round butter" aria-label="Child details" onClick={() => go('/children')}>{child ? child.nickname[0].toUpperCase() : '+'}</button></div>{owned.length > 0 && children.length < 2 && <span className="paint corner jar-art" aria-hidden="true" />}</header>
    <main>
      {children.length > 1 && <div className="tabs" role="group" aria-label="Which child?">{children.map((c) => <button key={c.id} aria-pressed={c.id === child?.id} onClick={() => pickChild(c.id)}>{c.nickname}</button>)}</div>}
      {!child && <section className="card"><h2>Who are the clothes for?</h2><p>Add a nickname and a birth or due date, so sizes and ages work.</p><button className="primary" onClick={() => go('/children')}>Add your child</button></section>}
      {owned.length > 0 && <Today key={child?.id} />}
      {owned.length === 0 && <section className="card empty"><span className="paint pair-art" aria-hidden="true" /><h2>The drawers are empty</h2><p>Lay an item flat, take a photo, and it lands here.</p>
        <button className="primary" onClick={() => go('/add')}><Icon name="camera" />Add the first item</button></section>}
    </main></>;
}
