import { byShow, flaw } from './beauty';
import { coverable } from './coverable';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { intlTag, plural } from '../i18n';
import { formatBytes, freedSummary } from '../core/freedSpace';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { holdCleanupOffer } from '../state/lastTrash';
import { settleFreeCleanup, useStore, type PhotoView } from '../state/store';
import { useLayerA11y } from '../ui/useLayerA11y';
import { haptic } from '../core/device';
import { useTr } from './context';
import { useLx } from './lxStore';
import { Icon } from './icons';
import { Thumb } from './Thumb';
import { readFreeCleanupStatus } from './freeCleanupStatus';
import { renderFreedCard, shareCard } from './shareCards';
import { CleanPreviewSheet } from './CleanPreviewSheet';
import { BurstTidySheet, TidyDoneCard, tidyGroups, type TidyDone } from './BurstTidy';
import { cleanCategories, CLEAN_ORDER, isFreeKind, useCopies, type CleanCategory, type CleanKind } from './cleanCategories';
import './v38-galerie.css';

/**
 * lumin/CleanPath.tsx
 * Curățenia ca un singur drum: sus cât poți elibera acum și „Începe”; dedesubt categoriile, fiecare
 * cu pozele ei. „Începe” le ia pe rând: vezi pozele, atingi ce vrei să rămână, muți restul în coș
 * sau sari peste. La final, cât s-a eliberat de fapt (din jurnalul core/freedSpace.ts, nu o estimare).
 * Nimic nu pleacă fără foaia cu pozele și fără confirmarea Android.
 */
export function useCleanPath(photos: readonly PhotoView[]) {
  const { dupes, review } = useCopies(photos);
  const native = isNativeMediaLibraryAvailable();
  const cats = useMemo(() => cleanCategories(photos, native ? dupes : []), [photos, dupes, native]);
  const groups = useMemo(() => tidyGroups(photos), [photos]);
  return { cats, groups, review: native ? review : [] };
}

const TITLE: Record<CleanKind, string> = {
  series: 'v38.gal.clean.series', dupes: 'lx.clean.dupes.title', blurry: 'lx.blurry.title',
  shots: 'lx.clean.shots.title', rejected: 'v38.gal.clean.rejected'
};

interface Flow {
  kinds: CleanKind[];
  at: number;
  /** Pornit din „Începe” (cu pași) sau dintr-o singură categorie. */
  guided: boolean;
  /** Totalul din jurnal la pornire: diferența de la final e ce s-a eliberat. */
  before: number;
  deleted: number;
  /** Drumul întreg e O curățenie a lunii: poarta se trece o dată, socoteala se face la final. */
  armed: boolean;
  monthly: number;
}

/** Sub atât, cifra mare e câte poze, nu cât spațiu: „1 MB” cât ecranul nu convinge pe nimeni (raportat cu filmare). */
const BIG_SPACE = 20 * 1024 * 1024;

/** Pozele de sus, câte una din fiecare listă: clare și luminate întâi, cu oameni înainte; cele negre sau capturile, niciodată. */
export function pickBackdrop(lists: readonly (readonly PhotoView[])[], max = 6): PhotoView[] {
  const tells = (p: PhotoView) => coverable(p) && (p.exposure ?? 50) >= 15 && (p.exposure ?? 50) <= 92;
  const pools = lists.map(l => l.slice(0, 60).filter(tells).sort((a, b) => Number((b.faceCount ?? 0) > 0) - Number((a.faceCount ?? 0) > 0) || byShow(a, b)));
  const out: PhotoView[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < max && i < max; i++) for (const l of pools) {
    const p = l[i], key = p && (p.groupId || p.id);
    if (p && out.length < max && !seen.has(key)) { seen.add(key); out.push(p); }
  }
  // Mozaicul începe cu poza cea mai bună: ea e cea mare.
  const best = [...out].sort((a, b) => flaw(a) - flaw(b) || Number((b.faceCount ?? 0) > 0) - Number((a.faceCount ?? 0) > 0) || byShow(a, b))[0];
  return best ? [best, ...out.filter(p => p !== best)] : out;
}

