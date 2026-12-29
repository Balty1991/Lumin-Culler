import { BLUR_SEVERE, reasonsFor, type ReasonInput, EYES_DOWN } from './reasons';
import { DEFECT_SHARPNESS, NIGHT_BRIGHT_LEVEL, cameraShake, judgedSharpness, lensCovered, lowKeyWithLights, softEdges, unsureEdges } from '../core/qualityJudge';
import { cryingSeen, expressionReadable, kidsSeen, namedSubject, picturedFace, proven, provenPlace, realPet, sceneHolds, smileProven } from '../core/evidence';
import { exposureDefect } from '../core/qualityJudge';
import { BAD_NOTES, PEOPLE_TAG, type ContentNote } from '../core/contentNotes';

/**
 * lumin/whyText.ts
 * „De ce?” spus ca de un om care te cunoaște: o propoziție scurtă și cel mult
 * 3 etichete, de exemplu
 *   „Am păstrat-o: zâmbește, are ochii deschiși și seamănă cu pozele pe care le păstrezi tu.”
 *   „Am pus-o la Nu păstrez: e aproape la fel cu una mai clară din aceeași serie.”
 * Funcție pură (fără magazin, fără bază de date): primește doar semnalele pozei
 * și ce știe Lumi despre om. Întâi motivele personale (gustul tău, oamenii la
 * care ții), apoi ce se vede în poză. Nu spune nimic ce datele nu susțin.
 */
export interface WhySignals extends ReasonInput {
  /** Înclinarea orizontului măsurată (grade); absentă = nemăsurată, deci nu se afirmă „orizontul e strâmb”. */
  horizonTiltDeg?: number;
  status: string;
  /** Ce a tras scorul în sus sau în jos (ContextEngine.topFactors). */
  aiFactors?: readonly { feature: string; contribution: number }[];
  /** Ce se vede concret (core/contentNotes.ts). */
  contentNotes?: readonly ContentNote[];
  /** Hotărârea e a AI-ului (true) sau a omului (false / absent, ca în magazin). */
  aiDecided?: boolean;
  aiScore: number;
  /** Fețele n-au fost căutate încă: doar lumina și claritatea de pe miniatură. */
  facesPending?: boolean;
  personNames: readonly string[];
  /** Subiectul e clar chiar dacă fundalul nu e (profunzime mică, nu mișcare). */
  subjectInFocus?: boolean;
  /** Cât de probabil o păstrează omul, după modelul lui de gust validat (0..1). */
  tasteP?: number;
  /** Încadrarea (treimi, 0..1) și privirea spre aparat (0..1), când au fost măsurate. */
  ruleOfThirds?: number;
  avgEyeContact?: number;
  /** Cât din cadru e text (OCR), pentru actele lizibile. */
  textCoverage?: number;
  /** Dovezile factorilor din notă: fără ele, factorul nu se spune (FACTOR_PROOF). */
  shadowClipping?: number;
  iso?: number;
  aesthetic?: number;
  knownFaceCount?: number;
  strangerCount?: number;
  leadingLinesDetected?: boolean;
  petNames?: readonly string[];
}

export interface WhyKnowledge {
  /** Oamenii la care ține omul și cât de des le păstrează pozele (0..1). */
  loved: readonly { name: string; rate: number }[];
  /** Subiectul pozei e printre cele pe care omul le păstrează des. */
  keptSubject?: boolean;
  /** În aceeași serie e un cadru mai reușit; `sharper` doar când e chiar mai clar. */
  betterTwin?: { sharper: boolean; slight?: boolean; eyes?: boolean; smile?: boolean; same?: boolean } | null;
  /** E cel mai reușit cadru dintr-o serie de cel puțin două. */
  bestOfSeries?: boolean;
  /** Ce vede în poză, în cuvinte (Florence-2, în limba omului): spus întâi, ca de un om. */
  scene?: string;
}

/**
 * Descrierea scenei, curățată pentru o frază: fără „Imaginea arată…”, cu literă mică, scurtă.
 * Absentă sau prea scurtă = nimic (nu se inventează).
 */
export function sceneLine(text: string | undefined): string {
  let s = (text ?? '').trim().replace(/\s+/g, ' ');
  s = s.replace(/^(the image shows|this image shows|in this image,?( we can see)?|this is (an image|a picture|a photo) of|an image of|a picture of|a photo of|imaginea (arată|prezintă|înfățișează)|în (această|aceasta) imagine,?( se (vede|văd|poate vedea))?|aceasta este o (imagine|fotografie) (a|cu)|o (imagine|fotografie) (a|cu))\s*/i, '');
  s = s.replace(/[.\s]+$/, '');
  if (s.length < 8) return '';
  const first = s.split(/(?<=[.!?])\s/)[0];
  const cut = first.length > 110 ? `${first.slice(0, 107).replace(/\s+\S*$/, '')}…` : first;
  return cut.charAt(0).toLowerCase() + cut.slice(1);
}

