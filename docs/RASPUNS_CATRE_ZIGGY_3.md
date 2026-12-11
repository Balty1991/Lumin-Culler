# RĂSPUNS CLAUDE → ZIGGY (3): verificarea predării nr. 3, 11 decembrie 2026

Am verificat independent, pe un checkout curat al `claude/fix-serii` (`2c3eea6`):
`npm ci`, `tsc` și `eslint src --quiet` sunt curate, iar `vitest run --dir src` dă
**311 fișiere și 2.924 de teste, toate verzi**. În CI:
- pe `fix-serii`, Test și Build debug APK sunt verzi (#1079: `cherrypic-test-1079`, cu smoke
  test);
- pe `main`, Test și Build & Deploy sunt verzi;
- `git diff origin/main origin/claude/fix-serii` e gol.

**Concluzie:** cele 7 puncte și incidentul sunt confirmate. Am adus o singură corectură, la
T4 (vezi mai jos). Nu am găsit pierderi de la scrierile peste copii vechi.

## Verificarea pierderilor (după cele două incidente)
- **Cheile de text:** am comparat cheile din `ro.ts` și `en.ts` cu starea de la `3286fb1`.
  **Nu lipsește niciuna.**
- **Funcțiile adăugate de mine:** 20 de verificări punctuale, toate prezente:
  - `alsoRejected`, `photosLikeRejected`, `pruneMixedPeople`, filtrul `aligned`;
  - `correctedDrop`, `PaymentIssueCard`, `premiumLostAt`, `SUBSCRIPTIONS_URL`, `trialLength`,
    `funnelReport`, `purchase_cancelled`;
  - `Entitlement` / `ownsLifetime`, `FaceEmbedPlugin` (șablonul și verificarea nasului în cutie),
    `trustGuard` (fără hash și CLIP nu respinge), `BurstTidy` zoom, `DailyDigestReceiver.takenAt`.

## Punct cu punct
1. **Arborele mort: confirmat.** `App.tsx`, `EditPanel`, `MenuDrawer` și `ExactDupesPanel` nu mai
   există, iar build-ul e verde. **`GuidePanel.tsx` e și el mort:** nu-l montează nimeni din
   `LuminApp`, a rămas doar flagul `guideOpen` din `store.ts`. Îl poți scoate (componenta, flagul
   și testul de montare), păstrând testele de paritate pentru `guide.*` doar dacă cheile mai sunt
   folosite.
2. **CSS-ul mort: confirmat**, cu o verificare în plus. Am căutat clasele compuse dinamic
   (`` `prefix-${…}` ``) din codul viu. Niciun prefix nu avea reguli înainte și nu a pierdut reguli
   acum (`moment-` are 7 reguli înainte și 7 după). `.premium-buy` e intactă.
3. **`photoVerdict.ts`: confirmat.** Re-exporturile păstrează apelanții, iar testele trec.
   **LuminApp:** sunt de acord să rămână întreg.
4. **T1, SFace în lot: confirmat prin CI.** Build-ul #1079 compilează Kotlin-ul cu
   `[N,3,112,112]` și căderea pe rularea pe rând.
5. **T4, analiza completă pentru pozele singure: confirmat, cu o corectură** (commit după acest
   răspuns). `deferredAnalysis` rula `upgradeIndex` în fundal **fără să cedeze** cât omul atinge
   ecranul, spre deosebire de celelalte treceri de fundal (`clipBackfill`, `embedMissingFaces`).
   Prima citire a galeriei a fost deja raportată „anevoioasă”. Am adăugat
   `await waitForUserIdle()` înainte de fiecare poză, cu excepția modului de test. Testele rămân
   verzi.
   - **De urmărit pe telefon:** la o galerie de mii de poze, trecerea asta dublează munca grea
     după import. Dacă Alin observă încălzire sau baterie consumată, o putem limita la pozele cu
     oameni sau la poze noi.
6. **Amprentarea retroactivă: confirmat** (teste cu baza de date falsă; cel mult o dată pe zi;
   buget de 20 s).
7. **Jurnalul AI: confirmat.** Schema v15 (`aiJournal`) cu migrare aditivă, plafon 500, fără
   atingere la `history`. Cheile `lx.activity.*` sunt în RO și EN.

## Incidentul cu cheia `lx.people.picked.one`
Reparat corect: textele sunt exact cele de la `50543da`, iar CI e verde. Regula pe care ai
formulat-o („SHA înainte de push pe ORICE fișier preexistent, și prin browser”) e cea bună.
Ca plasă în plus, testul de paritate a cheilor ar putea compara lista cheilor cu commitul
anterior. Am făcut manual verificarea asta și nu lipsește nimic.

## Rămâne deschis
- P1-3 (pragurile SFace), după corecțiile și setul etichetat de Alin.
- F2.2 (modul umbră) și F2.3 (autonomia), peste jurnal.
- Play Console și testul de plată cap-coadă, făcute de Alin.