/** Fundalul de sus: chiar pozele despre care vorbește cifra, întâi cele din serii și de la „Nu păstrez”. */
function Backdrop({ cats, leaders }: { cats: readonly CleanCategory[]; leaders: readonly PhotoView[] }) {
  const shown = useMemo(() => {
    const lists = (['series', 'rejected', 'blurry', 'dupes', 'shots'] as CleanKind[]).map(k => cats.find(c => c.kind === k)!.list);
    const own = pickBackdrop(lists);
    // Doar poze negre de scos: mozaicul rămâne al momentelor cu mai multe cadre, cu poze care se văd.
    return own.length ? own : pickBackdrop([leaders]);
  }, [cats, leaders]);
  // Nimic care să spună ceva (doar poze negre sau capturi): mai bine fără poză.
  if (!shown.length) return null;
  return (
    // Șase, trei, două sau una: un mozaic cu locuri goale arăta neterminat.
    <div className={`v38-clean-bg n${shown.length === 6 ? 6 : Math.min(3, shown.length)}`} aria-hidden="true">
      {(shown.length === 6 ? shown : shown.slice(0, 3)).map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}
    </div>
  );
}

export function CleanPath({ photos, path, onSeeTrashed, footer, only }: {
  photos: readonly PhotoView[];
  path: ReturnType<typeof useCleanPath>;
  onSeeTrashed: () => void;
  /** Sub cifra de sus: pe ce e calculată (după prima privire). */
  footer?: React.ReactNode;
  /** După prima privire, pasul principal e citirea întreagă; „Începe” devine a doua alegere. */
  only?: React.ReactNode;
}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const premiumLocked = useStore(s => s.premiumLocked);
  const { cats, groups, review } = path;
  const [flow, setFlow] = useState<Flow | null>(null);
  const [busy, setBusy] = useState(false);
  const [tidied, setTidied] = useState<TidyDone | null>(null);
  const [finale, setFinale] = useState<{ bytes: number; count: number } | null>(null);
  // Citită la fiecare randare: o curățenie mare tocmai făcută schimbă starea lunii.
  const month = readFreeCleanupStatus();
  const monthClosed = premiumLocked && month.state === 'used';

  const byKind = new Map(cats.map(c => [c.kind, c]));
  const has = (k: CleanKind) => (k === 'series' ? groups.length > 0 : byKind.get(k)!.list.length > 0);
  const present = CLEAN_ORDER.filter(has);
  // „Acum” = ce chiar se poate acum: cu luna folosită, ce ține de ea se spune separat.
  const open = present.filter(k => isFreeKind(k) || !monthClosed);
  const sum = (ks: readonly CleanKind[]) => ks.reduce((a, k) => { const c = byKind.get(k)!; return { count: a.count + c.list.length, bytes: a.bytes + c.bytes }; }, { count: 0, bytes: 0 });
  const now = sum(open);
  const later = sum(present.filter(k => !open.includes(k)));
  // În fundal doar pozele despre care vorbește cifra; la „alege din serii”, primele cadre ale lor.
  const leaders = useMemo(() => groups.map(g => g[1][0]), [groups]);
  const backdrop = useMemo(() => {
    const counted = cats.map(c => (monthClosed && !isFreeKind(c.kind) ? { ...c, list: [] } : c));
    return counted.some(c => c.list.length) ? counted : cats.map(c => (c.kind === 'series' ? { ...c, list: groups.map(g => g[1][0]) } : c));
  }, [cats, groups, monthClosed]);
  const size = (b: number, n: number) => (b > 0 ? formatBytes(b, locale) : tr('lx.clean.heroCount', { count: n }));

  const finish = useCallback((f: Flow | null) => {
    setFlow(null);
    if (f?.armed) settleFreeCleanup(f.monthly);
    if (f && f.deleted > 0) setFinale({ count: f.deleted, bytes: Math.max(0, freedSummary().total - f.before) });
  }, []);
  const next = useCallback((f: Flow) => (f.at + 1 < f.kinds.length ? setFlow({ ...f, at: f.at + 1 }) : finish(f)), [finish]);
  const start = (kinds: CleanKind[], guided: boolean) => { haptic('tick'); setFlow({ kinds, at: 0, guided, before: freedSummary().total, deleted: 0, armed: false, monthly: 0 }); };
  // Ce alegi din serii ajunge la „Nu păstrez”: drumul se termină mereu acolo.
  const begin = () => start(CLEAN_ORDER.filter(k => open.includes(k) || (k === 'rejected' && open.includes('series'))), true);

  const occupied = flow !== null || finale !== null;
  useEffect(() => { holdCleanupOffer(occupied); return () => holdCleanupOffer(false); }, [occupied]);

  const kind = flow ? flow.kinds[flow.at] : null;
  const current = kind ? byKind.get(kind)! : null;
  // Cât pleacă pozele, lista lor se golește în magazin: foaia arată mai departe ce ai confirmat.
  const frozen = useRef<PhotoView[]>([]);
  const empty = kind !== null && !has(kind);
  // Un pas rămas fără poze (de ex. neclarele care au plecat odată cu seria lor) se sare singur.
  useEffect(() => { if (flow && empty && !busy) next(flow); }, [flow, empty, busy, next]);

  const trash = async (ids: string[]) => {
    if (!flow || !kind) return;
    if (!ids.length) { next(flow); return; }
    const st = useStore.getState();
    // Poarta deschisă lasă foaia deschisă sub panou (val 9, Y1-6): după plată, omul e înapoi în foaie.
    const monthly = !isFreeKind(kind);
    if (monthly && !flow.armed && st.gatePremium('cleanup')) return;
    frozen.current = current?.list ?? [];
    setBusy(true);
    let gone = 0;
    let cancelled = true;
    try {
      // Toate pozele tocmai s-au văzut în foaie, cu „păstreaz-o”: nu mai vine încă o listă de confirmat.
      const r = kind === 'rejected' ? await st.deleteRejectedPhotos(ids, { justSeen: true }) : await st.trashPhotos(ids, { justSeen: true });
      gone = r.cancelled ? 0 : r.deleted;
      cancelled = r.cancelled;
      // Au plecat toate: rezultatul îl spune finalul. Orice altceva (favorite rămase, poze sărite) rămâne scris.
      if (gone === ids.length) st.clearNotice();
    } finally {
      setBusy(false);
      const f: Flow = { ...flow, deleted: flow.deleted + gone, armed: flow.armed || monthly, monthly: flow.monthly + (monthly ? gone : 0) };
      // Renunțat în fereastra Android: în drum rămâi la același pas; altfel foaia se închide, ca până acum.
      if (cancelled && flow.guided) setFlow(f); else next(f);
    }
  };

  const eyebrow = flow?.guided ? tr('v38.gal.clean.step', { step: flow.at + 1, total: flow.kinds.length }) : undefined;
  const row = (k: CleanKind) => {
    const c = byKind.get(k)!;
    const all = k === 'series' ? (c.list.length ? c.list : leaders) : c.list;
    // Doar negre? Atunci ele sunt rândul; altfel, în față stă una care se vede.
    const seen = all.filter(p => (p.exposure ?? 50) >= 15), pics = seen.length ? seen : all;
    const extra = c.list.length;
    return (
      <button key={k} type="button" className="v38-cat" data-kind={k} onClick={() => start([k], false)}>
        <span className={pics.length > 1 ? 'v38-cat-pic more' : 'v38-cat-pic'} aria-hidden="true">
          {pics.slice(0, 2).reverse().map(p => <Thumb key={p.id} id={p.id} lqip={p.lqip} edits={p.edits} />)}
        </span>
        <span className="v38-cat-text">
          <b>{tr(TITLE[k])}</b>
          <small>{k === 'series'
            ? [tr('v38.gal.clean.seriesSub', { count: groups.length }), extra > 0 ? tr('v38.gal.clean.extra', { count: extra }) : ''].filter(Boolean).join(' · ')
            : tr('lx.clean.heroCount', { count: extra })}</small>
        </span>
        {c.bytes > 0 && <span className="v38-cat-size">{formatBytes(c.bytes, locale)}</span>}
        <span className="lx-chev" aria-hidden="true">›</span>
      </button>
    );
  };
  const free = present.filter(isFreeKind);
  const monthly = present.filter(k => !isFreeKind(k));

  return (
    <>
      {present.length > 0 && (
        <section className="v38-clean-hero">
          <Backdrop cats={backdrop} leaders={leaders} />
          <div className="v38-clean-shade" aria-hidden="true" />
          <div className="v38-clean-ov">
            {now.count > 0 ? (
              <>
                {now.bytes >= BIG_SPACE ? (
                  <>
                    <span className="v38-eyebrow">{tr('lx.clean.heroEyebrow')}</span>
                    <span className="v38-big">{size(now.bytes, now.count)}</span>
                    <span className="v38-lead">{tr('v38.gal.clean.heroSub', { count: now.count })}</span>
                  </>
                ) : (
                  <>
                    <span className="v38-big text">{tr(plural(now.count, 'v401.clean.count.one', 'v401.clean.count'), { count: now.count })}</span>
                    <span className="v38-lead">{now.bytes > 0 ? tr('v401.clean.sub', { size: size(now.bytes, now.count) }) : tr('v401.clean.sub.none')}</span>
                  </>
                )}
              </>
            ) : open.length > 0 ? (
              <>
                <span className="v38-big text">{tr(plural(groups.length, 'v38.gal.clean.seriesOnly.one', 'v38.gal.clean.seriesOnly'), { count: groups.length })}</span>
                <span className="v38-lead">{tr('v38.gal.clean.seriesOnlySub')}</span>
              </>
            ) : month.state === 'used' && (
              <>
                <span className="v38-big text">{tr('v38.gal.clean.usedTitle')}</span>
                <span className="v38-lead">{tr('v38.gal.clean.later', { size: size(later.bytes, later.count), date: month.refreshOn.toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' }) })}</span>
              </>
            )}
            {footer}
            {only}
            {open.length > 0
              ? <button type="button" className={only ? 'v38-ghost' : 'rc-pill v38-main'} onClick={begin}>{tr('lx.clean.start')}</button>
              : <button type="button" className="rc-pill v38-main" onClick={() => useStore.getState().gatePremium('cleanup')}>{tr('v38.gal.clean.seePro')}</button>}
          </div>
        </section>
      )}
      {tidied && <TidyDoneCard done={tidied} onClear={() => setTidied(null)} />}
      {free.length > 0 && (
        <section className="v38-cats">
          <header><h2>{tr('v38.gal.clean.freeHead')}</h2><p>{tr('v38.gal.clean.freeSub')}</p></header>
          {free.map(row)}
        </section>
      )}
      {(monthly.length > 0 || review.length > 0) && (
        <section className="v38-cats">
          {monthly.length > 0 && (
            <header>
              <h2>{tr(premiumLocked ? 'v38.gal.clean.monthHead' : 'v38.gal.clean.foundHead')}</h2>
              {premiumLocked && <p>{month.state === 'used'
                ? tr('v38.gal.clean.monthUsed', { date: month.refreshOn.toLocaleDateString(intlTag(locale), { day: 'numeric', month: 'long' }) })
                : tr('v38.gal.clean.monthFree')}</p>}
            </header>
          )}
          {monthly.map(row)}
          {/* Copii fără dovadă completă: se privesc una câte una, nu se scot în bloc. */}
          {review.length > 0 && (
            <button type="button" className="v38-cat" data-kind="review" onClick={() => useLx.getState().openViewer(review, 0)}>
              <span className="v38-cat-pic" aria-hidden="true"><Thumb id={review[0]} /></span>
              <span className="v38-cat-text"><b>{tr('lx.clean.review.title')}</b><small>{tr('lx.clean.reviewSub')}</small></span>
              <span className="v38-cat-size">{review.length}</span>
              <span className="lx-chev" aria-hidden="true">›</span>
            </button>
          )}
        </section>
      )}

      {flow && kind === 'series' && !empty && (
        <BurstTidySheet groups={groups} eyebrow={eyebrow} onClose={() => finish(flow)} onSkip={flow.guided ? () => next(flow) : undefined}
          onDone={d => { setTidied(d); next(flow); }} />
      )}
      {flow && current && kind !== 'series' && (!empty || busy) && (
        <CleanPreviewSheet key={kind} title={tr(TITLE[kind!])} eyebrow={eyebrow} list={busy ? frozen.current : current.list} busy={busy}
          note={premiumLocked ? tr(isFreeKind(kind!) ? 'v38.gal.clean.noteFree' : 'v38.gal.clean.noteMonth') : undefined}
          onClose={() => finish(flow)} onSkip={flow.guided ? () => next(flow) : undefined} onTrash={ids => void trash(ids)} />
      )}
      {finale && <CleanFinale {...finale} photos={photos} onClose={() => setFinale(null)} onSeeTrashed={() => { setFinale(null); onSeeTrashed(); }} />}
    </>
  );
}

/** Finalul: ce s-a eliberat de fapt, peste o poză care a rămas. */
export function CleanFinale({ bytes, count, photos, onClose, onSeeTrashed }: {
  bytes: number; count: number; photos: readonly PhotoView[]; onClose: () => void; onSeeTrashed: () => void;
}) {
  const tr = useTr();
  const locale = useStore(s => s.locale);
  const layer = useLayerA11y<HTMLDivElement>();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    haptic('confirm');
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [kept] = useState(() => photos.filter(p => p.status === 'selected' && !p.aside)
    .reduce<PhotoView | null>((a, p) => (!a || p.aiScore > a.aiScore ? p : a), null));
  const size = bytes > 0 ? formatBytes(bytes, locale) : null;
  const share = () => {
    const detail = tr('v38.gal.clean.doneSub', { count });
    void renderFreedCard(size!, detail, tr('lx.share.cta')).then(blob => {
      if (blob) void shareCard(blob, `cherrypic-eliberat-${Date.now()}.jpg`, detail, tr('lx.share.cta'));
    });
  };
  return createPortal(
    <div ref={layer} className="lx rc v38-finale" role="dialog" aria-modal="true" aria-label={tr('v38.gal.clean.done')}>
      {kept && <div className="v38-finale-bg" aria-hidden="true"><Thumb id={kept.id} lqip={kept.lqip} edits={kept.edits} full /></div>}
      <div className="v38-finale-shade" aria-hidden="true" />
      <div className="v38-finale-ov">
        <span className="v38-eyebrow">{tr('v38.gal.clean.done')}</span>
        <span className="v38-big">{size ?? tr('lx.clean.heroCount', { count })}</span>
        <p className="v38-lead">{tr('v38.gal.clean.doneSub', { count })}</p>
        <button type="button" className="rc-pill v38-main" data-back onClick={onClose}>{tr('lx.gallery.done')}</button>
        <div className="v38-finale-links">
          <button type="button" onClick={onSeeTrashed}>{tr('v38.gal.clean.seeTrashed')}</button>
          {size && <button type="button" onClick={share}><Icon name="share" size={16} /> {tr('lx.freed.share')}</button>}
        </div>
      </div>
    </div>,
    document.body
  );
}
