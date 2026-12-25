import { describe, expect, it } from 'vitest';
import { contentNotesOf, peopleInFrame, type NoteInput } from './contentNotes';

type Face = NoteInput['faces'][number];
const face = (o: Partial<Face> = {}): Face =>
  ({ box: [0.4, 0.2, 0.2, 0.25] as [number, number, number, number], faceScore: 0.9, ...o });

describe('motive din conținut', () => {
  it('privirea în altă parte și omul departe', () => {
    const n = contentNotesOf({ faces: [face({ box: [0.4, 0.3, 0.05, 0.06], eyeContact: 0.1 })], faceCount: 1, bestSmile: 0.05 });
    expect(n).toContain('lookingAway');
    expect(n).toContain('smallSubject');
  });
  it('fața slab detectată (fular, glugă) = „fața nu se vede”', () => {
    expect(contentNotesOf({ faces: [face({ faceScore: 0.3 })], faceCount: 1 })).toContain('faceHidden');
  });
  it('portret bun: privește spre aparat, de aproape, zâmbește', () => {
    const n = contentNotesOf({ faces: [face({ box: [0.3, 0.2, 0.3, 0.3], eyeContact: 0.8 })], faceCount: 1, bestSmile: 0.8 });
    expect(n).toEqual(expect.arrayContaining(['lookingAtCamera', 'closeUp', 'smiling']));
    expect(n).not.toContain('lookingAway');
  });
  it('pe telefon (faceScore 1, neutru) nu spune „fața acoperită”', () => {
    expect(contentNotesOf({ faces: [face({ faceScore: 1 })], faceCount: 1, bestSmile: 0.5 })).not.toContain('faceHidden');
  });
});

describe('ochii: clipit, râs, privire în jos', () => {
  const low = { left: 0.2, right: 0.25 };
  it('clipitul nu e „privește în jos” (acela are motivul lui, „ochi închiși”)', () => {
    const n = contentNotesOf({ faces: [face({ eyesOpen: low, isBlinking: true })], faceCount: 1, bestSmile: 0.1 });
    expect(n).not.toContain('eyesDown');
  });
  it('râsul strânge ochii: nici „privește în jos”, nici „nu zâmbește”', () => {
    const n = contentNotesOf({ faces: [face({ eyesOpen: low, isBlinking: false, smile: 0.9 })], faceCount: 1, bestSmile: 0.9 });
    expect(n).not.toContain('eyesDown');
    expect(n).not.toContain('noSmile');
    expect(n).toContain('smiling');
  });
  it('capul aplecat, ochii lăsați, fără clipit: „privește în jos”, fără „nu privește spre aparat” în plus', () => {
    const n = contentNotesOf({ faces: [face({ eyesOpen: low, isBlinking: false, pitch: 25, eyeContact: 0.2 })], faceCount: 1, bestSmile: 0.1 });
    expect(n).toContain('eyesDown');
    expect(n).not.toContain('lookingAway');
  });
  it('cu capul drept (pitch știut, mic) ochii lăsați nu sunt „privește în jos”', () => {
    const n = contentNotesOf({ faces: [face({ eyesOpen: low, isBlinking: false, pitch: 3 })], faceCount: 1, bestSmile: 0.3 });
    expect(n).not.toContain('eyesDown');
  });
  it('bebelușul care doarme nu primește „nu zâmbește”', () => {
    const sleeping = contentNotesOf({ faces: [face({ eyesOpen: { left: 0.05, right: 0.05 }, isBlinking: true })], faceCount: 1, bestSmile: 0 });
    expect(sleeping).not.toContain('noSmile');
    const baby = contentNotesOf({ faces: [face()], faceCount: 1, bestSmile: 0, sceneTags: ['baby'] });
    expect(baby).not.toContain('noSmile');
  });
  it('un adult serios, cu ochii deschiși: „nu zâmbește” rămâne', () => {
    expect(contentNotesOf({ faces: [face({ eyesOpen: { left: 0.9, right: 0.9 } })], faceCount: 1, bestSmile: 0.05 })).toContain('noSmile');
  });
});

