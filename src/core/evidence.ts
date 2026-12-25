/**
 * core/evidence.ts
 * Ce are voie AI-ul să SPUNĂ despre o poză. Regula (4.0): o afirmație cere un semnal puternic sau două slabe,
 * independente; altfel nu se spune. Raportat de pe telefon: „doarme liniștit” la un bebeluș care plângea,
 * „animalul din poză” la un ren de pluș, „e momentul tortului” la un ceas de perete.
 *
 * Puterea unei etichete se vede din scrierea ei: CLIP, descrierea și detectorul de obiecte le pun cu literă
 * mică (praguri de la 0,5 în sus), ML Kit cu literă mare, de la 0,6 pe 400 de etichete: un indiciu, nu o dovadă.
 */
import type { FaceInsight } from './db';
import { mainFaces, TILT_DEG } from './blinkVerdict';

interface Tagged { sceneTags?: readonly string[]; aiDescription?: string; notSo?: readonly string[] }

/** Ce se vede e un lucru făcut să semene: jucărie, statuie, desen, ecran, obiect cu un model pe el. */
const FAKE_TAG = /\b(toy|plush|stuffed|teddy|doll|puppet|figurine|statue|sculpture|mannequin|snow globe|drawing|painting|illustration|cartoon|comics?|poster|mural|graffiti|tattoo|sticker|clock|screen|television|tv|monitor|laptop|computer|display|screenshot|meme|costume|mask|magazine|advertising|wallpaper|embroidery)\b/i;
const FAKE_TEXT = /\b(toys?|plush|stuffed|teddy|dolls?|puppets?|figurines?|statues?|sculptures?|mannequins?|drawings?|drawn|paintings?|painted|cartoons?|posters?|murals?|stickers?|clocks?|(tv|television|computer|laptop|phone) (screen|monitor)|screens?|monitors?|masks?|ornaments?|printed)\b/i;
/** Fața însăși nu e a unui om din fața aparatului (nu doar un televizor în spatele copilului). */
const PICTURED_TAG = /^(meme|screenshot|statue|sculpture|mannequin|cartoon|drawing|painting|illustration|poster|doll)$/i;
const PICTURED_TEXT = /^(an?|the|this is an?|the image shows an?|two|three|several|some)?\s*((close[- ]?up|picture|photo|image|black and white) (of )?(an?|the)?\s*)?([a-z-]+ ){0,2}(statues?|sculptures?|mannequins?|dolls?|cartoons?|drawings?|paintings?|posters?|screenshots?|(computer|laptop|tv|television|phone) (screen|monitor))\b/i;

export function lookalike(p: Tagged): boolean {
  return (p.sceneTags ?? []).some(t => FAKE_TAG.test(t)) || FAKE_TEXT.test(p.aiDescription ?? '');
}
export function picturedFace(p: Tagged): boolean {
  return (p.sceneTags ?? []).some(t => PICTURED_TAG.test(t)) || PICTURED_TEXT.test((p.aiDescription ?? '').trim());
}

/** Etichetă dovedită: pusă de CLIP / descriere, sau de ML Kit și încă un semn din aceeași familie. */
export function proven(p: Tagged, tag: RegExp, support?: RegExp): boolean {
  const tags = p.sceneTags ?? [];
  const hits = tags.filter(t => tag.test(t));
  if (!hits.length) return false;
  if (hits.some(t => t === t.toLowerCase())) return true;
  const text = (p.aiDescription ?? '').toLowerCase();
  if (text && hits.some(t => text.includes(t.toLowerCase()))) return true;
  return !!support && tags.some(t => !hits.includes(t) && support.test(t));
}

const PET = /^(cat|kitten|dog|puppy|horse|rabbit)$/i;
/** Un animal adevărat: numit de om, sau o specie dovedită (ML Kit trece doar peste 0,7), fără nimic care doar îi seamănă. */
export function realPet(p: Tagged & { petNames?: readonly string[]; aesthetic?: number }): boolean {
  if (p.petNames?.length) return true;
  if (lookalike(p)) return false;
  // `aesthetic` există doar după CLIP, iar CLIP scoate speciile pe care nu le vede: ce a rămas are doi martori.
  return proven(p, PET, /^(pet|animal|whiskers|fur)$/i) || (p.aesthetic !== undefined && (p.sceneTags ?? []).some(t => PET.test(t)));
}

