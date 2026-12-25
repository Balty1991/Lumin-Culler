/**
 * core/groupSelection.ts
 * Alegerea "celei mai bune" poze dintr-un grup de cadre similare (serie/
 * duplicate), aplicand o ierarhie de criterii fotografice explicita —
 * claritate > expunere > compozitie > expresii faciale > contact vizual —
 * in loc sa se bazeze STRICT pe scorul AI brut (care, la "cold start" cu
 * modelul neantrenat, poate fi aproape identic pentru cadre foarte similare
 * si nu distinge bine intre ele).
 *
 * Zero dependinte (nu importa db.ts / store.ts / Dexie) ca sa poata fi
 * folosit atat din hashCompare.worker.ts (grupare la import) cat si din
 * state/store.ts (selectBestPhotoInGroup, apelabil din UI) fara import-uri
 * circulare sau a trage tot bundle-ul aplicatiei intr-un worker.
 */

import { judgedSharpness } from './qualityJudge';

export interface GroupCandidate {
  id: string;
  sharpness: number;              // 0..100
  exposure: number;                // 0..100
  compositionScore?: number;       // 0..1, absent = neutru
  faceCount: number;
  bestSmile: number;               // 0..1
  groupSmileRatio?: number;        // 0..1, doar la faceCount > 1
  allEyesOpen: boolean;
  groupEyesOpenRatio?: number;     // 0..1, doar la faceCount > 1
  /** Fractia fetelor principale cu ochii deschisi (AnalysisRecord.mainEyesOpenRatio), cand groupEyesOpenRatio lipseste. */
  mainEyesOpenRatio?: number;
  avgEyeContact?: number;          // 0..1
  /**
   * Fractiune de fete prinse "la mijlocul vorbirii"/cascat (vezi
   * groupAwkwardRatio pe AnalysisRecord) — 0..1, absent = neutru.
   * Intr-o rafala e adesea SINGURA diferenta reala intre cadre: claritatea,
   * expunerea si compozitia sunt practic identice de la un cadru la altul, dar
   * unul are gura deschisa la mijlocul unui cuvant. Fara el, alegerea intre
   * doua cadre gemene se facea la a patra zecimala a claritatii.
   */
  groupAwkwardRatio?: number;
  /** Subiectul principal e mai clar decat fundalul. Absent/necunoscut = neutru. */
  subjectInFocus?: boolean;
  /** Fractiune de pixeli arsi in highlights, 0..1 — absent = neutru. */
  highlightClipping?: number;
  /** Claritatea zonelor celor mai clare, urma de miscare, luminile — vezi core/qualityJudge.ts. Absente = neutru. */
  peakSharpness?: number;
  motionRatio?: number;
  brightLevel?: number;
  faceEdge?: number;
  faceEdgeFine?: number;
  faceStreak?: number;
  frameEdge?: number;
  /** Urma de mișcare a cadrului întreg (core/edgeDetail.ts). */
  sweepEdge?: number;
  sweepStreak?: number;
  /** Cât din poză acoperă un deget pus peste obiectiv (core/lensCover.ts). */
  lensCover?: number;
  /** Scorul dat de motorul invatat (0..100). Absent = se foloseste doar ierarhia fixa de mai jos. */
  aiScore?: number;
  /**
   * În cadru e o persoană pe care omul a numit-o și a protejat-o.
   * Avantaj mic: la două cadre apropiate, câștigă cel cu persoana. Un cadru
   * mult mai clar tot trece în față.
   */
  protectedPerson?: boolean;
}

/** Cat ramane din claritatea globala cand subiectul insusi e confirmat neclar — vezi fixedScore. */
/** 0,55 (W2-6, valul 6 Muse): la 0,6 cadrul cu subiectul neclar câștiga egalitatea măsurată în F8. */
/** Pragul de „nemișcat măsurat” al lui cameraShake (sub 0,20 e mișcat, 0,20–0,26 zonă gri). */
const STILL_MOTION_RATIO = 0.26;
const MOVED_MOTION_RATIO = 0.2;
const SUBJECT_BLUR_DISCOUNT = 0.55;

