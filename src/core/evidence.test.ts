import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { explainWhy, type WhySignals } from '../lumin/whyText';
import { reasonsFor } from '../lumin/reasons';
import { tagsFromCaption } from './captionTags';
import { cryingIn, kidsSeen, lookalike, readFaces, realPet, spokenTags } from './evidence';
import { decidePhotoStatus } from './photoVerdict';
import { contextEngine, CRYING_SCORE_CAP } from './learning/ContextEngine';
import { ro } from '../i18n/ro';
import { seenSharpness, softEdges } from './qualityJudge';
import type { AnalysisRecord, FaceInsight } from './db';

/** Fiecare rând e o poză pe care AI-ul ar putea minți, cu ce NU are voie să spună despre ea. */
const tr = (k: string, v: Record<string, string | number> = {}) =>
  String((ro as Record<string, string>)[k] ?? `!${k}!`).replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ''));
const face = (f: Partial<FaceInsight> = {}): FaceInsight => ({ box: [.3, .2, .3, .3], faceScore: 1, smile: 0, eyesOpen: { left: .9, right: .9 }, isBlinking: false, mouthOpen: false, personId: null, personName: null, similarity: 0, ...f });
const crier = (f: Partial<FaceInsight> = {}) => face({ isBlinking: true, mouthOpen: true, distress: .8, ...f });
const say = (faces: FaceInsight[], p: Partial<WhySignals> = {}) => explainWhy({
  status: 'review', aiDecided: true, aiScore: 80, personNames: [], sharpness: 80, exposure: 50, faceCount: faces.length,
  allEyesOpen: !faces.some(f => f.isBlinking), bestSmile: Math.max(0, ...faces.map(f => f.smile)), reading: readFaces(faces), mainFaceArea: .09, ...p
}, { loved: [], scene: p.aiDescription }, tr).sentence;

const NEVER: [string, string, RegExp][] = [
  ['bebeluș care plânge', say([crier()], { sceneTags: ['baby', 'Bed'] }), /doarme|zâmbe|râde|frumos|ai păstra-o/],
  ['bebeluș care plânge, descriere greșită', say([crier()], { sceneTags: ['baby', 'sleeping'], aiDescription: 'a baby is sleeping in a bed' }), /doarme|sleeping/],
  ['bebeluș care cască', say([face({ isBlinking: true, mouthOpen: true })], { sceneTags: ['baby', 'Bed', 'Sleep'] }), /doarme|plânge|zâmbe/],
  ['bebeluș care clipește', say([face({ isBlinking: true, mouthOpen: false })], { sceneTags: ['baby'] }), /doarme/],
  ['mama clipește, bebelușul e treaz', say([face({ isBlinking: true }), face()], { sceneTags: ['baby', 'Bed'] }), /doarme/],
  ['strâmbătură (zâmbet 0,4)', say([face({ smile: .4, mouthOpen: true })]), /zâmbe/],
  ['grup, unul clipește în spate', say([face(), face(), face({ isBlinking: true })], { allEyesOpen: true }), /toți au ochii deschiși/],
  ['grup, ochii nenumărați', say([face(), face()], { reading: undefined }), /toți au ochii deschiși/],
  ['ochi închiși, cap drept', say([face({ isBlinking: true })], { avgEyeContact: .9 }), /spre aparat/],
  ['ochelari de soare', say([face()], { sceneTags: ['Sunglasses'] }), /ochii deschiși/],
  ['fețe minuscule', say([face({ smile: .7 })], { mainFaceArea: .0008, contentNotes: ['smiling', 'lookingAtCamera'], avgEyeContact: .9 }), /zâmbe|spre aparat|ochii/],
  ['ren de pluș lângă copil', say([face()], { sceneTags: ['Dog', 'Toy'], aesthetic: 5 }), /animal/],
  ['ML Kit crede că vede un câine', say([face()], { sceneTags: ['Dog'] }), /animal/],
  ['pisici pictate pe un ceas', say([], { sceneTags: ['Cat', 'Clock', 'Cake'] }), /tort|animal/],
  ['tort ghicit de ML Kit', say([face()], { sceneTags: ['Cake'] }), /tort/],
  ['poză a unui ecran cu o nuntă', say([face({ smile: .9 })], { sceneTags: ['wedding', 'screenshot'] }), /nuntă|zâmbe/],
  ['desen cu un om care zâmbește', say([face({ smile: .9 })], { aiDescription: 'a drawing of a smiling girl' }), /ai păstra-o: .*zâmbe/],
  ['mamă cu un copil', say([face(), face()], { sceneTags: ['child'] }), /sunt copiii/],
  ['jucărie, nimeni nu zâmbește', say([face(), face()], { sceneTags: ['toy'] }), /se bucură/],
  ['bec cald, iarna, în casă', say([face()], { goldenHourDetected: true, capturedAt: new Date(2026, 11, 20, 16, 0).getTime() }), /apus/],
  ['mâncare fără oameni, notă mică', say([], { aiScore: 20, sceneTags: ['Food', 'Dish'] }), /nu are un subiect clar/],
  ['factor fără măsurătoare', say([face()], { aiScore: 20, aiFactors: [{ feature: 'bestSmile', contribution: -1 }, { feature: 'avgEyeContact', contribution: -1 }, { feature: 'headroom', contribution: -1 }] }), /nimeni nu|capul/],
  ['zone arse nemăsurate', say([face()], {}), /zone arse/]
];

