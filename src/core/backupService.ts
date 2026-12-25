/**
 * core/backupService.ts
 * Backup local automat + restaurare (planul de dezvoltare, 2.3.4 "Managementul
 * datelor si sincronizare") — exporta ce e cu-adevarat greu de refacut:
 * persoanele cunoscute (profiluri faciale inrolate manual) si modelele
 * ContextEngine (preferintele AI invatate din corectii). NU include miniaturi/
 * preview-uri/originale (blob-uri mari, regenerabile prin reimport) si nici
 * `corrections` brute (istoricul de antrenament e deja "topit" in ponderile
 * din contextModels — restaurarea lor separat ar risca coliziuni de ++id cu
 * corectii deja existente in DB-ul tinta, fara niciun beneficiu suplimentar).
 *
 * Deciziile per-poza (status/rating) sunt incluse best-effort, identificate
 * prin "amprenta" fisierului (nume + data capturii) — id-ul real (UUID) NU se
 * pastreaza intre sesiuni/dispozitive diferite, deci nu poate fi folosit ca
 * cheie de potrivire. Utile pentru: recuperare dupa stergerea accidentala a
 * datelor browserului, sau migrarea preferintelor pe un profil/dispozitiv nou
 * inainte de a reimporta acelasi folder de poze.
 *
 * `settings` (v2) acopera preferintele de UI/organizare care traiesc in
 * localStorage (deci sunt izolate per-browser, spre deosebire de Dexie care
 * e cel putin per-profil): sortarea grilei, presetarile de culling, genul
 * activ etc. — plus, din valul „prudentul" (11 dec.), tema, paleta si
 * strictețea triajului din aplicatia Lumin (vezi BackupSettings).
 *
 * v3 (12 dec., decizia lui Alin) adauga ce lipsea la schimbarea telefonului:
 * corecțiile de fețe (cine e / cine NU e fiecare față, din analize), colecțiile
 * omului (membrii prin amprentă), jurnalul AI si coșul (fără miniaturi). Fara ele, doi fotografi care lucreaza alternativ din Brave si
 * Chrome (sau doua profiluri) vedeau ordini de sortare si praguri de
 * Auto-Cull diferite, desi modelul AI si persoanele erau restaurate corect —
 * acesta e motivul principal pentru care rezultatele de culling pareau sa
 * difere intre browsere (modelul ContextEngine, cold-start intr-un browser
 * nou, scoreaza altfel decat unul deja antrenat in celalalt).
 */
import { isNotSo, setNotSo, type NotSo } from './notSo';
import { db, type KnownPerson, type ContextModelRecord, type PhotoRecord, type EmbeddingMemoryRecord, type TagMemoryRecord, type AiJournalRecord, type CollectionRecord, type TrashedRecord } from './db';
import { contextEngine } from './learning/ContextEngine';
import { analysisPool } from './workerPool';
import { readGridSort, writeGridSort, type GridSort } from '../state/gridSort';
import { readGridDensity, writeGridDensity, type GridDensity } from '../state/gridDensity';
import { readStoredGenre, writeStoredGenre } from '../state/genre';
import { listCullingPresets, type CullingPreset } from '../state/cullingPresets';
import { readApplyEditsInGallery, writeApplyEditsInGallery } from '../state/applyEditsPreference';
import { readStoredWatermarkText, writeWatermarkText } from '../state/watermarkText';
import { readStoredProjectName, writeProjectName } from '../state/projectName';
import { readStoredRenameTemplate, writeStoredRenameTemplate } from './renameTemplate';
import { type ProjectMetadata } from '../state/projectMetadata';
import { readStoredTheme, applyTheme, type Theme } from '../state/theme';
import { readStoredPalette, applyPalette, PALETTES, type Palette } from '../state/palette';
import { readCullingStrictness, writeCullingStrictness, isCullingStrictness } from '../state/cullingStrictness';
import { type CullingStrictness } from './scoreThresholds';

const BACKUP_VERSION = 3;

const CULLING_PRESETS_KEY = 'lumin-culling-presets';
const PROJECT_METADATA_KEY = 'lumin-project-metadata';

export interface BackupPhotoDecision {
  fileName: string;
  capturedAt?: number;
  status: PhotoRecord['status'];
  rating?: number;
  /**
   * Cine a hotărât (true = AI-ul). Fără el, după restaurare o alegere a omului trecea drept părerea
   * AI-ului și se pierdea la prima recalculare. Absent la copiile vechi: acolo nu se poate ști.
   */
  aiDecided?: boolean;
  /** Ce a contrazis omul din spusele AI-ului (core/notSo.ts). Absent la copiile vechi. */
  notSo?: NotSo[];
}

/**
 * Preferinte de UI/organizare, altfel izolate per-browser (localStorage).
 * Toate campurile sunt optionale: un backup restaurat partial (ex. utilizatorul
 * a sters manual una din chei) nu trebuie sa strice restul restaurarii.
 */