/**
 * Cat costa ochii inchisi ai fetei principale, pe langa partea lor din `faceQuality`.
 *
 * Fara asta, ochii valorau 0.075 din scor (jumatate din 0.15), adica mai putin
 * decat o diferenta de ~20% de claritate intre doua cadre din aceeasi rafala —
 * iar intr-o rafala claritatea variaza exact atat, din zgomot. Cadrul cu ochii
 * inchisi, putin mai clar, castiga seria, iar cel bun era respins. Un om nu
 * alege asa: ochii inchisi strica portretul, oricat de clar ar fi.
 */
const BLINK_PENALTY = 0.24;
/**
 * Sub claritatea asta, cadrul e ratat: ochii deschiși nu-l mai salvează (decizia la diferența 3
 * din valul 7 — penalizarea proporțională de 0,24 ar fi făcut să câștige o poză complet neclară
 * cu ochii deschiși în fața uneia clare cu un clipit; regula H1 a lui W2 cere claritate ≥45).
 */
const UNUSABLE_CLARITY = 30;
const UNUSABLE_PENALTY = 0.15;
/** Bonusul de prezență (W2-4): o persoană în plus față de cel mai sărac cadru al seriei. */
const PRESENCE_BONUS = 0.06;
const PRESENCE_CAP = 0.12;

/**
 * Scor compozit 0..1 pentru un candidat — nu doar un tiebreak lexicografic
 * (ar ignora complet criteriile secundare la orice diferenta, oricat de mica,
 * pe primul), ci o medie ponderata dupa importanta fotografica: claritatea
 * conteaza cel mai mult (o poza neclara nu se salveaza prin nimic altceva),
 * urmata de expunere, compozitie, apoi calitatea expresiilor/contactul vizual.
 */
/**
 * Ochii, o singură definiție (W2-1): fețele PRINCIPALE, nu tot grupul — un trecător din fundal
 * care clipește nu mai costă cadrul bun. Fără raport: o singură față = deschis/închis.
 */
function eyesRatio(c: GroupCandidate): number {
  if (c.faceCount === 0) return 1;
  if (c.faceCount > 1) return c.mainEyesOpenRatio ?? c.groupEyesOpenRatio ?? (c.allEyesOpen ? 1 : 0);
  return c.allEyesOpen ? 1 : 0;
}

