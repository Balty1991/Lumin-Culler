import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { intlTag, plural } from '../i18n';
import { haptic } from '../core/device';
import { isRecapVideoSupported } from '../core/recapVideoRender';
import { useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { useTr } from './context';
import { photoTime } from './days';
import { startOfDay } from '../core/todayDigest';
import { withoutHidden } from './hiddenPeople';
import { Icon } from './icons';
import { monthNeed } from './monthAlbum';
import { useLx } from './lxStore';
import { learnFromShare } from './signals';
import { canSharpen, SCREEN_SIZE, sharpUrl } from './sharp';
import { getDisplayUrl } from '../core/previewUrlCache';
import { loadGeo, peekGeo } from './sortFit';
import { StoryPreview } from './Story';
import { pickStory, shotOf, STORY_FADE, storyRhythm, storyZoom } from './storyMotion';
import { MIN_STORY_PHOTOS } from './storyVideo';
import { Thumb } from './Thumb';
import { useHoldAnalysis } from './useHoldAnalysis';
import { useLxPhotos } from './useLxPhotos';
import { closeWithTransition, landPhoto } from './viewTransition';

/**
 * lumin/StoryPlay.tsx
 * Povestea zilei (a lunii, a unui om), pe tot ecranul: pozele păstrate curg singure, fiecare
 * apropiindu-se încet de fețele din ea. Stânga / dreapta = înapoi / înainte, ținut apăsat = pauză,
 * tras în jos = închis. La capăt: o trimiți ca film sau deschizi albumul lunii. Fără sunet.
 *
 * Mișcarea e toată în Web Animations (transform, opacity): cât curge povestea, React nu redesenează
 * nimic; ceasul e chiar bara de sus, deci pauza le oprește pe toate odată.
 */
const HOLD_MS = 190;
const EASE = 'cubic-bezier(.3, 0, .3, 1)';
const still = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

export function StoryPlay() {
  const story = useLx(s => s.story);
  const photos = useLxPhotos();
  // Lista se fixează la deschidere: o poză hotărâtă sau citită între timp nu mută povestea sub ochi.
  const list = useMemo(() => {
    if (!story) return [];
    const byId = new Map(photos.map(p => [p.id, p]));
    return pickStory(story.ids.map(id => byId.get(id)).filter((p): p is PhotoView => !!p), story.first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story]);
  if (!story || !list.length) return null;
  // „24 decembrie” rămâne pe același rând.
  return <Player key={story.ids.join()} list={list} title={story.title.replace(/(\d) (\p{L})/u, '$1\u00a0$2')} sub={story.sub} />;
}

function Player({ list, title, sub }: { list: PhotoView[]; title: string; sub: string }) {
  useHoldAnalysis();
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const layerRef = useLayerA11y<HTMLDivElement>();
  const root = useRef<HTMLDivElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [{ at, from }, setAt] = useState<{ at: number; from: number | null }>({ at: 0, from: null });
  const [ended, setEnded] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sending, setSending] = useState(false);
  const beat = useMemo(() => storyRhythm(list.length), [list.length]);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [, geoTick] = useState(0);
  const shown = list[at];
  const state = useRef({ at, ended });
  state.current = { at, ended };

  useLayoutEffect(() => {
    const el = stage.current;
    const onSize = () => { if (el?.clientWidth) setSize({ w: el.clientWidth, h: el.clientHeight }); };
    onSize();
    window.addEventListener('resize', onSize);
    // Poza atinsă crește până umple ecranul, apoi povestea pleacă din ea.
    const first = el?.querySelector<HTMLElement>('.v40-slide.on'), img = first?.querySelector('img');
    const landed = el && first && img ? landPhoto(first, el, img) : null;
    root.current?.querySelector('.v40-black')?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
    if (!landed && !still()) first?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    const rest = window.setTimeout(() => document.body.classList.add('lx-viewer-open'), 480);
    return () => { window.removeEventListener('resize', onSize); window.clearTimeout(rest); document.body.classList.remove('lx-viewer-open'); };
  }, []);

  // Dimensiunile, fețele și poza clară, cu două înainte.
  useEffect(() => {
    let alive = true;
    for (const p of [list[at], list[at + 1], list[at + 2]]) {
      if (!p) continue;
      if (!peekGeo(p.id)) void loadGeo(p.id, p.edits).then(() => { if (alive) geoTick(n => n + 1); });
      if (canSharpen()) void sharpUrl(p.id, SCREEN_SIZE); else void getDisplayUrl(p.id).catch(() => null);
    }
    return () => { alive = false; };
  }, [at, list]);

  const go = useCallback((step: number) => {
    const { at: i, ended: end } = state.current;
    if (end) { if (step < 0) { setEnded(false); setAt({ at: i, from: null }); } return; }
    if (i + step >= list.length) { setEnded(true); return; }
    setAt({ at: Math.max(0, i + step), from: i + step < 0 ? null : i });
  }, [list.length]);
  const again = () => { setEnded(false); setAt({ at: 0, from: at }); };
  const close = useCallback(() => closeWithTransition(() => useLx.setState({ story: null }), list[state.current.at]?.id), [list]);

  // Ceasul: bara segmentului curent. Când se umple, vine poza următoare.
  const bar = useRef<HTMLElement | null>(null);
  const clock = useRef<Animation | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (ended || !bar.current?.animate) return;
    const a = bar.current.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: beat[at], fill: 'both' });
    clock.current = a;
    a.onfinish = () => go(1);
    return () => { a.onfinish = null; a.cancel(); clock.current = null; };
  }, [at, ended, beat, go, round]);

  const hold = useCallback((on: boolean) => {
    setPaused(on);
    for (const a of root.current?.getAnimations?.({ subtree: true }) ?? []) {
      if ((a.effect as KeyframeEffect | null)?.target?.closest('.v40-slide, .v40-story-bar')) { if (on) { if (a.playState === 'running') a.pause(); } else if (a.playState === 'paused') a.play(); }
    }
  }, []);
  useEffect(() => {
    // Ecranul stins sau altă aplicație deasupra: povestea așteaptă.
    const onHide = () => { if (document.hidden) hold(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [hold]);
  useEffect(() => { setPaused(false); }, [at, ended]);
  useEffect(() => { if (sending) hold(true); }, [sending, hold]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sending) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close, go, sending]);

  // Degetul: atingere, apăsare lungă, tragere în jos. Tragerea scrie direct pe scenă, fără React.
  const press = useRef<{ x: number; y: number; id: number; t: number; held: boolean; drag: boolean; was: boolean } | null>(null);
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (press.current) return;
    const p = { x: e.clientX, y: e.clientY, id: e.pointerId, held: false, drag: false, was: paused, t: 0 };
    p.t = window.setTimeout(() => { p.held = true; if (!ended) hold(true); }, HOLD_MS);
    press.current = p;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fără captură */ }
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current, el = stage.current;
    if (!p || p.id !== e.pointerId || !el) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (!p.drag) {
      if (dy < 14 || dy < Math.abs(dx) * 1.2) return;
      p.drag = true; window.clearTimeout(p.t);
      if (!ended) hold(true);
      document.body.classList.remove('lx-viewer-open');
      root.current?.setAttribute('data-drag', '');
    }
    const down = Math.max(0, dy);
    el.style.transition = 'none';
    el.style.transform = `translate3d(${dx}px, ${down}px, 0) scale(${1 - Math.min(.4, down / 1000)})`;
    const black = root.current?.querySelector<HTMLElement>('.v40-black');
    if (black) black.style.opacity = String(Math.max(.12, 1 - down / 340));
  };
  const onUp = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    window.clearTimeout(p.t);
    if (p.drag) {
      if (!cancelled && e.clientY - p.y > 110) { close(); return; }
      const el = stage.current, black = root.current?.querySelector<HTMLElement>('.v40-black');
      if (el) { el.style.transition = `transform .28s cubic-bezier(.2, .8, .2, 1)`; el.style.transform = ''; }
      if (black) black.style.opacity = '';
      window.setTimeout(() => { if (root.current?.isConnected) { root.current.removeAttribute('data-drag'); document.body.classList.add('lx-viewer-open'); } }, 300);
      if (!ended && !p.was) hold(false);
      return;
    }
    if (p.held || cancelled) { if (!ended && !p.was) hold(false); return; }
    const w = root.current?.getBoundingClientRect().width || innerWidth;
    const back = e.clientX < w * .32;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12) return;
    haptic('tick');
    go(back ? -1 : 1);
  };

  const share = () => {
    if (list.length >= MIN_STORY_PHOTOS && isRecapVideoSupported()) { setSending(true); return; }
    void useStore.getState().exportSelection('apps', list.map(p => p.id)).then(n => { if (n) void learnFromShare(list); });
  };
  // Luna în care au fost făcute cele mai multe poze din poveste; butonul apare doar când are din ce ieși un album.
  const month = useMemo(() => {
    if (!ended) return null;
    const months = new Map<string, number>();
    for (const p of list) { const d = new Date(photoTime(p)), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; months.set(k, (months.get(k) ?? 0) + 1); }
    const id = [...months].sort((a, b) => b[1] - a[1])[0][0];
    return monthNeed(withoutHidden(useStore.getState().photos), id) ? null : id;
  }, [ended, list]);
  const album = () => { useLx.setState({ story: null }); useLx.getState().openMonthAlbum(month); };

  const oneDay = new Set(list.map(p => startOfDay(photoTime(p)))).size === 1;
  const when = shown.capturedAt !== undefined && shown.capturedAtExact !== false
    ? new Date(shown.capturedAt).toLocaleString(intlTag(locale), oneDay ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const slides = [...new Set([from, at, at + 1])].filter((i): i is number => i !== null && i < list.length).sort((a, b) => a - b);

  return createPortal(
    <div className={`lx rc v40-story${ended ? ' ended' : ''}${paused ? ' paused' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={el => { root.current = el; layerRef(el); }}>
      <span className="v40-black" aria-hidden="true" />
      <div className="v40-stage" ref={stage} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={e => onUp(e, true)}>
        {slides.map(i => (
          <Slide key={`${list[i].id}`} photo={list[i]} index={i} role={i === at ? 'on' : i === from ? 'was' : 'next'} first={i === 0 && from === null} ms={beat[i]} size={size} geo={peekGeo(list[i].id)} />
        ))}
      </div>
      <span className="v40-story-shade" aria-hidden="true" />
      <div className="v40-story-top">
        <div className="v40-story-bar" aria-hidden="true">{list.map((p, i) => <i key={p.id}><b ref={i === at ? el => { bar.current = el; } : undefined} className={i < at || ended ? 'full' : ''} /></i>)}</div>
        <div className="v40-story-ctl">
          {!ended && <button className="v38-round" onClick={() => hold(!paused)} aria-label={tr(paused ? 'v40.wow.story.play' : 'v40.wow.story.pause')}><PauseIcon play={paused} /></button>}
          <button className="v38-round" onClick={close} aria-label={tr('lx.close')}><Icon name="x" size={22} /></button>
        </div>
      </div>
      {!ended && <button className="sr-only" onClick={() => go(-1)}>{tr('lx.viewer.prev')}</button>}
      {!ended && <button className="sr-only" onClick={() => go(1)}>{tr('lx.viewer.next')}</button>}
      <p className="sr-only" aria-live="polite">{tr('v40.wow.story.at', { index: at + 1, total: list.length })}</p>
      {!ended && at === 0 && <div className="v40-story-title"><h2>{title}</h2><p>{sub}</p></div>}
      {!ended && at > 0 && when && <p key={shown.id} className="v40-story-when">{when}</p>}
      {ended && (
        <div className="v40-story-end">
          <h2>{title}</h2>
          <p>{tr(plural(list.length, 'v40.wow.story.end.one', 'v40.wow.story.end'), { count: list.length })}</p>
          <button className="v38-cta" onClick={share}><Icon name="share" size={20} />{tr('v40.wow.story.send')}</button>
          <div className="v40-story-more">
            {month && <button onClick={album}><Icon name="book" size={20} />{tr('v40.wow.story.album')}</button>}
            <button onClick={() => { setRound(n => n + 1); again(); }}><Icon name="reset" size={20} />{tr('v40.wow.story.again')}</button>
          </div>
        </div>
      )}
      {sending && <StoryPreview ids={list.map(p => p.id)} title={title} subtitle={sub} onClose={() => setSending(false)} />}
    </div>,
    document.body
  );
}

function PauseIcon({ play }: { play: boolean }) {
  return <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={play ? 'M8 5.5v13l11-6.5z' : 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z'} /></svg>;
}

/** O poză din poveste. Mișcarea ei pornește când îi vine rândul și continuă și sub cea care urmează. */
const Slide = memo(function Slide({ photo: p, index, role, first, ms, size, geo }: {
  photo: PhotoView; index: number; role: 'on' | 'was' | 'next'; first: boolean; ms: number; size: { w: number; h: number }; geo: ReturnType<typeof peekGeo>;
}) {
  const el = useRef<HTMLDivElement>(null);
  const on = role === 'on';
  useLayoutEffect(() => {
    if (!on || !el.current?.animate) return;
    const list: Animation[] = [];
    if (!first) list.push(el.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: STORY_FADE, easing: 'ease-out' }));
    if (!still()) {
      const [a, b] = storyZoom(index);
      const move = el.current.querySelector('.v40-shot > div')?.animate([{ transform: `scale(${a})` }, { transform: `scale(${b})` }], { duration: ms + STORY_FADE + 200, easing: EASE, fill: 'both' });
      return () => { list.forEach(x => x.cancel()); void move; };
    }
    return () => list.forEach(x => x.cancel());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on]);
  const shot = shotOf(geo, size.w, size.h);
  return (
    <div ref={el} className={`v40-slide ${role}`}>
      {p.lqip && shot.height < .999 && <span className="v40-slide-bg" aria-hidden="true" style={{ backgroundImage: `url("${p.lqip}")` }} />}
      <div className="v40-shot" style={{ top: `${shot.top * 100}%`, height: `${shot.height * 100}%` }}>
        <div style={{ transformOrigin: `${shot.ox}% ${shot.oy}%`, ['--at' as string]: `${shot.x}% ${shot.y}%` } as CSSProperties}>
          <Thumb id={p.id} lqip={p.lqip} edits={p.edits} full />
        </div>
      </div>
    </div>
  );
});
