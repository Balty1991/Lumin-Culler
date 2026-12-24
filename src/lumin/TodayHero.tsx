import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { PhotoView } from '../state/store';
import { useLx } from './lxStore';
import { useTr } from './context';
import { Icon } from './icons';
import { Thumb } from './Thumb';
import { listPhotosInRange, readGalleryDateRange, readGalleryOverview, readPhotoFiles } from '../core/nativeMediaLibrary';

/**
 * lumin/TodayHero.tsx
 * Poza zilei cu răspunsul la „ce am de făcut acum?”: o propoziție, banda de poze, un buton.
 * Două așezări, nu una colorată altfel: noaptea, poza umple ecranul și textul stă pe ea;
 * ziua, o pagină de album (hârtie, titlu mare, colaj).
 */
export interface HeroCopy {
  /** Prima propoziție (cifra zilei). */
  title: string;
  /** A doua, în culoare: ce urmează. */
  accent?: string;
  sub?: string;
  cta?: { label: string; go: () => void };
  /** Titlul pentru pagina de album, când spune altfel decât cel de peste poză. */
  paper?: { title: string; accent?: string; cta?: string };
}

/** Tema de pe ecran (nu setarea: „auto” se schimbă singură la 7:00 și 20:00). */
export function useLightTheme(): boolean {
  return useSyncExternalStore(cb => {
    const mo = new MutationObserver(cb);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, () => document.documentElement.getAttribute('data-theme') === 'light', () => false);
}

/**
 * Noaptea, la capătul de sus al paginii, poza urcă până sub bara de stare. Imediat ce derulezi,
 * fâșia plină de acolo revine (lumin.css, .lx-main::before): textul nu trece printre iconițe.
 */
function TopMark() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => { document.body.toggleAttribute('data-hero-top', e.isIntersecting); });
    io.observe(ref.current);
    return () => { io.disconnect(); document.body.removeAttribute('data-hero-top'); };
  }, []);
  return <span ref={ref} className="v38-top-mark" aria-hidden="true" />;
}

function Text({ copy, light }: { copy: HeroCopy; light: boolean }) {
  const title = light ? copy.paper?.title ?? copy.title : copy.title;
  const accent = light && copy.paper ? copy.paper.accent : copy.accent;
  return (
    <>
      <h1 className="v38-hero-title">{title}{accent && <>{' '}<em>{accent}</em></>}</h1>
      {copy.sub && <p className="v38-hero-sub">{copy.sub}</p>}
    </>
  );
}

function Cta({ copy, light }: { copy: HeroCopy; light: boolean }) {
  if (!copy.cta) return null;
  return <button className="v38-cta" onClick={copy.cta.go}>{(light && copy.paper?.cta) || copy.cta.label}</button>;
}

const STRIP = 5;

/** Povestea din pozele eroului: pornește din poza mare. Fără destule poze, poza mare se deschide simplu. */
export interface HeroStory { label: string; go: () => void }

const Play = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>;

export function PhotoHero({ copy, date, cover, strip, extra, story, short = false }: {
  copy: HeroCopy; date: string; cover: PhotoView | null; strip: readonly PhotoView[]; extra?: ReactNode; story?: HeroStory; short?: boolean;
}) {
  const tr = useTr();
  const light = useLightTheme();
  const all = cover ? [cover, ...strip.filter(p => p.id !== cover.id)] : [...strip];
  const open = (id: string) => useLx.getState().openViewer(all.map(p => p.id), Math.max(0, all.findIndex(p => p.id === id)));
  const see = tr('v38.azi.seePhoto');
  if (light) {
    const shots = all.slice(0, 3);
    return (
      <section className="v38-hero paper">
        <p className="v38-hero-date">{date}</p>
        <Text copy={copy} light />
        {shots.length > 0 && (
          <div className="v38-collage" data-n={shots.length}>
            {shots.map((p, k) => (
              <button key={p.id} onClick={() => (k === 0 && story ? story.go() : open(p.id))} aria-label={k === 0 && story ? story.label : `${see} ${k + 1}`}>
                <Thumb id={p.id} lqip={p.lqip} edits={p.edits} full={k === 0} sharp={k > 0} />
                {k === 0 && story && <span className="v40-play" aria-hidden="true"><Play />{story.label}</span>}
                {k === shots.length - 1 && all.length > shots.length && <span className="v38-more-n" aria-hidden="true">+{all.length - shots.length}</span>}
              </button>
            ))}
          </div>
        )}
        <Cta copy={copy} light />
        {extra}
      </section>
    );
  }
  const row = strip.slice(0, STRIP);
  return (
    <section className={`v38-hero dark${short ? ' short' : ''}${cover ? '' : ' bare'}`}>
      <TopMark />
      {cover && (
        <button className="v38-hero-media" onClick={() => (story ? story.go() : open(cover.id))} aria-label={story?.label ?? see}>
          <Thumb key={cover.id} id={cover.id} lqip={cover.lqip} edits={cover.edits} full />
        </button>
      )}
      <span className="v38-hero-shade" aria-hidden="true" />
      <p className="v38-hero-date">{date}</p>
      <div className="v38-hero-body">
        {story && cover && <button className="v40-play" onClick={story.go}><Play />{story.label}</button>}
        <Text copy={copy} light={false} />
        {row.length > 1 && (
          <div className="v38-strip">
            {row.map((p, k) => (
              <button key={p.id} onClick={() => open(p.id)} aria-label={`${see} ${k + 1}`}>
                <Thumb id={p.id} lqip={p.lqip} edits={p.edits} />
                {k === STRIP - 1 && strip.length > STRIP && <span className="v38-more-n" aria-hidden="true">+{strip.length - STRIP}</span>}
              </button>
            ))}
          </div>
        )}
        <Cta copy={copy} light={false} />
        {extra}
      </div>
    </section>
  );
}

