import type { Session } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { soon } from './lib/giftcards';
import { StoreProvider, useStore } from './lib/store';
import { db, logOut } from './lib/supabase';
import { Children } from './screens/Children';
import { Clothes, places } from './screens/Clothes';
import { Backup, Gaps } from './screens/Extras';
import { GiftCards } from './screens/GiftCards';
import { Home } from './screens/Home';
import { ItemForm } from './screens/ItemForm';
import { ItemPage } from './screens/ItemPage';
import { Authenticator, Login, NoHousehold } from './screens/Login';
import { Outfits, PlacePage } from './screens/Outfits';
import { SetForm, SetPage, Sets } from './screens/Sets';
import { afterKeyboard } from './lib/keyboard';
import { Icon, today } from './ui';

function useRoute() {
  const [hash, set] = useState(location.hash);
  useEffect(() => { const f = (e: HashChangeEvent) => { places.set(new URL(e.oldURL).hash, scrollY); afterKeyboard(() => { set(location.hash); scrollTo(0, 0); }); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  const [path, query] = (hash.slice(1) || '/').split('?');
  return { parts: path.split('/').filter(Boolean), query: new URLSearchParams(query), hash };
}

function More() {
  const n = soon(useStore().giftCards, today());
  return <><header className="gingham"><div className="bar"><h1 className="lone">More</h1></div></header><main>
  <nav className="menu" aria-label="More"><a href="#/next">Next size up</a><a href="#/gifts">Gift cards{n > 0 && <span className="pill">{n} {n === 1 ? 'expires' : 'expire'} soon</span>}</a><a href="#/past">Past items</a><a href="#/children">Children, height and weight</a><a href="#/place">Weather town</a><a href="#/backup">Backup and export</a></nav>
  <button className="outline" onClick={logOut}>Log out</button><p className="hint">Logging out clears everything this app kept on this phone.</p></main></>;
}

type Kind = 'one' | 'set' | 'gear';
const KINDS: Record<Kind, string> = { one: 'Clothing', set: 'A set', gear: 'Baby gear' };
function Add({ set, start }: { set: string | null; start: Kind }) {
  const [kind, setKind] = useState(start);
  const pick = <div className="where three" role="group" aria-label="What are you adding?">{Object.entries(KINDS).map(([k, l]) => <button key={k} aria-pressed={k === kind} onClick={() => setKind(k as Kind)}>{l}</button>)}</div>;
  return set ? <ItemForm set={set} /> : kind === 'set' ? <SetForm switcher={pick} /> : <ItemForm key={kind} gear={kind === 'gear'} switcher={pick} />;
}

function Shell() {
  const { parts: [page, id], query, hash } = useRoute();
  const { items, toast, say } = useStore();
  // A message belongs to the screen it appeared on, or the one its button led straight to.
  const shown = useRef(0);
  useEffect(() => { if (toast) shown.current = Date.now(); }, [toast]);
  useEffect(() => { if (Date.now() - shown.current > 1000) say(null); }, [hash, say]);
  const item = items.find((i) => i.id === id);
  const gone = <main className="centre"><h1>Item not found</h1><p>It may have been removed.</p><a href="#/clothes">See all items</a></main>;
  const view = page === 'clothes' ? <Clothes key={hash} query={query} /> : page === 'gear' ? <Clothes key={hash} gear query={query} /> : page === 'past' ? <Clothes key="past" past query={query} /> : page === 'add' ? <Add key={hash} set={query.get('set')} start={query.get('kind') === 'set' ? 'set' : query.get('kind') === 'gear' ? 'gear' : 'one'} /> : page === 'set' ? <SetPage key={id} id={id} /> : page === 'sets' ? <Sets />
    : page === 'item' ? (item ? <ItemPage key={id} item={item} /> : gone) : page === 'edit' ? (item ? <ItemForm key={id} item={item} /> : gone) : page === 'children' ? <Children /> : page === 'outfits' ? <Outfits /> : page === 'place' ? <PlacePage /> : page === 'next' ? <Gaps /> : page === 'gifts' ? <GiftCards /> : page === 'backup' ? <Backup /> : page === 'more' ? <More /> : <Home />;
  const Tab = ({ to, icon, label, on }: { to: string; icon: 'home' | 'basket' | 'hanger' | 'menu'; label: string; on: boolean }) => <a href={`#${to}`} aria-current={on ? 'page' : undefined}><Icon name={icon} />{label}</a>;
  return <div className="app">{view}
    {toast && <div className="toast" role="status"><span>{toast.text}</span>{toast.undo && <button onClick={toast.undo}>Undo</button>}<button aria-label="Dismiss" onClick={() => say(null)}><Icon name="close" size={20} /></button></div>}
    <nav className="dock" aria-label="Main"><Tab to="/" icon="home" label="Home" on={!page} /><Tab to="/clothes" icon="basket" label="Items" on={['clothes', 'gear', 'item', 'edit'].includes(page)} />
      <a href={page === 'gear' ? '#/add?kind=gear' : '#/add'} className="add" aria-label="Add an item"><Icon name="plus" size={36} /></a><Tab to="/outfits" icon="hanger" label="Outfits" on={['outfits', 'sets', 'set'].includes(page)} /><Tab to="/more" icon="menu" label="More" on={['more', 'past', 'children', 'place', 'next', 'gifts', 'backup'].includes(page)} /></nav></div>;
}

export function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined), [level, setLevel] = useState<string | null>(null);
  const check = useCallback(async () => { const { data } = await db.auth.mfa.getAuthenticatorAssuranceLevel(); setLevel(data?.currentLevel ?? 'aal1'); }, []);
  useEffect(() => { const { data } = db.auth.onAuthStateChange((_e, s) => { setSession(s); if (s) setTimeout(check, 0); else setLevel(null); }); return () => data.subscription.unsubscribe(); }, [check]);
  if (session === undefined || (session && !level)) return <main className="centre" role="status">Opening The Berry Patch…</main>;
  if (!session) return <Login />;
  // This only chooses which screen to show. The database refuses everything until the code is checked.
  if (level !== 'aal2') return <Authenticator onDone={check} />;
  return <StoreProvider onNoHousehold={<NoHousehold />}><Shell /></StoreProvider>;
}