export interface WhyChip { label: string; tone: 'good' | 'bad' | 'info' }
export interface WhyResult { sentence: string; chips: WhyChip[]; keep: boolean }

type Tr = (key: string, vars?: Record<string, string | number>) => string;
interface Part { text: string; chip: WhyChip }

/** Pragurile la care gustul omului e destul de limpede ca să fie spus cu voce tare. */
export const TASTE_LIKE = 0.7;
export const TASTE_UNLIKE = 0.3;
/** De aici în sus (logiți), ce a bifat omul a mutat nota destul cât să fie spus. */
const SAID_MOVED = 0.5;

/** Factorii pe care știm să-i spunem pe înțeles (lx.whyDown.* / lx.whyUp.*). */
const SOFT_SMILE = 0.3;
const EXPRESSION_NOTES = new Set<ContentNote>(['smiling', 'noSmile', 'lookingAtCamera', 'lookingAway', 'eyesDown', 'closeUp']);
const WATER_TAG = /^(waterfall|river)$/i;
const RECEIPT_TAG = /^receipt$/i;
/**
 * Un factor spune doar că nota a urcat sau a coborât față de restul galeriei, nu că lucrul e așa. Fiecare are deci
 * dovada lui, din ce s-a măsurat pe poza asta; ce n-a fost măsurat nu se spune (4.0).
 */
const FACTOR_PROOF: Record<string, { up?: (p: WhySignals) => boolean; down?: (p: WhySignals) => boolean }> = {
  // În poza întunecată, lauda de claritate cere claritatea brută, ca în reasons.ts (Muse val 15, N5).
  sharpness: { up: p => judgedSharpness(p) >= 60 && !unsureEdges(p) && (!(p.exposure < 28 && !lowKeyWithLights(p)) || p.sharpness >= 70), down: p => judgedSharpness(p) < DEFECT_SHARPNESS },
  exposureBalance: { up: p => p.exposure >= 38 && p.exposure <= 68, down: p => exposureDefect(p) !== null },
  compositionScore: { up: p => p.faceCount > 0 && (p.ruleOfThirds ?? 0) >= 0.7, down: p => p.faceCount > 0 && (p.ruleOfThirds ?? 1) <= 0.25 },
  subjectProminence: { up: p => (p.mainFaceArea ?? 0) >= 0.03, down: p => p.faceCount > 0 && (p.mainFaceArea ?? 1) < 0.005 },
  bodyCroppedAtEdge: { up: p => !!p.contentNotes?.includes('wholeFrame'), down: p => !!p.contentNotes?.includes('cutOff') },
  strangerPenalty: { up: p => p.faceCount > 0 && p.knownFaceCount === p.faceCount, down: p => !!p.contentNotes?.includes('strangers') },
  headroom: { down: p => !!p.contentNotes?.includes('tightHead') },
  faceScore: { up: p => (p.mainFaceArea ?? 0) >= 0.01 && judgedSharpness(p) >= 60, down: p => !!p.contentNotes?.includes('faceHidden') },
  avgEyeContact: { up: p => expressionReadable(p) && judgedSharpness(p) >= BLUR_SEVERE && (p.avgEyeContact ?? 0) >= 0.6 && p.allEyesOpen, down: p => !!p.contentNotes?.includes('lookingAway') },
  bestSmile: { up: p => judgedSharpness(p) >= BLUR_SEVERE && smileProven(p) === 'clear', down: p => !!p.contentNotes?.includes('noSmile') },
  aesthetic: { up: p => (p.aesthetic ?? 0) >= 6, down: p => (p.aesthetic ?? 9) < 5 },
  clipQuality: { up: p => (p.aesthetic ?? 0) >= 6, down: p => (p.aesthetic ?? 9) < 4.5 },
  highlightClipping: { up: p => (p.highlightClipping ?? 1) < 0.01, down: p => (p.highlightClipping ?? 0) > 0.06 },
  shadowClipping: { up: p => (p.shadowClipping ?? 1) < 0.01, down: p => (p.shadowClipping ?? 0) > 0.06 && !lowKeyWithLights(p) },
  horizonLevel: { up: p => p.horizonTiltDeg !== undefined && Math.abs(p.horizonTiltDeg) <= 1.5, down: p => Math.abs(p.horizonTiltDeg ?? 0) >= 3 },
  isoPenalty: { up: p => (p.iso ?? 9999) <= 400, down: p => (p.iso ?? 0) >= 1600 },
  joy: { up: p => judgedSharpness(p) >= BLUR_SEVERE && (p.joy ?? 0) >= 0.6 && smileProven(p) !== null, down: p => !!p.contentNotes?.includes('noSmile') && (p.joy ?? 0) > 0 && (p.joy ?? 1) < 0.1 },
  leadingLines: { up: p => p.leadingLinesDetected === true }
};

