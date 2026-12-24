import './v38-pro.css';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useStore } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { useTr } from './context';
import { claimPaywall, logPaywall } from './paywallMoment';
import { formatSize, renderCollage, type CollageOptions } from './collageStudio';

/**
 * lumin/SignaturePreview.tsx
 * Pentru cine nu are Pro, o singură dată: colajul pe care tocmai l-a salvat, așa cum e și fără semnătura
 * din colț, alăturate. Se arată diferența adevărată, inclusiv cât de mică e, pe creația lui.
 *
 * E o ofertă automată ca oricare alta: intră în limita de una pe zi și pe sesiune, tace după un refuz
 * și lasă loc cererii de recenzie (claimPaywall).
 */
const SEEN_KEY = 'v38.pro.signPreview';
/** După mesajul „colaj salvat”: întâi reușita omului. */
const DELAY_MS = 1400;

type Pics = Parameters<typeof renderCollage>[3];

export function offerSignaturePreview(imgs: Pics, opts: CollageOptions): void {
  if (!useStore.getState().premiumLocked || !imgs.length) return;
  try { if (localStorage.getItem(SEEN_KEY) === '1') return; } catch { return; }
  window.setTimeout(() => {
    const st = useStore.getState();
    if (!st.premiumLocked || st.premiumOpen || !claimPaywall()) return;
    try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* fără stocare */ }
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    root.render(<SignaturePreview imgs={imgs} opts={opts} onClose={() => { root.unmount(); host.remove(); }} />);
  }, DELAY_MS);
}

export function SignaturePreview({ imgs, opts, onClose }: { imgs: Pics; opts: CollageOptions; onClose: () => void }) {
  const tr = useTr();
  const layer = useLayerA11y<HTMLDivElement>();
  const plain = useRef<HTMLCanvasElement>(null);
  const signed = useRef<HTMLCanvasElement>(null);
  const signedCorner = useRef<HTMLCanvasElement>(null);
  const plainCorner = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState(false);
  useEffect(() => {
    logPaywall('paywall_shown', 'signature');
    const { w, h } = formatSize(opts.format);
    for (const [ref, branded] of [[signed, true], [plain, false]] as const) {
      const c = ref.current;
      const ctx = c?.getContext('2d');
      if (!c || !ctx) continue;
      c.width = Math.round(w / 2); c.height = Math.round(h / 2);
      renderCollage(ctx, c.width, c.height, imgs, opts, branded);
      // Semnătura e mică; colțul mărit arată exact ce se schimbă, fără s-o facă să pară mai mare în colaj.
      const z = (branded ? signedCorner : plainCorner).current;
      const zc = z?.getContext('2d');
      if (!z || !zc) continue;
      const sw = Math.round(c.width * .36), sh = Math.round(sw * .36);
      z.width = sw; z.height = sh;
      zc.drawImage(c, c.width - sw, c.height - sh, sw, sh, 0, 0, sw, sh);
    }
  }, [imgs, opts]);
  const close = () => { if (done) return; setDone(true); logPaywall('paywall_dismissed', 'signature'); onClose(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  return (
    <div className="lx rc v38p-sheet-layer" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="v38p-sheet" role="dialog" aria-modal="true" aria-label={tr('v38.pro.sign.title')} ref={layer}>
        <h2 className="v38p-h1 small dark">{tr('v38.pro.sign.title')}</h2>
        <div className="v38p-sign">
          <figure><canvas ref={signed} role="img" aria-label={tr('v38.pro.sign.with')} /><canvas ref={signedCorner} role="img" aria-label={tr('v38.pro.sign.corner')} /><figcaption>{tr('v38.pro.sign.with')}</figcaption></figure>
          <figure><canvas ref={plain} role="img" aria-label={tr('v38.pro.sign.without')} /><canvas ref={plainCorner} role="img" aria-label={tr('v38.pro.sign.corner')} /><figcaption>{tr('v38.pro.sign.without')}</figcaption></figure>
        </div>
        <p className="v38p-note">{tr('v38.pro.sign.sub')}</p>
        <button className="v38p-cta" onClick={() => { setDone(true); onClose(); useStore.getState().gatePremium('film'); }}>{tr('v38.pro.sign.go')}</button>
        <button className="v38p-second" data-back onClick={close}>{tr('v38.pro.sign.no')}</button>
      </div>
    </div>
  );
}
