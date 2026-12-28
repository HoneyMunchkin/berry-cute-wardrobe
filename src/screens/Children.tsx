import { useState, type FormEvent } from 'react';
import { ageText, isPrem, niceDate } from '../lib/sizes';
import { useStore } from '../lib/store';
import { db } from '../lib/supabase';
import type { Child } from '../lib/types';
import { Field, today, Top } from '../ui';

// iPhone's own Reset puts the saved date back instead of emptying the box, so each date has a Clear button.
const DateBox = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => <div>
  <Field label={label}><input type="date" min="2000-01-01" value={value} onChange={(e) => onChange(e.target.value)} /></Field>
  {value && <button type="button" className="link start" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange('')}>Clear</button>}</div>;

function Details({ child, done }: { child?: Child; done: () => void }) {
  const { household, reload, say } = useStore();
  const [name, setName] = useState(child?.nickname ?? ''), [born, setBorn] = useState(child?.birth_date ?? ''), [due, setDue] = useState(child?.due_date ?? ''), [error, setError] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!born && !due) return setError('Add a date of birth or a due date.');
    if (born > today()) return setError('That date of birth is in the future. If your baby isn’t here yet, clear it and use the due date.');
    const row = { nickname: name.trim(), birth_date: born || null, due_date: due || null };
    const { error } = child ? await db.from('children').update(row).eq('id', child.id) : await db.from('children').insert({ ...row, household_id: household });
    if (error) return setError('That didn’t save. Try again.');
    await reload(); say({ text: 'Saved' }); done();
  };
  return <form className="form" onSubmit={save}>
    <Field label="Nickname" hint="A nickname is enough. No full name needed."><input required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></Field>
    <div className="two top"><DateBox label="Date of birth" value={born} onChange={setBorn} /><DateBox label="Due date" value={due} onChange={setDue} /></div>
    <p className="hint">Not born yet? Add only the due date. After the birth, one date is enough. If your baby came three or more weeks early, add both so sizes count from the due date.</p>
    {error && <p className="error" role="alert">{error}</p>}<button className="primary">Save</button><button type="button" className="quiet" onClick={done}>Cancel</button></form>;
}

function Measure({ child }: { child: Child }) {
  const { household, measurements, reload, say } = useStore();
  const mine = measurements.filter((m) => m.child_id === child.id);
  const [h, setH] = useState(''), [w, setW] = useState(''), [head, setHead] = useState(''), [on, setOn] = useState(today()), [error, setError] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!h && !w && !head) return setError('Add at least one measurement.');
    const { error } = await db.from('measurements').insert({ household_id: household, child_id: child.id, measured_on: on, height_cm: h ? Number(h) : null, weight_kg: w ? Number(w) : null, head_cm: head ? Number(head) : null });
    if (error) return setError('That didn’t save. Check the numbers and try again.');
    setH(''); setW(''); setHead(''); setError(''); await reload(); say({ text: 'Measurement saved' });
  };
  const num = (v: string, f: (s: string) => void, min: number, max: number, step: number) => <input type="number" inputMode="decimal" min={min} max={max} step={step} value={v} onChange={(e) => f(e.target.value)} />;
  return <details><summary>Height and weight</summary><form className="form" onSubmit={save}>
    <div className="two"><Field label="Height (cm)">{num(h, setH, 20, 200, 0.1)}</Field><Field label="Weight (kg)">{num(w, setW, 0.3, 120, 0.01)}</Field></div>
    <div className="two"><Field label="Head (cm)">{num(head, setHead, 15, 70, 0.1)}</Field><Field label="Measured on"><input type="date" required max={today()} value={on} onChange={(e) => setOn(e.target.value)} /></Field></div>
    {error && <p className="error" role="alert">{error}</p>}<button className="outline">Save measurement</button></form>
    {mine.length > 0 && <ol className="history">{mine.map((m) => <li key={m.id}><time>{niceDate(m.measured_on)}</time><span>{[m.height_cm !== null && `${m.height_cm} cm`, m.weight_kg !== null && `${m.weight_kg} kg`, m.head_cm !== null && `head ${m.head_cm} cm`].filter(Boolean).join(', ')}</span></li>)}</ol>}</details>;
}

export function Children() {
  const { children } = useStore();
  const [edit, setEdit] = useState<string | null>(children.length ? null : 'new');
  return <><Top title="Children" /><main>{children.map((c) => <section className="card left" key={c.id}>{edit === c.id ? <Details child={c} done={() => setEdit(null)} /> : <>
    <div className="lead"><span className="sizetag butter">{c.nickname[0].toUpperCase()}</span><div><b>{c.nickname}</b><span>{ageText(c)}{isPrem(c) && `, due ${niceDate(c.due_date!)}`}</span></div><button className="link" onClick={() => setEdit(c.id)}>Edit</button></div><Measure child={c} /></>}</section>)}
    {edit === 'new' ? <section className="card left"><Details done={() => setEdit(null)} /></section> : <button className="outline" onClick={() => setEdit('new')}>Add {children.length ? 'another child' : 'your child'}</button>}</main></>;
}
