import { createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Runs only against the throwaway local copy. Keys are read from the running stack, never stored here.
const env = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/\{[\s\S]*\}/)![0]);
export const URL_ = env.API_URL as string;
export const KEY = env.PUBLISHABLE_KEY as string;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(URL_)) throw new Error('These tests must only run on a local copy.');

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(URL_, env.SECRET_KEY, opts);
export const anon = () => createClient(URL_, KEY, opts);

export function sql(q: string): string {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_berry-cute-wardrobe', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt'],
    { input: q, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}

export function totp(secret: string, at = Date.now()): string {
  const bits = [...secret].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = createHmac('sha1', key).update(msg).digest(); const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

export type Person = { email: string; password: string; id: string; household: string; passwordOnly: SupabaseClient; full: SupabaseClient; secret: string };

/** Creates a test login with its own household: one client stopped at the password, one through the authenticator. */
export async function person(name: string): Promise<Person> {
  const email = `${name}-${randomUUID().slice(0, 8)}@example.test`, password = `Test-${randomUUID()}-Aa1`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const id = data.user.id, household = randomUUID();
  sql(`insert into public.households (id, name) values ('${household}', '${name}');
       insert into public.household_members values ('${household}', '${id}', 'owner');`);
  const full = anon(), passwordOnly = anon();
  for (const c of [full, passwordOnly]) { const r = await c.auth.signInWithPassword({ email, password }); if (r.error) throw r.error; }
  const e = await full.auth.mfa.enroll({ factorType: 'totp' }); if (e.error) throw e.error;
  const v = await full.auth.mfa.challengeAndVerify({ factorId: e.data.id, code: totp(e.data.totp.secret) }); if (v.error) throw v.error;
  // Verifying signs out other sessions, so log in again for the password-only client.
  const again = await passwordOnly.auth.signInWithPassword({ email, password }); if (again.error) throw again.error;
  return { email, password, id, household, passwordOnly, full, secret: e.data.totp.secret };
}
export const token = async (c: SupabaseClient) => (await c.auth.getSession()).data.session!.access_token;
export const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffdb004300' + '08'.repeat(64) + 'ffd9', 'hex');
