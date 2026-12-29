/**
 * core/nativeMediaLibrary.ts
 * Punte catre plugin-ul Capacitor local MediaLibrary (vezi android/app/src/main/
 * java/com/luminculler/app/plugins/MediaLibraryPlugin.kt) — selectie de poze cu
 * URI content:// PASTRAT (spre deosebire de <input type="file"> din WebView,
 * care preda doar bytes-ii fisierului si arunca URI-ul) si stergere ulterioara
 * prin dialogul de confirmare AL SISTEMULUI (MediaStore.createTrashRequest,
 * API 30+ — tehnic Cos de gunoi, nu stergere bruta, dar prezentata
 * utilizatorului ca definitiva, vezi MediaLibraryPlugin.kt pentru motiv) —
 * vezi state/store.ts:deleteRejectedPhotos.
 *
 * Doar Android nativ: pe web/PWA, "sterge din telefon" nu are sens (nu exista
 * fisier de sters, doar Blob-uri in IndexedDB) — apelantul trebuie sa verifice
 * isNativeMediaLibraryAvailable() inainte de a oferi actiunea in UI.
 */
import { registerPlugin, Capacitor } from '@capacitor/core';
import { createLazyFile } from './lazyFile';
import { RAW_EXTENSIONS } from './rawDecoder';

/** O poză din lista galeriei. `size`/`mime` lipsesc la un APK mai vechi decât pagina. */
export interface GalleryListItem { uri: string; name: string; capturedAt: number; size?: number; mime?: string }

interface MediaLibraryPluginApi {
  pickPhotos(): Promise<{ cancelled: boolean; photos: { uri: string; name: string }[] }>;
  deletePhotos(options: { uris: string[] }): Promise<{ cancelled: boolean; skippedUris: string[] }>;
  trashSupport(): Promise<{ supported: boolean }>;
  missingPhotos(options: { uris: string[] }): Promise<{ missing: string[]; moved?: MovedPhoto[] }>;
  favoritePhotos(options: { uris: string[] }): Promise<{ favorites: string[]; away?: string[] }>;
  untrashPhotos(options: { uris: string[] }): Promise<{ cancelled: boolean }>;
  trashedPhotos(): Promise<{ photos: { uri: string; capturedAt: number; expiresAt: number; thumb?: string }[]; complete?: boolean }>;
  galleryOverview(): Promise<{ granted: boolean; totalCount: number }>;
  galleryDateRange(): Promise<{ granted: boolean; earliestMs?: number; latestMs?: number }>;
  countPhotosSince(options: { sinceMs: string }): Promise<{ granted: boolean; count: number }>;
  photosInRange(options: { startMs: string; endMs: string }): Promise<{ granted: boolean; photos: GalleryListItem[] }>;
  galleryFolders(): Promise<{ granted: boolean; folders: { id: string; name: string; count: number }[] }>;
  photosInFolder(options: { bucketId: string }): Promise<{ granted: boolean; photos: GalleryListItem[] }>;
  photosAccess(): Promise<{ access: PhotosAccess }>;
  openAppSettings(): Promise<void>;
  photoLocations(options: { uris: string[] }): Promise<{ granted: boolean; locations: { uri: string; latitude: number; longitude: number }[] }>;
}

/** Coordonatele unei poze, in grade zecimale — vezi readNativePhotoLocations. */
export interface MediaLocation {
  latitude: number;
  longitude: number;
}

/**
 * "limited" = Android 14+, utilizatorul a ales "Permite cu acces limitat" in
 * dialogul de permisiuni (optiunea pe care sistemul o si evidentiaza). Atunci
 * vedem DOAR pozele bifate manual atunci, deci tot ce citeste galeria ca intreg
 * — "Adu pe perioade", Supervizorul galeriei — nu are ce numara.
 */
export type PhotosAccess = 'full' | 'limited' | 'denied' | 'unavailable';

/**
 * Fereastra Android de permisiune pentru poze apare abia când omul a cerut ceva de la
 * galerie („Analizează galeria” / „Aleg eu”), nu la deschiderea aplicației, peste ecranul
 * de bun venit pe care încă îl citea (raportat). Până atunci, funcțiile care ar cere
 * permisiunea întorc „fără acces” în liniște, dacă permisiunea nu e deja dată.
 */