/** Locul sau prilejul: eticheta și ce o poate întări când vine doar de la ML Kit. */
const PLACES: readonly [string, RegExp, RegExp][] = [
  ['tree', /^christmas tree$/i, /^(christmas|christmas ornament|santa|gift)$/i],
  ['cake', /^(cake|birthday cake)$/i, /^(birthday|candle|party|dessert|food|icing)$/i],
  ['beach', /^beach$/i, /^(sea|ocean|sand|water|coast|swimwear|vacation|shore)$/i],
  ['park', /^(park|playground)$/i, /^(grass|tree|garden|swing|slide|bench|leaf|plant)$/i],
  ['snow', /^snow$/i, /^(winter|ice|snowman|ski|skiing|sled|snowboarding|mountain|glacier)$/i],
  ['restaurant', /^restaurant$/i, /^(menu|waiter|bar)$/i],
  ['mountain', /^mountain$/i, /^(landscape|hill|sky|hiking|snow|nature|cliff)$/i],
  ['santa', /^santa$/i, /^(christmas|christmas tree)$/i],
  ['wedding', /^wedding$/i, /^(bride|groom|wedding dress|veil|bouquet)$/i],
  ['show', /^concert$/i, /^(stage|crowd|performance|musician|musical instrument)$/i],
  ['party', /^party$/i, /^(balloon|birthday|cake|confetti|celebration)$/i],
  ['folk', /^folk costume$/i, /^(costume|tradition)$/i]
];
export function provenPlace(p: Tagged): string | null {
  // Un afiș, un ecran sau un ceas cu un tort pe el nu e „momentul tortului”; costumul din poză nu strică serbarea.
  const hard = (p.sceneTags ?? []).some(t => FAKE_TAG.test(t) && !/costume|toy|plush|stuffed|teddy|mask/i.test(t)) || picturedFace(p);
  if (hard) return null;
  return PLACES.find(([, re, more]) => proven(p, re, more))?.[0] ?? null;
}

const MANY_KIDS = /\b(children|kids|boys|girls|toddlers|babies|(a )?(boy|girl) and (a )?(boy|girl))\b/i;
/** „Copiii, împreună”: mai mulți, spuși de descriere. Eticheta „child” spune doar că e măcar unul. */
export function kidsSeen(p: Tagged & { faceCount: number }): 'many' | 'one' | null {
  if (p.faceCount < 2 || lookalike(p)) return null;
  if (MANY_KIDS.test(p.aiDescription ?? '')) return 'many';
  return proven(p, /^child$/i, /^(baby|toddler|toy|playground)$/i) ? 'one' : null;
}

/** Subiectul are un nume (mâncare, loc, animal): „nu are un subiect clar” ar fi fals. */
export function namedSubject(p: Tagged): boolean {
  return (p.sceneTags ?? []).some(t => /^(food|dish|meal|cuisine|pizza|cake|dessert|coffee|drink|fruit|bread|flower|plant|landscape|mountain|lake|sea|beach|ocean|sunset|sunrise|forest|river|waterfall|garden|city|building|architecture|bridge|church|castle|snow|car|cat|kitten|dog|puppy|bird|horse|rabbit|animal|pet|christmas tree|fireworks)$/i.test(t));
}

// ── Fețele ───────────────────────────────────────────────────────────────────

/** Ce s-a măsurat pe fețe, strâns ca numere: PhotoView nu ține fețele, iar textul are nevoie de ele. */
export interface FaceReading {
  /** Câte fețe au ochii închiși. */
  closed: number;
  smiling: number;
  /** Câte fețe sunt spre aparat, cu ochii deschiși. */
  facing: number;
  crying: number;
  /** Ochi închiși și gura larg deschisă, fără zâmbet: plâns sau căscat. Nu e somn; ce anume e, nu se știe. */
  gaping: number;
  /** Fețele principale cu ochii închiși, fără trecătorii mici din fundal. */
  closedMain: number;
  /**
   * Pleoapele se citesc doar pe o față întoarsă spre aparat. Măsurat pe pozele de probă: bebelușul care doarme cu
   * capul pe o parte ieșea „ochi deschiși” (0,81), iar fetița care se uită în zăpadă, „ochi închiși” (0,44).
   */
  openSure: boolean;
  closedSure: boolean;
  /** La toate fețele cu ochii închiși s-a văzut că gura e închisă. */
  mouthShut: boolean;
}
type ReadFace = Pick<FaceInsight, 'box' | 'smile' | 'isBlinking' | 'mouthOpen' | 'emotion' | 'distress' | 'eyeContact' | 'pitch' | 'eyesOpen'>;

/** Supărarea citită de modelul de expresii (FER+), destul de sigură ca să conteze. */
const DISTRESS = 0.5;
/**
 * Plânge: FER+ vede supărare ȘI geometria feței o susține. Unul singur se înșală (cască, vorbește, strâmbă). Până
 * trece FER+, ajung toate trei deodată: ochi strânși, gură larg deschisă, sprâncene trase, fără zâmbet. Pragurile sunt
 * luate cu modelul de pe telefon (raportat: Luca plângând, „cineva are ochii închiși”): el dă plânsului ochi 0,
 * gură 0,39, zâmbet 0,25, sprâncene 0,72. Din 496 de fețe, doar a lui le are pe toate.
 */