export interface Glimpse { total: number; year: number | null; month: number; urls: string[] }
/**
 * Primul minut după instalare: cât se descarcă motoarele, omul vede deja galeria lui — câte
 * poze are, de când, câte a făcut luna asta și ultimele nouă. Fără analiză: doar lista
 * galeriei. Tace dacă telefonul nu răspunde sau accesul nu e dat.
 */
export function useGlimpse(enabled: boolean): Glimpse | null {
  const [info, setInfo] = useState<Glimpse | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const made: string[] = [];
    void (async () => {
      const now = Date.now();
      const [overview, range, recent] = await Promise.all([readGalleryOverview(), readGalleryDateRange(), listPhotosInRange(now - 30 * 86_400_000, now + 1)]);
      if (!overview.granted || overview.totalCount < 1) return;
      const latest = [...recent.photos].sort((a, b) => b.capturedAt - a.capturedAt).slice(0, 9);
      const files = latest.length ? await readPhotoFiles(latest).catch(() => []) : [];
      if (!alive) return;
      for (const f of files) made.push(URL.createObjectURL(f.file));
      setInfo({ total: overview.totalCount, year: range.earliestMs ? new Date(range.earliestMs).getFullYear() : null, month: recent.photos.length, urls: [...made] });
    })().catch(() => undefined);
    return () => { alive = false; for (const u of made) URL.revokeObjectURL(u); };
  }, [enabled]);
  return enabled ? info : null;
}

/**
 * Eroul fără o poză a zilei: galeria necitită și citirea în curs. Peretele de nouă locuri se
 * umple cu pozele omului pe măsură ce apar; locurile goale rămân rame, nu un ecran gol.
 */
export function WallHero({ copy, date, photos, urls, progress }: {
  copy: HeroCopy; date: string; photos: readonly PhotoView[]; urls?: readonly string[]; progress?: { done: number; total: number };
}) {
  const light = useLightTheme();
  const tiles: ReactNode[] = photos.length
    ? photos.slice(0, 9).map(p => <span key={p.id} className="v38-wall-tile in"><Thumb id={p.id} lqip={p.lqip} edits={p.edits} /></span>)
    : (urls ?? []).slice(0, 9).map(u => <span key={u} className="v38-wall-tile in"><img src={u} alt="" decoding="async" /></span>);
  // Încă nimic de arătat și nimic în lucru: trei fotografii goale, așezate ca într-un album.
  const blank = !tiles.length && !progress;
  while (!blank && tiles.length < 9) tiles.push(<span key={`gol-${tiles.length}`} className="v38-wall-tile" />);
  const wall = blank
    ? <div className="v38-prints" aria-hidden="true"><span><Icon name="clock" size={30} /></span><span><Icon name="smile" size={30} /></span><span><Icon name="heart" size={34} /></span></div>
    : <div className="v38-wall" aria-hidden="true">{tiles}</div>;
  const pct = progress && progress.total > 0 ? Math.min(1, progress.done / progress.total) : 0;
  return (
    <section className={`v38-hero ${light ? 'paper' : 'dark'} wall`}>
      {!light && <><TopMark />{wall}<span className="v38-hero-shade" aria-hidden="true" /></>}
      <p className="v38-hero-date">{date}</p>
      <div className="v38-hero-body">
        <Text copy={copy} light={light} />
        {light && wall}
        {progress && progress.total > 0 && (
          <div className="v38-progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}><i style={{ transform: `scaleX(${pct})` }} /></div>
        )}
        <Cta copy={copy} light={light} />
      </div>
    </section>
  );
}