describe('ce nu e dovedit nu se spune', () => {
  it.each(NEVER)('%s', (_, sentence, never) => {
    expect(sentence).not.toMatch(never);
    expect(sentence).not.toContain('!');
    expect(sentence).toMatch(/\.$/);
  });
});

describe('ce e dovedit se spune', () => {
  it('doarme: descrierea, sau pat și gura închisă', () => {
    expect(say([face({ isBlinking: true })], { sceneTags: ['baby', 'Bed'] })).toContain('doarme');
    expect(say([face({ isBlinking: true })], { sceneTags: ['sleeping'] })).toContain('doarme');
  });
  it('plânge și râde: cinstit, fără verdict', () => {
    expect(say([crier()])).toBe('Plânge. Nu sunt sigur: poze ca asta doar tu știi dacă le păstrezi.');
    expect(say([crier(), face({ smile: .9 })])).toMatch(/^Unul râde, altul plânge\. Nu sunt sigur/);
    // Un singur martor (FER+ fără geometrie, sau invers) nu ajunge.
    expect(say([face({ distress: .9 })])).not.toContain('plânge');
    expect(say([face({ isBlinking: true, mouthOpen: true })])).not.toContain('plânge');
  });
  it('tortul, animalul și copiii, cu doi martori', () => {
    expect(say([face()], { sceneTags: ['Cake', 'Candle'] })).toContain('se vede tortul');
    expect(realPet({ sceneTags: ['Dog'], aesthetic: 5 })).toBe(true);
    expect(realPet({ sceneTags: ['cat', 'teddy bear'], petNames: ['Mitzi'] })).toBe(true);
    expect(kidsSeen({ faceCount: 3, aiDescription: 'two boys and a girl playing' })).toBe('many');
  });
});

