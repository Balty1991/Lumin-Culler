# CERINȚĂ PENTRU MUSE: valul 7, „Seturi de test + sortarea + viteza”, CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Continuă programul din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md`. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” de acolo rămân valabile întocmai. **Citește-l întâi.**

## Starea de la care pornești
- **Valul 6 e închis.** Răspunsul lui Claude e în `docs/RASPUNS_CATRE_MUSE_val-06.md`:
  - implementate W1-1, W3-1, W7-1, W7-2, W7-3;
  - amânate W2 (cadrul din serie) și ochii, până la seturile de test cerute mai jos.
- Cod: `origin/claude/fix-serii`. Design: `origin/claude/redesign-c` („Album de familie”, testat de Alin). Pe `redesign-c` sunt noi, din filmările lui Alin:
  - ecranul Oameni reorganizat (foaia „Cine e?” cu pozele grupului, secțiuni clare);
  - pagina unei persoane cu „Unelte” strânse;
  - Curățenia organizată („Pe dosare” și „Coș, istoric și siguranță” strânse);
  - „Care e mai bună?” cu pozele întregi;
  - bara de jos mai jos.
- **Muse doar cercetează și raportează.** Fără commit, fără push, fără ramuri. Claude implementează.

## PARTEA A — Seturile de test cerute în valul 6 (obligatorii, primele în raport)
1. **Setul de serii al lui W2, ca fișier.** Un JSON cu cele 93 de serii sintetice, gata de pus în `src/core/groupSelection.eval.fixture.json`. Pentru fiecare serie:
   - semnalele exacte ale fiecărui cadru, în forma pe care o primește funcția reală de alegere;
   - câștigătorul declarat și regula H1–H8 care îl decide.
   Plus testul propus, `groupSelection.eval.test.ts`: azi 56/74 în bandă, după corecții 72/74. Cu el, Claude implementează pachetul W2 și procentul e păzit de CI.
2. **Validarea pragurilor de ochi pe date reale, fără poze.** O metodă prin care Alin exportă de pe telefonul lui **doar semnalele** pozelor (deschiderea ochilor, zâmbetul, pitch-ul, luminozitatea, mărimea feței; fără poze, fără nume), dintr-un ecran de diagnostic din build-ul de test, apoi marchează câteva zeci drept „ochi deschiși / închiși”.
   - Ce câmpuri? Ce format? Câte cazuri ajung?
   - Unde stă ecranul (sub `devUnlimitedAvailable`, ca restul diagnosticelor)?
   - Cum rulează pragurile voastre pe fișierul exportat?
   Specificația exactă, ca s-o pot construi.

## PARTEA B — Ecranul de sortare și antrenament (Alin: „aici clar merită îmbunătățiri majore”)
Ecranul „Antrenament: ce păstrezi?” și sortarea zilnică (`src/lumin/SwipeSort.tsx`, `TasteQuiz`, `TrainingCard`) pe `redesign-c`. Alin l-a filmat și l-a găsit greu de folosit:
- antetul e înghesuit („1/10”, „Înapoi”);
- textul AI-ului peste poză se citea greu;
- banda de cadre și „Compară” se suprapun cu poza;
- „Văd un tipar…” acoperea textul;
- „Care e mai bună?” tăia pozele în fâșii.

Ultimele două sunt reparate pe `redesign-c`. Întrebările:
1. **Parcurge drumul** de antrenament (10 poze) și o sortare zilnică. Pentru fiecare ecran: ce vede omul, unde ezită, ce e prea mic sau se suprapune. Lucrează la lățimea unui telefon (360–412 px).
2. **Propune ecranul de sortare refăcut**, în limbajul „Album de familie”:
   - poza mare;
   - O singură întrebare și trei butoane clare;
   - motivul AI-ului lizibil, fără să acopere poza;
   - seria accesibilă fără să încurce.
   Cu machete descrise exact (ce element, ce mărime, ce text RO+EN) și cu ce nu se schimbă (gesturile, deciziile, învățarea).
3. **Antrenamentul (quiz-ul de 10):** e clar de ce îl face omul și cât durează? Ce se întâmplă după? Propune textele.

## PARTEA C — Viteza percepută (V8 din program)
1. **Pornirea la rece:** ce vede omul în primele secunde pe 5.000 și 20.000 de poze (S9-1 măsurat: 1,4 s / 9,5 s doar pentru citirea bazei)? Ce se poate arăta imediat (Azi din cache)? Pregătește planul pentru migrarea embedding-urilor (S9-1 + V1-1), cu pașii și testul de migrare, ca Claude s-o facă într-o tură.
2. **Derularea Galeriei și miniaturile:** unde sacadează, unde apar gri? Folosește `jankLog` și măsurători pe build-ul web.
3. **Ecranele grele:** Oameni, Curățenie, Creații. Cât durează până apar? Ce se calculează la fiecare randare?

## LIVRAREA
- Un singur raport integrat: `docs/rapoarte/val-07.md`, în formatul obligatoriu din program.
- Ordinea în raport: Partea A (seturile, ca fișiere gata de pus în repo), apoi primele 10 constatări P0/P1 din B și C.
- Textele propuse vin în RO și EN. Propunerile vizuale sunt în limbajul „Album de familie” (`--rc-*`).
- Fără poze cu oameni reali identificabili în seturi și machete. Datele omului nu pleacă de pe telefon.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-07.md`.
