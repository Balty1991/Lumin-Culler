import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../core/db';
import type { PhotoView } from '../state/store';
import { useTr } from './context';
import { Icon } from './icons';
import { loadEditable } from './sharp';
import { shareCollage } from './collage';
import { findAllFaces, isNativeFaceMeshAvailable } from '../core/nativeFaceMesh';

/**
 * lumin/ShareShield.tsx
 * „Scutul de partajare”: înainte să trimiți o poză, fețele străinilor (sau
 * oricare alegi tu) se estompează, iar locația și celelalte date ascunse din
 * fișier dispar (poza e refăcută de la zero, fără EXIF). Totul pe telefon.
 */
type Box = [number, number, number, number];
export type Face = { box: Box; known: boolean; manual?: boolean };

const mid = (b: Box): [number, number] => [b[0] + b[2] / 2, b[1] + b[3] / 2];
const holds = (b: Box, [x, y]: [number, number]) => x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3];

/** Fețele salvate la analiză plus cele găsite acum. Aceeași față o singură dată, cu numele ei. */
export function joinFaces(saved: Face[], found: Box[]): Face[] {
  const more = found.filter(b => !saved.some(f => holds(f.box, mid(b)) || holds(b, mid(f.box))));
  return [...saved, ...more.map(box => ({ box, known: false }))];
}

/** Ovalul care acoperă fața, cu păr și bărbie, în fracții din poză: același pe ecran și în fișier. */
export function coverOf(b: Box): { left: number; top: number; width: number; height: number } {
  const [cx, cy] = mid(b), width = b[2] * 1.5, height = b[3] * 1.7;
  return { left: cx - width / 2, top: cy - height / 2, width, height };
}

/** Locul atins cu mâna: cât o față din poză, sau 14% din lățime. `ratio` = lățime / înălțime. */
export function spotAt(x: number, y: number, faces: Face[], ratio: number): Face {
  const w = faces.length ? faces.reduce((a, f) => a + f.box[2], 0) / faces.length : 0.14;
  const h = w * ratio * 1.1;
  return { box: [x - w / 2, y - h / 2, w, h], known: false, manual: true };
}

/** Căutarea nu ține ecranul pe loc la nesfârșit; după atât, omul poate atinge singur. */
const FIND_MS = 12000;

async function facesNow(img: HTMLImageElement): Promise<Box[]> {
  if (!isNativeFaceMeshAvailable()) return [];
  const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.9));
  if (!blob) return [];
  // La expirare rămân cele găsite până atunci, nu nimic.
  let soFar: Box[] = [];
  return Promise.race([findAllFaces({ blob }, l => { soFar = l; }), new Promise<Box[]>(r => setTimeout(() => r(soFar), FIND_MS))]);
}

/** Merită arătat scutul? Când poza are locație sau fețe necunoscute lângă oameni cunoscuți. */
export async function shieldWorthy(p: PhotoView): Promise<boolean> {
  if (p.gpsLatitude !== undefined) return true;
  const a = await db.analyses.get(p.id);
  const faces = a?.faces ?? [];
  return faces.some(f => f.personName) && faces.some(f => !f.personName);
}

/** În câte pete pe latură rămâne o față ascunsă. */
const CELLS = 6;

export async function protectedBlob(img: HTMLImageElement, faces: Face[], blur: boolean[]): Promise<Blob | null> {
  const W = img.naturalWidth, H = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  faces.forEach((f, i) => {
    if (!blur[i]) return;
    const o = coverOf(f.box);
    const cx = (o.left + o.width / 2) * W, cy = (o.top + o.height / 2) * H;
    const rx = o.width / 2 * W, ry = o.height / 2 * H;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
    // Puternic: din față rămân câteva pete de culoare, deci nu se mai poate recunoaște. Fără filtrul de blur al
    // canvas-ului: lângă marginea pozei ieșea pe jumătate transparent, iar fața adevărată se vedea pe dedesubt.
    const x0 = Math.max(0, cx - rx), y0 = Math.max(0, cy - ry), w = Math.min(W, cx + rx) - x0, h = Math.min(H, cy + ry) - y0;
    if (w < 1 || h < 1) { ctx.restore(); return; }
    const small = document.createElement('canvas');
    small.width = CELLS; small.height = CELLS;
    const s = small.getContext('2d');
    if (!s) { ctx.fillStyle = '#8a7a72'; ctx.fill(); ctx.restore(); return; }
    s.imageSmoothingQuality = 'high';
    s.drawImage(img, x0, y0, w, h, 0, 0, CELLS, CELLS);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    // Jumătatea de celulă din afară s-ar estompa spre transparent; întinsă puțin, acoperă până în margine.
    ctx.drawImage(small, .5, .5, CELLS - 1, CELLS - 1, x0, y0, w, h);
    ctx.fillStyle = 'rgba(40,30,35,0.15)'; ctx.fill();
    ctx.restore();
  });
  return new Promise(res => c.toBlob(b => res(b), 'image/jpeg', 0.93));
}

