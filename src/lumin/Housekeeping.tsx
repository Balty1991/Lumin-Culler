import { useEffect, useMemo, useState } from 'react';
import { useLxPhotos } from './useLxPhotos';
import { db } from '../core/db';
import { findExactDuplicates, identicalDuplicateSets } from '../core/exactDuplicates';
import { findNearCopies } from '../core/nearCopies';
import { formatBytes } from '../core/freedSpace';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { settleFreeCleanup, useStore, type PhotoView } from '../state/store';
import { useTr } from './context';
import { useLx } from './lxStore';
import { BulkCleanButton } from './BulkClean';
import { CleanPreviewSheet } from './CleanPreviewSheet';
import { photoTime } from './days';
import { monthLabel } from './format';
import { monthStart } from './coverage';

/**
 * lumin/Housekeeping.tsx
 * Curățenia pe care o face Lumi pentru tine:
 * - lunară: ce a rămas la „Nu azi” în lunile trecute, cu spațiul pe care îl eliberezi;
 * - acțiuni separate, fiecare cu locul ei: duplicatele DOVEDITE identice
 *   (SHA-256) se scot dintr-o atingere; copiile fără dovadă și cele apropiate
 *   au rândul lor de revizuire (le privești, nu se scot în masă); capturile de
 *   ecran mai vechi de 30 de zile au acțiunea lor. Nimic din ce ai păstrat nu
 *   intră aici.
 * Redesign C+D (etapa 0): Duplicatele și Capturile se afișează ca plăci
 * (.rc-tile, placa întreagă e butonul); luna trecută rămâne rând-listă sub
 * plăci. Doar prezentarea s-a schimbat — mulțimile, acțiunile și poarta de
 * certitudine sunt aceleași.
 * Etapa 0b: plăcile care șterg (Duplicate, Capturi) NU mai trimit direct la
 * coș — deschid întâi foaia de previzualizare (CleanPreviewSheet) cu pozele
 * categoriei, iar butonul „Mută în coș" din foaie cheamă același cleanRow.
 * „De verificat" a devenit și el placă (a treia în grilă), cu același
 * comportament ca rândul vechi: deschide vizualizatorul, nu șterge.
 * Totul trece prin confirmarea Android și ajunge în coșul galeriei.
 */
const DAY = 86_400_000;
const bytes = (list: readonly PhotoView[]) => list.reduce((s, p) => s + (p.sizeBytes ?? 0), 0);

/**
 * Împărțirea pozelor de scos pe cele două rânduri, din aceleași mulțimi pe care
 * le calcula rândul unic de dinainte (capturi vechi, copii identice, copii din
 * mesaje) — nu se recalculează nimic altfel, doar se separă.
 *
 * REGULA DE APARTENENȚĂ: o poză apare într-un SINGUR rând. Copiile au
 * întâietate: o captură care e și copia altei poze stă la Duplicate, nu la
 * Capturi — rândul Capturi rămâne doar cu capturile care nu sunt copii ale
 * nimănui. Uniunea celor două rânduri e exact mulțimea veche a „gunoiului
 * sigur”, deci cele două acțiuni împreună scot aceleași poze ca înainte.
 */
export function splitJunkRows(
  oldShotIds: readonly string[],
  dupeIds: readonly string[],
  chatCopyIds: readonly string[]
): { dupeRow: string[]; shotRow: string[] } {
  const dupeRow = [...new Set([...dupeIds, ...chatCopyIds])];
  const inDupes = new Set(dupeRow);
  return { dupeRow, shotRow: oldShotIds.filter(id => !inDupes.has(id)) };
}