function fixedScore(c: GroupCandidate, rivalMoved = false): number {
  const eyes = eyesRatio(c);
  // Contra-lumină (val 9, C1): cu scena luminoasă (brightLevel ≥ 60), fața întunecată e alegere, nu
  // defect — deficitul sub 50 contează pe jumătate. Excesul peste 50 rămâne întreg.
  const deficit = Math.max(0, 50 - c.exposure);
  const backlit = (c.brightLevel ?? 0) >= 60 ? deficit / 2 : 0;
  const exposureBalance = 1 - (Math.abs(c.exposure - 50) - backlit) / 50;
  // Expresia: zambet + ochi deschisi, minus momentele prinse la mijlocul
  // vorbirii. Scaderea, nu media: o expresie stanjenitoare e un DEFECT al
  // cadrului, nu inca o calitate care se mediaza cu celelalte — un cadru cu
  // toata lumea zambind si unul singur cu gura deschisa la mijlocul unui cuvant
  // trebuie sa iasa clar in urma celui curat.
  const faceQuality = c.faceCount > 0
    ? Math.max(0,
        // Zâmbetul cântărit dublu (Muse val 19, D): acordul pe serii 89/90 → 90/90, fără regresii pe
        // 113 cazuri. Copilul care râde nu mai pierde în fața unui cadru doar ceva mai clar.
        1.0 * (c.faceCount > 1 ? c.groupSmileRatio ?? c.bestSmile : c.bestSmile)
        + 0.5 * eyes
        // ×1,5 (W2-9): gura la mijlocul unui cuvânt despărțea prea slab două cadre gemene.
        - 1.5 * (c.groupAwkwardRatio ?? 0))
    : 0.5;
  const eyeContact = c.avgEyeContact ?? 0.5;
  // Claritatea GLOBALA nu distinge cadrul cu subiectul clar si fundalul difuz de
  // cel in care s-a intamplat exact invers — diferenta cea mai frecventa intre
  // doua cadre dintr-o rafala in care autofocusul "vaneaza". Acelasi rationament
  // ca subjectConfirmedOutOfFocus din importPipeline.ts: cand subiectul e
  // CONFIRMAT neclar, claritatea globala nu mai e o masura de incredere a
  // cadrului (poate fi mare doar din prim-planul ascutit), deci o scontam.
  //
  // Modificator, nu termen separat cu pondere proprie: claritatea trebuie sa
  // ramana criteriul dominant cu greutatea ei intreaga — un cadru complet neclar
  // nu are voie sa castige o serie oricat de bine ar sta la restul.
  // Necunoscut (absent, web/inregistrari vechi) nu sconteaza nimic.
  // Claritatea judecata ca la decizie (noaptea nu e neclara, aparatul tremurat e miscat) —
  // vezi core/qualityJudge.ts. Fara campurile noi si la expunere normala, cu un om in cadru:
  // exact claritatea masurata.
  const judged = judgedSharpness({
    faceCount: c.faceCount, sharpness: c.sharpness, exposure: c.exposure, subjectInFocus: c.subjectInFocus,
    peakSharpness: c.peakSharpness, motionRatio: c.motionRatio, brightLevel: c.brightLevel,
    faceEdge: c.faceEdge, faceEdgeFine: c.faceEdgeFine, faceStreak: c.faceStreak, frameEdge: c.frameEdge, sweepEdge: c.sweepEdge, sweepStreak: c.sweepStreak, lensCover: c.lensCover
  });
  // Subexpus (W2-2): judecata de claritate corectează după întuneric (bine pentru verdict), dar
  // între două cadre din aceeași rafală umfla cadrul întunecat — comparația o plafonează la ×1,25 din brut.
  // Plafonul se ridică doar pentru cadrul MĂSURAT nemișcat (motionRatio ≥ 0,26) într-o noapte cu
  // lumini (brightLevel ≥ 60): acolo întunericul e al scenei, iar corecția e cea validată pe poze reale.
  // Prezența singură a lui motionRatio nu certifică nimic (Muse val 10 C, forma f: FN-D1/D2 = F7).
  // La fel când în serie există un cadru MĂSURAT mișcat (< 0,20): atunci întunecatul nemișcat e
  // chiar alternativa clară, iar plafonul l-ar coborî sub cadrul mișcat.
  const measuredStill = (c.motionRatio ?? 0) >= STILL_MOTION_RATIO;
  const liftCap = measuredStill && ((c.brightLevel ?? 0) >= 60 || rivalMoved);
  const compared = c.exposure < 40 && !liftCap ? Math.min(judged, c.sharpness * 1.25) : judged;
  const clarity = (compared / 100) * (c.subjectInFocus === false ? SUBJECT_BLUR_DISCOUNT : 1);
  // Proporțional (W2-3): câți clipesc contează, nu doar dacă clipește cineva.
  const blink = c.faceCount > 0 ? BLINK_PENALTY * (1 - eyes) : 0;
  const unusable = compared < UNUSABLE_CLARITY ? UNUSABLE_PENALTY : 0;
  // Highlights arse: dintre defectele care despart doua cadre dintr-o rafala,
  // singurul complet ireparabil la editare — detaliul chiar lipseste din fisier.
  const highlights = 1 - Math.min(1, Math.max(0, c.highlightClipping ?? 0));
  return (
    0.35 * clarity +
    0.18 * exposureBalance +
    0.07 * highlights +
    0.18 * (c.compositionScore ?? 0.5) +
    0.15 * faceQuality +
    0.07 * eyeContact -
    blink -
    unusable
  );
}