export interface BackupSettings {
  gridSort?: GridSort;
  gridDensity?: GridDensity;
  genre?: string;
  cullingPresets?: CullingPreset[];
  applyEditsInGallery?: boolean;
  watermarkText?: string;
  projectName?: string;
  renameTemplate?: string;
  projectMetadata?: Record<string, ProjectMetadata>;
  /**
   * Setările aplicației Lumin înseși (temă, paletă de culori, strictețea
   * triajului) — adăugate la valul de testare „prudentul" (11 dec.): trăiesc
   * tot în localStorage, dar NU călătoresc cu copia de rezervă Android
   * (regulile din res/xml/backup_rules.xml lasă să plece doar fișierul de
   * backup), deci fără ele un telefon nou pornea cu valorile implicite, deși
   * backup-ul raporta „setări restaurate". Absente pe backup-urile mai vechi:
   * restaurarea le sare, ca pe restul câmpurilor opționale.
   */
  theme?: Theme;
  palette?: Palette;
  cullingStrictness?: CullingStrictness;
}

/**
 * O corecție de față, pe amprenta pozei (v3): cine e și cine NU e fiecare față
 * pe care omul a numit-o sau a respins-o. Fără ele, un telefon nou pierdea
 * toate „Nu e X" învățate — exact munca de corectare a omului (raport
 * val2-10: golul cerea formatul v3). Doar fețele cu o decizie a omului intră
 * aici; restul analizei se regenerează la reimport.
 */
export interface BackupFaceCorrection {
  fileName: string;
  capturedAt?: number;
  faces: { faceIndex: number; personId?: string | null; personName?: string | null; notPersonIds?: string[] }[];
}

/**
 * O colecție a omului (v3): membrii sunt amprente de poze, nu id-uri —
 * id-urile (UUID) nu supraviețuiesc unui reimport, ca la decizii.
 */
export interface BackupCollection {
  name: string;
  createdAt: number;
  /** Dosarul privat (vault) își păstrează steagul, să rămână dosar privat și după restaurare. */
  isPrivate?: boolean;
  members: { fileName: string; capturedAt?: number }[];
}

/** O intrare din coș (v3): fără miniatură (Blob nereproductibil în JSON; se regenerează). */
export interface BackupTrashed {
  uri: string;
  at: number;
  capturedAt?: number;
}

/** Un album schimbat sau făcut de om: pagini cu amprente de poze, rândurile scrise și dreptul la el. */
export interface BackupAlbum {
  id: string;
  kind: 'month' | 'kid';
  title: string;
  pages: { photos: { fileName: string; capturedAt?: number }[]; line?: string }[];
  removed?: { fileName: string; capturedAt?: number }[];
  edited?: boolean;
  unlocked?: boolean;
  updatedAt: number;
}

export interface BackupData {
  version: 1 | 2 | 3;
  exportedAt: number;
  persons: KnownPerson[];
  contextModels: ContextModelRecord[];
  photoDecisions: BackupPhotoDecision[];
  /**
   * Memoria de continut ("cu ce seamana pozele pe care le pastrezi", vezi
   * learning/embeddingMemory.ts) — tot preferinta invatata, deci apartine
   * backup-ului alaturi de ponderi. Absenta pe backup-uri facute inainte sa
   * existe: restaurarea o sare pur si simplu, nu esueaza.
   */
  embeddingMemory?: EmbeddingMemoryRecord;
  /** Memoria de subiecte (learning/tagMemory.ts) — acelasi rationament ca mai sus. */
  tagMemory?: TagMemoryRecord;
  /** Absent pe backup-uri v1 (compatibilitate cu fisiere exportate inainte de acest camp). */
  settings?: BackupSettings;
  /** Secțiunile v3 — absente pe backup-urile v1/v2: restaurarea le sare, ca pe restul câmpurilor opționale. */
  faceCorrections?: BackupFaceCorrection[];
  collections?: BackupCollection[];
  aiJournal?: Omit<AiJournalRecord, 'id'>[];
  trashed?: BackupTrashed[];
  albums?: BackupAlbum[];
}