let promptAllowed = false;
export function allowGalleryPrompt(): void { promptAllowed = true; }
/**
 * Cu acces limitat (Android 14+) nu întrebăm singuri: nativul cere atunci accesul complet, iar Android redeschide
 * fereastra „Selectează poze” la fiecare intrare pe Azi. Răspunsul rămânea oricum „fără acces”.
 * `asked`: omul a apăsat pe permisiuni, deci fereastra e chiar ce a cerut.
 */
async function mayTouchGallery(asked = false): Promise<boolean> {
  if (promptAllowed && asked) return true;
  const access = await getPhotosAccess();
  return access === 'full' || (access === 'limited' ? asked : promptAllowed);
}

const MediaLibraryNative = registerPlugin<MediaLibraryPluginApi>('MediaLibrary');

/** Sigur de apelat si pe web — registerPlugin() nu esueaza la incarcare, doar la apelul efectiv al unei metode. */
export function isNativeMediaLibraryAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('MediaLibrary');
}

export interface NativePickedPhoto {
  uri: string;
  name: string;
  file: File;
}

/**
 * Deschide selectorul nativ si intoarce (File, URI) pentru fiecare poza
 * aleasa — File-ul e citit prin Capacitor.convertFileSrc (expune URI-ul
 * content:// ca URL fetch-abil in WebView), nu printr-un plugin separat de
 * citire bytes, ca sa nu mai adaugam cod Kotlin doar pentru asta. Poze
 * ilizibile individual (permisiune revocata intre selectie si citire) sunt
 * ignorate, la fel ca in filePicker.ts:pickImportFiles — un singur fisier
 * picat nu trebuie sa arunce tot lotul.
 */
/**
 * Plafon pe dialogurile sistemului (Muse val 15, C-2): dacă rezultatul activității se pierde (sistemul
 * a distrus-o sub presiune de memorie), promisiunea nu se mai așeza niciodată și ecranul rămânea „ocupat”.
 * Plafonul e lung — omul poate sta legitim în dialog — iar expirarea e o eroare, nu „șters”.
 */
function withNativeTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('dialogul sistemului nu a răspuns')), ms);
    p.then(v => { clearTimeout(id); resolve(v); }, e => { clearTimeout(id); reject(e); });
  });
}
const DIALOG_MS = 5 * 60_000;

export async function pickNativePhotos(): Promise<NativePickedPhoto[]> {
  const result = await withNativeTimeout(MediaLibraryNative.pickPhotos(), 2 * DIALOG_MS);
  if (result.cancelled || !result.photos.length) return [];
  const settled = await Promise.allSettled(
    result.photos.map(async p => {
      const response = await fetch(Capacitor.convertFileSrc(p.uri));
      const blob = await response.blob();
      const file = new File([blob], p.name, { type: blob.type });
      return { uri: p.uri, name: p.name, file };
    })
  );
  const photos: NativePickedPhoto[] = [];
  settled.forEach(r => {
    if (r.status === 'fulfilled') photos.push(r.value);
    else console.warn('Poza ilizibila din selectia nativa, ignorata:', r.reason);
  });
  return photos;
}

/**
 * Cere mutarea in Cosul de gunoi al telefonului (nu stergere definitiva —
 * recuperabile de acolo, fereastra tipica ~30-60 zile, gestionata de sistem)
 * prin dialogul de confirmare al sistemului. Intoarce `cancelled: true` daca
 * utilizatorul a refuzat in acel dialog SAU daca lista de URI-uri era goala —
 * apelantul nu trebuie sa trateze niciun caz ca eroare, doar promisiunea
 * respinsa inseamna ca cererea nici n-a putut fi pornita (ex. Android < 11).
 *
 * `skippedUris` (bug real raportat de utilizator): unele URI-uri din lot pot
 * deveni neaccesibile intre import si stergere (ex. permisiunea "Acces la
 * fotografii selectate" pe Android 14+, revocata/schimbata intre timp) — vezi
 * MediaLibraryPlugin.kt:deletePhotos. Acestea sunt OMISE din cererea de
 * stergere (nu mai blocheaza intreg lotul care altfel ar fi esuat 100%), dar
 * returnate exact (URI-urile ORIGINALE, nu cele convertite intern) ca
 * apelantul (state/store.ts:deleteRejectedPhotos) sa NU le scoata din
 * biblioteca aplicatiei — tot mai exista pe telefon, doar n-au putut fi mutate
 * in Cosul de gunoi de data asta.
 */
