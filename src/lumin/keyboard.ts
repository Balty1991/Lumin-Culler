/**
 * lumin/keyboard.ts
 * Tastatura deschisă, o singură regulă pentru toată aplicația: bara de jos pleacă, foile stau deasupra
 * tastaturii, iar câmpul în care se scrie e adus la vedere împreună cu butonul lui (raportat cu filmare: numele
 * unui om se scria orb, cu bara de jos urcată între câmp și tastatură).
 *
 * Pe Android sunt două feluri de telefoane. La unele, pagina se micșorează (Capacitor SystemBars pune tastatura ca
 * margine sub WebView); la altele, tastatura stă peste pagină și pagina nu află. De aceea MainActivity spune
 * înălțimea ei (`cp-ime`), iar aici se socotește cât din pagină e chiar acoperit, după ce s-a așezat fereastra.
 */
export interface KeyboardInput {
  /** Cea mai mare înălțime văzută la lățimea asta (fără tastatură). */
  base: number;
  /** `window.innerHeight`. */
  inner: number;
  /** Marginea de jos a zonei vizibile, din `visualViewport` (offsetTop + height). */
  visible: number;
  /** Se scrie într-un câmp. */
  typing: boolean;
  /** De la Android, în px CSS: tastatura și toată fereastra. */
  ime?: number;
  windowHeight?: number;
}
/** O tastatură are cel puțin atât; sub, e bara browserului care vine și pleacă. */
const MIN_KEYBOARD = 120;

export function keyboardState(k: KeyboardInput): { open: boolean; cover: number } {
  const native = k.ime && k.windowHeight ? k.ime - Math.max(0, k.windowHeight - k.inner) : 0;
  const raw = Math.max(0, k.inner - k.visible, native);
  const cover = raw < 8 ? 0 : Math.round(raw);
  const open = (k.ime ?? 0) >= MIN_KEYBOARD || (k.typing && (k.base - k.inner >= MIN_KEYBOARD || cover >= MIN_KEYBOARD));
  return { open, cover: open ? cover : 0 };
}

/** Cu cât se derulează ca `box` să intre între `top` și `bottom`; dacă nu încape, contează câmpul din el. */
export function revealBy(box: { top: number; bottom: number }, field: { top: number; bottom: number }, top: number, bottom: number): number {
  const want = box.bottom - box.top <= bottom - top ? box : field;
  if (want.bottom > bottom) return want.bottom - bottom;
  if (want.top < top) return want.top - top;
  return 0;
}

const TEXTLESS = /^(button|checkbox|color|file|hidden|image|radio|range|reset|submit)$/i;
export function writable(el: Element | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
  if (el instanceof HTMLInputElement) return !el.disabled && !el.readOnly && !TEXTLESS.test(el.type);
  return el instanceof HTMLElement && el.isContentEditable;
}

function scrollerOf(el: HTMLElement): Element {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement)
    if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  // În aplicație derulează `body`, în browser fereastra.
  return document.body.scrollHeight > document.body.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(document.body).overflowY) ? document.body : document.scrollingElement ?? document.documentElement;
}

/** Sub ceas și sub rândul în care poate sta un mesaj: cât se scrie, mesajele vin sus (v40-critic.css). */
const topOf = (root: HTMLElement) => parseFloat(getComputedStyle(root).getPropertyValue('--safe-top')) || 0;

/** Pornită o dată, din LuminApp. Întoarce oprirea. */
export function watchKeyboard(): () => void {
  const root = document.documentElement;
  const base = new Map<number, number>();
  let native: { ime: number; windowHeight: number } | null = null;
  let timers: number[] = [];

  const reveal = () => {
    const el = document.activeElement;
    if (!writable(el) || !root.classList.contains('kb')) return;
    const cover = parseFloat(root.style.getPropertyValue('--kb')) || 0;
    const unit = Number(root.dataset.textScale) || 1;
    const bottom = window.innerHeight - cover * unit - 14, top = topOf(root) + 84;
    const group = el.closest<HTMLElement>('form, .confirm-dialog, [data-keyboard-group]') ?? el;
    const by = revealBy(group.getBoundingClientRect(), el.getBoundingClientRect(), top, bottom);
    if (Math.abs(by) > 1) scrollerOf(el).scrollBy({ top: by / unit, behavior: 'instant' });
  };
  const settle = () => {
    const w = window.innerWidth, inner = window.innerHeight, vv = window.visualViewport;
    base.set(w, Math.max(base.get(w) ?? 0, inner));
    const s = keyboardState({ base: base.get(w)!, inner, visible: vv && Math.abs(vv.scale - 1) < .01 ? vv.offsetTop + vv.height : inner, typing: writable(document.activeElement), ime: native?.ime, windowHeight: native?.windowHeight });
    root.classList.toggle('kb', s.open);
    root.classList.toggle('kb-over', s.cover > 0);
    if (s.cover) root.style.setProperty('--kb', `${s.cover / (Number(root.dataset.textScale) || 1)}px`); else root.style.removeProperty('--kb');
    if (s.open) requestAnimationFrame(reveal);
  };
  // Fereastra se micșorează la câteva zeci de ms după vestea de la Android: socotit pe loc, tastatura s-ar scădea de două ori.
  const plan = () => { for (const t of timers) window.clearTimeout(t); timers = [60, 220, 480].map(ms => window.setTimeout(settle, ms)); };
  const onIme = (e: Event) => { native = (e as CustomEvent<{ ime: number; windowHeight: number }>).detail; plan(); };

  settle();
  window.addEventListener('resize', plan);
  window.visualViewport?.addEventListener('resize', plan);
  window.addEventListener('cp-ime', onIme);
  document.addEventListener('focusin', plan);
  document.addEventListener('focusout', plan);
  return () => {
    for (const t of timers) window.clearTimeout(t);
    window.removeEventListener('resize', plan);
    window.visualViewport?.removeEventListener('resize', plan);
    window.removeEventListener('cp-ime', onIme);
    document.removeEventListener('focusin', plan);
    document.removeEventListener('focusout', plan);
    root.classList.remove('kb', 'kb-over'); root.style.removeProperty('--kb');
  };
}
