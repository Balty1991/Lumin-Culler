/**
 * core/contentNotes.ts
 * Ce se vede concret în poză, ca motiv spus pe înțeles: fața acoperită, privirea în altă
 * parte, omul mic și departe, tăiat de margine, străini în cadru. Raportat: „vreau detalii
 * reale de conținut, de exemplu subiectul nu privește direct la cameră”, nu „nu iese în
 * evidență”. Logică pură, din analiza deja făcută (fețe, CLIP); nu calculează nimic nou.
 *
 * Scările (verificate în faceAnalysis.worker.ts, nativeAnalysis.ts, FaceMeshMath.kt):
 *  - `box` = [x, y, w, h], fracții din lățimea/înălțimea pozei; aria = fracție din poză.
 *  - `eyesOpen` 0..1: pe calea implicită (mesh) e EAR normalizat, pragul de clipit fiind 0.4
 *    (MESH_BLINK_THRESHOLD); pe ML Kit e probabilitatea „ochi deschis”. Sub ~0.45 ochii par
 *    închiși, dar asta poate fi clipit, râs sau privire în jos: de-aia nu spunem „privește în
 *    jos” decât când nu e nici clipit (isBlinking), nici râs, iar capul e aplecat (pitch).
 *  - `faceScore` = încrederea detecției; pe telefon e mereu 1 (neutru), deci „fața acoperită”
 *    apare doar pe web, unde detectorul dă un scor real.
 *  - `eyeContact` 0..1 din unghiul capului (și iris, pe web); absent pe calea ML Kit.
 *  - `headroom` din worker e un scor SIMETRIC (mic și când e prea mult loc deasupra), deci
 *    „capul lipit de margine” se judecă din poziția cutiei, nu din el (bug găsit la QA:
 *    copilul jos în cadru primea „capul e lipit de marginea de sus”).
 */
import { peoplePresence, PEOPLE_AT } from './clip/clipEngine';
import { LAUGH_SMILE, TILT_DEG } from './blinkVerdict';

export type ContentNote =
  | 'faceHidden' | 'peopleFar' | 'eyesDown' | 'lookingAway' | 'smallSubject' | 'cutOff' | 'strangers' | 'noSmile' | 'tightHead'
  | 'lookingAtCamera' | 'closeUp' | 'smiling' | 'wholeFrame';

interface NoteFace {
  box: [number, number, number, number];
  faceScore?: number;
  eyeContact?: number;
  smile?: number;
  personId?: string | null;
  eyesOpen?: { left: number; right: number };
  isBlinking?: boolean;
  /** Înclinarea capului sus/jos, în grade (doar pe calea mesh, de la versiunea care o păstrează). */
  pitch?: number;
}
export interface NoteInput {
  faces: readonly NoteFace[];
  faceCount: number;
  knownFaceCount?: number;
  strangerCount?: number;
  bestSmile?: number;
  /** Bucuria măsurată pe față (FER+), 0..1; vede și zâmbetul cu gura închisă. */
  joy?: number;
  headroom?: number;
  bodyCroppedAtEdge?: boolean;
  bodyWhole?: boolean;
  clipEmbedding?: ArrayLike<number>;
  sceneTags?: readonly string[];
}

/** Etichetele de scenă care înseamnă „sunt oameni în poză” (ML Kit sau CLIP). */
// „Poză de grup”, „selfie”, „mulțime”: oameni, chiar cu fețele prea mici pentru detector (raportat: clasa cu Moș Crăciun, de departe, „nu are un subiect clar”).
export const PEOPLE_TAG = /^(child|baby|person|people|girl|boy|man|woman|toddler|selfie|group photo|crowd|santa|folk costume)$/i;
/** Bebelușii (și cei care dorm) nu „trebuie” să zâmbească. */
const BABY_TAG = /^(baby|toddler|newborn|infant|sleep|sleeping)$/i;

/** Sub atâta (medie pe ambii ochi) ochii par închiși sau lăsați. */
const EYES_LOW = 0.45;
/** Fața principală sub atâta din poză: omul e mic, departe (o față de ~6% din lățime). */
const SMALL_FACE_AREA = 0.005;
/** Peste atâta din poză: portret de aproape, chipul se vede clar. */
const CLOSE_FACE_AREA = 0.06;
/** Cutia feței la mai puțin de atât de marginea de sus: capul e lipit de margine. */
const TOP_EDGE = 0.01;
/** Cutia feței la mai puțin de atât de o margine: fața însăși e tăiată. */
const SIDE_EDGE = 0.005;
/** Fețele necunoscute mai mici de atât față de cea principală sunt „din fundal” (trecători). */
const BACKGROUND_FACE = 0.55;

/** Vede poza oameni, chiar fără nicio față găsită (din spate, departe, cu glugă)? */
export function peopleInFrame(a: Pick<NoteInput, 'clipEmbedding' | 'sceneTags'>): boolean {
  // Întâi etichetele (ieftine); CLIP (zero-shot pe 512 dimensiuni) doar dacă ele nu spun nimic.
  // Se cheamă pentru fiecare poză la încărcarea galeriei (store.ts toView).
  return (a.sceneTags ?? []).some(t => PEOPLE_TAG.test(t))
    || (!!a.clipEmbedding && a.clipEmbedding.length === 512 && peoplePresence(a.clipEmbedding) >= PEOPLE_AT);
}

