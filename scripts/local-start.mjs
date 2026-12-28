// Starts the throwaway local copy from empty, applies every migration, and serves the photo function with a fake AI.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const run = (...a) => execFileSync('npx', ['supabase', ...a], { stdio: ['ignore', 'ignore', 'inherit'] });
run('stop'); // Clears anything left from an earlier run.
await new Promise((r) => setTimeout(r, 2000));
run('start', '-x', 'studio,imgproxy,logflare,vector,realtime,postgres-meta,mailpit');
run('db', 'reset');
const gateway = execFileSync('docker', ['network', 'inspect', 'supabase_network_berry-cute-wardrobe', '-f', '{{(index .IPAM.Config 0).Gateway}}'], { encoding: 'utf8' }).trim();
const envFile = join(mkdtempSync(join(tmpdir(), 'bcw-')), 'functions.env');
writeFileSync(envFile, `GEMINI_API_KEY=local-fake\nGEMINI_BASE_URL=http://${gateway}:8099\nALLOWED_ORIGINS=http://localhost:5173\n`);
const background = (cmd, args) => spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
background('node', ['tests/security/fake-gemini.mjs']);
background('npx', ['supabase', 'functions', 'serve', '--env-file', envFile]);
for (let i = 0; i < 60; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  const r = await fetch('http://127.0.0.1:54321/functions/v1/describe-item', { method: 'POST' }).catch(() => null);
  if (r?.status === 401 && i > 5) { console.log('Local copy ready.'); process.exit(0); }
}
throw new Error('The local copy did not start.');
