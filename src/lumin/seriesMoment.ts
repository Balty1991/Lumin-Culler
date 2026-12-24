import { haptic } from '../core/device';
import { canAnimate, poseOf, type Pose } from './viewTransition';

/**
 * lumin/seriesMoment.ts
 * Clipa în care dintr-o serie rămâne una: celelalte cadre se strâng sub ea și pleacă, iar ea rămâne.
 * Hotărârea e deja luată când pornește (aici se desenează doar copii, peste ecran), deci nu întârzie
 * nimic; o atingere o încheie pe loc. Doar `transform` și `opacity`.
 */
const GATHER = 300, LEAVE = 260, OUT = 180;
const EASE = 'cubic-bezier(.3, 0, .2, 1)';

function copy(el: HTMLImageElement, p: Pose): HTMLElement {
  const box = document.createElement('div'), img = document.createElement('img');
  img.src = el.currentSrc || el.src; img.alt = ''; img.decoding = 'sync';
  Object.assign(box.style, { left: `${p.box.x}px`, top: `${p.box.y}px`, width: `${p.box.w}px`, height: `${p.box.h}px`, borderRadius: `${p.radius}px` });
  Object.assign(img.style, { left: `${p.img.x - p.box.x}px`, top: `${p.img.y - p.box.y}px`, width: `${p.img.w}px`, height: `${p.img.h}px` });
  box.append(img);
  return box;
}

/** Cadrele de pe ecran, citite înainte de hotărâre; întoarce pornirea clipei, de chemat după ea. */
export function seriesMoment(winner: HTMLImageElement | null | undefined, others: readonly HTMLImageElement[], lqip?: string): () => void {
  if (!winner || !others.length || !canAnimate()) return () => {};
  const top = poseOf(winner);
  const rest = others.map(el => ({ el, p: poseOf(el) })).filter((x): x is { el: HTMLImageElement; p: Pose } => !!x.p && x.p.box.x < innerWidth && x.p.box.x + x.p.box.w > 0).slice(0, 8);
  if (!top || !rest.length) return () => {};
  const layer = document.createElement('div');
  layer.className = 'v40-series';
  layer.setAttribute('aria-hidden', 'true');
  const bg = document.createElement('i');
  bg.style.backgroundImage = `url("${lqip}")`;
  if (lqip) layer.append(bg);
  const piles = rest.map(x => copy(x.el, x.p)), hero = copy(winner, top);
  layer.append(...piles, hero);
  return () => {
    document.body.append(layer);
    // „Text mare” e `zoom` pe pagină: copiile sunt măsurate în pixeli de ecran.
    const zoom = layer.clientWidth ? layer.getBoundingClientRect().width / layer.clientWidth || 1 : 1;
    if (zoom !== 1) layer.style.zoom = String(1 / zoom);
    const total = GATHER + LEAVE;
    // Câștigătoarea devine o fotografie, puțin mai mică decât ecranul: sub ea se vede teancul.
    const S = .86, cx = top.box.x + top.box.w / 2, base = top.box.y + top.box.h / 2 + top.box.h * S / 2;
    piles.forEach((el, i) => {
      const b = rest[i].p.box, k = top.box.w * .36 / b.w;
      const side = i - (piles.length - 1) / 2;
      // Sub marginea de jos a câștigătoarei, ca un teanc abia ieșit de sub ea.
      const dx = cx + side * Math.min(46, top.box.w * .5 / piles.length) - (b.x + b.w / 2), dy = base + b.h * k * (.1 - Math.abs(side) * .05) - (b.y + b.h / 2), r = side * 6;
      el.animate([
        { transform: 'none', opacity: 1, easing: EASE },
        { transform: `translate(${dx}px, ${dy}px) rotate(${r}deg) scale(${k})`, opacity: 1, offset: GATHER / total, easing: 'cubic-bezier(.5, 0, .9, .5)' },
        { transform: `translate(${dx}px, ${dy + b.h * k * 1.3}px) rotate(${r * 2.4}deg) scale(${k * .86})`, opacity: 0 }
      ], { duration: total, fill: 'both' });
    });
    hero.style.borderRadius = '18px';
    hero.animate([{ transform: 'none' }, { transform: `scale(${S})` }], { duration: GATHER, fill: 'both', easing: EASE });
    const tick = window.setTimeout(() => haptic('tick'), GATHER);
    let gone = false;
    const end = () => {
      if (gone) return;
      gone = true;
      window.clearTimeout(tick); window.clearTimeout(timer);
      layer.style.pointerEvents = 'none';
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: OUT, fill: 'both', easing: 'ease-out' });
      window.setTimeout(() => layer.remove(), OUT);
    };
    const timer = window.setTimeout(end, total + 40);
    // Atingerea doar încheie clipa: ce e dedesubt nu s-a văzut încă, deci nu se apasă din greșeală.
    layer.addEventListener('pointerdown', e => { e.preventDefault(); end(); }, { once: true });
  };
}
