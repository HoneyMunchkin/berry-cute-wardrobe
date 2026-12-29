import { useEffect, useRef, useState } from 'react';

// Swings the washing line as the phone tilts and moves. The readings are used on the spot and never stored or sent.
type Asks = { requestPermission?: () => Promise<'granted' | 'denied'> };
const KEY = 'bcw.swing', MOST = 26;
// iPhones must be asked, and only from a tap. Other phones just send the readings.
const asker = () => (typeof DeviceOrientationEvent === 'undefined' ? undefined : (DeviceOrientationEvent as unknown as Asks).requestPermission?.bind(DeviceOrientationEvent));
const able = () => typeof DeviceOrientationEvent !== 'undefined' && navigator.maxTouchPoints > 0 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
let allowed = false;

export function useSwing(answered: (yes: boolean) => void) {
  const line = useRef<HTMLDivElement>(null), tell = useRef(answered); tell.current = answered;
  const [can] = useState(able), [on, setOn] = useState(() => localStorage.getItem(KEY) === 'on' || (!asker() && localStorage.getItem(KEY) !== 'off'));
  const [ready, setReady] = useState(() => allowed || !asker());

  const ask = async () => {
    const ok = await asker()!().then((a) => a === 'granted', () => false);
    allowed = ok; setReady(ok); setOn(ok); localStorage.setItem(KEY, ok ? 'on' : 'off');
    tell.current(ok);
  };
  const toggle = () => { if (on && ready) { setOn(false); localStorage.setItem(KEY, 'off'); } else if (ready) { setOn(true); localStorage.setItem(KEY, 'on'); } else void ask(); };

  // Once turned on, an iPhone still wants a tap each time the app starts afresh. The first tap anywhere does it.
  useEffect(() => {
    if (!can || !on || ready) return;
    const tap = (e: MouseEvent) => { if (!(e.target as Element).closest('[data-swing]')) void ask(); };
    addEventListener('click', tap, { once: true, capture: true });
    return () => removeEventListener('click', tap, { capture: true });
  }, [can, on, ready]);

  useEffect(() => {
    if (!can || !on || !ready) return;
    let lean = 0, push = 0, last = 0, frame = 0, seen: HTMLElement | null = null;
    const all = new WeakMap<HTMLElement, { a: number; v: number }>();
    const pieces = () => [...(line.current?.querySelectorAll<HTMLElement>('.pegged') ?? [])];
    const step = (now: number) => {
      const dt = Math.min(.032, (now - last) / 1000 || .016); last = now; let moving = false;
      pieces().forEach((el, k) => {
        const s = all.get(el) ?? { a: 0, v: 0 }, stiff = 34 + (k % 3) * 7;
        // Each piece is a weight on a spring, a little different from its neighbour, so they don't move as one.
        s.v += ((lean - s.a) * stiff - s.v * 2.4 - push * 110) * dt; s.a = Math.max(-MOST - 6, Math.min(MOST + 6, s.a + s.v * dt)); all.set(el, s);
        el.style.rotate = `${s.a.toFixed(2)}deg`; if (Math.abs(s.v) > .3 || Math.abs(lean - s.a) > .1) moving = true;
      });
      push *= .8;
      frame = moving ? requestAnimationFrame(step) : 0;
    };
    const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } };
    const tilt = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      // How far gravity pulls towards the side of the phone, however it is held.
      const side = Math.cos(e.beta * Math.PI / 180) * Math.sin(e.gamma * Math.PI / 180), next = Math.max(-MOST, Math.min(MOST, -side * 45));
      if (Math.abs(next - lean) > .4 || line.current !== seen) { seen = line.current; lean = next; wake(); }
    };
    const shake = (e: DeviceMotionEvent) => { const x = e.acceleration?.x ?? 0; if (Math.abs(x) > .4) { push = Math.max(-12, Math.min(12, x)); wake(); } };
    addEventListener('deviceorientation', tilt); addEventListener('devicemotion', shake);
    return () => { removeEventListener('deviceorientation', tilt); removeEventListener('devicemotion', shake); cancelAnimationFrame(frame); pieces().forEach((el) => { el.style.rotate = ''; }); };
  }, [can, on, ready]);

  return { line, can, on: on && ready, toggle };
}