/**
 * Are telefonul un coș? Android 11+ da; pe 8–10, MediaStore nu are, iar o ștergere ar fi pentru totdeauna.
 * Atunci nu ștergem și spunem de ce. Un APK mai vechi, fără întrebarea asta, se poartă ca până acum.
 */
let trashAnswer: Promise<boolean> | null = null;
export function canTrash(): Promise<boolean> {
  if (!isNativeMediaLibraryAvailable()) return Promise.resolve(true);
  return (trashAnswer ??= MediaLibraryNative.trashSupport().then(r => r.supported !== false, () => true));
}

/** Pozele din coșul Android (Android 11+); listă goală când nu se poate citi. */
export async function trashedNativePhotos(): Promise<{ uri: string; capturedAt: number; expiresAt: number; thumb?: string }[]> {
  if (!Capacitor.isNativePlatform()) return [];
  return (await trashedNativeList()).photos;
}

/**
 * Coșul Android cu steagul „listă întreagă” (val 15, C-1). Doar o listă întreagă poate spune că o
 * poză lipsă a fost pusă înapoi; un APK vechi (fără steag) sau o eroare = listă incompletă.
 */
export async function trashedNativeList(): Promise<{ photos: { uri: string; capturedAt: number; expiresAt: number; thumb?: string }[]; complete: boolean }> {
  if (!Capacitor.isNativePlatform()) return { photos: [], complete: false };
  try {
    const r = await MediaLibraryNative.trashedPhotos();
    return { photos: r.photos ?? [], complete: r.complete === true };
  } catch { return { photos: [], complete: false }; }
}

/** Scoate pozele din coșul galeriei (după „Anulează”); dialogul sistemului cere confirmarea. */
export async function untrashNativePhotos(uris: string[]): Promise<{ cancelled: boolean }> {
  if (!uris.length) return { cancelled: true };
  return withNativeTimeout(MediaLibraryNative.untrashPhotos({ uris }), DIALOG_MS);
}

/** Aceeași poză de pe cardul SD, cu altă adresă în galerie după ce cardul s-a întors. */
export interface MovedPhoto { from: string; to: string }

/**
 * Pozele din aplicație care nu mai sunt în galeria telefonului (șterse din altă parte). Cele de pe un card
 * scos nu sunt șterse, deci nu apar aici (CardPhotos.kt); cele întoarse cu altă adresă vin prin `onMoved`.
 */
export async function missingNativePhotos(uris: string[], onMoved?: (moved: MovedPhoto[]) => Promise<void>): Promise<string[]> {
  if (!uris.length || !isNativeMediaLibraryAvailable()) return [];
  try {
    const r = await MediaLibraryNative.missingPhotos({ uris });
    if (r.moved?.length) await onMoved?.(r.moved);
    return r.missing ?? [];
  } catch { return []; }
}

/** Pozele marcate cu inimă în galeria telefonului (Android 11+). Eroare → listă goală. */
export async function favoriteNativePhotos(uris: string[]): Promise<string[]> {
  return (await favoriteNativePhotosChecked(uris)) ?? [];
}

/**
 * Ca favoriteNativePhotos, dar spune când NU s-a putut verifica: `null` = necunoscut.
 * Plasele de siguranță (coșul, autonomia) trebuie să cadă ÎNCHIS la necunoscut —
 * „n-am putut verifica” nu are voie să însemne „nu sunt favorite” (raport Muse val 1, R1-1).
 */
