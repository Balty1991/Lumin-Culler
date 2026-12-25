import { describe, expect, it } from 'vitest';
import { toHashInput, decidePhotoStatus, hasNamedDefect, SELECT_THRESHOLD, REJECT_THRESHOLD } from './importPipeline';
import { deriveThresholds } from './scoreThresholds';
import type { AnalysisRecord } from './db';

function baseAnalysis(overrides: Partial<AnalysisRecord> = {}): AnalysisRecord {
  return {
    photoId: 'p1',
    faces: [],
    faceCount: 0,
    knownFaceCount: 0,
    strangerCount: 0,
    bestSmile: 0.4,
    allEyesOpen: true,
    sharpness: 77,
    exposure: 52,
    sceneType: 'landscape',
    aiScore: 63,
    analyzedAt: Date.now(),
    ...overrides
  };
}

describe('toHashInput', () => {
  it('carries the id/hash and the fields groupSelection.pickBestInGroup needs, straight from the analysis', () => {
    const input = toHashInput('id-1', 'deadbeef', baseAnalysis({ compositionScore: 0.8, faceCount: 2, bestSmile: 0.9 }));
    expect(input).toEqual({
      id: 'id-1',
      hash: 'deadbeef',
      score: 63,
      sharpness: 77,
      exposure: 52,
      compositionScore: 0.8,
      faceCount: 2,
      bestSmile: 0.9,
      groupSmileRatio: undefined,
      allEyesOpen: true,
      groupEyesOpenRatio: undefined,
      avgEyeContact: undefined,
      faceEmbeddings: [],
      persons: [],
      colorHarmonyScore: undefined,
      // fără cusur numit: claritate 77, expunere 52, ochii deschiși
      flawed: false,
      shaky: false
    });
  });

  it('extrage embedding-urile fetelor detectate (pentru rafinarea grupurilor in hashCompare.worker) si trece colorHarmonyScore', () => {
    const faceWithEmbedding = { box: [0, 0, 1, 1] as [number, number, number, number], faceScore: 0.9, smile: 0.5, eyesOpen: { left: 1, right: 1 }, isBlinking: false, personId: null, personName: null, similarity: 0, embedding: [1, 2, 3] };
    const faceWithoutEmbedding = { ...faceWithEmbedding, embedding: undefined };
    const input = toHashInput('id-2', 'abc', baseAnalysis({ faces: [faceWithEmbedding, faceWithoutEmbedding], colorHarmonyScore: 0.7 }));

    expect(input.faceEmbeddings).toEqual([[1, 2, 3]]);
    expect(input.colorHarmonyScore).toBe(0.7);
  });
});