function readProjectMetadataAll(): Record<string, ProjectMetadata> {
  try {
    const raw = localStorage.getItem(PROJECT_METADATA_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeProjectMetadataAll(all: Record<string, ProjectMetadata>): void {
  try {
    localStorage.setItem(PROJECT_METADATA_KEY, JSON.stringify(all));
  } catch {
    // stocare indisponibila (mod privat strict etc.) — se aplica doar pentru sesiunea curenta
  }
}

function buildSettings(): BackupSettings {
  return {
    gridSort: readGridSort(),
    gridDensity: readGridDensity(),
    genre: readStoredGenre() || undefined,
    cullingPresets: listCullingPresets(),
    applyEditsInGallery: readApplyEditsInGallery(),
    watermarkText: readStoredWatermarkText() || undefined,
    projectName: readStoredProjectName() || undefined,
    renameTemplate: readStoredRenameTemplate() || undefined,
    projectMetadata: readProjectMetadataAll(),
    theme: readStoredTheme(),
    palette: readStoredPalette(),
    cullingStrictness: readCullingStrictness()
  };
}

/** Scrie setarile restaurate direct in localStorage — apelantul (store.ts) le re-citeste apoi in starea Zustand. */
function applySettings(settings: BackupSettings): void {
  if (settings.gridSort) writeGridSort(settings.gridSort);
  if (settings.gridDensity) writeGridDensity(settings.gridDensity);
  if (settings.genre !== undefined) writeStoredGenre(settings.genre);
  if (settings.cullingPresets) {
    try {
      localStorage.setItem(CULLING_PRESETS_KEY, JSON.stringify(settings.cullingPresets));
    } catch {
      // stocare indisponibila (mod privat strict etc.) — restul backup-ului tot se restaureaza
    }
  }
  if (settings.applyEditsInGallery !== undefined) writeApplyEditsInGallery(settings.applyEditsInGallery);
  if (settings.watermarkText !== undefined) writeWatermarkText(settings.watermarkText);
  if (settings.projectName !== undefined) writeProjectName(settings.projectName);
  if (settings.renameTemplate !== undefined) writeStoredRenameTemplate(settings.renameTemplate);
  if (settings.projectMetadata) writeProjectMetadataAll(settings.projectMetadata);
  // Setările Lumin se aplică prin funcțiile lor proprii (scriu cheia și
  // aplică imediat, fără repornire), fiecare păzită separat: o valoare
  // stricată dintr-un backup editat de om nu are voie să oprească restul
  // restaurării — aceeași politică ca la înregistrările din baza de date.
  if (settings.theme !== undefined && (['dark', 'light', 'auto'] as readonly string[]).includes(settings.theme)) {
    try { applyTheme(settings.theme); } catch { /* tema se poate reaplica din Setări */ }
  }
  if (settings.palette !== undefined && (PALETTES as readonly string[]).includes(settings.palette)) {
    try { applyPalette(settings.palette); } catch { /* paleta se poate reaplica din Setări */ }
  }
  if (settings.cullingStrictness !== undefined && isCullingStrictness(settings.cullingStrictness)) {
    writeCullingStrictness(settings.cullingStrictness);
  }
}

export function backupFileName(): string {
  return `lumin-culler-backup-${new Date().toISOString().slice(0, 10)}.json`;
}

export async function buildBackup(): Promise<BackupData> {
  const [persons, contextModels, photos, embeddingMemory, tagMemory, analyses, collections, journal, trashed, albums] = await Promise.all([
    db.persons.toArray(),
    db.contextModels.toArray(),
    db.photos.toArray(),
    db.embeddingMemory.get('current'),
    db.tagMemory.get('current'),
    db.analyses.toArray(),
    db.collections.toArray(),
    db.aiJournal.toArray(),
    db.trashed.toArray(),
    db.albums.toArray()
  ]);
  // doar pozele cu o decizie reala (status diferit de "pending") sau cu rating —
  // restul (poze inca nedecise) nu au nimic de "restaurat"
  const photoDecisions: BackupPhotoDecision[] = photos
    .filter(p => p.status !== 'pending' || (p.rating ?? 0) > 0 || !!p.notSo?.length)
    .map(p => ({ fileName: p.fileName, capturedAt: p.capturedAt, status: p.status, rating: p.rating, aiDecided: p.aiDecided, ...(p.notSo?.length ? { notSo: p.notSo } : {}) }));

  // Secțiunile v3: toate se leagă de poze prin amprentă (nume + data capturii).
  const byId = new Map(photos.map(p => [p.id, p]));
  const printOf = (photoId: string) => {
    const p = byId.get(photoId);
    return p ? { fileName: p.fileName, capturedAt: p.capturedAt } : null;
  };
  const faceCorrections: BackupFaceCorrection[] = [];
  for (const a of analyses) {
    const faces = a.faces
      .map((f, faceIndex) => ({ faceIndex, personId: f.personId, personName: f.personName, notPersonIds: f.notPersonIds }))
      .filter(f => f.personId !== null && f.personId !== undefined || (f.notPersonIds?.length ?? 0) > 0);
    if (!faces.length) continue;
    const print = printOf(a.photoId);
    if (print) faceCorrections.push({ ...print, faces });
  }
  const backupCollections: BackupCollection[] = collections.map(c => ({
    name: c.name,
    createdAt: c.createdAt,
    ...(c.isPrivate ? { isPrivate: true } : {}),
    members: c.memberIds.flatMap(id => { const print = printOf(id); return print ? [print] : []; })
  }));
  const prints = (ids: readonly string[]) => ids.flatMap(id => { const print = printOf(id); return print ? [print] : []; });
  // Ciornele neatinse se refac singure din poze; contează ce a schimbat sau a făcut omul.
  const backupAlbums: BackupAlbum[] = albums.filter(a => a.edited || a.unlocked || a.kind === 'kid').map(({ pages, removed, seen: _seen, ...a }) => ({
    ...a, pages: pages.map(g => ({ ...g, photoIds: undefined, photos: prints(g.photoIds) })), removed: prints(removed)
  }));
  const backupJournal = journal.map(({ id: _id, ...rest }) => rest);
  const backupTrashed: BackupTrashed[] = trashed.map(t => ({ uri: t.uri, at: t.at, ...(t.capturedAt !== undefined ? { capturedAt: t.capturedAt } : {}) }));

  return {
    version: BACKUP_VERSION, exportedAt: Date.now(), persons, contextModels, photoDecisions,
    settings: buildSettings(),
    ...(embeddingMemory ? { embeddingMemory } : {}),
    ...(tagMemory ? { tagMemory } : {}),
    ...(faceCorrections.length ? { faceCorrections } : {}),
    ...(backupCollections.length ? { collections: backupCollections } : {}),
    ...(backupJournal.length ? { aiJournal: backupJournal } : {}),
    ...(backupTrashed.length ? { trashed: backupTrashed } : {}),
    ...(backupAlbums.length ? { albums: backupAlbums } : {})
  };
}

export async function parseBackupFile(file: File): Promise<BackupData> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('Fisierul ales nu este un JSON valid.');
  }
  if (
    !parsed || typeof parsed !== 'object' ||
    // v1 (fara `settings`), v2 si v3 sunt toate acceptate la import — un backup mai
    // vechi tot restaureaza persoanele/modelele/deciziile, doar fara sectiunile noi.
    ((parsed as BackupData).version !== 1 && (parsed as BackupData).version !== 2 && (parsed as BackupData).version !== BACKUP_VERSION) ||
    !Array.isArray((parsed as BackupData).persons) ||
    !Array.isArray((parsed as BackupData).contextModels) ||
    !Array.isArray((parsed as BackupData).photoDecisions) ||
    // Secțiunile v3, când există, trebuie să fie liste — altfel fișierul e stricat,
    // nu „parțial": aceeași strictețe ca la listele de bază.
    ((parsed as BackupData).faceCorrections !== undefined && !Array.isArray((parsed as BackupData).faceCorrections)) ||
    ((parsed as BackupData).collections !== undefined && !Array.isArray((parsed as BackupData).collections)) ||
    ((parsed as BackupData).aiJournal !== undefined && !Array.isArray((parsed as BackupData).aiJournal)) ||
    ((parsed as BackupData).trashed !== undefined && !Array.isArray((parsed as BackupData).trashed)) ||
    ((parsed as BackupData).albums !== undefined && !Array.isArray((parsed as BackupData).albums))
  ) {
    throw new Error('Fisier de backup nerecunoscut sau dintr-o versiune incompatibila.');
  }
  return parsed as BackupData;
}

/**
 * Inventarul unei copii de siguranță (val 4, E1): ce conține fișierul, în
 * numere — ca omul să vadă la export și la restaurare CE călătorește, nu doar
 * „copie salvată / copie restaurată". Funcție PURĂ: fără efecte secundare,
 * fără citiri din baza de date, fără excepții.
 */
export interface BackupInventory {
  /**
   * Poze cu decizie în fișier (lungimea `photoDecisions`). Fișierul NU conține
   * pozele însele, ci decizia omului pentru fiecare poză (status/rating) —
   * textul de afișare trebuie să spună asta, nu „N poze salvate".
   */
  photos: number;
  /**
   * Fețe corectate de om, numărate INDIVIDUAL: suma listelor `faces` din
   * `faceCorrections`. O intrare `faceCorrections` e per-poza și poate ține
   * mai multe fețe; ce a corectat omul e fața, nu poza — deci numărul onest
   * e suma, nu numărul de intrări.
   */
  faceCorrections: number;
  /** Colecții ale omului (intrări `collections`). */
  collections: number;
  /** Rânduri din jurnalul AI (intrări `aiJournal`). */
  aiJournal: number;
  /** Intrări în coș (intrări `trashed`). */
  trashed: number;
}

/**
 * Numără secțiunile unui obiect de backup. Primește FORMA COMUNĂ a celor două
 * capete: obiectul construit de `buildBackup()` (la export) și obiectul parsat
 * de `parseBackupFile()` (la restaurare) sunt ambele `BackupData` — verificat:
 * singura diferență e că `buildBackup` OMITE secțiunile v3 goale, iar la
 * parsare secțiunile absente (v1/v2, sau v3 parțial) sunt `undefined`. Ambele
 * cazuri înseamnă același lucru aici: 0.
 *
 * Parametrul e `unknown` intenționat: inventarul e funcție de AFIȘARE, nu de
 * validare — validarea e treaba lui `parseBackupFile` (care aruncă pe fișiere
 * nerecunoscute înainte ca restaurarea să înceapă). Un obiect stricat (null,
 * secțiune care nu e listă, intrare fără `faces`) numără 0 pe partea stricată
 * și nu aruncă niciodată: un text de inventar n-are voie să oprească un export
 * sau o restaurare care altfel ar reuși.
 */
export function backupInventory(data: unknown): BackupInventory {
  const d = (data && typeof data === 'object' ? data : {}) as Partial<BackupData>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  let faces = 0;
  for (const entry of list(d.faceCorrections)) {
    if (entry && typeof entry === 'object') faces += list((entry as BackupFaceCorrection).faces).length;
  }
  return {
    photos: list(d.photoDecisions).length,
    faceCorrections: faces,
    collections: list(d.collections).length,
    aiJournal: list(d.aiJournal).length,
    trashed: list(d.trashed).length
  };
}

export interface RestoreResult {
  personsRestored: number;
  modelsRestored: number;
  decisionsMatched: number;
  decisionsTotal: number;
  settingsRestored: boolean;
  /**
   * Cate inregistrari au fost SARITE fiindca nu aveau forma asteptata — vezi
   * validatoarele de mai jos. Optionale: apelantii existenti (store.ts) le pot
   * ignora, dar exista ca restaurarea sa nu poata minti tacut despre ce a scris.
   */
  personsSkipped?: number;
  modelsSkipped?: number;
  decisionsSkipped?: number;
  /** Secțiunile v3 (prezente doar când backup-ul le avea): câte s-au aplicat efectiv. */
  correctionsApplied?: number;
  collectionsRestored?: number;
  journalRestored?: number;
  trashedRestored?: number;
}

/**
 * Bug real gasit de auditul QA, si cel mai grav din acest fisier: pana aici,
 * SINGURA verificare facuta pe un fisier de backup era `Array.isArray` pe cele
 * trei liste (parseBackupFile) — continutul lor ajungea NEVALIDAT direct in
 * `db.persons.bulkPut` / `db.contextModels.bulkPut` / `db.photos.update`.
 *
 * Reprodus, nu presupus:
 *  - un `contextModels: [{ contextKey: 'landscape' }]` (intrare fara `weights`/
 *    `featureStats` — exact ce produce un fisier trunchiat la descarcare, un
 *    backup dintr-un format mai vechi, sau unul deschis si re-salvat de un
 *    editor) se restaura "cu succes", iar de la urmatoarea poza scorata
 *    ContextEngine.predict() arunca `TypeError: Cannot read properties of
 *    undefined (reading 'sharpness')`. Inregistrarea stricata e PERSISTATA in
 *    IndexedDB, deci eroarea supravietuieste oricarui reload: scorarea AI
 *    ramane moarta definitiv pentru acel context, fara nicio cale de reparare
 *    din interfata (nici macar reimportul pozelor);
 *  - un `persons: [{ id, name }]` fara `embeddings` se restaura la fel de
 *    tacut, iar setKnownPersons il trimitea asa in worker-ul de recunoastere;
 *  - un `photoDecisions: [{ status: 'GUNOI', rating: 'x' }]` scria literal
 *    `status: 'GUNOI'` pe PhotoRecord — o poza care nu mai apare in niciun
 *    filtru (nici pending, nici selected/rejected/review) si care nu mai poate
 *    fi readusa la o stare valida decat prin reimport.
 *
 * Politica aleasa e cea deja declarata pentru BackupSettings mai sus ("un
 * backup restaurat partial nu trebuie sa strice restul restaurarii"): fiecare
 * inregistrare invalida e SARITA si numarata, restul se restaureaza normal.
 */
function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Un dictionar plat de numere finite (weights, si valorile numerice din featureStats). */
function isNumberRecord(v: unknown): v is Record<string, number> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
    && Object.values(v as Record<string, unknown>).every(isFiniteNumber);
}