describe('descrierea nu preface o jucărie într-un animal', () => {
  it.each([
    ['a stuffed dog on a couch', 'dog'], ['a clock with two cats painted on it', 'cat'], ['a hot dog on a plate', 'dog'],
    ['a baby doll in a box', 'baby'], ['a drawing of a cat', 'cat'], ['a statue of a horse and a boy', 'boy'],
    ['a sleeping bag in a tent', 'sleeping'], ['a snow globe', 'snow'], ['a man in a santa hat', 'santa']
  ])('%s → fără „%s”', (text, tag) => { expect(tagsFromCaption(text)).not.toContain(tag); });
  it('ce e adevărat rămâne', () => {
    expect(tagsFromCaption('A picture of a cat and a child')).toEqual(['child', 'cat']);
    expect(tagsFromCaption('a baby crying in a crib')).toEqual(['baby', 'crying']);
    expect(lookalike({ sceneTags: ['Dog', 'Grass'] })).toBe(false);
  });
  it('etichetele arătate la citire trec prin aceeași sită', () => {
    expect(spokenTags({ sceneTags: ['Clock', 'Cat', 'Cake', 'Room'] })).toEqual(['Clock', 'Room']);
    expect(spokenTags({ sceneTags: ['Cake', 'Candle'] })).toEqual(['Cake', 'Candle']);
  });
});

describe('plânsul: nici cusur, nici „93”', () => {
  const rec = (faces: FaceInsight[]) => ({
    photoId: 'x', faces, faceCount: faces.length, knownFaceCount: 0, strangerCount: faces.length, bestSmile: Math.max(...faces.map(f => f.smile)),
    allEyesOpen: false, sceneType: 'portrait', sharpness: 90, exposure: 50, sceneTags: ['child'], aiScore: 0, analyzedAt: 0
  }) as unknown as AnalysisRecord;
  it('rămâne la om, la orice notă, și nu e scos', () => {
    const a = rec([crier(), face({ smile: .9 })]);
    expect(cryingIn(a)).toBe(true);
    for (const s of [5, 50, 93]) expect(decidePhotoStatus(s, a)).toBe('review');
  });
  it('nota e plafonată sub „sigur”', async () => {
    expect((await contextEngine.predict(rec([crier()]))).score).toBeLessThanOrEqual(CRYING_SCORE_CAP);
  });
  it('motivul scurt', () => {
    const k = reasonsFor({ sharpness: 80, exposure: 50, faceCount: 2, allEyesOpen: false, bestSmile: .9, reading: readFaces([crier(), face({ smile: .9 })]) }).map(r => r.key);
    expect(k).toContain('v40.alege.mixed');
    expect(k).not.toContain('lx.reason.eyesClosed');
  });
});

describe('poza mișcată de pe canapea (claritate brută 61, ochii fetei întinși)', () => {
  const sofa = { faceCount: 2, sharpness: 61, peakSharpness: 100, exposure: 53, motionRatio: .197, subjectInFocus: true, faceEdge: .22, faceEdgeFine: .146, frameEdge: .334 };
  it('urma într-o direcție întărește marginile fine; fără ea rămâne la fel', () => {
    expect(softEdges(sofa)).toBe(true);
    expect(seenSharpness(sofa)).toBeLessThan(45);
    expect(softEdges({ ...sofa, motionRatio: .5 })).toBe(false);
  });
});

describe('fețele măsurate pe pozele de probă', () => {
  // Valorile ieșite din analiza întreagă (S/calit/base0.json), nu alese de mână.
  const luca = face({ box: [.4, .15, .34, .2], eyesOpen: { left: .81, right: .81 }, eyeContact: .23 });
  const mia = face({ box: [.1, .1, .34, .3], smile: .99, eyesOpen: { left: .84, right: .84 }, eyeContact: .81 });
  const plange = face({ box: [.6, .3, .31, .25], isBlinking: true, mouthOpen: true, eyeContact: .86, emotion: { happy: 0, surprise: 0, neutral: 0, negative: .83 } });
  it('capul pe o parte: ochii bebelușului care doarme nu sunt „deschiși”', () => { expect(say([luca], { sceneTags: ['Baby'] })).not.toMatch(/ochi/); });
  it('fetița care se uită în jos, în zăpadă: nu „are ochii închiși”', () => {
    expect(say([face({ isBlinking: true, eyeContact: .49 })], { aiScore: 36 })).toContain('privirea e în jos');
  });
  it('unul râde, altul plânge, înainte să treacă FER+', () => { expect(say([mia, plange])).toMatch(/^Unul râde, altul plânge/); });
  it('grupul: toți zâmbesc, numărați', () => { expect(say([mia, mia, mia])).toContain('toți zâmbesc spre aparat'); });
  it('trecătorul din fundal care clipește nu e cusurul pozei', () => {
    expect(say([mia, face({ box: [.8, .4, .05, .06], isBlinking: true })], { allEyesOpen: false })).not.toMatch(/închiși|clipește/);
  });
  it('tavanul neted nu e „mișcat”', () => { expect(say([], { sharpness: 7, motionRatio: .82, aiScore: 5 })).not.toContain('mișcată'); });
});

