import { useRef, useState, type FormEvent } from 'react';
import { makeBackup, photoZip, restore, toCsv, unlock } from '../lib/backup';
import * as O from '../lib/options';
import { gaps, maybeOutgrown } from '../lib/planning';
import { suggestSize } from '../lib/sizes';
import { useStore } from '../lib/store';
import { db } from '../lib/supabase';
import { Field, go, Photo, Select, today, Top } from '../ui';

const SIZE_OPTIONS = Object.fromEntries(O.SIZES.map((s) => [`_${s}`, s]));

export function Gaps() {
  const { child, items, measurements, wishes, household, putItem, reload, say } = useStore();
  const size = child && suggestSize(child, measurements.find((m) => m.child_id === child.id)), mine = items.filter((i) => !i.child_id || i.child_id === child?.id);
  const g = size && gaps(mine, size.size), old = size ? maybeOutgrown(mine, size.size) : [];
  const wish = async (type: string) => { const { error } = await db.from('wishes').insert({ household_id: household, child_id: child!.id, name: O.TYPE[type], type, nz_size: g!.next }); if (!error) await reload(); say({ text: error ? 'That didn’t save. Try again.' : 'Added to the wish list' }); };
  const fit = async (id: string, to: string) => { const { data, error } = await db.from('items').update({ fit: to }).eq('id', id).select().single(); if (error) say({ text: 'That didn’t save. Try again.' }); else putItem(data); };
  return <><Top title="Next size up" /><main>
    {!size ? <section className="card empty"><h2>No size to work from yet</h2><p>Add {child ? `${child.nickname}’s height and weight` : 'your child'} first.</p><button className="primary" onClick={() => go('/children')}>{child ? 'Add measurements' : 'Add your child'}</button></section> : <>
      <section><h2>Check these still fit</h2>{old.length === 0 ? <p>Nothing marked as fitting is smaller than size {size.size}.</p> : <><p>These are smaller than size {size.size}, but brands vary. Try them on.</p>
        {old.map((i) => <article key={i.id} className="line"><a href={`#/item/${i.id}`}><Photo path={i.photo} alt="" /></a><div><b>{i.name}</b><span>Size {i.nz_size}</span><div className="acts"><button className="outline" onClick={() => fit(i.id, 'nearly_outgrown')}>Nearly</button><button className="outline" onClick={() => fit(i.id, 'outgrown')}>Outgrown</button></div></div></article>)}</>}</section>
      {g && <section><h2>Size {g.next} compared with {size.size}</h2>{g.rows.length === 0 ? <p>{mine.some((i) => i.nz_size === size.size) ? `You have at least as many of everything in size ${g.next}.` : `Add some size ${size.size} clothes first, so there’s something to compare.`}</p> : <><p>Uses what’s in your drawers now as the guide. You may not need as many.</p>
        <ul className="lines">{g.rows.map((r) => <li key={r.type}><div><b>{O.TYPE[r.type]}</b><span>{r.now} in {size.size}, {r.next || 'none'} in {g.next}</span></div>{wishes.some((w) => !w.archived_at && !w.got_at && w.type === r.type && w.nz_size === g.next) ? <span className="pill">On the list</span> : <button className="outline" onClick={() => wish(r.type)}>Add to wish list</button>}</li>)}</ul></>}</section>}</>}</main></>;
}

export function Wishes() {
  const { child, children, wishes, household, reload, say } = useStore();
  const [name, setName] = useState(''), [type, setType] = useState<string | null>(null), [size, setSize] = useState<string | null>(null), [note, setNote] = useState(''), [error, setError] = useState('');
  const mine = wishes.filter((w) => !w.archived_at && (!w.child_id || w.child_id === child?.id)), want = mine.filter((w) => !w.got_at), got = mine.filter((w) => w.got_at);
  const add = async (e: FormEvent) => { e.preventDefault(); const { error } = await db.from('wishes').insert({ household_id: household, child_id: child?.id ?? null, name: name.trim(), type, nz_size: size && size.slice(1), note: note.trim() || null }); if (error) return setError('That didn’t save. Try again.'); setName(''); setType(null); setSize(null); setNote(''); setError(''); await reload(); say({ text: 'Added to the wish list' }); };
  const set = async (id: string, v: Record<string, string | null>, text: string, back: Record<string, string | null>) => { const f = (x: typeof v) => db.from('wishes').update(x).eq('id', id); const { error } = await f(v); if (error) return say({ text: 'That didn’t save. Try again.' }); await reload(); say({ text, undo: async () => { await f(back); await reload(); say(null); } }); };
  const copy = async () => { try { await navigator.clipboard.writeText(want.map((w) => `- ${w.name}${w.nz_size ? `, size ${w.nz_size}` : ''}${w.note ? ` (${w.note})` : ''}`).join('\n')); say({ text: 'List copied. Paste it into a message.' }); } catch { say({ text: 'This phone didn’t allow copying.' }); } };
  return <><Top title="Wish list" /><main>
    <section>{want.length === 0 ? <p>Nothing on the list. Add something below, or from Next size up.</p> : <ul className="lines">{want.map((w) => <li key={w.id}><div><b>{w.name}</b><span>{[w.nz_size && `Size ${w.nz_size}`, w.type && O.TYPE[w.type] !== w.name && O.TYPE[w.type], w.note].filter(Boolean).join(', ')}</span></div><button className="outline" onClick={() => set(w.id, { got_at: new Date().toISOString() }, 'Marked as got', { got_at: null })}>Got it</button><button className="link" aria-label={`Remove ${w.name}`} onClick={() => set(w.id, { archived_at: new Date().toISOString() }, 'Removed', { archived_at: null })}>Remove</button></li>)}</ul>}
      {want.length > 0 && <><button className="outline" onClick={copy}>Copy list to share</button><p className="hint">The copy has item names, sizes and notes only. It leaves out {children.length > 1 ? 'your children’s names' : 'your child’s name'}, unless you typed it.</p></>}</section>
    <section><h2>Add something</h2><form className="form" onSubmit={add}><Field label="What is it?"><input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Merino hat" /></Field>
      <div className="two"><Select label="Type" value={type} options={O.TYPE} onChange={setType} /><Select label="NZ size" value={size} options={SIZE_OPTIONS} onChange={setSize} /></div><Field label="Note (optional)"><input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field>{error && <p className="error" role="alert">{error}</p>}<button className="primary">Add to list</button></form></section>
    {got.length > 0 && <section><h2>Got</h2><ul className="lines">{got.map((w) => <li key={w.id}><div><b>{w.name}</b></div><button className="link" onClick={() => set(w.id, { got_at: null }, 'Back on the list', { got_at: w.got_at })}>Undo</button></li>)}</ul></section>}</main></>;
}

