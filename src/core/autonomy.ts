/**
 * core/autonomy.ts
 * Motorul autonomiei (F2.3 din foaia de parcurs a viziunii, 12 dec. 2026):
 * peste modul umbră (core/shadowMode.ts, F2.2). Pentru fiecare categorie
 * dovedită în umbră (starea „ready": ≥14 zile, ≥50 de decizii, acord ≥95%),
 * omul poate porni „decide singur" — oprit implicit, pornire doar manuală.
 * Din acel moment, propunerile NOI din categorie se aplică singure, dar
 * NUMAI ca stare în aplicație: pozele trec la „Nu păstrez" (status
 * 'rejected'). Autonomia nu șterge nimic și nu atinge coșul Android —
 * nu există niciun apel de trash/delete în acest fișier, deliberat.
 *
 * Liniile roșii (semnate în foaia de parcurs; fiecare are test dedicat):
 * autonomia nu se aplică NICIODATĂ pe:
 *  - favorite (favoritele din galeria telefonului, prin mediaUri — aceeași
 *    plasă ca la ștergerea din state/store.ts);
 *  - poze din albumele omului (CollectionRecord.memberIds);
 *  - singura poză cu o persoană numită (persoana apare într-o singură poză
 *    din toată biblioteca, după fețele deja numite din analize);
 *  - poze marcate manual „păstrez" (status 'selected' fără aiDecided —
 *    vezi comentariul câmpului aiDecided din core/db.ts: absent sau false
 *    înseamnă decizia omului).
 *
 * Frâna de siguranță: dacă acordul pe ultimele 100 de verdicte dintr-o
 * categorie pornită scade sub 90%, categoria se oprește singură și faptul
 * se scrie în jurnalul AI.
 *
 * Fiecare aplicare se scrie în jurnalul AI (tip 'auto'), cu `autoUndo`:
 * lista pozelor atinse și statusul lor de dinainte — peste acest câmp se
 * construiește anularea (A3). ATENȚIE, tip: AiJournalRecord din core/db.ts
 * nu cunoaște încă kind-urile 'auto'/'autoOff' și nici câmpurile
 * `category`/`autoUndo`; le folosim prin extensia locală de mai jos
 * (Dexie le stochează fără schemă de coloane; integratorul le va adăuga
 * în tipul din db.ts).
 *
 * Starea opt-in-ului stă în localStorage, același tipar ca umbra
 * (cheie proprie cp.*): implicit totul oprit.
 */
import { db, type AiJournalRecord, type PhotoRecord } from './db';
import { recordAiActivity, type AiActivityInput } from './aiJournal';
import {
  readShadowState, writeShadowState, shadowProgress, RECENT_AGREEMENT_FLOOR,
  type ShadowCategory, type ShadowProposal, type ShadowState
} from './shadowMode';
import { favoriteNativePhotosChecked } from './nativeMediaLibrary';

export type { ShadowCategory };

const KEY = 'cp.autonomy.v1';

/** Sub acest acord (ultimele 100 de verdicte) categoria pornită se oprește singură. */
export const AUTO_AGREEMENT_FLOOR = 90;

export type AutonomyState = Record<ShadowCategory, boolean>;

const allOff = (): AutonomyState => ({ exactDuplicates: false, oldScreenshots: false });

export function readAutonomyState(): AutonomyState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AutonomyState> | null;
    if (!raw) return allOff();
    return { exactDuplicates: raw.exactDuplicates === true, oldScreenshots: raw.oldScreenshots === true };
  } catch {
    return allOff();
  }
}

function writeAutonomyState(state: AutonomyState): void {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* fără stocare: autonomia rămâne oprită */ }
}

export function isAutonomyOn(category: ShadowCategory): boolean {
  return readAutonomyState()[category];
}

/**
 * Pornește/oprește „decide singur" pe o categorie. Pornirea e refuzată
 * tăcut dacă categoria nu e „ready" în umbră (pragurile din shadowMode):
 * comutatorul din UI apare doar la ready, iar refuzul de aici e plasa —
 * autonomia nu se poate porni „pe încredere", doar pe dovadă.
 */
export function setAutonomy(category: ShadowCategory, on: boolean): void {
  if (on) {
    const state = readShadowState();
    if (!shadowProgress(state.stats[category], Date.now()).ready) return;
  }
  writeAutonomyState({ ...readAutonomyState(), [category]: on });
}

// ── Jurnal: extensia locală de tip (vezi antetul fișierului) ─────────────────

export interface AutoUndoItem {
  id: string;
  /** Statusul pozei înainte de aplicarea autonomă. */
  prev: PhotoRecord['status'];
}