/** Cusururile (în ordinea în care contează) și calitățile, fiecare cel mult o dată. */
export function contentNotesOf(a: NoteInput, opts?: { clip?: boolean }): ContentNote[] {
  const out: ContentNote[] = [];
  const faces = a.faces.filter(f => f.box[2] > 0 && f.box[3] > 0);
  const main = faces.length ? faces.reduce((x, y) => (x.box[2] * x.box[3] >= y.box[2] * y.box[3] ? x : y)) : undefined;
  // Oameni în poză, dar nicio față găsită: prea departe sau cu fața acoperită.
  // `clip: false` (încărcarea galeriei, val 15): doar etichetele; CLIP-ul vine după pornire, pe felii.
  if (a.faceCount === 0 && !faces.length && peopleInFrame(opts?.clip === false ? { sceneTags: a.sceneTags } : a)) out.push('peopleFar');
  if (!main) return out;

  // Față găsită, dar slab: acoperită (fular, glugă). Doar pe web: pe telefon scorul e mereu 1.
  const hidden = (main.faceScore ?? 1) < 0.5;
  if (hidden) out.push('faceHidden');
  const eyes = main.eyesOpen ? (main.eyesOpen.left + main.eyesOpen.right) / 2 : undefined;
  const eyesLow = eyes !== undefined && eyes < EYES_LOW;
  const laughing = (main.smile ?? a.bestSmile ?? 0) >= LAUGH_SMILE;
  // Privirea în jos: ochii lăsați, dar NU clipit (acela e „ochi închiși”, spus separat) și nu râs
  // (râsul strânge ochii). Cu înclinarea capului știută, doar când capul chiar e aplecat.
  // Fără înclinare măsurată (ML Kit, web), „privește în jos” ar fi o presupunere: nu se spune.
  const tilted = main.pitch !== undefined && Math.abs(main.pitch) >= TILT_DEG;
  const down = eyesLow && !hidden && main.isBlinking !== true && !laughing && tilted;
  if (down) out.push('eyesDown');
  const area = main.box[2] * main.box[3];
  const contact = faces.map(f => f.eyeContact).filter((x): x is number => typeof x === 'number');
  // „Nu privește spre aparat” e deja spus de „privește în jos”: nu de două ori.
  // Nici la un bebeluș sau la cineva care doarme (Muse val 15, P1-5): acolo e definiția somnului, nu un cusur.
  const sleepingNow = main.isBlinking === true || (eyesLow && !laughing) || (a.sceneTags ?? []).some(t => BABY_TAG.test(t));
  if (!down && !sleepingNow && contact.length && Math.max(...contact) < 0.35) out.push('lookingAway');
  if (area < SMALL_FACE_AREA) out.push('smallSubject');
  // Tăiat de margine: fața însăși atinge marginea din stânga, dreapta sau de jos; ori, la un om
  // întreg în cadru (față mică), mâinile sau picioarele sunt tăiate. La un portret de aproape
  // corpul e tăiat oricum de margine, deci nu e un cusur.
  const [x, y, w, h] = main.box;
  const faceCut = x < SIDE_EDGE || x + w > 1 - SIDE_EDGE || y + h > 1 - SIDE_EDGE;
  if (faceCut || (a.bodyCroppedAtEdge === true && area < 0.02)) out.push('cutOff');
  // Străini: fețe necunoscute MICI față de cea principală (trecători din fundal), lângă cel puțin
  // un om cunoscut. O rudă nerecunoscută, cât cel principal, nu e „străin”.
  if ((a.knownFaceCount ?? 0) > 0 && (a.strangerCount ?? 0) > 0) {
    const biggest = Math.max(...faces.map(f => f.box[2]));
    if (faces.some(f => !f.personId && f.box[2] < biggest * BACKGROUND_FACE)) out.push('strangers');
  }
  if (y < TOP_EDGE && area < CLOSE_FACE_AREA * 3) out.push('tightHead');
  // „Nu zâmbește” nu se spune unui bebeluș, cuiva care doarme (ochii închiși) sau unei fețe acoperite.
  const asleep = main.isBlinking === true || (eyesLow && !laughing);
  const baby = (a.sceneTags ?? []).some(t => BABY_TAG.test(t));
  // Zâmbetul cu gura închisă scapă detectorului de zâmbet (raportat: fetița cu pisica, „nu zâmbește”):
  // bucuria măsurată pe față sau eticheta „zâmbet” a pozei îl văd, deci nu se spune „nu zâmbește”.
  const softSmile = (a.joy ?? 0) >= 0.4 || (a.sceneTags ?? []).some(t => /^(smile|smiling|happy|laugh|laughing)$/i.test(t));
  if ((a.bestSmile ?? 0) < 0.15 && !hidden && !asleep && !baby && !softSmile) out.push('noSmile');
  if (contact.length && Math.max(...contact) >= 0.6 && !down && !eyesLow && main.isBlinking !== true) out.push('lookingAtCamera');
  if (area >= CLOSE_FACE_AREA && !hidden) out.push('closeUp');
  if ((a.bestSmile ?? 0) >= 0.6) out.push('smiling');
  // „Încape tot în cadru” doar când gleznele și mâinile chiar s-au văzut. „Nimic tăiat de margine” nu ajunge:
  // iese și când postura n-a găsit pe nimeni, și la fetița de după masă, din care se văd doar umerii.
  // La mai mulți oameni nu se știe despre cine e vorba.
  if (a.bodyWhole === true && a.faceCount === 1 && a.bodyCroppedAtEdge === false && !faceCut && area >= SMALL_FACE_AREA && area < CLOSE_FACE_AREA) out.push('wholeFrame');
  return out;
}

// Fără 'peopleFar': nota vine din etichete când detectorul n-a văzut fețele — de obicei fiindcă sunt
// mici (oameni în picioare, în cadru întreg), nu un cusur al pozei (raportat: copiii cu Moș Crăciun).
export const BAD_NOTES: ReadonlySet<ContentNote> = new Set(['faceHidden', 'eyesDown', 'lookingAway', 'smallSubject', 'cutOff', 'strangers', 'tightHead', 'noSmile']);