/** Ce spune puțin la o poză cu oameni: rămâne doar dacă nu e nimic mai bun. */
const FILLER = ['lx.why.framed', 'lx.why.nightLights', 'v40.alege.kid', 'v40.alege.clearLit', 'lx.reason.sharp.why', 'v40.alege.lit'];
const FACE_WORDS = ['lx.note.lookingAtCamera', 'lx.why.eyeContact', 'lx.why.softSmile', 'lx.why2.smileOne', 'lx.note.smiling', 'lx.reason.smile.why',
  'lx.note.closeUp', 'lx.note.wholeFrame', 'lx.reason.eyesAll.why', 'lx.reason.eyesOpen.why', 'lx.reason.moment.why'];

/** „E clară” și „lumina e echilibrată, fără zone arse” se spun împreună, pe scurt: „e clară și bine luminată”. */
function joinQuality(parts: Part[], tr: Tr): 'both' | 'clear' | 'lit' | null {
  const sharp = parts.findIndex(x => x.text === tr('lx.reason.sharp.why')), lit = parts.findIndex(x => x.text === tr('lx.why.lightBalanced'));
  if (lit < 0) return sharp < 0 ? null : 'clear';
  if (sharp < 0) { parts[lit] = { ...parts[lit], text: tr('v40.alege.lit') }; return 'lit'; }
  parts[sharp] = { ...parts[sharp], text: tr('v40.alege.clearLit') };
  parts.splice(lit, 1);
  return 'both';
}

/**
 * De ce merită păstrată o poză cu oameni, într-o propoziție pe care ai spune-o cu voce tare. „Unul dintre ei zâmbește”
 * la o mamă și o fetiță care râd amândouă era fals (mama e din profil) și nu spunea de ce s-o păstrezi (raportat).
 * Se numără doar când toate fețele găsite sunt spre aparat și zâmbesc; altfel se spune ce e sigur: un moment vesel.
 */
function peopleVoice(parts: Part[], p: WhySignals, smile: 'clear' | 'soft' | null, readable: boolean, place: string | null, crying: boolean, flawed: boolean, tr: Tr): void {
  const quality = joinQuality(parts, tr);
  const faces = new Set(FACE_WORDS.map(k => tr(k))), filler = new Set(FILLER.map(k => tr(k)));
  const placeText = place ? tr(place === 'folk' && p.faceCount === 1 ? 'v40.alege.folkOne' : `lx.why.place.${place}`) : '';
  const chip = parts.find(x => faces.has(x.text) && x.chip.label)?.chip;
  const kindOf = tr('lx.why.subject');
  const rest = parts.filter(x => !faces.has(x.text) && !filler.has(x.text) && x.text !== placeText && x.text !== kindOf);
  const usual = rest.length ? [] : parts.filter(x => x.text === kindOf);
  const r = p.reading, n = p.faceCount;
  const smiles = r ? r.smiling : smile === 'clear' ? 1 : 0;
  const facing = r ? r.facing : (p.avgEyeContact ?? 0) >= 0.6 && p.allEyesOpen ? n : 0;
  const group = n > 1;
  const joy = group ? smiles > 0 : smile !== null;
  const every = joy && facing === n && (!group || smiles === n);
  const kind = !readable || crying ? '' : every ? 'smileAt' : joy && group ? 'happy' : joy ? 'smile' : facing === n ? 'look' : '';
  if (!kind) {
    const own = parts.filter(x => x.text === placeText), weak = parts.filter(x => filler.has(x.text) && (x.text !== tr('v40.alege.kid') || parts.length === 1));
    const eyes = r && r.closed === 0 && r.openSure && n > 2 ? parts.filter(x => x.text === tr('lx.reason.eyesAll.why')) : [];
    // „Se vede tortul, e clară și bine luminată”: cel mult două lucruri și starea pozei.
    parts.splice(0, parts.length, ...rest.slice(0, 2), ...own, ...eyes, ...(flawed && rest.length + own.length ? [] : weak), ...usual);
    return;
  }
  const form = kind === 'smile' || !group ? 'one' : n > 2 ? 'all' : 'two';
  // După un nume, „sunt Mia și Ana, într-un moment vesel”.
  let text = kind === 'happy' ? tr(rest.length ? 'v40.alege.m.inHappy' : 'v40.alege.m.happy') : tr(`v40.alege.m.${kind}.${form}`);
  if (place && rest.length < 2) text += `${kind === 'happy' ? '' : ','} ${tr(`v40.alege.at.${place === 'folk' && !group ? 'folkOne' : place}`)}`;
  if (quality && !flawed && !rest.length && (kind === 'happy' || !place)) text += tr(`v40.alege.q.${kind === 'happy' ? 'moment' : 'photo'}.${quality}`);
  const label = joy ? tr('lx.reason.smile') : chip?.label ?? '';
  parts.splice(0, parts.length, ...rest.slice(0, 2), { text, chip: { label, tone: 'good' } }, ...usual);
}