export async function favoriteNativePhotosChecked(uris: string[], /** Pozele de pe un card SD scos acum: nu se știe dacă sunt favorite. */ onAway?: (uris: string[]) => void): Promise<string[] | null> {
  if (!uris.length || !isNativeMediaLibraryAvailable()) return [];
  try {
    const r = await MediaLibraryNative.favoritePhotos({ uris });
    if (r.away?.length) onAway?.(r.away);
    return r.favorites ?? [];
  } catch { return null; }
}

/**
 * Plasa de siguranță înainte de coș: pozele favorite din galeria telefonului nu se șterg
 * niciodată, oricum ar fi ajuns pe listă. Se întorc în `skippedUris` și în `favorites`.
 */
export async function deleteNativePhotos(uris: string[]): Promise<{ cancelled: boolean; skippedUris: string[]; favorites: string[] }> {
  if (!uris.length) return { cancelled: true, skippedUris: [], favorites: [] };
  const checked = await favoriteNativePhotosChecked(uris);
  // Nu știm care sunt favorite: nu ștergem nimic (ca un „Anulează”), decât să riscăm una.
  if (checked === null) return { cancelled: true, skippedUris: [], favorites: [] };
  const favorites = checked;
  const fav = new Set(favorites);
  const rest = uris.filter(u => !fav.has(u));
  if (!rest.length) return { cancelled: false, skippedUris: favorites, favorites };
  const r = await withNativeTimeout(MediaLibraryNative.deletePhotos({ uris: rest }), DIALOG_MS);
  return { ...r, skippedUris: [...r.skippedUris, ...favorites], favorites };
}

/**
 * "Cate poze ai in galerie" (Acasa, plan modernizare) — cere permisiunea de
 * CITIRE a galeriei (READ_MEDIA_IMAGES/READ_EXTERNAL_STORAGE, prima data cand
 * se apeleaza asta) si intoarce DOAR un numar (MediaStore.query cu COUNT, fara
 * sa citeasca bytes-ii vreunei poze) — nu aduce nimic in aplicatie, doar
 * vizibilitate. Importul efectiv ramane strict prin pickNativePhotos() de mai sus.
 *
 * NEVALIDAT inca pe device real — vezi comentariul din MediaLibraryPlugin.kt.
 */
export async function readGalleryOverview(asked = false): Promise<{ granted: boolean; totalCount: number }> {
  if (!(await mayTouchGallery(asked))) return { granted: false, totalCount: 0 };
  return MediaLibraryNative.galleryOverview();
}

/**
 * "Supervizorul galeriei" (cerinta directa a utilizatorului: import pe
 * perioade cronologice, cele mai vechi intai) — vezi state/gallerySupervisor.ts
 * si MediaLibraryPlugin.kt:galleryDateRange (NEVALIDAT inca pe device real).
 * earliestMs/latestMs absente = galerie goala sau fara nicio poza cu data cunoscuta.
 */
export async function readGalleryDateRange(): Promise<{ granted: boolean; earliestMs?: number; latestMs?: number }> {
  if (!(await mayTouchGallery())) return { granted: false };
  return MediaLibraryNative.galleryDateRange();
}

/**
 * Cate poze noi are galeria de la un moment incoace — DOAR numarul, nicio poza
 * peste punte (vezi countPhotosSince in MediaLibraryPlugin.kt).
 *
 * Nu CERE permisiunea daca nu e deja data: singurul apelant e un memento care
 * apare de la sine, iar o aplicatie care ridica dialogul de permisiuni fara ca
 * omul sa fi cerut ceva e exact ce aplicatia asta nu vrea sa fie. Fara
 * permisiune intoarce `granted: false`, si apelantul revine la mesajul care nu
 * are nevoie de galerie.
 *
 * Milisecundele merg ca TEXT: nu incap intr-un Int pe 32 de biti, acelasi motiv
 * ca la pickPhotosInRange.
 */
