/**
 * Tidies the model's guess of what is clothing. Drops small stray patches and faint haze, and says where the item is.
 * Returns null when nothing stands out clearly, so a bad guess is never used.
 */
export function tidyMask(raw: Float32Array, n: number): { alpha: Uint8ClampedArray; box: [number, number, number, number] } | null {
  let max = 0; for (const v of raw) if (v > max) max = v;
  if (max < 0.5) return null;
  const group = new Int32Array(n * n), sizes = [0], stack: number[] = [];
  for (let s = 0; s < raw.length; s++) {
    if (raw[s] / max < 0.5 || group[s]) continue;
    const g = sizes.length; let size = 0; stack.push(s); group[s] = g;
    while (stack.length) {
      const p = stack.pop()!, x = p % n; size++;
      for (const q of [x > 0 ? p - 1 : -1, x < n - 1 ? p + 1 : -1, p - n, p + n]) if (q >= 0 && q < raw.length && !group[q] && raw[q] / max >= 0.5) { group[q] = g; stack.push(q); }
    }
    sizes.push(size);
  }
  const biggest = Math.max(...sizes), keep = sizes.map((s) => s > 0 && s >= biggest * 0.2);
  const total = sizes.reduce((t, s, g) => t + (keep[g] ? s : 0), 0) / (n * n);
  if (total < 0.02 || total > 0.95) return null;
  const alpha = new Uint8ClampedArray(n * n); let [l, t, r, b] = [n, n, 0, 0];
  for (let p = 0; p < raw.length; p++) {
    const x = p % n, y = (p - x) / n; let near = keep[group[p]];
    // Keeps the soft edge, up to two dots out from a kept patch.
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2 && !near; dx++) if (x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n) near = keep[group[p + dy * n + dx]];
    if (!near) continue;
    alpha[p] = Math.round(Math.min(1, Math.max(0, (raw[p] / max - 0.2) / 0.6)) * 255);
    if (alpha[p] > 8) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
  }
  return { alpha, box: [l / n, t / n, r / n, b / n] };
}