export interface AutoJournalEntry extends Omit<AiJournalRecord, 'kind'> {
  /** 'auto' = aplicare autonomă; 'autoOff' = categoria s-a oprit singură (acord sub prag). */
  kind: 'auto' | 'autoOff';
  category: ShadowCategory;
  /** Doar la 'auto': pozele atinse + statusul lor anterior — baza anulării (A3). */
  autoUndo?: AutoUndoItem[];
}

async function recordAuto(entry: Omit<AutoJournalEntry, 'id' | 'at'>): Promise<void> {
  // AiJournalRecord nu cunoaște încă aceste kind-uri/câmpuri — cast prin
  // extensia locală, documentat în antet. recordAiActivity înghite erorile.
  await recordAiActivity(entry as unknown as AiActivityInput);
}

// ── Liniile roșii ─────────────────────────────────────────────────────────────

interface Protections {
  /** Id-urile pozelor din cel puțin un album al omului. */
  inCollection: ReadonlySet<string>;
  /** Id-urile pozelor care sunt SINGURA apariție a unei persoane numite. */
  solePersonPhoto: ReadonlySet<string>;
  /** Id-urile pozelor favorite în galeria telefonului (după mediaUri). */
  nativeFavorite: ReadonlySet<string>;
}

async function nativeFavorites(candidateIds: readonly string[]): Promise<Set<string>> {
  // Favoritele native: doar pozele candidate cu mediaUri pot fi întrebate;
  // pe web/fără nativ, favoriteNativePhotos întoarce [] (plasa nu blochează).
  const nativeFavorite = new Set<string>();
  try {
    const photos = await db.photos.bulkGet(candidateIds as string[]);
    const uriToId = new Map<string, string>();
    for (const p of photos) if (p?.mediaUri) uriToId.set(p.mediaUri, p.id);
    if (uriToId.size) {
      const mark = (uris: readonly string[]) => { for (const uri of uris) { const id = uriToId.get(uri); if (id) nativeFavorite.add(id); } };
      // Card SD scos: inima nu se vede, deci poza se socotește favorită până se întoarce cardul.
      const favs = await favoriteNativePhotosChecked([...uriToId.keys()], mark);
      // Necunoscut = toate candidatele din galerie sunt tratate ca favorite: autonomia nu
      // atinge nimic din galerie decât când știe sigur (raport Muse val 1, R1-1).
      if (favs === null) { for (const id of uriToId.values()) nativeFavorite.add(id); }
      else mark(favs);
    }
  } catch {
    // Orice eroare aici: aceeași cădere închisă — nicio poză din galerie nu se atinge.
    for (const id of candidateIds) nativeFavorite.add(id);
  }
  return nativeFavorite;
}

/**
 * Pozele pe care omul și-a pus deja un semn: favorite în galerie sau dintr-un album al lui. „Decid tot” (Pro)
 * nu le atinge. Cădere închisă la ambele: ce nu se poate citi se socotește marcat.
 */
export async function userMarked(ids: readonly string[]): Promise<Set<string>> {
  const out = await nativeFavorites(ids);
  try {
    const members = new Set((await db.collections.toArray()).flatMap(c => c.memberIds));
    for (const id of ids) if (members.has(id)) out.add(id);
  } catch { for (const id of ids) out.add(id); }
  return out;
}

async function gatherProtections(candidateIds: readonly string[]): Promise<Protections> {
  // Albumele omului: apartenența trăiește pe CollectionRecord.memberIds.
  const inCollection = new Set<string>();
  try {
    for (const c of await db.collections.toArray()) for (const id of c.memberIds) inCollection.add(id);
  } catch { /* fără albume citibile, restul liniilor roșii rămân */ }

  // Singura poză cu o persoană numită: numărăm, pe toată biblioteca,
  // în câte poze apare fiecare persoană deja numită (FaceInsight.personId).
  // Cost cunoscut: citește toate analizele — rularea autonomă e rară și
  // pornită de om, nu un drum de randare; corectitudinea primează.
  const solePersonPhoto = new Set<string>();
  try {
    const byPerson = new Map<string, Set<string>>();
    for (const a of await db.analyses.toArray()) {
      for (const f of a.faces) {
        if (!f.personId) continue;
        const set = byPerson.get(f.personId) ?? new Set<string>();
        set.add(a.photoId);
        byPerson.set(f.personId, set);
      }
    }
    for (const set of byPerson.values()) if (set.size === 1) for (const id of set) solePersonPhoto.add(id);
  } catch { /* fără analize citibile, linia rămâne neaplicată — vezi raportul */ }

  return { inCollection, solePersonPhoto, nativeFavorite: await nativeFavorites(candidateIds) };
}