export async function countGalleryPhotosSince(sinceMs: number): Promise<{ granted: boolean; count: number }> {
  if (!isNativeMediaLibraryAvailable()) return { granted: false, count: 0 };
  try {
    return await MediaLibraryNative.countPhotosSince({ sinceMs: String(Math.floor(sinceMs)) });
  } catch {
    // Plugin mai vechi decat aplicatia (metoda inca inexistenta) sau interogare
    // esuata: un memento n-are voie sa arunce. Necunoscut, nu zero.
    return { granted: false, count: 0 };
  }
}

export interface RangePickedPhoto {
  uri: string;
  name: string;
  capturedAt: number;
  file: File;
}

/**
 * Rezultatul unei citiri din galerie, cu accesul RAPORTAT SEPARAT de continut.
 *
 * Bug real raportat de utilizator: "Adu pozele" nu facea nimic — niciun mesaj,
 * nicio poza, minute intregi. Cauza era ca ambele functii de mai jos colapsau
 * `!granted` si `photos.length === 0` in acelasi `[]`, iar apelantul nu mai
 * avea cum sa deosebeasca "n-am avut voie sa ma uit" de "m-am uitat si nu era
 * nimic". Al doilea caz avanseaza corect cursorul supervizorului; primul NU
 * trebuie sa-l avanseze niciodata, altfel o perioada necitita ramane marcata ca
 * acoperita si pozele din ea nu mai sunt propuse vreodata.
 */
export interface GalleryReadResult {
  granted: boolean;
  photos: RangePickedPhoto[];
}

/**
 * Cate citiri simultane din MediaStore.
 *
 * Bug real raportat de utilizator: "Adu pozele" statea minute intregi fara
 * niciun semn, apoi pornea brusc cu 839 de poze. Cauza nu era o eroare, ci un
 * Promise.allSettled peste TOATA lista — 839 de fetch-uri lansate in aceeasi
 * clipa. WebView-ul le pune la coada oricum, deci nimic nu se termina mai
 * repede; se pierde doar orice posibilitate de a raporta inaintarea, si se
 * incarca degeaba memoria cu sute de blob-uri deodata.
 *
 * 8: destul cat sa acopere latenta de I/O, destul de putin cat sa nu tina in
 * memorie mai mult de cateva poze decodate simultan.
 */
const READ_CONCURRENCY = 8;

/** Cât poate dura citirea unui singur fișier din galerie înainte să fie sărit. */
export const FILE_READ_TIMEOUT_MS = 30_000;

/** Cât se citește din fiecare fișier la citirea galeriei: destul pentru EXIF (importPipeline.ts, EXIF_SNIFF_BYTES). */
export const LAZY_HEAD_BYTES = 128 * 1024;

async function fetchBlob(uri: string, range?: string): Promise<{ status: number; blob: Blob }> {
  // Plafon pe fiecare fișier (Muse val 2, S8-1): un fetch care nu se mai
  // întoarce ținea pe loc toată citirea, fără mesaj.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FILE_READ_TIMEOUT_MS);
  try {
    const response = await fetch(Capacitor.convertFileSrc(uri), { signal: ctrl.signal, ...(range ? { headers: { Range: range } } : {}) });
    return { status: response.status, blob: await response.blob() };
  } finally {
    clearTimeout(timer);
  }
}

async function readOne(p: GalleryListItem, lazy: boolean): Promise<File> {
  const options = (type: string): FilePropertyBag => ({ type, ...(p.capturedAt > 0 ? { lastModified: p.capturedAt } : {}) });
  const whole = async (): Promise<File> => {
    const { blob } = await fetchBlob(p.uri);
    return new File([blob], p.name, options(blob.type || p.mime || ''));
  };
  const size = p.size ?? 0;
  // RAW se decodează mereu în pagină, din fișierul întreg.
  if (!lazy || size <= LAZY_HEAD_BYTES || RAW_EXTENSIONS.test(p.name)) return whole();
  // Doar un răspuns care e exact ce s-a cerut e crezut; orice altceva (un WebView care nu știe
  // „Range”, o mărime veche în MediaStore, o eroare) duce la citirea întreagă, ca până acum.
  const got = await fetchBlob(p.uri, `bytes=0-${LAZY_HEAD_BYTES - 1}`).catch(() => null);
  if (got && (got.status === 200 || got.status === 206) && got.blob.size === size) return new File([got.blob], p.name, options(got.blob.type || p.mime || ''));
  if (got?.status !== 206 || got.blob.size !== LAZY_HEAD_BYTES) return whole();
  return createLazyFile(got.blob, size, p.name, options(got.blob.type || p.mime || ''), whole);
}

