import { useEffect, useState } from 'react';
import { db, type PhotoRecord } from '../core/db';
import { yieldToUi } from '../core/yieldToUi';
import { findExactDuplicates, identicalDuplicateSets } from '../core/exactDuplicates';
import { findNearCopies } from '../core/nearCopies';
import { findBlurryCleanups } from '../core/blurryClean';
import { autopilotKeeps } from '../state/batchOps';
import type { PhotoView } from '../state/store';
import { photoTime } from './days';
import { seriesExtras } from './LumiFeed';

/**
 * lumin/cleanCategories.ts
 * Ce se poate curăța acum, pe categorii care NU se suprapun: o poză e numărată o singură dată,
 * deci suma categoriilor e chiar cifra mare de sus. Ordinea întâietății:
 * „Nu păstrez” (hotărâtă deja) → copie identică → neclară → captură veche → în plus într-o serie.
 *
 * `free` = se poate face oricând, fără limită: seriile doar trec la „Nu păstrez”, iar ce e la
 * „Nu păstrez” se șterge gratuit, oricât. Celelalte trec prin curățenia mare a lunii.
 */
export type CleanKind = 'series' | 'dupes' | 'blurry' | 'shots' | 'rejected';
/** Ordinea drumului: întâi alegi din serii, la final pleacă tot ce e la „Nu păstrez”. */
export const CLEAN_ORDER: readonly CleanKind[] = ['series', 'dupes', 'blurry', 'shots', 'rejected'];
export const isFreeKind = (k: CleanKind): boolean => k === 'series' || k === 'rejected';

export interface CleanCategory { kind: CleanKind; list: PhotoView[]; bytes: number }

const COPY_PAGE = 2000;
const OLD_SHOT_MS = 30 * 86_400_000;
export const bytesOf = (list: readonly PhotoView[]): number => list.reduce((s, p) => s + (p.sizeBytes ?? 0), 0);

export function cleanCategories(photos: readonly PhotoView[], dupeIds: readonly string[], now = Date.now()): CleanCategory[] {
  const taken = new Set<string>();
  const pick = (list: readonly PhotoView[]): PhotoView[] => {
    const out: PhotoView[] = [];
    // Familia scoasă de AI rămâne la orice ștergere în bloc: n-o numărăm la ce se eliberează.
    for (const p of list) if (p.mediaUri && !taken.has(p.id) && autopilotKeeps(p) !== 'family') { taken.add(p.id); out.push(p); }
    return out;
  };
  const dupeSet = new Set(dupeIds);
  const blurryIds = new Set(findBlurryCleanups(photos).map(b => b.id));
  const lists: Record<CleanKind, PhotoView[]> = {
    rejected: pick(photos.filter(p => !p.aside && p.status === 'rejected')),
    dupes: pick(photos.filter(p => dupeSet.has(p.id) && p.status !== 'selected')),
    blurry: pick(photos.filter(p => blurryIds.has(p.id))),
    shots: pick(photos.filter(p => p.aside === 'screenshot' && p.status !== 'selected' && photoTime(p) < now - OLD_SHOT_MS)),
    series: pick(seriesExtras(photos).extras.filter(p => p.status !== 'rejected'))
  };
  return CLEAN_ORDER.map(kind => ({ kind, list: lists[kind], bytes: bytesOf(lists[kind]) }));
}

/**
 * Copiile din galerie, după amprentele din bază: `dupes` = dovedite identice (SHA-256 egal), se scot
 * dintr-o atingere; `review` = copii fără dovadă completă și cele apropiate (WhatsApp), doar de privit.
 */
export function useCopies(photos: readonly PhotoView[]): { dupes: string[]; review: string[] } {
  const [found, setFound] = useState<{ dupes: string[]; review: string[] }>({ dupes: [], review: [] });
  useEffect(() => {
    let alive = true;
    // Fără bază (stocare blocată), Dexie aruncă pe loc: prinsă aici, altfel ar cădea tot ecranul care cere cifrele.
    void Promise.resolve().then(async () => {
      // Pe pagini și cu pauze între pași: dintr-o bucată, deschiderea filei bloca ecranul la o galerie mare.
      const hash = new Map<string, string>();
      const sha = new Map<string, string | undefined>();
      for (let last: string | null = null; ;) {
        const at: string | null = last;
        const page: PhotoRecord[] = await (at === null ? db.photos.orderBy(':id') : db.photos.where(':id').above(at)).limit(COPY_PAGE).toArray();
        for (const r of page) { hash.set(r.id, r.dHash); sha.set(r.id, r.sha256); }
        if (!alive) return;
        if (page.length < COPY_PAGE) break;
        last = page[page.length - 1].id;
        await yieldToUi();
      }
      const candidates = photos.filter(p => p.mediaUri && hash.get(p.id)).map(p => ({
        id: p.id, dHash: hash.get(p.id)!, sizeBytes: p.sizeBytes, sha256: sha.get(p.id), fileName: p.fileName,
        capturedAt: p.capturedAt, importedAt: p.importedAt, status: p.status
      }));
      const sets = findExactDuplicates(candidates);
      await yieldToUi();
      const byId = new Map(photos.map(p => [p.id, p]));
      // Un grup care are o poză păstrată poate fi chiar albumul făcut de Lumi în
      // galerie (copii identice ale pozelor păstrate) — acela nu e gunoi.
      const noKept = (s: (typeof sets)[number]) => ![s.keepId, ...s.duplicateIds].some(id => byId.get(id)?.status === 'selected');
      // REGULA B3: dintr-o atingere se scot DOAR grupurile dovedite identice
      // (SHA-256 egal pe toți membrii). Restul grupurilor + copiile apropiate
      // (aceeași poză recomprimată de WhatsApp & co.) merg la revizuire.
      const identical = identicalDuplicateSets(sets, candidates).filter(noKept);
      const dupes = identical.flatMap(s => s.duplicateIds);
      const rest = sets.filter(s => !identical.includes(s) && noKept(s)).flatMap(s => s.duplicateIds);
      await yieldToUi();
      const near = findNearCopies(candidates).flatMap(s => s.copyIds);
      const isDupe = new Set(dupes);
      const review = [...new Set([...rest, ...near])].filter(id => !isDupe.has(id));
      // Același rezultat = aceeași stare: fără o redesenare în plus la fiecare schimbare din galerie.
      if (alive) setFound(prev => (prev.dupes.join() === dupes.join() && prev.review.join() === review.join() ? prev : { dupes, review }));
    }).catch(() => {});
    return () => { alive = false; };
  }, [photos]);
  return found;
}
