import { useEffect, useState, type FormEvent } from 'react';
import { db, logOut } from '../lib/supabase';
import { Field } from '../ui';

const Frame = ({ title, children }: { title: string; children: React.ReactNode }) =>
  <main className="login"><div className="gingham tall"><span className="medal"><span className="paint cake-art" aria-hidden="true" /></span><span className="paint pair-art" aria-hidden="true" /><span className="paint jar-art" aria-hidden="true" /></div><h1>{title}</h1>{children}</main>;

const wrong = (status?: number) => status === 429 ? 'Too many tries. Wait a few minutes, then try again.'
  : status && status < 500 ? null : 'Can’t reach The Berry Patch. Check your connection, then try again.';

export function Login() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
    // The same words whatever was wrong, so nobody can find out which emails have accounts.
    if (error) { setError(wrong(error.status) ?? 'That email and password don’t match. Check both and try again.'); setPassword(''); }
    setBusy(false);
  };
  return <Frame title="The Berry Patch"><form onSubmit={submit}>
    <Field label="Email"><input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
    <Field label="Password"><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={busy}>{busy ? 'Checking…' : 'Log in'}</button></form></Frame>;
}

export function Authenticator({ onDone }: { onDone: () => void }) {
  const [factor, setFactor] = useState<{ id: string; qr?: string; secret?: string } | null>(null);
  const [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const { data, error } = await db.auth.mfa.listFactors();
      if (error) throw error;
      if (data.totp[0]) return { id: data.totp[0].id };
      // Clears a half-finished set-up, then starts again.
      for (const f of data.all) if (f.status === 'unverified') await db.auth.mfa.unenroll({ factorId: f.id });
      if (!live) return null;
      const e = await db.auth.mfa.enroll({ factorType: 'totp', issuer: 'The Berry Patch', friendlyName: `Phone ${Date.now()}` });
      if (e.error) throw e.error;
      return { id: e.data.id, qr: e.data.totp.qr_code, secret: e.data.totp.secret };
    })().then((f) => live && f && setFactor(f), () => live && setError('Can’t start the authenticator step. Log out and try again.'));
    return () => { live = false; };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!factor) return;
    setBusy(true); setError('');
    const { error } = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    setBusy(false);
    if (error) { setError(wrong(error.status) ?? 'That code didn’t work. Enter the newest one from your app.'); setCode(''); } else onDone();
  };
  return <Frame title={factor?.qr ? 'Set up your authenticator' : 'Enter your code'}><form onSubmit={submit}>
    {factor?.qr ? <>
      <p>Open an authenticator app on your phone, such as Google Authenticator or 1Password, and add an account by scanning this square.</p>
      <img className="qr" src={factor.qr} alt="Square code to scan with your authenticator app" />
      <p>On this phone already? Add an account by hand with this key instead. Keep it private.</p><code className="secret">{factor.secret}</code>
    </> : <p>Open your authenticator app and enter the 6-digit code. It may be listed under the app’s old name, Berry Cute Wardrobe.</p>}
    <Field label="6-digit code"><input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary" disabled={busy || !factor}>{busy ? 'Checking…' : 'Continue'}</button>
    <button type="button" className="quiet" onClick={logOut}>Log out</button></form></Frame>;
}

export const NoHousehold = () => <Frame title="Nothing to show yet"><p>Your login has expired, or this account hasn’t been added to a household. Log in again. If you still see this, do the household step in the setup guide.</p>
  <button className="primary" onClick={logOut}>Log in again</button></Frame>;