export function Housekeeping() {
  const tr = useTr();
  const photos = useLxPhotos();
  const locale = useStore(s => s.locale);
  const deleteRejectedPhotos = useStore(s => s.deleteRejectedPhotos);
  const trashPhotos = useStore(s => s.trashPhotos);
  const [dupes, setDupes] = useState<string[]>([]);
  // Rândul de revizuire (val 4, regula B3): copii fără dovadă SHA-256 + copii
  // apropiate — se privesc una câte una, nu se scot dintr-o atingere.
  const [reviewIds, setReviewIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Etapa 0b: care categorie e deschisă în foaia de previzualizare (sau niciuna).
  const [preview, setPreview] = useState<'dupes' | 'shots' | null>(null);

  // Lunile trecute: cea mai recentă lună încheiată cu poze la „Nu azi”.
  const month = useMemo(() => {
    const now = monthStart(Date.now());
    const byMonth = new Map<number, PhotoView[]>();
    for (const p of photos) {
      if (p.status !== 'rejected' || !p.mediaUri) continue;
      const m = monthStart(photoTime(p));
      if (m >= now) continue;
      byMonth.set(m, [...(byMonth.get(m) ?? []), p]);
    }
    const latest = [...byMonth.keys()].sort((a, b) => b - a)[0];
    return latest === undefined ? null : { start: latest, list: byMonth.get(latest)! };
  }, [photos]);

  const oldShots = useMemo(() => photos.filter(p => p.aside === 'screenshot' && p.status !== 'selected' && p.mediaUri && photoTime(p) < Date.now() - 30 * DAY), [photos]);

  useEffect(() => {
    let alive = true;
    void db.photos.toArray().then(rows => {
      const hash = new Map(rows.map(r => [r.id, r.dHash]));
      const sha = new Map(rows.map(r => [r.id, r.sha256]));
      const candidates = photos.filter(p => p.mediaUri && hash.get(p.id)).map(p => ({
        id: p.id, dHash: hash.get(p.id)!, sizeBytes: p.sizeBytes, sha256: sha.get(p.id), fileName: p.fileName,
        capturedAt: p.capturedAt, importedAt: p.importedAt, status: p.status
      }));
      const sets = findExactDuplicates(candidates);
      const byId = new Map(photos.map(p => [p.id, p]));
      // Un grup care are o poză păstrată poate fi chiar albumul făcut de Lumi în
      // galerie (copii identice ale pozelor păstrate) — acela nu e gunoi.
      const noKept = (s: (typeof sets)[number]) => ![s.keepId, ...s.duplicateIds].some(id => byId.get(id)?.status === 'selected');
      // REGULA B3: dintr-o atingere se scot DOAR grupurile dovedite identice
      // (SHA-256 egal pe toți membrii). Restul grupurilor + copiile apropiate
      // (aceeași poză recomprimată de WhatsApp & co.) merg la revizuire.
      const identical = identicalDuplicateSets(sets, candidates).filter(noKept);
      if (alive) setDupes(identical.flatMap(s => s.duplicateIds));
      const rest = sets.filter(s => !identical.includes(s) && noKept(s)).flatMap(s => s.duplicateIds);
      const near = findNearCopies(candidates).flatMap(s => s.copyIds);
      if (alive) setReviewIds([...new Set([...rest, ...near])]);
    }).catch(() => {});
    return () => { alive = false; };
  }, [photos]);

  if (!isNativeMediaLibraryAvailable()) return null;
  const dupeRow = dupes;
  const reviewRow = reviewIds.filter(id => !dupeRow.includes(id));
  const { shotRow } = splitJunkRows(oldShots.map(p => p.id), dupes, reviewRow);
  const dupePhotos = photos.filter(p => dupeRow.includes(p.id));
  const shotPhotos = photos.filter(p => shotRow.includes(p.id));
  // Nimic de propus acum: rămâne curățenia pe criterii, la cerere.
  if ((!month || month.list.length < 3) && !dupeRow.length && !shotRow.length && !reviewRow.length) return <section className="lx-section"><BulkCleanButton /></section>;

  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };

  // Aceeași acțiune ca pe vechiul rând unic — o cheamă acum butonul „Mută în
  // coș" din foaia de previzualizare a categoriei (etapa 0b): poarta Premium,
  // mutarea în coș prin trashPhotos (cu confirmarea Android înăuntru) și
  // socoteala curățeniei gratuite a lunii.
  // Poarta deschisă lasă foaia deschisă sub panou (val 9, Y1-6): după plată, omul e înapoi în foaie.
  const cleanRow = (ids: string[], onSettled?: () => void) => {
    if (!ids.length) { onSettled?.(); return; }
    if (useStore.getState().gatePremium('cleanup')) return;
    void run(async () => {
      let used = false;
      try {
        const r = await trashPhotos(ids);
        used = !r.cancelled && r.deleted > 0;
      } finally { settleFreeCleanup(used); onSettled?.(); }
    });
  };

  return (
    <section className="lx-section lx-housekeeping" id="rc-clean-tools">
      <div className="lx-section-head"><h2>{tr('lx.clean.title')}</h2></div>
      {/* Redesign C+D, etapa 0 (P4): Duplicatele și Capturile sunt PLĂCI
          (.rc-tiles), cifra mare e spațiul eliberabil al categoriei,
          subtextul e fraza de număr a vechiului rând.
          Etapa 0b: placa NU mai șterge direct — deschide foaia de
          previzualizare a categoriei (CleanPreviewSheet, mai jos), iar
          butonul „Mută în coș" din foaie cheamă același cleanRow (aceeași
          poartă Premium, același coș prin dialogul Android). A treia placă
          e „De verificat": deschide vizualizatorul, ca rândul vechi, pe
          care îl înlocuiește. Luna trecută rămâne rând-listă, sub plăci. */}
      {(dupeRow.length > 0 || shotRow.length > 0 || reviewRow.length > 0) && (
        <div className="rc-tiles">
          {dupeRow.length > 0 && (
            <button type="button" className="rc-tile" disabled={busy} onClick={() => setPreview('dupes')}>
              <span className="rc-num">{formatBytes(bytes(dupePhotos), locale)}</span>
              <span className="rc-lab">{tr('lx.clean.dupes.title')}</span>
              <span className="rc-sub">{tr('lx.clean.dupes', { count: dupes.length })}</span>
            </button>
          )}
          {shotRow.length > 0 && (
            <button type="button" className="rc-tile" disabled={busy} onClick={() => setPreview('shots')}>
              <span className="rc-num">{formatBytes(bytes(shotPhotos), locale)}</span>
              <span className="rc-lab">{tr('lx.clean.shots.title')}</span>
              <span className="rc-sub">{tr('lx.clean.shots', { count: shotRow.length })}</span>
            </button>
          )}
          {reviewRow.length > 0 && (
            <button type="button" className="rc-tile" onClick={() => useLx.getState().openViewer(reviewRow, 0)}>
              <span className="rc-num">{reviewRow.length}</span>
              <span className="rc-lab">{tr('lx.clean.review.title')}</span>
              <span className="rc-sub">{tr('lx.clean.reviewSub')}</span>
            </button>
          )}
        </div>
      )}
      {preview === 'dupes' && (
        <CleanPreviewSheet
          title={tr('lx.clean.dupes.title')}
          list={dupePhotos}
          busy={busy}
          onClose={() => setPreview(null)}
          onTrash={ids => cleanRow(ids, () => setPreview(null))}
        />
      )}
      {preview === 'shots' && (
        <CleanPreviewSheet
          title={tr('lx.clean.shots.title')}
          list={shotPhotos}
          busy={busy}
          onClose={() => setPreview(null)}
          onTrash={ids => cleanRow(ids, () => setPreview(null))}
        />
      )}
      {month && month.list.length >= 3 && (
        <div className="lx-card lx-clean-row">
          <div>
            <b>{tr('lx.clean.month', { month: monthLabel(month.start, locale), count: month.list.length })}</b>
            <span>{tr('lx.clean.frees', { size: formatBytes(bytes(month.list), locale) })}</span>
          </div>
          <button className="lx-btn primary small" disabled={busy} onClick={() => void run(() => deleteRejectedPhotos(month.list.map(p => p.id)))}>{tr('lx.clean.go')}</button>
        </div>
      )}
      {/* „De verificat" nu mai e rând aici: a devenit a treia placă din grila
          de mai sus (etapa 0b), cu aceeași acțiune (vizualizatorul). */}
      <BulkCleanButton />
      <p className="lx-hint">{tr('lx.clean.safe')}</p>
    </section>
  );
}
