import type { InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import modelUrl from '../assets/u2netp.onnx?url';
import { tidyMask } from './mask';

// Finds the clothing in a photo on this phone. The photo is not sent anywhere.
// Model: U2-Net (small), Apache 2.0, https://github.com/xuebinqin/U-2-Net
const N = 320, MAX = 640;
let ready: Promise<{ session: InferenceSession; make: (d: Float32Array) => Tensor }> | null = null;
const load = () => ready ??= (async () => {
  const [ort, { default: wasm }] = await Promise.all([import('onnxruntime-web/wasm'), import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url')]);
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { wasm }; ort.env.logLevel = 'error';
  const res = await fetch(modelUrl); if (!res.ok) throw new Error('no_model');
  const session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ['wasm'] });
  return { session, make: (d: Float32Array) => new ort.Tensor('float32', d, [1, 3, N, N]) };
})().catch((e) => { ready = null; throw e; });

const sheet = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!] as const; };

/** The item on a clear background, trimmed to its edges. Null if it can't be told apart from the rest of the photo. */
export async function cutOut(photo: Blob): Promise<Blob | null> {
  const [{ session, make }, bitmap] = await Promise.all([load(), createImageBitmap(photo)]);
  try {
    const [, small] = sheet(N, N); small.drawImage(bitmap, 0, 0, N, N);
    const px = small.getImageData(0, 0, N, N).data, input = new Float32Array(3 * N * N), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
    let top = 1; for (let i = 0; i < px.length; i++) if (i % 4 < 3 && px[i] > top) top = px[i];
    for (let p = 0; p < N * N; p++) for (let c = 0; c < 3; c++) input[c * N * N + p] = (px[p * 4 + c] / top - mean[c]) / sd[c];
    const out = await session.run({ [session.inputNames[0]]: make(input) }), found = tidyMask(out[session.outputNames[0]].data as Float32Array, N);
    if (!found) return null;
    const [mask, m] = sheet(N, N), dots = m.createImageData(N, N); for (let p = 0; p < N * N; p++) dots.data[p * 4 + 3] = found.alpha[p]; m.putImageData(dots, 0, 0);
    const [l, t, r, b] = [Math.max(0, found.box[0] - 0.01), Math.max(0, found.box[1] - 0.01), Math.min(1, found.box[2] + 0.01), Math.min(1, found.box[3] + 0.01)];
    const w = (r - l) * bitmap.width, h = (b - t) * bitmap.height, scale = Math.min(1, MAX / Math.max(w, h)), [canvas, ctx] = sheet(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    ctx.imageSmoothingQuality = 'high'; ctx.drawImage(mask, l * N, t * N, (r - l) * N, (b - t) * N, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'source-in'; ctx.drawImage(bitmap, l * bitmap.width, t * bitmap.height, w, h, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    return blob && blob.size < 2_000_000 ? blob : null;
  } finally { bitmap.close(); }
}
