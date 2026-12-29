import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_') };
  const url = env.VITE_SUPABASE_URL ?? '', key = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
  const testing = !!process.env.VITEST;
  if (!testing) {
    if (!/^https?:\/\/[^/\s;]+$/.test(url)) throw new Error('VITE_SUPABASE_URL is missing or has a trailing path.');
    // Anything built here is public, so refuse to build with a secret or legacy key.
    if (!key.startsWith('sb_publishable_')) throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must start with sb_publishable_.');
  }
  const csp = [
    "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self'", "font-src 'self'", `img-src 'self' blob: data: ${url}`,
    `connect-src 'self' ${url} https://api.open-meteo.com https://geocoding-api.open-meteo.com`, "manifest-src 'self'", "worker-src 'self'", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
  ].join('; ');
  return {
    base: './',
    assetsInclude: ['**/*.onnx'],
    build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
    plugins: [react(), {
      name: 'csp',
      transformIndexHtml: (html: string) => command === 'build'
        ? html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`) : html,
    }],
    test: { testTimeout: 30_000, hookTimeout: 60_000 },
  } as never;
});
