import { useEffect, useRef, useState } from 'react';
import type { NewPhoto } from '../lib/photos';
import { savedPhoto } from '../lib/photos';
import { Check, Photo } from '../ui';

export type Cut = { file: Blob; preview: string };
export type CutState = { on: boolean; made: Cut | null; busy: boolean };

/** Offers the first photo without its background, with a preview before anything is saved. */
export function useCutout(main: { key: string; saved?: { path: string; cutout: string | null }; fresh?: NewPhoto } | null, startOn: boolean) {
  const [on, setOn] = useState(startOn), [made, setMade] = useState<Cut | null>(null), [state, setState] = useState<'idle' | 'busy' | 'none' | 'failed'>('idle'), live = useRef<Cut | null>(null);
  const need = on && main && !main.saved?.cutout ? main.key : null;
  useEffect(() => {
    let mine = true; const clear = () => { if (live.current) URL.revokeObjectURL(live.current.preview); live.current = null; };
    setMade(null); setState('idle'); clear();
    if (need && main) {
      setState('busy');
      void (async () => {
        const { cutOut } = await import('../lib/cutout'), file = await cutOut(main.fresh ? main.fresh.file : await savedPhoto(main.saved!.path));
        if (!mine) return; if (!file) return setState('none');
        live.current = { file, preview: URL.createObjectURL(file) }; setMade(live.current); setState('idle');
      })().catch(() => mine && setState('failed'));
    }
    return () => { mine = false; clear(); };
  }, [need]);
  const view = main && <div className="cutout"><Check label="Remove the background" checked={on} onChange={setOn} />
    {on && <div className="cut-row">{(made || main.saved?.cutout) && <span className="cut-view">{made ? <img src={made.preview} alt="The item without its background" /> : <Photo path={main.saved!.cutout!} alt="The item without its background" />}</span>}
      <p className="hint" role="status">{state === 'busy' ? 'Removing the background… The first time takes a little longer.' : state === 'none' ? 'The item couldn’t be picked out, so the full photo will be used. Try it alone on a plain, different-coloured surface.' : state === 'failed' ? 'That didn’t work on this phone just now, so the full photo will be used.'
        : 'This is how it hangs on the washing line. If part is missing, untick the box. The full photo is always kept.'}</p></div>}
    {!on && <p className="hint">Shows just the item on the washing line. It’s done on your phone, and the photo isn’t sent anywhere for this.</p>}</div>;
  return { view, on, made, busy: state === 'busy' };
}