/** Motivul pentru care autonomia NU are voie să atingă poza — null dacă poate. */
export function autonomyBlockReason(
  photo: PhotoRecord,
  protections: Protections
): 'favorite' | 'collection' | 'solePerson' | 'manualKeep' | null {
  if (protections.nativeFavorite.has(photo.id)) return 'favorite';
  if (protections.inCollection.has(photo.id)) return 'collection';
  if (protections.solePersonPhoto.has(photo.id)) return 'solePerson';
  // „Păstrez" pus de om: status 'selected' fără semnul motorului
  // (aiDecided true = l-a pus motorul; absent/false = omul — vezi db.ts).
  if (photo.status === 'selected' && photo.aiDecided !== true) return 'manualKeep';
  return null;
}

// ── Aplicarea ────────────────────────────────────────────────────────────────

/**
 * Aplică propunerile deschise din categoriile pornite. Întoarce câte poze
 * au trecut efectiv la 'rejected'. Nu șterge nimic, nu atinge coșul.
 * Propunerile blocate integral de liniile roșii rămân deschise, pentru
 * om (le vede în modul umbră și decide manual); cele aplicate măcar
 * parțial ies din coadă, cu jurnal + autoUndo.
 */
export async function applyAutonomousDecisions(): Promise<{ applied: number; ids: string[] }> {
  const now = Date.now();
  const autonomy = readAutonomyState();
  const onCategories = (Object.keys(autonomy) as ShadowCategory[]).filter(c => autonomy[c]);
  if (!onCategories.length) return { applied: 0, ids: [] };

  const shadow = readShadowState();

  // Frâna de siguranță întâi: acordul sub 90% oprește categoria, orice
  // propuneri ar avea deschise — și faptul se scrie în jurnal.
  const active: ShadowCategory[] = [];
  for (const category of onCategories) {
    const { agreement, recentAgreement } = shadowProgress(shadow.stats[category], now);
    if ((agreement !== null && agreement < AUTO_AGREEMENT_FLOOR) || (recentAgreement !== null && recentAgreement < RECENT_AGREEMENT_FLOOR)) {
      writeAutonomyState({ ...readAutonomyState(), [category]: false });
      await recordAuto({ kind: 'autoOff', category });
    } else {
      active.push(category);
    }
  }
  if (!active.length) return { applied: 0, ids: [] };

  const open = shadow.proposals.filter(p => active.includes(p.category));
  if (!open.length) return { applied: 0, ids: [] };

  const candidateIds = [...new Set(open.flatMap(p => p.photoIds))];
  const protections = await gatherProtections(candidateIds);
  const photos = new Map<string, PhotoRecord>();
  for (const p of await db.photos.bulkGet(candidateIds)) if (p) photos.set(p.id, p);

  let applied = 0;
  const changedIds: string[] = [];
  const consumed = new Set<string>();
  for (const proposal of open) {
    const planned: AutoUndoItem[] = [];
    for (const id of proposal.photoIds) {
      if (id === proposal.keeperId) continue; // copia care rămâne nu se atinge niciodată
      const photo = photos.get(id);
      if (!photo || photo.status === 'rejected') continue;
      if (autonomyBlockReason(photo, protections)) continue;
      planned.push({ id, prev: photo.status });
    }
    // Starea se citește din nou în aceeași tranzacție cu scrierea: ce a hotărât omul între timp rămâne al lui.
    const undo = await db.transaction('rw', db.photos, async () => {
      const fresh = await db.photos.bulkGet(planned.map(u => u.id));
      const free = planned.filter((u, i) => fresh[i]?.status === u.prev && fresh[i]?.aiDecided === photos.get(u.id)?.aiDecided);
      await db.photos.bulkUpdate(free.map(u => ({ key: u.id, changes: { status: 'rejected' as const, aiDecided: true } })));
      return free;
    });
    if (!undo.length) continue; // blocată integral: rămâne deschisă, pentru om
    applied += undo.length;
    for (const u of undo) changedIds.push(u.id);
    consumed.add(proposal.id);
    await recordAuto({
      kind: 'auto',
      category: proposal.category,
      photoId: undo[0].id,
      count: undo.length,
      changed: undo.length,
      autoUndo: undo
    });
  }

  if (consumed.size) {
    const next: ShadowState = { ...shadow, proposals: shadow.proposals.filter(p => !consumed.has(p.id)) };
    writeShadowState(next);
  }
  // Id-urile atinse: interfața le sincronizează în store (baza s-a schimbat sub ea).
  return { applied, ids: changedIds };
}