function cries(f: ReadFace): boolean {
  if (f.isBlinking && f.mouthOpen === true && f.smile < 0.4 && (f.emotion?.negative ?? 0) >= 0.25) return true;
  return (f.distress ?? 0) >= DISTRESS && f.smile < 0.5 && (f.mouthOpen === true || (f.emotion?.negative ?? 0) >= 0.4);
}
export function readFaces(faces: readonly ReadFace[] | undefined): FaceReading | undefined {
  if (!faces?.length) return undefined;
  const shut = faces.filter(f => f.isBlinking);
  const main = mainFaces(faces).filter(f => f.isBlinking);
  const frontal = (f: ReadFace, at: number) => (f.eyeContact === undefined || f.eyeContact >= at) && Math.abs(f.pitch ?? 0) < TILT_DEG;
  return {
    closed: shut.length,
    closedMain: main.length,
    openSure: faces.every(f => frontal(f, 0.4)),
    closedSure: main.every(f => frontal(f, 0.5)),
    smiling: faces.filter(f => f.smile >= (f.mouthOpen === true ? 0.8 : 0.6) && !cries(f)).length,
    facing: faces.filter(f => !f.isBlinking && (f.eyeContact ?? 0) >= 0.6).length,
    crying: faces.filter(cries).length,
    gaping: shut.filter(f => f.mouthOpen === true && f.smile < 0.4).length,
    mouthShut: shut.length > 0 && shut.every(f => f.mouthOpen === false && (f.emotion?.negative ?? 0) < 0.4)
  };
}

export interface FaceSignals extends Tagged {
  faceCount: number;
  allEyesOpen?: boolean;
  bestSmile?: number;
  joy?: number;
  groupAwkwardRatio?: number;
  mainFaceArea?: number;
  reading?: FaceReading;
}

export const CRY_TAG = /^(cry|crying|tears)$/i;
/** Cineva plânge: spus de descriere sau dovedit pe față. */
export function cryingSeen(p: FaceSignals): boolean {
  return p.faceCount > 0 && !picturedFace(p) && ((p.reading?.crying ?? 0) > 0 || (p.sceneTags ?? []).some(t => CRY_TAG.test(t)));
}
/** La fel, din înregistrarea analizei (scor, hotărâre). */
export function cryingIn(a: Tagged & { faceCount?: number; faces?: readonly ReadFace[] }): boolean {
  return cryingSeen({ sceneTags: a.sceneTags, aiDescription: a.aiDescription, faceCount: a.faceCount ?? 0, reading: readFaces(a.faces) });
}
/** Gură larg deschisă fără zâmbet: orice laudă despre expresie ar fi o presupunere. */
const gaping = (p: FaceSignals) => (p.reading?.gaping ?? 0) > 0 || (p.reading === undefined && (p.groupAwkwardRatio ?? 0) > 0 && p.allEyesOpen === false);

/** Sub atât din poză, fața e prea mică pentru zâmbet, privire sau pleoape (cam 3% din lățime). */
const READABLE_FACE = 0.0012;
/** Expresia se poate citi: față adevărată, destul de mare. */
export function expressionReadable(p: FaceSignals): boolean {
  return p.faceCount > 0 && !picturedFace(p) && (p.mainFaceArea === undefined || p.mainFaceArea >= READABLE_FACE);
}

/**
 * Zâmbetul: de la 0,6 îl vede sigur detectorul; mai jos, până la 0,3, cere încă un martor (bucuria FER+ sau
 * eticheta), fiindcă o strâmbătură sau o gură care vorbește dă și ea 0,3–0,5.
 */
export function smileProven(p: FaceSignals): 'clear' | 'soft' | null {
  if (!expressionReadable(p)) return null;
  const s = p.bestSmile ?? 0;
  if (cryingSeen(p) && (p.faceCount === 1 || (p.reading?.smiling ?? 0) === 0)) return null;
  if (gaping(p) && p.faceCount === 1) return null;
  // 0,6–0,8 cu gura larg deschisă: pe pozele reale erau țipete și limba scoasă, nu zâmbete.
  if (p.reading && s >= 0.6 && p.reading.smiling === 0) return null;
  if (s >= 0.6) return 'clear';
  const second = (p.joy ?? 0) >= 0.4 || (p.sceneTags ?? []).some(t => /^(smile|smiling|happy|laugh|laughing)$/i.test(t));
  return s >= 0.3 && second ? 'soft' : null;
}

const SLEEP_SEEN = /^(sleeping|asleep)$/;
const SLEEP_HINT = /^(sleep|sleeping|asleep|nap)$/i;
const BABY = /^(baby|newborn|infant)$/i;
const BED = /^(bed|pillow|blanket|crib|cradle|mattress|bedroom|linens|infant bed)$/i;
/**
 * „Doarme” se spune, nu se deduce din „bebeluș cu ochii închiși” (poate clipi, strânge ochii, plânge, căsca).
 * Cere ochii închiși, nimic împotrivă, și fie descrierea care spune că doarme, fie două semne slabe.
 */
