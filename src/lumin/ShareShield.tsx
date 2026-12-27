import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../core/db';
import type { PhotoView } from '../state/store';
import { useTr } from './context';
import { Icon } from './icons';
import { loadEditable, originalUri } from './sharp';
import { useHoldAnalysis } from './useHoldAnalysis';
import type { NativeImageSource } from '../core/nativeImageSource';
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

/** Cât se vede ovalul unei fețe încă neascunse: chiar fața, ca doi oameni obraz lângă obraz să nu aibă ovale unul peste altul. */
export function ringOf(b: Box): ReturnType<typeof coverOf> {
  const [cx, cy] = mid(b), width = b[2] * 1.12, height = b[3] * 1.18;
  return { left: cx - width / 2, top: cy - height / 2, width, height };
}

/** Ținta unei fețe, oricât de mică: 48 px. */
const MIN_REACH = 24;
/**
 * Ce față a atins degetul (`x`, `y` în px, pe poza de `W` × `H` px)? Cea mai apropiată, dacă e la mai puțin de o față
 * distanță; altfel -1 și acolo se poate pune un loc nou. Înainte, un deget pus lângă ovalul copilului punea un oval
 * al doilea sub bărbia lui (raportat cu filmare).
 */
export function faceAt(x: number, y: number, faces: readonly Face[], W: number, H: number): number {
  let best = -1, near = Infinity;
  faces.forEach((f, i) => {
    const [cx, cy] = mid(f.box), d = Math.hypot(x - cx * W, y - cy * H);
    if (d <= Math.max(MIN_REACH, f.box[2] * W, f.box[3] * H) && d < near) { near = d; best = i; }
  });
  return best;
}

/** Căutarea nu ține ecranul pe loc la nesfârșit; după atât, omul poate atinge singur. */
const FIND_MS = 12000;

/**
 * Caută fețele: din fișierul pozei, dacă există (poza stă deja decodată în telefon), altfel din imaginea
 * de pe ecran. `onFirst` = căutarea fără de care nu se trimite e gata. `null` = n-a reușit.
 */
async function facesNow(photoId: string, picture: Promise<HTMLImageElement | null>, searched: number, onFirst: (l: Box[]) => void): Promise<Box[] | null> {
  if (!isNativeFaceMeshAvailable()) { onFirst([]); return []; }
  const uri = await originalUri(photoId).catch(() => null);
  let source: NativeImageSource | null = uri ? { uri } : null;
  if (!source) {
    const img = await picture;
    const blob = img && await jpegOf(img);
    source = blob ? { blob } : null;
  }
  if (!source) return null;
  let soFar: Box[] | null = null;
  const timeout = new Promise<Box[] | null>(r => setTimeout(() => r(soFar), FIND_MS));
  return Promise.race([findAllFaces(source, l => { soFar = l; onFirst(l); }, searched).catch(() => soFar), timeout]);
}