describe('decidePhotoStatus', () => {
  describe('obiectul fabricat nu se aproba singur', () => {
    // Bug raportat cu captura, a doua oara: intr-o biblioteca cu un copil,
    // cadrele cu bifa verde erau un panou de pluta cu bonuri (98), o mana cu
    // cutia unui spray (82) si coltul unei camere cu televizorul (93, 95),
    // in timp ce o poza cu fetita primea 36.
    it('panoul de pluta cu bonuri, scor mare, ramane la verificat', () => {
      expect(decidePhotoStatus(SELECT_THRESHOLD + 20, baseAnalysis({
        faceCount: 0, sceneTags: ['paper', 'receipt', 'note', 'wall']
      }))).toBe('review');
    });

    it('cutia produsului, scor mare, ramane la verificat', () => {
      expect(decidePhotoStatus(SELECT_THRESHOLD + 10, baseAnalysis({
        faceCount: 0, sceneTags: ['box', 'packaging', 'label', 'hand']
      }))).toBe('review');
    });

    // Nu se RESPINGE: un bon fotografiat poate fi lucrul cel mai important din
    // luna aia. Doar nu poate hotari asta un scor de claritate.
    it('nu respinge niciodata pentru ca e obiect — doar amana decizia', () => {
      expect(decidePhotoStatus(SELECT_THRESHOLD + 20, baseAnalysis({
        faceCount: 0, sceneTags: ['box', 'label']
      }))).not.toBe('rejected');
    });

    it('o fata in cadru anuleaza vetoul — cineva langa cutie e tot o poza cu cineva', () => {
      expect(decidePhotoStatus(SELECT_THRESHOLD + 20, baseAnalysis({
        faceCount: 1, sceneTags: ['box', 'packaging', 'label']
      }))).toBe('selected');
    });

    // Cazul care TREBUIE sa treaca mai departe: peisajele, animalele si
    // mancarea n-au etichete de lucru fabricat in majoritate.
    it('peisajul si animalul se aproba in continuare', () => {
      expect(decidePhotoStatus(SELECT_THRESHOLD + 20, baseAnalysis({
        faceCount: 0, sceneTags: ['dog', 'grass', 'tree']
      }))).toBe('selected');
      expect(decidePhotoStatus(SELECT_THRESHOLD + 20, baseAnalysis({
        faceCount: 0, sceneTags: ['mountain', 'sky', 'lake']
      }))).toBe('selected');
    });

    // O singura eticheta de aparat intr-o scena reala nu face din camera un
    // obiect fotografiat: fractia (0,5) e acolo tocmai pentru asta.
    it('un televizor intr-o camera cu plante nu e o poza cu un obiect', () => {
      expect(decidePhotoStatus(SELECT_THRESHOLD + 20, baseAnalysis({
        faceCount: 0, sceneTags: ['television', 'houseplant', 'room', 'furniture']
      }))).toBe('selected');
    });
  });

  it('plasa de siguranță: o poză cu o față, oricât de slabă, nu e scoasă singură (cel mult de decis)', () => {
    // `knownFaceCount: 0` in baseAnalysis: un trecator nu e un motiv sa nu
    // respingem. Altfel respingerea automata ar disparea pe orice galerie cu
    // oameni, adica exact functia pentru care exista aplicatia.
    // `sharpness: 20` — respingerea cere ACUM si un defect care se poate numi
    // (vezi hasNamedDefect), nu doar un scor mic.
    expect(decidePhotoStatus(REJECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: ['cat'], sharpness: 20 }))).toBe('review');
  });

  it('NU respinge automat o poza in care apare cineva inrolat — o trimite la verificat', () => {
    // Cazul concret: singura poza dintr-o zi cu copilul, iesita putin miscata.
    // Scorul e mic pentru ca mestesugul e slab, dar poza conteaza.
    expect(decidePhotoStatus(REJECT_THRESHOLD - 20, baseAnalysis({ faceCount: 1, knownFaceCount: 1 })))
      .toBe('review');
  });

  it('garantia se aplica si la scor zero — nu e o marja, e o regula', () => {
    expect(decidePhotoStatus(0, baseAnalysis({ faceCount: 2, knownFaceCount: 1 }))).toBe('review');
  });

  it('nu forteaza pastrarea: o poza cu persoana inrolata sub prag NU devine selectata', () => {
    // plasa opreste aruncarea, nu umfla scorul
    expect(decidePhotoStatus(REJECT_THRESHOLD - 20, baseAnalysis({ faceCount: 1, knownFaceCount: 1 })))
      .not.toBe('selected');
  });

  describe('respingerea cere un defect care se poate numi', () => {
    // Bug real raportat de utilizator, cu capturi de pe telefon: 13 respinse
    // din 19, toate ale aceluiasi copil, toate clare si bine expuse, cu scoruri
    // de 0, 1, 4 si 6. Scorul spune cat de sus sta poza fata de restul
    // bibliotecii — pe un lot omogen, cineva trebuie sa fie ultimul, si acel
    // ultim ajungea la cos fara sa aiba nimic.
    it('o poza clara si bine expusa NU se arunca, oricat de mic i-ar fi scorul', () => {
      expect(hasNamedDefect(baseAnalysis({ faceCount: 1 }))).toBe(false);
      expect(decidePhotoStatus(0, baseAnalysis({ faceCount: 1, sceneTags: ['cat'] }))).toBe('review');
    });

    it('miscata: cu o față, ajunge „de decis”, nu la Nu păstrez', () => {
      expect(hasNamedDefect(baseAnalysis({ faceCount: 1, sharpness: 20 }))).toBe(true);
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 1, sharpness: 20 }))).toBe('review');
    });

    it('subexpusa sau supraexpusa: cu o față, ajunge „de decis”, nu la Nu păstrez', () => {
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 1, exposure: 20 }))).toBe('review');
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 1, exposure: 85 }))).toBe('review');
    });

    it('lumini sau umbre taiate: cu o față, ajunge „de decis”, nu la Nu păstrez', () => {
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 1, highlightClipping: 0.2 }))).toBe('review');
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 1, shadowClipping: 0.2 }))).toBe('review');
    });

    it('ochi inchisi: cu o față, ajunge „de decis”, nu la Nu păstrez — dar numai cand chiar exista o fata', () => {
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 2, allEyesOpen: false }))).toBe('review');
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 2, groupEyesOpenRatio: 0.4 }))).toBe('review');
      // fara fete, "ochii inchisi" nu inseamna nimic
      expect(hasNamedDefect(baseAnalysis({ faceCount: 0, allEyesOpen: false }))).toBe(false);
    });

    it('un grup in care aproape toti au ochii deschisi nu e un defect', () => {
      expect(hasNamedDefect(baseAnalysis({ faceCount: 5, groupEyesOpenRatio: 0.9 }))).toBe(false);
    });

    it('subiect confirmat neclar: cu o față, ajunge „de decis”, nu la Nu păstrez', () => {
      expect(decidePhotoStatus(10, baseAnalysis({ faceCount: 1, subjectInFocus: false }))).toBe('review');
    });

    it('claritatea se judeca altfel pe peisaj decat pe portret', () => {
      // acelasi numar brut, doua verdicte — vezi landscapeSharpness
      const brut = 30;
      expect(hasNamedDefect(baseAnalysis({ faceCount: 1, sharpness: brut }))).toBe(true);
      expect(hasNamedDefect(baseAnalysis({ faceCount: 0, sharpness: brut }))).toBe(false);
    });

    it('regula nu slabeste selectia: o poza buna cu scor mare ramane selectata', () => {
      expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1 }))).toBe('selected');
    });
  });

  it('peste pragul de selectie, persoana inrolata nu schimba nimic', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, knownFaceCount: 1 })))
      .toBe('selected');
  });

  it('garantia tine si cu praguri adaptate, nu doar cu cele fixe', () => {
    const adapted = { select: 70, reject: 40, adapted: true };
    expect(decidePhotoStatus(35, baseAnalysis({ faceCount: 1, knownFaceCount: 1, sharpness: 20 }), adapted)).toBe('review');
    expect(decidePhotoStatus(35, baseAnalysis({ faceCount: 1, knownFaceCount: 0, sharpness: 20 }), adapted)).toBe('review');
  });

  it('aproba peste SELECT_THRESHOLD cand exista o fata detectata', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: [] }))).toBe('selected');
  });

  it('aproba peste SELECT_THRESHOLD cand exista cel putin o eticheta de scena/obiect, chiar fara fete', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 0, sceneTags: ['cat'] }))).toBe('selected');
  });

  it('NU aproba automat peste SELECT_THRESHOLD cand nu exista nicio fata SI nicio eticheta de scena (document/textura fara subiect) — ramane review', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 0, sceneTags: [] }))).toBe('review');
    expect(decidePhotoStatus(99, baseAnalysis({ faceCount: 0, sceneTags: undefined }))).toBe('review');
  });

  it('NU aproba automat cand singurele etichete sunt abstracte/non-subiect (ex. "Photography", "Text" — vocabular ML Kit nativ), chiar fara fete — ramane review', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 0, sceneTags: ['Photography', 'Text'] }))).toBe('review');
  });

  it('aproba peste SELECT_THRESHOLD cand exista o eticheta concreta amestecata cu una abstracta', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 0, sceneTags: ['Photography', 'cat'] }))).toBe('selected');
  });

  it('ramane review intre praguri, ca inainte', () => {
    expect(decidePhotoStatus((SELECT_THRESHOLD + REJECT_THRESHOLD) / 2, baseAnalysis({ faceCount: 1 }))).toBe('review');
  });

  it('NU aproba automat cand textCoverage e dominant (document/captura de ecran), chiar daca exista fete/etichete din intamplare', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: ['book'], textCoverage: 0.3 }))).toBe('review');
  });

  it('aproba normal cand textCoverage e absent sau sub prag (web/PWA nu are OCR — mereu absent acolo)', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: [], textCoverage: undefined }))).toBe('selected');
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: [], textCoverage: 0.05 }))).toBe('selected');
  });

  it('NU aproba automat cand subjectInFocus e confirmat fals (bug real: obiect ascutit in prim-plan umfla claritatea globala, dar subiectul real e neclar) — ramane review', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: [], subjectInFocus: false }))).toBe('review');
    expect(decidePhotoStatus(99, baseAnalysis({ faceCount: 1, sceneTags: ['cat'], subjectInFocus: false }))).toBe('review');
  });

  it('aproba normal cand subjectInFocus e true sau nemasurabil (absent nu e penalizat)', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: [], subjectInFocus: true }))).toBe('selected');
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1, sceneTags: [], subjectInFocus: undefined }))).toBe('selected');
  });
});