describe('raportat de pe telefon, 25 dec.', () => {
  // Ce dă modelul de pe telefon (Face Landmarker) pe poza cu Luca plângând, măsurat în S/fete/plans_famt.json.
  const luca = face({ isBlinking: true, eyesOpen: { left: 0, right: 0 }, mouthOpen: true, smile: .25, eyeContact: .8, emotion: { happy: .25, surprise: .01, neutral: .38, negative: .36 } });
  const mia = face({ smile: .88, eyeContact: .8, mouthOpen: true });
  const papa = (x: Partial<FaceInsight> = {}) => face({ smile: .9, eyeContact: .9, ...x });
  it('plânsul se vede și cu valorile telefonului; râsul cu ochii strânși și fluierul nu', () => {
    expect(say([mia, luca])).toMatch(/^Unul râde, altul plânge\./);
    expect(say([face({ isBlinking: true, mouthOpen: true, smile: .82, emotion: { happy: .8, surprise: 0, neutral: 0, negative: .35 } })])).not.toContain('plânge');
    expect(say([face({ isBlinking: true, mouthOpen: true, emotion: { happy: 0, surprise: 0, neutral: .9, negative: .11 } })])).not.toContain('plânge');
  });
  it('la mai mulți oameni: un motiv citeț, cel mult două lucruri, niciun „cineva… cineva…”', () => {
    const more = { highlightClipping: .001, ruleOfThirds: .9, avgEyeContact: .9, contentNotes: ['smiling', 'lookingAtCamera', 'closeUp'] as never };
    expect(say([papa(), papa(), papa()], more)).toBe('Cred că ai păstra-o: toți zâmbesc spre aparat, iar lumina e bună.');
    expect(say([papa(), papa()], more)).toBe('Cred că ai păstra-o: zâmbesc spre aparat, iar lumina e bună.');
    expect(say([papa({ smile: 0 }), papa({ smile: 0 })], more)).toBe('Cred că ai păstra-o: se uită spre aparat, iar poza e clară și bine luminată.');
    expect(say([papa(), papa(), papa()], { ...more, sceneTags: ['christmas tree'] })).toBe('Cred că ai păstra-o: toți zâmbesc spre aparat, lângă bradul de Crăciun.');
    // Raportat: mama e din profil, fetița râde. „Unul dintre ei zâmbește” era fals și nu spunea de ce s-o păstrezi.
    const mama = papa({ smile: .55, eyeContact: 0 }), clear = { ...more, sharpness: 90 };
    expect(say([mama, papa({ eyeContact: .14 })], clear)).toBe('Cred că ai păstra-o: e un moment vesel, clar și bine luminat.');
    expect(say([mama, papa({ eyeContact: .14 })], { ...clear, personNames: ['Mia', 'Ana'] })).toBe('Cred că ai păstra-o: sunt Mia și Ana, într-un moment vesel.');
    expect(say([mama, papa(), papa({ smile: 0 })], clear)).not.toMatch(/unul|mai mulți|toți/);
    for (const n of [2, 3, 4]) expect(say(Array.from({ length: n }, () => papa()), more)).not.toMatch(/cineva|amândoi/);
  });
});