/**
 * Scorul final al unui candidat: ierarhia fixa de mai sus, amestecata cu ce a
 * invatat motorul din deciziile TALE.
 *
 * De ce amestec si nu una sau alta: ierarhia fixa e robusta cand motorul nu
 * stie inca nimic (cadre aproape identice primesc scoruri AI aproape egale, si
 * alegerea ar fi la noroc) — de asta a fost scrisa. Dar dupa zeci de corectii,
 * a IGNORA complet ce a invatat inseamna ca, exact la decizia cu cel mai mare
 * impact din culling (ce cadru supravietuieste dintr-o rafala), preferintele
 * tale n-au niciun cuvant de spus. `learnedWeight` creste de la 0 la 1 pe
 * masura ce motorul chiar are ce spune — vezi ContextEngine.learnedWeight().
 */
function groupScore(c: GroupCandidate, learnedWeight: number, rivalMoved = false): number {
  const fixed = fixedScore(c, rivalMoved);
  const blended = c.aiScore === undefined || learnedWeight <= 0
    ? fixed
    : (() => {
        const w = Math.max(0, Math.min(1, learnedWeight));
        return (1 - w) * fixed + w * (Math.max(0, Math.min(100, c.aiScore)) / 100);
      })();
  // Bug real gasit de auditul QA: cu un singur camp ne-finit pe un candidat
  // (sharpness/exposure NaN dintr-o inregistrare corupta sau dintr-un plugin
  // nativ care a intors un numar invalid), scorul lui devenea NaN — iar ORICE
  // comparatie cu NaN e falsa, deci bucla `score > bestScore` din
  // pickBestInGroup nu-l mai putea inlocui NICIODATA odata ce ajungea `best`.
  // Concret: daca poza corupta era PRIMA din serie, castiga automat rafala
  // (devine cadrul propus, restul sunt demovate la 'review') indiferent cat de
  // bune erau celelalte — iar rezultatul depindea de ordinea din vector, nu de
  // calitate. Un candidat nemasurabil trebuie sa fie ULTIMUL, nu primul.
  if (!Number.isFinite(blended)) return 0;
  return blended + (c.protectedPerson ? 0.06 : 0);
}

/** Returneaza id-ul celui mai bun candidat dintr-un grup (dupa groupScore). Arunca daca grupul e gol. */
export function pickBestInGroup(candidates: GroupCandidate[], learnedWeight = 0): string {
  if (!candidates.length) throw new Error('pickBestInGroup: grup gol');
  // Prezența (W2-4): o persoană în plus față de cadrul cel mai sărac valorează ceva.
  const minFaces = Math.min(...candidates.map(c => c.faceCount));
  const movedIn = (c: GroupCandidate) => c.motionRatio !== undefined && c.motionRatio < MOVED_MOTION_RATIO;
  const score = (c: GroupCandidate) => groupScore(c, learnedWeight, candidates.some(o => o !== c && movedIn(o))) + Math.min(PRESENCE_CAP, PRESENCE_BONUS * Math.max(0, c.faceCount - minFaces));
  let best = candidates[0];
  let bestScore = score(best);
  for (let i = 1; i < candidates.length; i++) {
    const s = score(candidates[i]);
    // Egalitate practică (sub 0,005, W2-6): câștigă subiectul clar, apoi ochii — nu ordinea din vector.
    if (Math.abs(s - bestScore) < 0.005) {
      const c = candidates[i];
      const better = Number(c.subjectInFocus !== false) - Number(best.subjectInFocus !== false) || eyesRatio(c) - eyesRatio(best);
      if (better > 0) { bestScore = Math.max(s, bestScore); best = c; }
      continue;
    }
    if (s > bestScore) { bestScore = s; best = candidates[i]; }
  }
  return best.id;
}
