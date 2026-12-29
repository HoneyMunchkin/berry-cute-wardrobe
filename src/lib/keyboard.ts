// If a box being typed in vanishes while the iPhone keyboard is up, the phone keeps space for the keyboard
// and the bottom bar is left floating up the page. So the keyboard is always put away before a page changes.
const field = () => { const e = document.activeElement; return e instanceof HTMLElement && e.matches('input,textarea,select') ? e : null; };
const up = () => !!window.visualViewport && innerHeight - visualViewport!.height * visualViewport!.scale > 120;

/** Runs `next` at once, or as soon as the keyboard has gone. Never waits longer than 0.7 seconds. */
export function afterKeyboard(next: () => void) {
  const open = up(); field()?.blur();
  if (!open) return next();
  let done = false;
  const finish = () => { if (done) return; done = true; clearTimeout(late); visualViewport!.removeEventListener('resize', check); next(); };
  const check = () => { if (!up()) finish(); }, late = setTimeout(finish, 700);
  visualViewport!.addEventListener('resize', check);
}

/** Tapping a button or sending a form also puts the keyboard away, because an iPhone leaves it up. */
export function tidyKeyboard() {
  addEventListener('click', (e) => { if ((e.target as Element).closest?.('button,a')) field()?.blur(); }, true);
  addEventListener('submit', () => field()?.blur(), true);
}