export function explainWhy(p: WhySignals, k: WhyKnowledge, tr: Tr): WhyResult {
  // Documentele și capturile nu sunt amintiri: asta e tot motivul, spus scurt.
  if (p.aside) {
    // Actele, în două trepte (Muse val 19, V13–V14): bonul se ține cât e nevoie de el; actul clar „se citește bine”.
    const receipt = p.aside === 'document' && proven(p, RECEIPT_TAG, /^(paper|document|invoice|text)$/i);
    const readable = p.aside === 'document' && p.sharpness >= 60 && (p.textCoverage ?? 0) >= 0.4;
    const what = tr(receipt ? 'lx.why2.aside.receipt' : `lx.why2.aside.${p.aside}`);
    return {
      sentence: `${tr('lx.why2.aside')}: ${what}${readable ? `${tr('lx.why.and')}${tr('lx.why2.aside.readable')}` : ''}.`,
      chips: [{ label: tr(`lx.reason.aside.${p.aside}`), tone: 'info' }],
      keep: false
    };
  }

  // Doar prima citire: „e clară” despre o poză mișcată era o siguranță pe care aplicația nu o avea.
  if (p.facesPending && p.aiDecided && p.status === 'selected' && !k.scene && !p.personNames.length) {
    return { sentence: tr('lx.why2.pending'), chips: [], keep: true };
  }

  const decided = p.status === 'selected' || p.status === 'rejected';
  if (!decided && lensCovered(p)) return { sentence: `${tr('lx.why.unsureLead')}: ${tr('v40.alege.finger.why')}.`, chips: [{ label: tr('v40.alege.finger'), tone: 'bad' }], keep: false };
  // Când ecranul arată cadrul mai reușit, verdictul nu poate spune „ai păstra-o”.
  // Un om care zâmbește (și blând, cu gura închisă) sau privește spre aparat nu primește „n-ai păstra-o”
  // doar pentru un scor sub 50 cât poza e nehotărâtă (raportat: fetița cu pisica, „niciun zâmbet”).
  const softPositive = p.faceCount > 0 && (p.bestSmile >= SOFT_SMILE || (p.avgEyeContact ?? 0) >= 0.5);
  const crying = cryingSeen(p);
  const smile = smileProven(p);
  const keep = p.status === 'selected' || (!decided && !k.betterTwin && (p.aiScore >= 50 || softPositive));
  const byAi = p.aiDecided === true;
  const lead = tr(decided
    ? (keep ? (byAi ? 'lx.why2.keptByAi' : 'lx.why2.keptByYou') : (byAi ? 'lx.why2.droppedByAi' : 'lx.why2.droppedByYou'))
    : (keep ? 'lx.why.maybeKeep' : 'lx.why.maybeDrop'));

  const parts: Part[] = [];
  const add = (text: string, label: string, tone: WhyChip['tone']) => parts.push({ text, chip: { label, tone } });

  // 1. Cel mai convingător motiv de plecare: e o copie mai slabă a alteia.
  if (!keep && k.betterTwin) {
    // Ce anume e mai bun acolo, spus concret: ochii, claritatea, zâmbetul.
    const edge = k.betterTwin.eyes ? 'eyes' : k.betterTwin.sharper ? 'sharper' : k.betterTwin.smile ? 'smile' : k.betterTwin.slight ? 'slightlySharper' : 'better';
    // La mai mulți oameni, „în care are ochii deschiși” nu spunea cine.
    const many = p.faceCount > 1 && (edge === 'eyes' || edge === 'smile');
    // La fel de bună ca aleasa: nu are cusur și nici nu e mai slabă, doar că ajunge una.
    if (edge === 'better' && k.betterTwin.same) add(tr('v40.alege.twinSame'), tr('lx.why2.chip.twin'), 'bad');
    else add(tr(many ? `v40.test.twin.${edge}` : `lx.why2.twin.${edge}`), tr('lx.why2.chip.twin'), 'bad');
  }

  // 2. Oamenii: cei la care ții, cu cifra ta; altfel doar numele, dacă îl știm.
  // Doar ca motiv de păstrare: „Am pus-o la Nu păstrez: e Ada” spunea pe dos (raportat).
  const loved = keep ? k.loved.find(l => p.personNames.includes(l.name)) : undefined;
  if (loved) add(tr('lx.why.person', { name: loved.name, ofTen: loved.rate >= 1 ? 10 : Math.min(9, Math.round(loved.rate * 10)) }), loved.name, 'good');
  else if (keep && p.personNames.length) {
    const names = p.personNames.slice(0, 2).join(tr('lx.why.and'));
    add(tr(p.personNames.length > 1 ? 'v40.test.arePeople' : 'lx.why.isPerson', { name: names }), names, 'info');
  }

  // 3. Gustul tău (doar cu model validat, doar când e limpede și în sensul verdictului).
  if (p.tasteP !== undefined && keep && p.tasteP >= TASTE_LIKE) add(tr('lx.why2.taste.like'), tr('lx.why2.chip.taste'), 'good');
  else if (p.tasteP !== undefined && !keep && p.tasteP <= TASTE_UNLIKE) add(tr('lx.why2.taste.unlike'), tr('lx.why2.chip.notTaste'), 'bad');
  // „E genul de poză pe care o păstrezi des” spune puțin: vine la urmă, doar dacă mai e loc
  // după ce se vede concret în poză (raportat: „un text copy-paste standard”).
  const tasteLast = keep && !loved && k.keptSubject && !(p.tasteP !== undefined && (p.tasteP >= TASTE_LIKE || p.tasteP <= TASTE_UNLIKE));

  // 4. Seria: păstrată pentru că e cel mai reușit cadru.
  if (keep && k.bestOfSeries) add(tr('lx.why2.bestOfSeries'), tr('lx.reason.best'), 'good');

  const place = keep ? provenPlace(p) : null;
  // 4b. Unde / la ce prilej, din etichete: „lângă bradul de Crăciun”, „la restaurant”.
  if (keep) {
    if (place) add(tr(place === 'folk' && p.faceCount === 1 ? 'v40.alege.folkOne' : `lx.why.place.${place}`), '', 'info');
    // Copiii, mai mulți în cadru: spus ce se vede, nu doar „e clară” (raportat: copiii cu Moș Crăciun).
    // „Copiii” doar când descrierea îi spune la plural: eticheta „child” e la fel la o mamă cu un copil.
    const kids = kidsSeen(p);
    if (kids) add(tr(kids === 'many' ? 'lx.why.kids' : 'v40.alege.kid'), '', 'good');
  }

  // 5a. Conținutul (înaintea cusururilor tehnice: orizontul nu e motivul principal, raportat), spus concret: „fața e acoperită”, „nu privește spre aparat”, „e departe în cadru”
  // (raportat: „vreau detalii reale de conținut”, nu „nu iese în evidență”).
  // Expresia și privirea doar pe o față adevărată, destul de mare și fără semne pe dos.
  const readable = expressionReadable(p);
  // La tort, privirea în jos și gura țuguiată sunt momentul, nu un cusur (raportat cu filmare: „Nu privește spre aparat și nu zâmbește”).
  const cake = p.faceCount > 0 && !picturedFace(p) && (provenPlace(p) === 'cake' || (p.sceneTags ?? []).some(t => /^(birthday )?cake$/i.test(t)));
  const allNotes = (p.contentNotes ?? []).filter(n => !(n === 'smiling' && smile !== 'clear')
    && !(!readable && p.faceCount > 0 && EXPRESSION_NOTES.has(n)) && !((crying || cake) && (n === 'noSmile' || n === 'eyesDown' || n === 'lookingAway')));
  // 5. Ce se vede în poză. Fundalul topit cu subiectul clar nu e „mișcată”.
  // „Doar fundalul e estompat” nu ține când marginile sau urma aparatului spun că s-a mișcat tot cadrul.
  const focusOnly = p.sharpness < 40 && judgedSharpness(p) < 40 && p.subjectInFocus === true && !softEdges(p) && !cameraShake(p);
  // Apa mișcată ca la expunerea lungă e efectul, nu un cusur (V11) — doar fără tremurat de aparat.
  const water = proven(p, WATER_TAG, /^(water|lake|stream|rock|nature)$/i) && Math.min(p.sharpness, judgedSharpness(p)) < 40 && !cameraShake(p);
  const seen = reasonsFor({ ...p, sharpness: focusOnly || water ? 60 : p.sharpness })
    .filter(r => r.key !== 'lx.reason.series' && !r.key.startsWith('lx.reason.aside'))
    // Același lucru nu se spune de două ori: „zâmbește” (din conținut) și „are un zâmbet frumos”;
    // „privește în jos” și „cineva are ochii închiși” pentru singurul om din poză.
    .filter(r => !(r.key === 'lx.reason.smile' && allNotes.includes('smiling'))
      && !(r.key === 'lx.reason.eyesClosed' && p.faceCount === 1 && allNotes.includes('eyesDown'))
      && !((allNotes.includes('eyesDown') || cake) && r.key === EYES_DOWN)
      && !(cake && r.key === 'lx.reason.eyesClosed' && p.reading?.closedSure !== true)
      // „…una în care toți au ochii deschiși și unul singur clipește” se citea despre cealaltă poză.
      && !((r.key === 'lx.reason.eyesClosed' || r.key === 'lx.reason.eyesMinor') && !keep && k.betterTwin?.eyes)
      // Apa mișcată nu se laudă nici „clară”: claritatea e ridicată doar ca să nu se spună „mișcată”.
      && !(water && r.key === 'lx.reason.sharp'));
  // „Chipul se vede clar” nu stă lângă „e mișcată”.
  const blurry = seen.some(r => r.key === 'lx.reason.blurry' || r.key === 'lx.reason.blurSevere');
  // Prea mișcată: nicio laudă despre față (V7). „Oamenii sunt mici” nu e motiv de păstrare (Z3);
  // „chipul de aproape” nu se spune la un grup (Z6).
  const severe = seen.some(r => r.key === 'lx.reason.blurSevere');
  const FACE_PRAISE = new Set(['smiling', 'lookingAtCamera', 'closeUp']);
  const notes = allNotes.filter(n => BAD_NOTES.has(n) === !keep && !(n === 'closeUp' && (blurry || p.faceCount >= 3))
    && !(keep && n === 'peopleFar') && !(severe && FACE_PRAISE.has(n)));
  for (const n of notes.slice(0, 2)) add(tr(`lx.note.${n}`), '', keep ? 'good' : 'bad');

  // Ce se vede concret la un om păstrat: zâmbetul blând (sub pragul „zâmbet frumos”) și animalul de lângă el.
  if (water) add(tr('lx.why.waterMotion'), '', keep ? 'good' : 'info');
  if (keep && !severe && p.faceCount > 0 && smile === 'soft' && !allNotes.includes('smiling')) add(tr('lx.why.softSmile'), '', 'good');
  if (keep && p.faceCount > 0 && realPet(p)) add(tr('lx.why.withPet'), '', 'good');
  if (keep && focusOnly) add(tr('lx.why2.focus'), tr('lx.why2.chip.focus'), 'good');
  // „Mișcată” cere o urmă de mișcare; un tavan neted sau o poză fără focus e doar neclară.
  const moved = cameraShake(p) || (p.motionRatio ?? 0) < 0.25;
  const reasonText = (key: string): string =>
    key === 'lx.reason.blurry' && !moved ? tr('lx.whyDown.sharpness')
      : key === 'lx.reason.smile' && p.faceCount === 1 ? tr('lx.why2.smileOne')
      : key === 'lx.reason.eyesClosed' && p.faceCount === 1 ? tr('lx.reason.eyesClosed.whyOne')
        : tr(`${key}.why`);
  // „Un moment frumos” e fraza cea mai standard (Z1): vine după ce se vede concret, ca rezervă.
  const toned = seen.filter(r => r.tone === (keep ? 'good' : 'bad'));
  for (const r of toned.filter(r => r.key !== 'lx.reason.moment')) add(reasonText(r.key), r.key === 'lx.reason.blurry' && !moved ? tr('v40.alege.soft') : tr(r.key), r.tone);
  if (toned.some(r => r.key === 'lx.reason.moment') && parts.length < 2) add(reasonText('lx.reason.moment'), tr('lx.reason.moment'), 'good');
  // Noaptea reușită are și un motiv al ei, nu doar gărzi (V9).
  // Nu la un ecran sau un text pe fundal negru.
  if (keep && lowKeyWithLights(p) && (p.brightLevel ?? 0) >= NIGHT_BRIGHT_LEVEL && !((p.textCoverage ?? 0) >= 0.05) && !picturedFace(p)) add(tr('lx.why.nightLights'), '', 'good');
  // Încadrarea și lumina, doar când chiar au fost măsurate și sunt bune (fără laude inventate).
  if (keep && !severe && p.faceCount > 0 && readable && p.allEyesOpen && (p.avgEyeContact ?? 0) >= 0.6 && !allNotes.includes('lookingAtCamera')) add(tr('lx.why.eyeContact'), '', 'good');
  if (keep && p.faceCount > 0 && !picturedFace(p) && (p.ruleOfThirds ?? 0) >= 0.75) add(tr('lx.why.framed'), '', 'good');
  // Lumina echilibrată e adevărată aproape oriunde ziua: niciodată unicul motiv bun (Z2).
  // „Lumina caldă” și „lumina echilibrată” în aceeași frază: o singură dată despre lumină.
  const warmSaid = seen.some(r => r.key === 'lx.reason.goldenHour' && r.tone === 'good');
  if (keep && !warmSaid && parts.length > 0 && p.exposure >= 40 && p.exposure <= 68 && p.highlightClipping !== undefined && p.highlightClipping < 0.02) add(tr('lx.why.lightBalanced'), '', 'good');
  // Orizontul strâmb măsurat se spune oricâte laude ar fi (V5).
  const tilted = Math.abs(p.horizonTiltDeg ?? 0) >= 3;
  if (!keep && tilted) add(tr('lx.whyDown.horizonLevel'), '', 'bad');
  // Ce a spus omul la „Ce păstrezi de obicei?” (core/likes.ts), când chiar a mutat nota. La urmă: întâi ce se vede în poză.
  const said = p.aiFactors?.find(f => f.feature === 'said')?.contribution ?? 0;
  if (byAi || !decided) {
    if (keep && said >= SAID_MOVED && p.faceCount === 0 && parts.length < 2) add(tr('v41.like.why.up'), tr('lx.why2.chip.taste'), 'good');
    else if (!keep && said <= -SAID_MOVED && !parts.length) add(tr('v41.like.why.down'), tr('lx.why2.chip.notTaste'), 'bad');
  }
  if (tasteLast) add(tr('lx.why.subject'), tr('lx.why2.chip.subject'), 'good');

  // Spus cinstit și cusurul unei poze păstrate („deși e mișcată”).
  // Pe lângă cusururile din motive: orizontul măsurat (V5) și lumina o idee slabă la oameni (V6).
  // Mișcarea întâi: ea spune de ce nu se văd nici ochii.
  const flawReason = keep ? seen.find(r => r.key === 'lx.reason.blurry' || r.key === 'lx.reason.blurSevere') ?? seen.find(r => r.tone === 'bad') : undefined;
  const mildDark = p.faceCount > 0 && p.exposure >= 28 && p.exposure < 40 && !lowKeyWithLights(p);
  const flaw: { text: string; label: string } | undefined = !keep ? undefined
    : flawReason ? { text: reasonText(flawReason.key), label: flawReason.key === 'lx.reason.blurry' && !moved ? tr('v40.alege.soft') : tr(flawReason.key) }
      : tilted ? { text: tr('lx.whyDown.horizonLevel'), label: '' }
        : mildDark ? { text: tr('lx.why.mildDark'), label: '' } : undefined;
  // „Cineva… cineva…” sau „e cu fața spre aparat, zâmbește, are ochii deschiși” erau liste de senzori.
  const people = keep && p.faceCount > 0 && !picturedFace(p);
  if (people) peopleVoice(parts, p, smile, readable && !severe, place, crying, !!flaw, tr);
  else if (keep) joinQuality(parts, tr);
  // Poza păstrată primește până la 4 lucruri concrete (raportat: „nu explică compoziția, conținutul”).
  const top = parts.slice(0, people ? (flaw ? 2 : 3) : flaw ? (keep ? 3 : 2) : (keep ? 4 : 3));
  // Fără un motiv „mare”: ce anume a tras scorul în jos (sau în sus), spus concret — nu
  // „nu iese în evidență” (raportat: „să spună de ce a respins: conținutul, poziția, contextul”).
  // Om în poză, fără un motiv anume: nu cusururi tehnice ca orizontul, ci momentul (raportat).
  // Nu când se vede că privește spre aparat sau zâmbește: textul ar spune exact pe dos.
  // Doar ce s-a MĂSURAT: niciun zâmbet (nota noSmile, sub 0,15) și privirea în altă parte (lookingAway /
  // eyesDown). Înainte se spunea și la un zâmbet blând sub 0,6 sau fără privirea măsurată — fals.
  if (!top.length && !keep && (p.faceCount > 0 || allNotes.includes('peopleFar'))
    && allNotes.includes('noSmile') && (allNotes.includes('lookingAway') || allNotes.includes('eyesDown'))) {
    top.push({ text: tr('lx.why.noMoment'), chip: { label: '', tone: 'bad' } });
  }
  const peopleSeen = p.faceCount > 0 || allNotes.includes('peopleFar') || (p.sceneTags ?? []).some(t => PEOPLE_TAG.test(t));
  if (!top.length) {
    const factors = (p.aiFactors ?? [])
      .filter(f => (keep ? f.contribution > 0.03 : f.contribution < -0.03) && FACTOR_PROOF[f.feature]?.[keep ? 'up' : 'down']?.(p) === true)
      // Cu oameni în poză, o părere vagă a modelului („calitate slabă”, „neinteresantă”) nu e un motiv
      // de aruncat: omul vede copiii, nu o notă. Rămâne rezerva cinstită (raportat cu video, 23 dec.).
      .filter(f => !(cake && !keep && /smile|joy|eye|contact/i.test(f.feature)))
      .filter(f => keep || !(peopleSeen && (f.feature === 'aesthetic' || f.feature === 'clipQuality')))
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
      .slice(0, 2);
    for (const f of factors) top.push({ text: tr(`lx.why${keep ? 'Up' : 'Down'}.${f.feature}`), chip: { label: '', tone: keep ? 'good' : 'bad' } });
  }
  if (!top.length && !(keep && flaw)) {
    // Cu oameni în poză, „nu are un subiect clar” ar fi fals: spus cinstit, fără cusur inventat.
    // Și când fața e prea mică pentru detector, dar etichetele văd un copil/om (raportat cu video:
    // fetița lângă brad, în picioare, „nu are un subiect clar”).
    const someone = p.faceCount > 0 || allNotes.includes('peopleFar') || (p.sceneTags ?? []).some(t => PEOPLE_TAG.test(t));
    top.push({ text: tr(keep ? 'lx.why.fallbackKeep' : someone || namedSubject(p) ? 'lx.why.peopleFallbackDrop' : 'lx.why.fallbackDrop'), chip: { label: '', tone: 'info' } });
  }
  const seenLine = (): string => {
    const scene = sceneHolds(p) ? sceneLine(k.scene) : '';
    if (scene) return `${tr('lx.why.iSee', { scene })} `;
    if (!crying) return '';
    return `${tr(p.faceCount === 1 ? 'v40.alege.cryLead' : (p.reading?.smiling ?? 0) > 0 ? 'v40.alege.mixedLead' : 'v40.alege.cryOneLead')} `;
  };
  // Cineva plânge și omul n-a hotărât: nici „ai păstra-o”, nici „n-ai păstra-o”. Poze ca asta le alege el.
  if (!decided && crying && !k.betterTwin) {
    return { sentence: `${seenLine()}${tr('lx.why.unsureLead')}: ${tr('v40.alege.cryYours')}.`, chips: [], keep };
  }
  // Nehotărâtă, cu oameni, fără niciun cusur: „Cred că n-ai păstra-o: nu văd un cusur anume” se contrazice
  // (raportat cu video, 23 dec.). Spus cinstit: nu e sigur, hotărăște omul.
  if (!decided && !keep && top.length === 1 && top[0].text === tr('lx.why.peopleFallbackDrop')) {
    return { sentence: `${seenLine()}${tr('lx.why.unsureLead')}: ${tr(cake ? 'v403.why.cake' : peopleSeen ? 'lx.why.unsurePeople' : 'v40.alege.unsurePlain')}.`, chips: [], keep };
  }
  const texts = top.map(x => x.text);
// „E Ada, zâmbește spre aparat”: după un motiv cu verb, al doilea se leagă cu virgulă dacă are deja un „și” în el.
  const and = tr('lx.why.and');
  const list = texts.length > 1 ? `${texts.slice(0, -1).join(', ')}${(people || texts.includes(tr('v40.alege.clearLit'))) && texts.some(x => x.includes(and) || x.startsWith(tr('v40.alege.m.inHappy'))) ? ', ' : and}${texts[texts.length - 1]}` : texts[0];
  // Fără nimic bun de spus, „arată bine, deși e prea întunecată” se contrazice (Z4): doar cusurul, cinstit.
  const core = flaw
    ? (texts.length ? `${lead}: ${list}, ${tr('lx.why.though')} ${flaw.text}.` : `${lead}, ${tr('lx.why.though')} ${flaw.text}.`)
    : `${lead}: ${list}.`;
  // Întâi ce vede, ca un om care se uită la poză cu tine; apoi de ce.
  const sentence = `${seenLine()}${core}`;
  const chips = top.map(x => x.chip).filter(c => c.label);
  if (flaw?.label && chips.length < 3) chips.push({ label: flaw.label, tone: 'bad' });
  return { sentence, chips: chips.slice(0, 3), keep };
}