function isValidFeatureStats(v: unknown): v is ContextModelRecord['featureStats'] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  return Object.values(v as Record<string, unknown>).every(
    s => !!s && typeof s === 'object' && isFiniteNumber((s as { mean?: unknown }).mean)
      && isFiniteNumber((s as { m2?: unknown }).m2) && isFiniteNumber((s as { n?: unknown }).n)
  );
}

function isValidContextModel(v: unknown): v is ContextModelRecord {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  return typeof m.contextKey === 'string' && m.contextKey.length > 0
    && isNumberRecord(m.weights) && isValidFeatureStats(m.featureStats)
    && isFiniteNumber(m.bias) && isFiniteNumber(m.sampleCount) && m.sampleCount >= 0;
}

function isValidPerson(v: unknown): v is KnownPerson {
  if (!v || typeof v !== 'object') return false;
  const p = v as Record<string, unknown>;
  return typeof p.id === 'string' && p.id.length > 0 && typeof p.name === 'string'
    // `length > 0`: un profil inrolat FARA nicio referinta faciala nu poate
    // potrivi nimic niciodata — e o intrare stricata, nu una goala legitima.
    && Array.isArray(p.embeddings) && p.embeddings.length > 0
    && p.embeddings.every(e => Array.isArray(e) && e.length > 0 && e.every(isFiniteNumber));
}