export function asleepProven(p: FaceSignals): boolean {
  if (p.notSo?.includes('sleep')) return false;
  if (p.faceCount <= 0 || p.allEyesOpen !== false || picturedFace(p) || cryingSeen(p) || gaping(p)) return false;
  const tags = p.sceneTags ?? [];
  if (tags.some(t => SLEEP_SEEN.test(t))) return true;
  // La doi oameni nu se știe cine doarme și cine a clipit.
  if (p.faceCount > 1) return false;
  const signs = [tags.some(t => SLEEP_HINT.test(t)), tags.some(t => BABY.test(t)), tags.some(t => BED.test(t)), p.reading?.mouthShut === true];
  return (signs[0] || signs[2]) && signs.filter(Boolean).length >= 2;
}

/** Câți oameni din prim-plan clipesc: doar ei pot fi un cusur. */
export const blinkers = (p: { faceCount: number; reading?: FaceReading; groupEyesOpenRatio?: number }): number | null => p.reading ? p.reading.closedMain : closedCount(p);
/** Câți au ochii închiși; `null` când nu s-a numărat. */
export function closedCount(p: { faceCount: number; reading?: FaceReading; groupEyesOpenRatio?: number }): number | null {
  if (p.reading) return p.reading.closed;
  return p.groupEyesOpenRatio === undefined ? null : Math.round((1 - p.groupEyesOpenRatio) * p.faceCount);
}

const SCENE_WORDS: Record<string, RegExp> = {
  sleep: /\b(sleep|asleep)/i, cry: /\bcry/i, smile: /\b(smil|laugh|happ)/i, eyes: /\beyes closed\b/i, blurry: /\bblur/i,
  pet: /\b(cats?|kittens?|dogs?|pupp|horses?|rabbits?|animals?)\b/i, place: /\b(cake|christmas tree|beach|park|snow|restaurant|mountain|santa|wedding|concert|stage|party)\b/i
};
/**
 * Descrierea scenei vine de la un singur model. Când contrazice ce s-a măsurat pe față („doarme” cu ochii
 * deschiși, „zâmbește” la cineva care plânge), nu se citează.
 */
export function sceneHolds(p: FaceSignals): boolean {
  const text = p.aiDescription ?? '';
  // Ce a contrazis omul nu se întoarce prin descriere.
  if (p.notSo?.some(k => SCENE_WORDS[k]?.test(text))) return false;
  if (!text || p.faceCount <= 0) return true;
  if (/\b(sleep|sleeps|sleeping|asleep)\b/i.test(text) && (p.allEyesOpen === true && p.faceCount === 1 || gaping(p) || cryingSeen(p))) return false;
  if (/\b(smil(e|es|ing)|laugh(s|ing)?|happy|happily)\b/i.test(text) && p.faceCount === 1 && ((p.reading?.crying ?? 0) > 0 || gaping(p) || (p.bestSmile ?? 1) < 0.1)) return false;
  if (/\bcry(ing)?\b/i.test(text) && p.faceCount === 1 && (p.bestSmile ?? 0) >= 0.85) return false;
  return true;
}

// ── Ce poate fi spus ca motiv scurt, din etichete ────────────────────────────

/** Etichetele care se pot arăta omului ca „asta am văzut”: fără ce doar seamănă și fără ghiciri singure. */
const LIKENESS_ONLY = /^(cake|cat|kitten|dog|puppy|bird|horse|rabbit|animal|pet|food|baby|child|sleep|wedding|santa)$/i;
export function spokenTags(p: Tagged): string[] {
  const fake = lookalike(p);
  return (p.sceneTags ?? []).filter(t => !(LIKENESS_ONLY.test(t) && (fake || (t !== t.toLowerCase() && /^(cake|sleep|wedding|baby)$/i.test(t)
    && !proven(p, new RegExp(`^${t}$`, 'i'), t.toLowerCase() === 'baby' ? /^(child|toddler|crib|toy)$/i : /^(food|dessert|candle|birthday|bride|bed|pillow)$/i)))));
}

/** Ochii închiși se adună la „de curățat” doar când sunt un cusur: nu la bebeluși, la cine doarme, plânge sau râde. */
export function closedEyesFlaw(p: FaceSignals): boolean {
  return p.faceCount > 0 && p.allEyesOpen === false && !cryingSeen(p) && !asleepProven(p)
    && !(p.faceCount === 1 && ((p.bestSmile ?? 0) >= 0.85 || (p.sceneTags ?? []).some(t => BABY.test(t))));
}