export function ShareShield({ photo, onClose, onOriginal }: { photo: PhotoView; onClose: () => void; onOriginal: () => void }) {
  const tr = useTr();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [faces, setFaces] = useState<Face[]>([]);
  const [blur, setBlur] = useState<boolean[]>([]);
  const [busy, setBusy] = useState(false);
  const [looking, setLooking] = useState(true);
  const manualRef = useRef<Face[]>([]);
  manualRef.current = faces.filter(f => f.manual);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [r, a] = await Promise.all([loadEditable(photo.id, 2048), db.analyses.get(photo.id)]);
      if (!alive) return;
      if (!r?.img) { setLooking(false); return; }
      const fs = (a?.faces ?? []).map(f => ({ box: f.box, known: !!f.personName }));
      setImg(r.img); setFaces(fs);
      // Propunerea: necunoscuții se estompează; dacă nu e niciun cunoscut, niciunul (alegi tu).
      const anyKnown = fs.some(f => f.known);
      setBlur(fs.map(f => anyKnown && !f.known));
      // Analiza vede fețele apropiate; cele mici sau de lângă ele rămâneau nevăzute (raportat: „nicio
      // față” la un copil în picioare). Aici se caută din nou, pe bucăți, înainte să poți trimite.
      const all = joinFaces(fs, await facesNow(r.img).catch(() => [] as Box[]));
      if (!alive) return;
      // Ce a atins omul între timp rămâne cum a lăsat; fețele noi se adaugă la urmă.
      // O față ascunsă deja cu mâna nu primește a doua cutie, neacoperită, peste locul ei.
      const spots = manualRef.current;
      const fresh = all.slice(fs.length).filter(f => !spots.some(m => holds(m.box, mid(f.box))));
      setFaces(now => [...now, ...fresh]);
      setBlur(now => [...now, ...fresh.map(f => anyKnown && !f.known)]);
      setLooking(false);
    })();
    return () => { alive = false; };
  }, [photo.id]);
  const send = async () => {
    if (!img) return;
    setBusy(true);
    try {
      const b = await protectedBlob(img, faces, blur);
      if (b) await shareCollage(b, `cherrypic-${Date.now()}.jpg`, '');
      onClose();
    } finally { setBusy(false); }
  };
  const spot = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!img || e.target !== e.currentTarget.firstElementChild) return;
    const r = e.currentTarget.getBoundingClientRect();
    const add = spotAt((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, faces.filter(f => !f.manual), r.width / r.height);
    setFaces(f => [...f, add]); setBlur(b => [...b, true]);
  };
  const toggle = (i: number) => {
    // Locul pus cu mâna se scoate de tot; o față doar se arată din nou.
    if (faces[i].manual) { setFaces(f => f.filter((_, j) => j !== i)); setBlur(b => b.filter((_, j) => j !== i)); }
    else setBlur(b => b.map((v, j) => (j === i ? !v : v)));
  };
  const count = blur.filter(Boolean).length;
  return createPortal(
    <div className="lx lx-enhance lx-shield rc" role="dialog" aria-modal="true" aria-label={tr('lx.shield.title')}>
      <header className="lx-viewer-top">
        <button className="lx-icon-btn" onClick={onClose} aria-label={tr('lx.close')}><Icon name="x" size={20} /></button>
        <span className="lx-viewer-date">{tr('lx.shield.title')}</span>
        <span />
      </header>
      <div className="lx-enhance-stage">
        {!img ? <div className="lx-enhance-wait"><span className="lx-spinner" /></div> : (
          <div className="lx-shield-frame" onClick={spot}>
            <img src={img.src} alt="" />
            {faces.map((f, i) => (
              <button key={i} className={blur[i] ? 'lx-shield-face on' : 'lx-shield-face'} aria-pressed={blur[i]}
                style={Object.fromEntries(Object.entries(coverOf(f.box)).map(([k, v]) => [k, `${v * 100}%`]))}
                onClick={() => toggle(i)} aria-label={tr('lx.shield.toggle')} />
            ))}
          </div>
        )}
      </div>
      <div className="lx-viewer-info lx-shield-info">
        <p><Icon name="check" size={14} /> {tr('lx.shield.noLocation')}</p>
        <p className="v40-shield-count" role="status">{looking ? <><span className="lx-spinner" aria-hidden="true" /> {tr('v40.shield.looking')}</>
          : count ? tr(count === 1 ? 'v40.shield.hidden.one' : 'v40.shield.hidden', { count }) : tr('v40.shield.none')}</p>
        <p>{faces.length ? tr('lx.shield.faces') : looking ? '' : tr('lx.shield.noFaces')}</p>
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" onClick={() => { onClose(); onOriginal(); }}>{tr('lx.shield.original')}</button>
          <button className="lx-btn primary" disabled={!img || busy || looking} onClick={() => void send()}><Icon name="lock" size={16} /> {tr('lx.shield.send')}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Pe butonul „Trimite”: scutul doar când e ceva de protejat, altfel trimite direct. */
export function useShieldedShare(photo: PhotoView, shareOriginal: () => void) {
  const [open, setOpen] = useState(false);
  const share = () => { void shieldWorthy(photo).then(w => (w ? setOpen(true) : shareOriginal())); };
  const sheet = open ? <ShareShield photo={photo} onClose={() => setOpen(false)} onOriginal={shareOriginal} /> : null;
  return { share, open: () => setOpen(true), sheet };
}