/** Poze ilizibile individual sunt ignorate, nu opresc tot lotul. */
async function toFiles(
  raw: GalleryListItem[],
  onProgress?: (done: number, total: number) => void,
  lazy = false
): Promise<RangePickedPhoto[]> {
  const photos: RangePickedPhoto[] = [];
  let index = 0;
  let done = 0;
  onProgress?.(0, raw.length);
  await Promise.all(
    Array.from({ length: Math.min(READ_CONCURRENCY, raw.length) }, async () => {
      while (true) {
        const i = index++;
        if (i >= raw.length) break;
        const p = raw[i];
        try {
          photos.push({ uri: p.uri, name: p.name, capturedAt: p.capturedAt, file: await readOne(p, lazy) });
        } catch (err) {
          console.warn('Poza ilizibila, ignorata:', err);
        }
        onProgress?.(++done, raw.length);
      }
    })
  );
  return photos;
}

/**
 * Aduce DIRECT (fara selector manual) pozele din galerie cu data efectiva in
 * [startMs, endMs) — vezi MediaLibraryPlugin.kt:photosInRange. Aceeasi
 * conversie File prin Capacitor.convertFileSrc ca pickNativePhotos() de mai
 * sus; poze ilizibile individual sunt ignorate, nu opresc tot lotul.
 */
export async function pickPhotosInRange(
  startMs: number, endMs: number,
  onProgress?: (done: number, total: number) => void
): Promise<GalleryReadResult> {
  if (!(await mayTouchGallery())) return { granted: false, photos: [] };
  const result = await MediaLibraryNative.photosInRange({ startMs: String(startMs), endMs: String(endMs) });
  if (!result.granted) return { granted: false, photos: [] };
  return { granted: true, photos: await toFiles(result.photos, onProgress) };
}

/**
 * Doar LISTA pozelor din interval (adresă, nume, dată), fără să le citească.
 * Pentru cititorul galeriei (lumin/galleryReader.ts): întâi alege ce lipsește,
 * apoi citește doar acelea, câte puțin — nu 1.300 de fișiere în memorie deodată.
 */
export async function listPhotosInRange(startMs: number, endMs: number): Promise<{ granted: boolean; photos: GalleryListItem[] }> {
  if (!(await mayTouchGallery())) return { granted: false, photos: [] };
  return MediaLibraryNative.photosInRange({ startMs: String(startMs), endMs: String(endMs) });
}

/**
 * Citește fișierele unei liste (vezi listPhotosInRange). `lazy`: doar începutul fiecăruia, restul la
 * cerere (core/lazyFile.ts) — numai pentru drumul prin importFiles, care știe să ceară fișierul întreg.
 */
export async function readPhotoFiles(raw: GalleryListItem[], opts?: { lazy?: boolean }): Promise<RangePickedPhoto[]> {
  return toFiles(raw, undefined, opts?.lazy === true);
}

/**
 * Foldere din galerie (bucket-uri MediaStore, ex. "Camera", "WhatsApp Images")
 * — cerinta directa a utilizatorului: alternativa la segmentarea cronologica.
 * Vezi MediaLibraryPlugin.kt:galleryFolders (NEVALIDAT inca pe device real).
 */
export async function readGalleryFolders(): Promise<{ granted: boolean; folders: { id: string; name: string; count: number }[] }> {
  if (!(await mayTouchGallery())) return { granted: false, folders: [] };
  return MediaLibraryNative.galleryFolders();
}

/** Aduce DIRECT toate pozele dintr-un folder — vezi pickPhotosInRange mai sus pentru acelasi tipar de conversie File. */
export async function pickPhotosInFolder(
  bucketId: string,
  onProgress?: (done: number, total: number) => void
): Promise<GalleryReadResult> {
  if (!(await mayTouchGallery())) return { granted: false, photos: [] };
  const result = await MediaLibraryNative.photosInFolder({ bucketId });
  if (!result.granted) return { granted: false, photos: [] };
  return { granted: true, photos: await toFiles(result.photos, onProgress) };
}