// Plasa de siguranta pentru pragurile fixe (vezi core/scoreThresholds.ts):
// decidePhotoStatus le primeste ca parametru, dar TOATE celelalte reguli
// (document/captura de ecran, subiect confirmat neclar) raman neschimbate.
describe('decidePhotoStatus cu praguri adaptate', () => {
  // Sesiune in interior: scorurile stau intre 30 si 66, deci pragul fix de 65
  // ar propune sub 3% din poze. Coboara la ~59 — dar NU sub 55: nu auto-selectam
  // niciodata o poza pe care motorul o crede la limita "poate da, poate nu".
  const intuneric = Array.from({ length: 400 }, (_, i) => 30 + Math.round((i / 399) * 36));
  const adaptate = deriveThresholds(intuneric);
  const BUNA_PENTRU_LOTUL_ASTA = 61;

  it('propune pozele bune ale lotului, pe care pragul fix le-ar fi trimis toate la revizuire', () => {
    // Fără oameni (cu oameni, o poză reușită se păstrează oricum — vezi testul de mai jos).
    expect(decidePhotoStatus(BUNA_PENTRU_LOTUL_ASTA, baseAnalysis({ faceCount: 0, sceneTags: ['dog'] }))).toBe('review');
    expect(decidePhotoStatus(BUNA_PENTRU_LOTUL_ASTA, baseAnalysis({ faceCount: 0, sceneTags: ['dog'] }), adaptate)).toBe('selected');
  });

  it('nu coboara pragul sub podeaua absoluta, oricat de slab ar fi lotul', () => {
    const totSlab = Array.from({ length: 400 }, (_, i) => 20 + Math.round((i / 399) * 30)); // 20..50
    const t = deriveThresholds(totSlab);
    expect(t.select).toBe(55);
    // cea mai buna poza din lot (50) tot nu se auto-selecteaza — ramane la revizuire
    expect(decidePhotoStatus(50, baseAnalysis({ faceCount: 0, sceneTags: ['dog'] }), t)).toBe('review');
  });

  it('păstrează o poză reușită cu oameni chiar sub pragul de păstrare (copia ta nu aruncă poze bune cu copilul)', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD - 10, baseAnalysis({ faceCount: 1 }))).toBe('selected');
    // dar nu una cu ochii închiși
    expect(decidePhotoStatus(SELECT_THRESHOLD - 10, baseAnalysis({ faceCount: 1, allEyesOpen: false }))).toBe('review');
  });

  it('se comporta exact ca inainte cand nu i se dau praguri', () => {
    expect(decidePhotoStatus(SELECT_THRESHOLD, baseAnalysis({ faceCount: 1 }))).toBe('selected');
    expect(decidePhotoStatus(REJECT_THRESHOLD, baseAnalysis({ faceCount: 1, sharpness: 20 }))).toBe('review');
  });

  it('nu slabeste protectia pentru documente/capturi de ecran, oricat de jos ar cobori pragul', () => {
    expect(decidePhotoStatus(BUNA_PENTRU_LOTUL_ASTA, baseAnalysis({ faceCount: 0, sceneTags: [] }), adaptate)).toBe('review');
    expect(decidePhotoStatus(BUNA_PENTRU_LOTUL_ASTA, baseAnalysis({ faceCount: 1, textCoverage: 0.9 }), adaptate)).toBe('review');
  });

  it('nu slabeste nici blocarea unui subiect confirmat neclar', () => {
    expect(decidePhotoStatus(BUNA_PENTRU_LOTUL_ASTA, baseAnalysis({ faceCount: 1, subjectInFocus: false }), adaptate)).toBe('review');
  });
});