const LEADS = ['lx.why2.keptByAi', 'lx.why2.droppedByAi', 'lx.why.maybeKeep', 'lx.why.maybeDrop', 'lx.why.unsureLead'];
/** Începuturile frazelor care spun că AI-ul a păstrat poza. */
const KEPT_LEADS = new Set<string>(['lx.why.maybeKeep', 'lx.why2.keptByAi']);

/**
 * Motivul de pe cardul de sortare, unde verdictul e scris deja deasupra: „Aș păstra-o” urmat de
 * „Am păstrat-o: …” (sau „Nu sunt sigur” urmat de „Am păstrat-o: …”) spunea două lucruri despre o
 * alegere pe care omul abia o face. Rămâne motivul; ce a ales omul („Ai păstrat-o”) nu se atinge.
 * `doubt`: la „Nu sunt sigur” cusurul vine primul. Pe card încap două rânduri, iar „…, deși e mișcată”
 * rămânea tăiat: o poză mișcată se citea doar ca laudă.
 */
export function reasonOnly(sentence: string, tr: Tr, doubt = false): string {
  for (const key of LEADS) {
    // „…: motivul” sau „…, deși e prea întunecată”.
    const lead = [`${tr(key)}: `, `${tr(key)}, `].find(l => sentence.includes(l));
    if (!lead) continue;
    const at = sentence.indexOf(lead);
    let rest = sentence.slice(at + lead.length);
    const though = `, ${tr('lx.why.though')} `;
    const cut = doubt ? rest.lastIndexOf(though) : -1;
    if (cut > 0) rest = `${rest.slice(cut + though.length).replace(/\.$/, '')}, ${tr('v39.om.why.but')} ${rest.slice(0, cut)}.`;
    // Fără niciun cusur, „E clară.” sub „Nu sunt sigur” nu spunea de ce nu sunt sigur.
    else if (doubt && KEPT_LEADS.has(key) && ![tr('lx.why2.taste.like'), tr('lx.why.subject')].some(s => rest.includes(s))) {
      return `${sentence.slice(0, at)}${rest.charAt(0).toUpperCase()}${rest.slice(1)} ${tr('v39.om.why.newTaste')}`;
    }
    return sentence.slice(0, at) + rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return sentence;
}
