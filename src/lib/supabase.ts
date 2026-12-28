import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
export const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
export const db = createClient(SUPABASE_URL, KEY, { auth: { detectSessionInUrl: false } });
export const BUCKET = 'wardrobe';

/** Logs out and clears everything this app kept on the phone. */
export async function logOut() {
  if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  await db.auth.signOut({ scope: 'local' }).catch(() => {});
  localStorage.clear();
  sessionStorage.clear();
  location.replace(location.pathname);
}