function jpegOf(img: HTMLImageElement): Promise<Blob | null> {
  const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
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
  /** `looking`: prima căutare nu e gata, deci nu se trimite. `failed`: n-a reușit; se poate relua. */
  const [state, setState] = useState<'looking' | 'ready' | 'failed'>('looking');
  const [round, setRound] = useState(0);
  const looking = state === 'looking';
  // Cât e deschis, analiza din fundal stă: procesorul e pentru căutarea pe care o așteaptă omul.
  useHoldAnalysis();
  const facesRef = useRef<Face[]>([]);
  facesRef.current = faces;
  useEffect(() => {
    let alive = true;
    setState('looking');
    void (async () => {
      const picture = loadEditable(photo.id, 2048).then(r => r?.img ?? null).catch(() => null);
      const a = await db.analyses.get(photo.id).catch(() => undefined);
      if (!alive) return;
      const fs = (a?.faces ?? []).map(f => ({ box: f.box, known: !!f.personName }));
      // Propunerea: necunoscuții se estompează; dacă nu e niciun cunoscut, niciunul (alegi tu).
      const anyKnown = fs.some(f => f.known);
      if (!facesRef.current.length) { setFaces(fs); setBlur(fs.map(f => anyKnown && !f.known)); }
      // Analiza vede fețele apropiate; cele mici sau de lângă ele rămâneau nevăzute (raportat: „nicio
      // față” la un copil în picioare). Aici se caută din nou, pe bucăți, înainte să poți trimite.
      const add = (found: Box[]) => {
        if (!alive) return;
        // Ce a atins omul între timp rămâne cum a lăsat; fețele noi se adaugă la urmă. O față ascunsă
        // deja cu mâna nu primește a doua cutie, neacoperită, peste locul ei.
        const now = facesRef.current;
        const fresh = joinFaces(now, found).slice(now.length);
        if (!fresh.length) return;
        facesRef.current = [...now, ...fresh];
        setFaces(facesRef.current);
        setBlur(b => [...b, ...fresh.map(() => anyKnown)]);
      };
      const searched = a?.facesSearched ?? 0;
      const first = (found: Box[]) => { add(found); if (alive) setState('ready'); };
      void picture.then(i => { if (alive) setImg(i); });
      const all = await facesNow(photo.id, picture, searched, first);
      if (all) first(all); else if (searched >= 2) first([]); else if (alive) setState('failed');
    })();
    return () => { alive = false; };
  }, [photo.id, round]);
  const send = async () => {
    if (!img || state !== 'ready') return;
    setBusy(true);
    try {
      const b = await protectedBlob(img, faces, blur);
      if (b) await shareCollage(b, `cherrypic-${Date.now()}.jpg`, '');
      onClose();
    } finally { setBusy(false); }
  };
  // O singură atingere pentru toată poza: ovalele nu-și mai iau degetul unul altuia.
  const spot = (e: React.MouseEvent<HTMLDivElement>) => {
    // De la tastatură sau de la cititorul de ecran vine fără loc: butonul își știe fața.
    if (!img || e.detail === 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const hit = faceAt(e.clientX - r.left, e.clientY - r.top, faces, r.width, r.height);
    if (hit >= 0) { toggle(hit); return; }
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
                style={Object.fromEntries(Object.entries((blur[i] ? coverOf : ringOf)(f.box)).map(([k, v]) => [k, `${v * 100}%`]))}
                onClick={e => { if (e.detail === 0) toggle(i); }} aria-label={tr('lx.shield.toggle')} />
            ))}
          </div>
        )}
      </div>
      <div className="lx-viewer-info lx-shield-info">
        <p><Icon name="check" size={14} /> {tr('lx.shield.noLocation')}</p>
        <p className="v40-shield-count" role="status">{looking ? <><span className="lx-spinner" aria-hidden="true" /> {tr('v40.shield.looking')}</>
          : state === 'failed' ? tr('v401.shield.failed')
          : count ? tr(count === 1 ? 'v40.shield.hidden.one' : 'v40.shield.hidden', { count }) : tr('v40.shield.none')}</p>
        {faces.length > 1 && !looking && (
          <button className="v403-shield-all" onClick={() => setBlur(count < faces.length ? faces.map(() => true) : faces.map(f => !!f.manual))}>{tr(count < faces.length ? 'v403.shield.all' : 'v403.shield.none')}</button>
        )}
        <p>{faces.length ? tr('lx.shield.faces') : looking ? '' : tr('lx.shield.noFaces')}</p>
        <div className="lx-decide-actions">
          <button className="lx-btn ghost" onClick={() => { onClose(); onOriginal(); }}>{tr('lx.shield.original')}</button>
          {state === 'failed'
            ? <button className="lx-btn primary" onClick={() => setRound(r => r + 1)}>{tr('v401.shield.again')}</button>
            : <button className="lx-btn primary" disabled={!img || busy || looking} onClick={() => void send()}><Icon name="lock" size={16} /> {tr('lx.shield.send')}</button>}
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

