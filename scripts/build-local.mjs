// Builds the app against the throwaway local Supabase copy, into dist-local. Never uses .env.local.
import { execFileSync } from 'node:child_process';
const s = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).match(/\{[\s\S]*\}/)[0]);
if (!/^http:\/\/127\.0\.0\.1:/.test(s.API_URL)) throw new Error('The local copy is not running.');
execFileSync('npx', ['vite', 'build', '--outDir', 'dist-local', '--emptyOutDir'], { stdio: 'inherit', env: { ...process.env, VITE_SUPABASE_URL: s.API_URL, VITE_SUPABASE_PUBLISHABLE_KEY: s.PUBLISHABLE_KEY } });