/**
 * Ce fel de acces la galerie avem acum. 'unavailable' pe web/PWA si pe orice
 * versiune de plugin fara metoda asta (build vechi instalat peste) — apelantul
 * trebuie sa trateze cazul acela ca "nu stiu", nu ca pe o problema.
 */
export async function getPhotosAccess(): Promise<PhotosAccess> {
  if (!isNativeMediaLibraryAvailable()) return 'unavailable';
  try {
    return (await MediaLibraryNative.photosAccess()).access;
  } catch {
    return 'unavailable';
  }
}

/**
 * Cere voia de a citi locul din poze (o singură dată, de obicei fără fereastră: vine cu accesul la
 * galerie). Fără ea, o copie a pozei iese fără loc. `false` = refuzată sau fără plugin.
 */
export async function requestPhotoLocationAccess(): Promise<boolean> {
  if (!isNativeMediaLibraryAvailable()) return false;
  try { return (await MediaLibraryNative.photoLocations({ uris: [] })).granted; } catch { return false; }
}

/**
 * Coordonatele GPS ale pozelor date, citite NATIV — singura cale prin care
 * aplicatia le poate afla deloc pe Android 10+.
 *
 * Bug real raportat de utilizator: "faza cu calatorii, nu apare niciodata
 * nimic, cred ca nu citeste locatia pozelor". Asa era: MediaStore REDACTEAZA
 * tag-urile GPS din fisierul primit de aplicatie, deci parserul EXIF din
 * importPipeline.ts nu avea ce gasi, nicio poza n-avea coordonate, si
 * state/locations.ts nu putea grupa nimic pe locuri. Citirea originalului cere
 * permisiunea ACCESS_MEDIA_LOCATION plus MediaStore.setRequireOriginal() —
 * vezi MediaLibraryPlugin.kt:photoLocations.
 *
 * Intoarce o harta URI -> coordonate, cu DOAR pozele care chiar au locatie:
 * multe poze n-au deloc (captura de ecran, poza descarcata, GPS oprit la
 * declansare), iar asta nu e o eroare. Harta goala si pe web/PWA, unde nu
 * exista plugin — apelantul nu trebuie sa verifice platforma.
 */
export async function readNativePhotoLocations(uris: string[]): Promise<Map<string, MediaLocation>> {
  const out = new Map<string, MediaLocation>();
  if (!isNativeMediaLibraryAvailable() || !uris.length) return out;
  try {
    const result = await MediaLibraryNative.photoLocations({ uris });
    for (const loc of result.locations) {
      out.set(loc.uri, { latitude: loc.latitude, longitude: loc.longitude });
    }
  } catch (err) {
    // Permisiune refuzata, versiune veche de plugin instalata peste, orice
    // altceva: importul merge mai departe fara coordonate, exact ca inainte.
    console.warn('Nu am putut citi locatia pozelor:', err);
  }
  return out;
}

/**
 * Deschide setarile aplicatiei. Dupa ce s-a ales o data "acces limitat",
 * sistemul nu mai arata dialogul, deci asta e singurul drum inapoi la acces
 * complet — fara el, sfatul "schimba permisiunea" ar fi corect si complet
 * neurmaribil.
 */
export async function openAppSettings(): Promise<void> {
  if (!isNativeMediaLibraryAvailable()) return;
  try {
    await MediaLibraryNative.openAppSettings();
  } catch (err) {
    console.error('Nu am putut deschide setarile aplicatiei:', err);
  }
}

/** Doar lista pozelor dintr-un dosar (fără să citească fișierele): pentru curățenia pe dosare. */
export async function listPhotosInFolder(bucketId: string): Promise<{ granted: boolean; photos: GalleryListItem[] }> {
  if (!(await mayTouchGallery())) return { granted: false, photos: [] };
  return MediaLibraryNative.photosInFolder({ bucketId });
}