const VALID_STATUSES: readonly PhotoRecord['status'][] = ['pending', 'selected', 'rejected', 'review', 'candidate'];

function isValidDecision(v: unknown): v is BackupPhotoDecision {
  if (!v || typeof v !== 'object') return false;
  const d = v as Record<string, unknown>;
  return typeof d.fileName === 'string'
    && (d.capturedAt === undefined || isFiniteNumber(d.capturedAt))
    && (VALID_STATUSES as readonly unknown[]).includes(d.status)
    && (d.rating === undefined || isFiniteNumber(d.rating))
    && (d.aiDecided === undefined || typeof d.aiDecided === 'boolean');
}

/** amprenta unei poze pentru potrivire intre sesiuni — id-ul (UUID) nu supravietuieste unui reimport. */
function fingerprint(p: { fileName: string; capturedAt?: number }): string {
  return `${p.fileName}|${p.capturedAt ?? 0}`;
}

function isValidFaceCorrection(v: unknown): v is BackupFaceCorrection {
  if (!v || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  return typeof c.fileName === 'string'
    && (c.capturedAt === undefined || isFiniteNumber(c.capturedAt))
    && Array.isArray(c.faces) && c.faces.length > 0
    && c.faces.every(f => {
      if (!f || typeof f !== 'object') return false;
      const face = f as Record<string, unknown>;
      return Number.isInteger(face.faceIndex) && (face.faceIndex as number) >= 0
        && (face.personId === undefined || face.personId === null || typeof face.personId === 'string')
        && (face.personName === undefined || face.personName === null || typeof face.personName === 'string')
        && (face.notPersonIds === undefined || (Array.isArray(face.notPersonIds) && face.notPersonIds.every(id => typeof id === 'string')));
    });
}

const isPrintList = (v: unknown): v is { fileName: string; capturedAt?: number }[] => Array.isArray(v)
  && v.every(m => !!m && typeof m === 'object' && typeof m.fileName === 'string' && (m.capturedAt === undefined || isFiniteNumber(m.capturedAt)));
function isValidBackupAlbum(v: unknown): v is BackupAlbum {
  if (!v || typeof v !== 'object') return false;
  const a = v as Record<string, unknown>;
  return typeof a.id === 'string' && (a.kind === 'month' ? /^\d{4}-\d{2}$/.test(a.id) : a.kind === 'kid' && a.id.startsWith('kid:'))
    && typeof a.title === 'string' && isFiniteNumber(a.updatedAt) && (a.removed === undefined || isPrintList(a.removed))
    && Array.isArray(a.pages) && a.pages.every(g => !!g && typeof g === 'object' && isPrintList(g.photos) && (g.line === undefined || typeof g.line === 'string'));
}

function isValidBackupCollection(v: unknown): v is BackupCollection {
  if (!v || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  return typeof c.name === 'string' && c.name.length > 0 && isFiniteNumber(c.createdAt)
    && (c.isPrivate === undefined || typeof c.isPrivate === 'boolean')
    && Array.isArray(c.members)
    && c.members.every(m => !!m && typeof m === 'object'
      && typeof (m as Record<string, unknown>).fileName === 'string'
      && ((m as Record<string, unknown>).capturedAt === undefined || isFiniteNumber((m as Record<string, unknown>).capturedAt)));
}

function isValidJournalEntry(v: unknown): v is Omit<AiJournalRecord, 'id'> {
  if (!v || typeof v !== 'object') return false;
  const e = v as Record<string, unknown>;
  return isFiniteNumber(e.at) && (e.kind === 'redecide' || e.kind === 'series')
    && (e.photoId === undefined || typeof e.photoId === 'string')
    && (e.count === undefined || isFiniteNumber(e.count))
    && (e.changed === undefined || isFiniteNumber(e.changed));
}

function isValidTrashed(v: unknown): v is BackupTrashed {
  if (!v || typeof v !== 'object') return false;
  const t = v as Record<string, unknown>;
  return typeof t.uri === 'string' && t.uri.length > 0 && isFiniteNumber(t.at)
    && (t.capturedAt === undefined || isFiniteNumber(t.capturedAt));
}

/**
 * Bug real gasit de auditul QA (atomicitate): scrierile de mai jos (persons +
 * contextModels + bucla de decizii per-poza) rulau in afara oricarei
 * tranzactii Dexie — o intrerupere la mijloc (tab inchis, eroare
 * QuotaExceededError neasteptata, care lipsea complet din acest fisier spre
 * deosebire de importPipeline.ts/store.ts syncOriginal) putea lasa persons
 * restaurate dar contextModels nu (sau invers), si/sau doar unele decizii
 * aplicate — stare partiala, fara rollback. `db.transaction` face toate
 * scrierile din interior atomice: ori toate reusesc, ori (la orice eroare)
 * niciuna nu se aplica.
 */
export async function restoreBackup(data: BackupData): Promise<RestoreResult> {
  let decisionsMatched = 0;
  let correctionsApplied = 0;
  let collectionsRestored = 0;
  let journalRestored = 0;
  let trashedRestored = 0;
  // Vezi isValidContextModel/isValidPerson/isValidDecision mai sus pentru ce
  // anume strica o singura inregistrare nevalidata ajunsa in IndexedDB.
  const persons = data.persons.filter(isValidPerson);
  const contextModels = data.contextModels.filter(isValidContextModel);
  const decisions = data.photoDecisions.filter(isValidDecision);
  const corrections = (data.faceCorrections ?? []).filter(isValidFaceCorrection);
  const backupCollections = (data.collections ?? []).filter(isValidBackupCollection);
  const journalEntries = (data.aiJournal ?? []).filter(isValidJournalEntry);
  const backupAlbums = (data.albums ?? []).filter(isValidBackupAlbum);
  const trashedEntries = (data.trashed ?? []).filter(isValidTrashed);

  await db.transaction('rw', [db.persons, db.contextModels, db.photos, db.embeddingMemory, db.tagMemory, db.analyses, db.collections, db.aiJournal, db.trashed, db.albums], async () => {
    if (persons.length) await db.persons.bulkPut(persons);
    if (contextModels.length) await db.contextModels.bulkPut(contextModels);
    if (data.embeddingMemory) await db.embeddingMemory.put(data.embeddingMemory);
    if (data.tagMemory) await db.tagMemory.put(data.tagMemory);

    // Bug real gasit de auditul QA (coliziuni de amprenta): daca doua poze
    // CURENTE au acelasi nume+data capturii (plauzibil la unirea mai multor
    // carduri de memorie cu suprapunere de nume/timp de burst), un Map cheie
    // unica pastra doar ultima — cealalta nu primea niciodata decizia
    // restaurata, silentios. Acum tinem TOATE potrivirile per amprenta si
    // aplicam decizia restaurata identic pe fiecare — conservator (nu putem
    // distinge cert intre ele din amprenta), dar niciuna nu mai e ignorata.
    const currentPhotos = await db.photos.toArray();
    const byFingerprint = new Map<string, PhotoRecord[]>();
    for (const p of currentPhotos) {
      const key = fingerprint(p);
      const bucket = byFingerprint.get(key);
      if (bucket) bucket.push(p); else byFingerprint.set(key, [p]);
    }
    // Scrierile grupate pe (stare, notă), nu câte un update pe decizie (Muse val 15, C-8): la
    // 30.000 de decizii, zeci de mii de scrieri în aceeași tranzacție țineau minute fără progres.
    const byChange = new Map<string, { status: PhotoRecord['status']; rating: number | undefined; aiDecided: boolean | undefined; ids: string[] }>();
    for (const d of decisions) {
      const matches = byFingerprint.get(fingerprint(d));
      if (!matches) continue;
      for (const match of matches) {
        if (match.status === d.status && (match.rating ?? 0) === (d.rating ?? 0)
          && (d.aiDecided === undefined || match.aiDecided === d.aiDecided)) continue;
        const key = `${d.status}|${d.rating ?? ''}|${d.aiDecided ?? ''}`;
        const g = byChange.get(key) ?? { status: d.status, rating: d.rating, aiDecided: d.aiDecided, ids: [] };
        g.ids.push(match.id);
        byChange.set(key, g);
        decisionsMatched++;
      }
    }
    for (const g of byChange.values()) {
      for (let i = 0; i < g.ids.length; i += 1000) {
        await db.photos.where(':id').anyOf(g.ids.slice(i, i + 1000)).modify({ status: g.status, rating: g.rating, ...(g.aiDecided === undefined ? {} : { aiDecided: g.aiDecided }) });
      }
    }

    for (const d of decisions) {
      const notSo = Array.isArray(d.notSo) ? d.notSo.filter(isNotSo) : [];
      if (!notSo.length) continue;
      for (const match of byFingerprint.get(fingerprint(d)) ?? []) {
        const all = [...new Set([...(match.notSo ?? []), ...notSo])];
        setNotSo(match.id, all);
        await db.photos.update(match.id, { notSo: all, ...(all.includes('series') ? { groupId: '' } : {}) });
        // Rescrisă, analiza trece prin corecții (stratul din core/notSo.ts).
        const analysis = await db.analyses.get(match.id);
        if (analysis) await db.analyses.put(analysis);
      }
    }

    // ——— Secțiunile v3, în aceeași tranzacție (aceeași politică de atomicitate). ———
    if (corrections.length) {
      const analyses = await db.analyses.toArray();
      const analysisByPhoto = new Map(analyses.map(a => [a.photoId, a]));
      for (const c of corrections) {
        const matches = byFingerprint.get(fingerprint(c)) ?? [];
        for (const match of matches) {
          const analysis = analysisByPhoto.get(match.id);
          if (!analysis) continue;
          let touched = false;
          for (const f of c.faces) {
            const face = analysis.faces[f.faceIndex];
            if (!face) continue;
            if (f.personId !== undefined && face.personId !== f.personId) { face.personId = f.personId; touched = true; }
            if (f.personName !== undefined && face.personName !== f.personName) { face.personName = f.personName; touched = true; }
            if (f.notPersonIds !== undefined
              && JSON.stringify(face.notPersonIds ?? []) !== JSON.stringify(f.notPersonIds)) {
              face.notPersonIds = f.notPersonIds; touched = true;
            }
          }
          if (touched) { await db.analyses.put(analysis); correctionsApplied++; }
        }
      }
    }

    if (backupCollections.length) {
      const existing = await db.collections.toArray();
      for (const c of backupCollections) {
        const memberIds = [...new Set(
          c.members.flatMap(m => (byFingerprint.get(fingerprint(m)) ?? []).map(p => p.id))
        )];
        // Aceeași colecție (același nume + aceeași zi de creare) nu se dublează
        // la o restaurare repetată — membrii se unesc.
        const same = existing.find(e => e.name === c.name && e.createdAt === c.createdAt);
        if (same) {
          const merged = [...new Set([...same.memberIds, ...memberIds])];
          if (merged.length !== same.memberIds.length) {
            await db.collections.update(same.id, { memberIds: merged });
            collectionsRestored++;
          }
          continue;
        }
        const record: CollectionRecord = {
          id: `restored-${c.createdAt}-${Math.abs([...c.name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7))}`,
          name: c.name,
          createdAt: c.createdAt,
          memberIds,
          ...(c.isPrivate ? { isPrivate: true } : {})
        };
        await db.collections.put(record);
        existing.push(record);
        collectionsRestored++;
      }
    }

    for (const a of backupAlbums) {
      const idsOf = (list: readonly { fileName: string; capturedAt?: number }[]) =>
        [...new Set(list.flatMap(m => (byFingerprint.get(fingerprint(m)) ?? []).slice(0, 1).map(p => p.id)))];
      const old = await db.albums.get(a.id);
      // Ce a schimbat omul pe telefonul ăsta între timp nu se rescrie; dreptul la album se păstrează oricum.
      if (old?.edited && old.updatedAt >= a.updatedAt) {
        if (a.unlocked && !old.unlocked) await db.albums.update(a.id, { unlocked: true });
        continue;
      }
      // Pozele nu sunt (încă) pe telefonul ăsta: un album fără nicio poză n-ar avea ce arăta.
      if (!a.pages.some(g => idsOf(g.photos).length)) continue;
      const { pages, removed, ...rest } = a;
      await db.albums.put({
        ...rest, removed: idsOf(removed ?? []),
        pages: pages.map(({ photos: list, line, ...extra }) => ({ ...extra, photoIds: idsOf(list), ...(line !== undefined ? { line } : {}) })),
        ...(a.unlocked || old?.unlocked ? { unlocked: true } : {})
      });
    }

    if (journalEntries.length) {
      const existing = await db.aiJournal.toArray();
      const seen = new Set(existing.map(e => `${e.at}|${e.kind}|${e.photoId ?? ''}|${e.count ?? ''}`));
      for (const e of journalEntries) {
        const key = `${e.at}|${e.kind}|${e.photoId ?? ''}|${e.count ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await db.aiJournal.add(e as AiJournalRecord);
        journalRestored++;
      }
    }

    if (trashedEntries.length) {
      for (const t of trashedEntries) {
        const record: TrashedRecord = { uri: t.uri, at: t.at, ...(t.capturedAt !== undefined ? { capturedAt: t.capturedAt } : {}) };
        await db.trashed.put(record);
        trashedRestored++;
      }
    }
  });

  // ContextEngine tine modelele in cache, in memorie — fara reload() ar continua
  // sa foloseasca (si sa suprascrie la urmatoarea corectie) versiunea veche
  await contextEngine.reload();
  if (analysisPool.isReady) {
    await analysisPool.setKnownPersons(await db.persons.toArray()).catch(() => {});
  }

  if (data.settings) applySettings(data.settings);

  return {
    // Numarul REAL scris, nu lungimea listei din fisier — altfel notice-ul din
    // store.ts ar raporta "N persoane restaurate" inclusiv pentru intrari sarite.
    personsRestored: persons.length,
    modelsRestored: contextModels.length,
    decisionsMatched,
    // Totalul din FIȘIER (Muse val 15, C-7): „potrivite X din Y” nu mai ascunde înregistrările sărite.
    decisionsTotal: data.photoDecisions.length,
    settingsRestored: !!data.settings,
    personsSkipped: data.persons.length - persons.length,
    modelsSkipped: data.contextModels.length - contextModels.length,
    decisionsSkipped: data.photoDecisions.length - decisions.length,
    ...(data.faceCorrections ? { correctionsApplied } : {}),
    ...(data.collections ? { collectionsRestored } : {}),
    ...(data.aiJournal ? { journalRestored } : {}),
    ...(data.trashed ? { trashedRestored } : {})
  };
}