describe('încadrarea', () => {
  it('copilul jos în cadru (mult loc deasupra, headroom mic) NU are „capul lipit de margine”', () => {
    const n = contentNotesOf({ faces: [face({ box: [0.4, 0.6, 0.15, 0.2] })], faceCount: 1, headroom: 0.05, bestSmile: 0.5 });
    expect(n).not.toContain('tightHead');
  });
  it('fața lipită de marginea de sus: „capul lipit de margine”', () => {
    expect(contentNotesOf({ faces: [face({ box: [0.4, 0.002, 0.15, 0.2] })], faceCount: 1, bestSmile: 0.5 })).toContain('tightHead');
  });
  it('portretul de aproape cu picioarele în afara cadrului nu e „tăiat de margine” și nici „încape tot”', () => {
    const n = contentNotesOf({ faces: [face({ box: [0.3, 0.15, 0.35, 0.4] })], faceCount: 1, bodyCroppedAtEdge: true, bestSmile: 0.5 });
    expect(n).not.toContain('cutOff');
    expect(n).not.toContain('wholeFrame');
  });
  it('omul întreg în cadru, cu mâna tăiată: „tăiat de margine”', () => {
    expect(contentNotesOf({ faces: [face({ box: [0.45, 0.2, 0.08, 0.1] })], faceCount: 1, bodyCroppedAtEdge: true, bestSmile: 0.5 })).toContain('cutOff');
  });
  it('fața care iese din cadru prin lateral: „tăiat de margine”, chiar fără postură', () => {
    expect(contentNotesOf({ faces: [face({ box: [0.85, 0.2, 0.15, 0.2] })], faceCount: 1, bestSmile: 0.5 })).toContain('cutOff');
  });
  it('„încape tot în cadru” doar cu postura verificată (fără ea, pe web sau pe telefoane slabe, nu)', () => {
    const f = face({ box: [0.45, 0.2, 0.1, 0.12] });
    expect(contentNotesOf({ faces: [f], faceCount: 1, bestSmile: 0.5 })).not.toContain('wholeFrame');
    expect(contentNotesOf({ faces: [f], faceCount: 1, bestSmile: 0.5, bodyCroppedAtEdge: false, bodyWhole: true })).toContain('wholeFrame');
    // „Nimic tăiat” iese și când postura n-a găsit pe nimeni: nu e o dovadă.
    expect(contentNotesOf({ faces: [f], faceCount: 1, bestSmile: 0.5, bodyCroppedAtEdge: false })).not.toContain('wholeFrame');
    expect(contentNotesOf({ faces: [f, f], faceCount: 2, bestSmile: 0.5, bodyCroppedAtEdge: false, bodyWhole: true })).not.toContain('wholeFrame');
  });
  it('o poză de corp întreg obișnuită (față ~10% din lățime) nu e „mică, departe”', () => {
    expect(contentNotesOf({ faces: [face({ box: [0.45, 0.2, 0.08, 0.1] })], faceCount: 1, bestSmile: 0.5 })).not.toContain('smallSubject');
  });
});

describe('străinii', () => {
  it('trecători mici în fundal, lângă un om cunoscut: „străini în cadru”', () => {
    const n = contentNotesOf({
      faces: [face({ box: [0.3, 0.2, 0.3, 0.3], personId: 'p1' }), face({ box: [0.8, 0.3, 0.05, 0.06], personId: null })],
      faceCount: 2, knownFaceCount: 1, strangerCount: 1, bestSmile: 0.5
    });
    expect(n).toContain('strangers');
  });
  it('o rudă nerecunoscută, la fel de aproape, nu e „străin”', () => {
    const n = contentNotesOf({
      faces: [face({ box: [0.1, 0.2, 0.25, 0.3], personId: 'p1' }), face({ box: [0.55, 0.2, 0.24, 0.3], personId: null })],
      faceCount: 2, knownFaceCount: 1, strangerCount: 1, bestSmile: 0.5
    });
    expect(n).not.toContain('strangers');
  });
});

describe('oameni fără față găsită', () => {
  it('din etichete: „oamenii sunt departe”', () => {
    expect(contentNotesOf({ faces: [], faceCount: 0, sceneTags: ['child', 'snow'] })).toEqual(['peopleFar']);
    expect(peopleInFrame({ sceneTags: ['Person'] })).toBe(true);
    expect(peopleInFrame({ sceneTags: ['mountain'] })).toBe(false);
  });
  it('un peisaj fără oameni nu are niciun motiv de conținut', () => {
    expect(contentNotesOf({ faces: [], faceCount: 0, sceneTags: ['mountain'] })).toEqual([]);
  });
});

describe('motive contradictorii', () => {
  const cases: NoteInput[] = [];
  for (const smile of [0, 0.1, 0.3, 0.7, 0.95])
    for (const eyes of [0.05, 0.3, 0.5, 0.9])
      for (const contact of [undefined, 0.1, 0.5, 0.9])
        for (const area of [0.002, 0.01, 0.05, 0.2])
          for (const pitch of [undefined, 0, 30])
            cases.push({
              faces: [face({ box: [0.3, 0.2, Math.sqrt(area), Math.sqrt(area)], smile, eyesOpen: { left: eyes, right: eyes }, eyeContact: contact, pitch, isBlinking: eyes < 0.4 && (pitch === undefined || pitch < 15) && smile < 0.6 })],
              faceCount: 1, bestSmile: smile
            });
  it('niciodată un motiv și opusul lui', () => {
    const opposite: [string, string][] = [['lookingAway', 'lookingAtCamera'], ['eyesDown', 'lookingAtCamera'], ['noSmile', 'smiling'], ['smallSubject', 'closeUp'], ['cutOff', 'wholeFrame'], ['eyesDown', 'lookingAway']];
    for (const c of cases) {
      const n: string[] = contentNotesOf(c);
      for (const [a, b] of opposite) expect(n.includes(a) && n.includes(b), `${a}+${b} ${JSON.stringify(c.faces[0])}`).toBe(false);
      expect(new Set(n).size).toBe(n.length);
    }
  });
});