function useFile() {
  const [file, setFile] = useState<{ url: string; name: string } | null>(null), last = useRef('');
  const ready = (b: Blob, name: string) => { if (last.current) URL.revokeObjectURL(last.current); last.current = URL.createObjectURL(b); setFile({ url: last.current, name }); };
  return { file, ready, clear: () => setFile(null) };
}
export function Backup() {
  const { items, photos, sets, children, household, reload, say } = useStore();
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [pass, setPass] = useState(''), [again, setAgain] = useState(''), [done, setDone] = useState(''), [open, setOpen] = useState(''), [picked, setPicked] = useState<File | null>(null);
  const { file, ready, clear } = useFile(), day = today();
  const run = async (f: () => Promise<void>) => { setError(''); setDone(''); clear(); try { await f(); } catch (e) { const m = (e as Error).message; setError(m === 'wrong_password' ? 'That password doesn’t open this file, or the file is damaged.' : m === 'not_empty' ? 'This wardrobe already has other things in it, so nothing was changed.' : m === 'not_backup' ? 'That isn’t a Berry Cute Wardrobe backup.' : 'That stopped part-way. Check your connection and try again.'); } setBusy(''); };
  const csv = () => toCsv(items, (id) => children.find((c) => c.id === id)?.nickname ?? 'Anyone', (id) => sets.find((s) => s.id === id)?.name ?? '');
  const back = (e: FormEvent) => { e.preventDefault(); if (pass !== again) return setError('The two passwords don’t match.'); void run(async () => { setBusy('Starting…'); const r = await makeBackup(pass, setBusy); ready(r.blob, `berry-cute-backup-${day}.bcw`); setDone(`Ready and checked: ${r.items} items and ${r.photos} photos.`); setPass(''); setAgain(''); }); };
  const putBack = (e: FormEvent) => { e.preventDefault(); void run(async () => { setBusy('Opening the file…'); const u = await unlock(picked!, open); await restore(household, u.contents, u.photos, setBusy); setOpen(''); await reload(); say({ text: 'Everything is back' }); go('/'); }); };
  return <><Top title="Backup and export" /><main>
    {busy && <p className="note" role="status">{busy} Keep this page open.</p>}{error && <p className="error" role="alert">{error}</p>}
    {file && <section className="card left"><p role="status">{done || 'Your file is ready.'}</p><a className="primary" href={file.url} download={file.name}>Save the file</a><p className="hint">{file.name.endsWith('.bcw') ? 'Keep it somewhere other than this phone, such as a computer or private cloud folder.' : 'This file isn’t locked. Anyone who has it can open it, so keep it private.'}</p></section>}
    <section><h2>Locked backup</h2><p>One file with every record and photo, locked with a password. Make one each month, and before changing phones.</p>
      <form className="form" onSubmit={back}><Field label="Backup password" hint="At least 14 characters. Keep it in your password manager. Without it, nobody can open the file, including you."><input type="password" autoComplete="new-password" minLength={14} required value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
        <Field label="Type it again"><input type="password" autoComplete="new-password" minLength={14} required value={again} onChange={(e) => setAgain(e.target.value)} /></Field><button className="primary" disabled={!!busy}>Make a backup</button></form></section>
    <section><h2>Export</h2><p>For opening in other apps. These files aren’t locked.</p><button className="outline" disabled={!!busy} onClick={() => run(async () => ready(new Blob([csv()], { type: 'text/csv' }), `berry-cute-clothes-${day}.csv`))}>Spreadsheet (CSV)</button>
      <button className="outline" disabled={!!busy} onClick={() => run(async () => { setBusy('Reading photos…'); ready(await photoZip(items, [...photos.values()].flat(), sets, csv(), setBusy), `berry-cute-photos-${day}.zip`); })}>Photos and spreadsheet (ZIP)</button></section>
    <section><h2>Restore</h2><p>Puts a locked backup into an empty wardrobe. It won’t overwrite anything. If it stops part-way, choose the same file again and it carries on.</p><form className="form" onSubmit={putBack}>
      <Field label="Backup file"><input type="file" accept=".bcw,application/octet-stream" required onChange={(e) => setPicked(e.target.files?.[0] ?? null)} /></Field><Field label="Password for this file"><input type="password" autoComplete="off" required value={open} onChange={(e) => setOpen(e.target.value)} /></Field><button className="outline" disabled={!!busy}>Restore</button></form></section></main></>;
}
