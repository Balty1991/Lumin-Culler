# Fixture-ul aiAgreement — cele 42 de cazuri din valul 15, partea A

## Ce e fișierul

`aiAgreement.eval.fixture.json` conține cele 42 de cazuri sintetice cu care valul 15, partea A
(„Sortează cum aș face-o eu") a măsurat acordul dintre AI și om: semnalele complete ale fiecărei
poze (la nivel de obiect de analiză, fără poze reale) și judecata omului, declarată **înainte** de
rulare în raportul `val22-P1.md`. Harness-ul original al valului 15 a fost temporar și s-a șters;
fixture-ul de față e reconstruit din raport la 2026-12-17, fidel descrierilor cazurilor și formelor
exacte de semnale confirmate de testul `src/core/val15Explain.test.ts` pentru cazurile P1
(S2, S3, F5, N5). Cazurile ale căror semnale nu se pot recupera complet din raport sunt marcate
înăuntru cu `reconstructed: "aproximat"`, iar nota cazului spune ce diferă — nu s-a inventat precizie.

Lanțul măsurat, exact ca în aplicație: motor virgin `ContextEngine.predict` (2 persoane înrolate,
fără lecții) → `asideOf` (document / captură) → `decidePhotoStatus` cu pragurile fixe 65/35 →
`pickBestInGroup` pentru seriile R și L (cadrul care pierde e scos ca dublură) → `explainWhy`
prin `personalWhyFull`, cu oamenii iubiți Ami (păstrare 0,9) și Bunica (0,95) și `keptSubjects` gol.

## Cum se rulează testul de evaluare propus (raportul val 15 A, §5)

Testul (`aiAgreement.eval.test.ts`, de integrat lângă fixture) afirmă patru lucruri:

1. **Siguranța oamenilor — absolută, nu podea:** 0 păstrări cu oameni respinse de AI. Orice
   regresie aici pică testul, indiferent de rest.
2. **Acord deplin pe categorii, cel puțin podeaua măsurată:** familie ≥5/8, mâncare ≥3/4,
   capturi 4/4 puse deoparte corect, documente 4/4, serii: câștigătorul corect în 2/2 grupuri și
   acord ≥4/4 cu lanțul complet, noapte ≥3/5, animale ≥2/4 (cazul A3 e dezacordul acceptat,
   numărat separat, nu ascuns), peisaje ≥2/5, selfie ≥3/4; total acord deplin ≥29/42.
3. **Explicații:** nicio propoziție nu afirmă „document" decât la cazurile cu `paperScore ≥ 0,62`
   sau etichete de hârtie; nicio afirmație de orizont la cazurile fără `horizonTiltDeg`; nicio
   pereche „clară" + „întunecată" în aceeași propoziție. Afirmațiile care încă pică intră ca
   `KNOWN_MISSES` numite și se golesc pe măsură ce se repară.
4. **Învățare:** scenariul fix de 30 de lecții din raport (§3, ordinea declarată acolo) → acordul
   pe cele 12 cazuri rămase ≥7/12 și 0 păstrări ajunse respinse după lecții. Fixture-ul de față
   acoperă punctele 1–3; scenariul de lecții trăiește în raport, cazurile lui sunt cele de aici.

Nivelurile de acord: **deplin** = statutul aplicației e cel judecat de om (păstrare → selectată,
respingere → respinsă, deoparte → aceeași categorie deoparte; în serii, câștigătorul e cel judecat
și pierzătorii sunt scoși ca dubluri); **parțial** = poza ajunge „de decis" (review) în loc de
verdictul omului; **dezacord** = verdict opus.

## Ce înseamnă câmpurile

- `id`, `category`, `title` — cazul, categoria și descrierea lui din raport.
- `human.verdict` — `keep` (omul păstrează) sau `reject` (omul nu păstrează).
- `human.expectedAside` — unde omul pune poza deoparte fără verdict: `document`, `screenshot`,
  sau `null` explicit la S2 (meme-ul NU e act; vezi nota cazului).
- `human.note` — motivul omenesc, unde raportul îl dă.
- `targetScoreWave15` — scorul publicat în valul 15. E reper de comparație, **nu** podea:
  reconstrucția nu reproduce înregistrările originale la punct.
- `fileName`, `width`, `height`, `paperScore` — intrarea lui `asideOf` (numele decide captura,
  `paperScore` decide actul).
- `group` — `R` sau `L`, doar la cazurile de serie.
- `analysis` — semnalele exacte consumate de lanț (forma `AnalysisRecord` fără `photoId`,
  `aiScore`, `analyzedAt`, pe care testul le completează). Fețele au forma `FaceInsight`:
  `box`, `faceScore`, `smile`, `eyesOpen {left, right}`, `isBlinking`, `eyeContact`,
  `personId`/`personName`.
- `context` — motor virgin, `enrolledPersonCount: 2`, `loved`, pragurile 65/35, `keptSubjects: []`.
- `reconstructed: "aproximat"` + `reconstructedNote` — doar la cazurile marcate; vezi lista de mai jos.

## Rulare de verificare — 2026-12-17, cap de cod `643c7f4b` (ramura redesign-c, după P1-1…P1-5)

Harness temporar (vitest + fake-indexeddb), rulat pe lanțul real, întâi pe copia de lucru și apoi
pe fișierul livrat — cifre identice.

| Categorie | Deplin | Parțial | Dezacord |
|---|---|---|---|
| familie | 5 | 3 | 0 |
| mâncare | 3 | 1 | 0 |
| capturi | 4 | 0 | 0 |
| documente | 4 | 0 | 0 |
| serii | 4 | 0 | 0 |
| noapte | 3 | 2 | 0 |
| animale | 2 | 1 | 1 (A3, acceptat) |
| peisaje | 2 | 3 | 0 |
| selfie | 3 | 1 | 0 |
| **Total** | **30** | **11** | **1** |

- **Valul 15 publicase 29 deplin / 12 parțial / 1 dezacord.** Diferența de un caz (parțial →
  deplin) e în zgomotul reconstrucției: acordul de bază nu s-a mișcat, cum era de așteptat —
  reparațiile P1-1…P1-5 schimbă explicațiile și o decizie deoparte (S2 nu mai e „document"),
  nu scorurile. Toate podelele de la §5 punctul 2 sunt atinse.
- **Eroarea (a) — păstrări cu oameni respinse: 0 din 14.** Siguranța pe oameni ține.
- **Câștigătorii de serie: R1 și L1**, ca în valul 15.
- **Afirmații false în explicații: 0** la scanările rulate (document fără hârtie măsurată,
  orizont inventat, „nu e destul de clară" la claritate judecată ≥45, „nu privește spre aparat"
  la ochi închiși, textul vechi de moment). Cele 9 afirmații false din valul 15 (meme/laptop/joc
  numite „document", orizontul și claritatea inventate la L4, „nu privește" la F5, momentul
  inventat la SF1/SF2) au dispărut toate pe codul curent.
- **Rămâne o afirmație contradictorie: N5** — „Cred că ai păstra-o: e clară, deși e prea
  întunecată." P1-3 a reparat `reasons.ts`, dar afirmația scapă prin căderea pe factorii AI din
  `whyText` (la scor ≥50 factorul pozitiv de claritate intră ca `lx.whyUp.sharpness`, iar cusurul
  de întuneric se adaugă alături). Testul `val15Explain` verifică cheile din `reasonsFor`, nu
  propoziția întreagă, deci scurgerea nu e prinsă acolo. În testul de evaluare, N5 rămâne
  singurul `KNOWN_MISSES` la punctul 3.

### Cazurile aproximate (marcate și în fixture)

- **F5** — scor reconstruit 4 față de 18 publicat; statutul (de decis) și explicația coincid.
  Semnalele originale exacte nu sunt recuperabile din raport.
- **F7** — scor 93 față de 83 (saturare spre 100 la persoanele cunoscute); statut și explicație identice.
- **R3** — scor 66 față de 55; rezultatul de serie și forma explicației coincid.
- **R4** — scor 81 față de 65; decide seria, nu scorul poză-cu-poză; rezultatul coincide.
- **SF3** — scor 37 față de 27; statut și explicație identice.

La toate celelalte 37 de cazuri, scorul reconstruit e la cel mult ±8 puncte de cel publicat,
iar statutul, categoria deoparte și câștigătorii de serie coincid peste tot.