describe('decidePhotoStatus: noaptea, mișcarea și fundalul topit', () => {
  const portret = { faceCount: 1, faces: [{ box: [0.3, 0.2, 0.3, 0.4] as [number, number, number, number], faceScore: 1, smile: 0.7, eyesOpen: { left: 1, right: 1 }, isBlinking: false, personId: null, personName: null, similarity: 0 }] };

  it('portretul reușit la lumina lumânărilor e păstrat ca orice portret reușit (întunericul nu e un cusur)', () => {
    const noapte = baseAnalysis({ ...portret, sharpness: 34, exposure: 18, brightLevel: 96, highlightClipping: 0.01, shadowClipping: 0.12 });
    expect(hasNamedDefect(noapte)).toBe(false);
    expect(decidePhotoStatus(SELECT_THRESHOLD - 8, noapte)).toBe('selected');
  });

  it('același portret, doar întunecat (fără lumini), nu e aruncat, dar nici păstrat singur', () => {
    const intunecat = baseAnalysis({ ...portret, sharpness: 34, exposure: 18, brightLevel: 32, highlightClipping: 0, shadowClipping: 0.12 });
    expect(hasNamedDefect(intunecat)).toBe(true);
    expect(decidePhotoStatus(SELECT_THRESHOLD - 8, intunecat)).toBe('review');
  });

  it('cadrul mișcat cu o față nu e scos singur: „de decis” (plasa de siguranță)', () => {
    const miscat = baseAnalysis({ ...portret, sharpness: 50, exposure: 50, motionRatio: 0.06, peakSharpness: 85 });
    expect(decidePhotoStatus(REJECT_THRESHOLD - 5, miscat)).toBe('review');
  });

  it('o floare clară pe fundal topit nu primește „cusur”', () => {
    const floare = baseAnalysis({ sharpness: 16, peakSharpness: 70, motionRatio: 0.35, sceneTags: ['flower'] });
    expect(hasNamedDefect(floare)).toBe(false);
  });
});
