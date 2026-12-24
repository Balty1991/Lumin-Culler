/** Un animal adevărat: numit, sau o specie văzută, fără o jucărie în cadru (raportat: renul de pluș, „animalul din poză”). */
const SPECIES = /^(cat|kitten|dog|puppy|horse|rabbit)$/i;
const TOY = /\b(toy|plush|stuffed|teddy|doll)\b/i;
function realPet(p: { petNames?: readonly string[]; sceneTags?: readonly string[] }): boolean {
  const tags = p.sceneTags ?? [];
  return (p.petNames?.length ?? 0) > 0 || (tags.some(t => SPECIES.test(t)) && !tags.some(t => TOY.test(t)));
}

import { reasonsFor, type ReasonInput } from './reasons';
import { DEFECT_SHARPNESS, NIGHT_BRIGHT_LEVEL, cameraShake, judgedSharpness, lowKeyWithLights } from '../core/qualityJudge';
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
}

export interface WhyKnowledge {
  /** Oamenii la care ține omul și cât de des le păstrează pozele (0..1). */
  loved: readonly { name: string; rate: number }[];
  /** Subiectul pozei e printre cele pe care omul le păstrează des. */
  keptSubject?: boolean;
  /** În aceeași serie e un cadru mai reușit; `sharper` doar când e chiar mai clar. */
  betterTwin?: { sharper: boolean; slight?: boolean; eyes?: boolean; smile?: boolean } | null;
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

/** Factorii pe care știm să-i spunem pe înțeles (lx.whyDown.* / lx.whyUp.*). */
const SOFT_SMILE = 0.3;
const PET_TAG = /^(cat|kitten|dog|puppy|pet)$/i;
const WATER_TAG = /^(waterfall|river)$/i;
const RECEIPT_TAG = /^receipt$/i;
/** Locul sau prilejul din etichete, spus în cuvinte (raportat: „nu spune nimic de conținut”). */
const PLACES: readonly [RegExp, string][] = [
  [/^christmas tree$/i, 'tree'], [/^(cake|birthday)$/i, 'cake'], [/^beach$/i, 'beach'], [/^(park|playground)$/i, 'park'],
  [/^snow$/i, 'snow'], [/^restaurant$/i, 'restaurant'], [/^mountain$/i, 'mountain'],
  [/^santa$/i, 'santa'], [/^wedding$/i, 'wedding'], [/^concert$/i, 'show'], [/^party$/i, 'party'], [/^folk costume$/i, 'folk']
];
const WHY_FACTORS = new Set(['sharpness', 'exposureBalance', 'compositionScore', 'subjectProminence', 'bodyCroppedAtEdge', 'strangerPenalty', 'headroom', 'faceScore', 'avgEyeContact', 'bestSmile', 'aesthetic', 'clipQuality', 'highlightClipping', 'shadowClipping', 'horizonLevel', 'isoPenalty', 'joy', 'leadingLines']);

export function explainWhy(p: WhySignals, k: WhyKnowledge, tr: Tr): WhyResult {
  // Documentele și capturile nu sunt amintiri: asta e tot motivul, spus scurt.
  if (p.aside) {
    // Actele, în două trepte (Muse val 19, V13–V14): bonul se ține cât e nevoie de el; actul clar „se citește bine”.
    const receipt = p.aside === 'document' && (p.sceneTags ?? []).some(t => RECEIPT_TAG.test(t));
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
  // Când ecranul arată cadrul mai reușit, verdictul nu poate spune „ai păstra-o”.
  // Un om care zâmbește (și blând, cu gura închisă) sau privește spre aparat nu primește „n-ai păstra-o”
  // doar pentru un scor sub 50 cât poza e nehotărâtă (raportat: fetița cu pisica, „niciun zâmbet”).
  const softPositive = p.faceCount > 0 && (p.bestSmile >= SOFT_SMILE || ((p as { avgEyeContact?: number }).avgEyeContact ?? 0) >= 0.5);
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
    add(tr(`lx.why2.twin.${edge}`), tr('lx.why2.chip.twin'), 'bad');
  }

  // 2. Oamenii: cei la care ții, cu cifra ta; altfel doar numele, dacă îl știm.
  // Doar ca motiv de păstrare: „Am pus-o la Nu păstrez: e Ami” spunea pe dos (raportat).
  const loved = keep ? k.loved.find(l => p.personNames.includes(l.name)) : undefined;
  if (loved) add(tr('lx.why.person', { name: loved.name, ofTen: Math.round(loved.rate * 10) }), loved.name, 'good');
  else if (keep && p.personNames.length) {
    const names = p.personNames.slice(0, 2).join(tr('lx.why.and'));
    add(tr('lx.why.isPerson', { name: names }), names, 'info');
  }

  // 3. Gustul tău (doar cu model validat, doar când e limpede și în sensul verdictului).
  if (p.tasteP !== undefined && keep && p.tasteP >= TASTE_LIKE) add(tr('lx.why2.taste.like'), tr('lx.why2.chip.taste'), 'good');
  else if (p.tasteP !== undefined && !keep && p.tasteP <= TASTE_UNLIKE) add(tr('lx.why2.taste.unlike'), tr('lx.why2.chip.notTaste'), 'bad');
  // „E genul de poză pe care o păstrezi des” spune puțin: vine la urmă, doar dacă mai e loc
  // după ce se vede concret în poză (raportat: „un text copy-paste standard”).
  const tasteLast = keep && !loved && k.keptSubject && !(p.tasteP !== undefined && (p.tasteP >= TASTE_LIKE || p.tasteP <= TASTE_UNLIKE));

  // 4. Seria: păstrată pentru că e cel mai reușit cadru.
  if (keep && k.bestOfSeries) add(tr('lx.why2.bestOfSeries'), tr('lx.reason.best'), 'good');

  // 4b. Unde / la ce prilej, din etichete: „lângă bradul de Crăciun”, „la restaurant”.
  if (keep) {
    const place = PLACES.find(([re]) => (p.sceneTags ?? []).some(t => re.test(t)));
    if (place) add(tr(`lx.why.place.${place[1]}`), '', 'info');
    // Copiii, mai mulți în cadru: spus ce se vede, nu doar „e clară” (raportat: copiii cu Moș Crăciun).
    if (p.faceCount >= 2 && (p.sceneTags ?? []).some(t => /^child$/i.test(t))) add(tr('lx.why.kids'), '', 'good');
  }

  // 5a. Conținutul (înaintea cusururilor tehnice: orizontul nu e motivul principal, raportat), spus concret: „fața e acoperită”, „nu privește spre aparat”, „e departe în cadru”
  // (raportat: „vreau detalii reale de conținut”, nu „nu iese în evidență”).
  const allNotes = p.contentNotes ?? [];
  // 5. Ce se vede în poză. Fundalul topit cu subiectul clar nu e „mișcată”.
  const focusOnly = judgedSharpness(p) < 40 && p.subjectInFocus === true;
  // Apa mișcată ca la expunerea lungă e efectul, nu un cusur (V11) — doar fără tremurat de aparat.
  const water = (p.sceneTags ?? []).some(t => WATER_TAG.test(t)) && Math.min(p.sharpness, judgedSharpness(p)) < 40 && !cameraShake(p);
  const seen = reasonsFor({ ...p, sharpness: focusOnly || water ? 60 : p.sharpness })
    .filter(r => r.key !== 'lx.reason.series' && !r.key.startsWith('lx.reason.aside'))
    // Același lucru nu se spune de două ori: „zâmbește” (din conținut) și „are un zâmbet frumos”;
    // „privește în jos” și „cineva are ochii închiși” pentru singurul om din poză.
    .filter(r => !(r.key === 'lx.reason.smile' && allNotes.includes('smiling'))
      && !(r.key === 'lx.reason.eyesClosed' && p.faceCount === 1 && allNotes.includes('eyesDown'))
      && !(r.key === 'lx.reason.eyesClosed' && !keep && k.betterTwin?.eyes)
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
  if (keep && !severe && p.faceCount > 0 && p.bestSmile >= SOFT_SMILE && p.bestSmile < 0.6 && !allNotes.includes('smiling')) add(tr('lx.why.softSmile'), '', 'good');
  if (keep && p.faceCount > 0 && realPet(p)) add(tr('lx.why.withPet'), '', 'good');
  if (keep && focusOnly) add(tr('lx.why2.focus'), tr('lx.why2.chip.focus'), 'good');
  const reasonText = (key: string): string =>
    key === 'lx.reason.smile' && p.faceCount === 1 ? tr('lx.why2.smileOne')
      : key === 'lx.reason.eyesClosed' && p.faceCount === 1 ? tr('lx.reason.eyesClosed.whyOne')
        : tr(`${key}.why`);
  // „Un moment frumos” e fraza cea mai standard (Z1): vine după ce se vede concret, ca rezervă.
  const toned = seen.filter(r => r.tone === (keep ? 'good' : 'bad'));
  for (const r of toned.filter(r => r.key !== 'lx.reason.moment')) add(reasonText(r.key), tr(r.key), r.tone);
  if (toned.some(r => r.key === 'lx.reason.moment') && parts.length < 2) add(reasonText('lx.reason.moment'), tr('lx.reason.moment'), 'good');
  // Noaptea reușită are și un motiv al ei, nu doar gărzi (V9).
  if (keep && lowKeyWithLights(p) && (p.brightLevel ?? 0) >= NIGHT_BRIGHT_LEVEL) add(tr('lx.why.nightLights'), '', 'good');
  // Încadrarea și lumina, doar când chiar au fost măsurate și sunt bune (fără laude inventate).
  if (keep && !severe && p.faceCount > 0 && (p.avgEyeContact ?? 0) >= 0.6 && !allNotes.includes('lookingAtCamera')) add(tr('lx.why.eyeContact'), '', 'good');
  if (keep && (p.ruleOfThirds ?? 0) >= 0.75) add(tr('lx.why.framed'), '', 'good');
  // Lumina echilibrată e adevărată aproape oriunde ziua: niciodată unicul motiv bun (Z2).
  // „Lumina caldă” și „lumina echilibrată” în aceeași frază: o singură dată despre lumină.
  const warmSaid = seen.some(r => r.key === 'lx.reason.goldenHour' && r.tone === 'good');
  if (keep && !warmSaid && parts.length > 0 && p.exposure >= 40 && p.exposure <= 68 && (p.highlightClipping ?? 0) < 0.02) add(tr('lx.why.lightBalanced'), '', 'good');
  // Orizontul strâmb măsurat se spune oricâte laude ar fi (V5).
  const tilted = Math.abs(p.horizonTiltDeg ?? 0) >= 3;
  if (!keep && tilted) add(tr('lx.whyDown.horizonLevel'), '', 'bad');
  if (tasteLast) add(tr('lx.why.subject'), tr('lx.why2.chip.subject'), 'good');

  // Spus cinstit și cusurul unei poze păstrate („deși e mișcată”).
  // Pe lângă cusururile din motive: orizontul măsurat (V5) și lumina o idee slabă la oameni (V6).
  const flawReason = keep ? seen.find(r => r.tone === 'bad') : undefined;
  const mildDark = p.faceCount > 0 && p.exposure >= 28 && p.exposure < 40 && !lowKeyWithLights(p);
  const flaw: { text: string; label: string } | undefined = !keep ? undefined
    : flawReason ? { text: reasonText(flawReason.key), label: tr(flawReason.key) }
      : tilted ? { text: tr('lx.whyDown.horizonLevel'), label: '' }
        : mildDark ? { text: tr('lx.why.mildDark'), label: '' } : undefined;
  // Poza păstrată primește până la 4 lucruri concrete (raportat: „nu explică compoziția, conținutul”).
  const top = parts.slice(0, flaw ? (keep ? 3 : 2) : (keep ? 4 : 3));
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
      .filter(f => (keep ? f.contribution > 0.03 : f.contribution < -0.03) && WHY_FACTORS.has(f.feature))
      // Un cusur se spune doar dacă semnalele judecate îl țin (Muse val 15, P1-2): „nu e destul de clară”
      // doar sub pragul de cusur, „orizontul e strâmb” doar cu înclinarea chiar măsurată.
      .filter(f => !(f.feature === 'leadingLines' && !keep))
      // Cu oameni în poză, o părere vagă a modelului („calitate slabă”, „neinteresantă”) nu e un motiv
      // de aruncat: omul vede copiii, nu o notă. Rămâne rezerva cinstită (raportat cu video, 23 dec.).
      .filter(f => keep || !(peopleSeen && (f.feature === 'aesthetic' || f.feature === 'clipQuality')))
      .filter(f => keep || ((f.feature !== 'sharpness' || judgedSharpness(p) < DEFECT_SHARPNESS)
        && (f.feature !== 'horizonLevel' || Math.abs(p.horizonTiltDeg ?? 0) >= 3)))
      // „Clară” nu stă lângă „prea întunecată” nici pe drumul factorilor (Muse val 15, N5): în poza
      // întunecată, lauda de claritate cere claritatea brută, ca în reasons.ts.
      .filter(f => !keep || f.feature !== 'sharpness' || !(p.exposure < 28 && !lowKeyWithLights(p)) || p.sharpness >= 70)
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
      .slice(0, 2);
    for (const f of factors) top.push({ text: tr(`lx.why${keep ? 'Up' : 'Down'}.${f.feature}`), chip: { label: '', tone: keep ? 'good' : 'bad' } });
  }
  if (!top.length && !(keep && flaw)) {
    // Cu oameni în poză, „nu are un subiect clar” ar fi fals: spus cinstit, fără cusur inventat.
    // Și când fața e prea mică pentru detector, dar etichetele văd un copil/om (raportat cu video:
    // fetița lângă brad, în picioare, „nu are un subiect clar”).
    const people = p.faceCount > 0 || allNotes.includes('peopleFar') || (p.sceneTags ?? []).some(t => PEOPLE_TAG.test(t));
    top.push({ text: tr(keep ? 'lx.why.fallbackKeep' : people ? 'lx.why.peopleFallbackDrop' : 'lx.why.fallbackDrop'), chip: { label: '', tone: 'info' } });
  }
  // Nehotărâtă, cu oameni, fără niciun cusur: „Cred că n-ai păstra-o: nu văd un cusur anume” se contrazice
  // (raportat cu video, 23 dec.). Spus cinstit: nu e sigur, hotărăște omul.
  if (!decided && !keep && top.length === 1 && top[0].text === tr('lx.why.peopleFallbackDrop')) {
    const scene = sceneLine(k.scene);
    const unsure = `${tr('lx.why.unsureLead')}: ${tr('lx.why.unsurePeople')}.`;
    return { sentence: scene ? `${tr('lx.why.iSee', { scene })} ${unsure}` : unsure, chips: [], keep };
  }
  // „Sunt copiii, privește spre aparat, zâmbește”: la mai mulți oameni, verbul la singular nu se potrivea,
  // iar „privesc” ar fi fost mai mult decât s-a măsurat (doar fața principală).
  const many: Record<string, string> = p.faceCount > 1 ? {
    [tr('lx.note.lookingAtCamera')]: tr('v39.fix.many.look'), [tr('lx.why.eyeContact')]: tr('v39.fix.many.look'),
    [tr('lx.why.softSmile')]: tr('v39.fix.many.smile'), [tr('lx.why2.smileOne')]: tr('v39.fix.many.smile')
  } : {};
  const texts = top.map(x => many[x.text] ?? x.text);
  const list = texts.length > 1 ? `${texts.slice(0, -1).join(', ')}${tr('lx.why.and')}${texts[texts.length - 1]}` : texts[0];
  // Fără nimic bun de spus, „arată bine, deși e prea întunecată” se contrazice (Z4): doar cusurul, cinstit.
  const core = flaw
    ? (texts.length ? `${lead}: ${list}, ${tr('lx.why.though')} ${flaw.text}.` : `${lead}, ${tr('lx.why.though')} ${flaw.text}.`)
    : `${lead}: ${list}.`;
  // Întâi ce vede, ca un om care se uită la poză cu tine; apoi de ce.
  const scene = sceneLine(k.scene);
  const sentence = scene ? `${tr('lx.why.iSee', { scene })} ${core}` : core;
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
      return `${sentence.slice(0, at)}${tr('v39.om.why.newTaste')} ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
    }
    return sentence.slice(0, at) + rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return sentence;
}
