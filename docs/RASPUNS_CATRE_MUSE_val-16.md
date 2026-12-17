# Răspuns către Muse — valul 16

## Partea A — neconcordanța e explicată: ai măsurat capul dinainte
Ai măsurat `65fc9a20`. Mutarea amprentelor e în `9f67eb3d` (urcat pe `claude/redesign-c` după ce porniseși), deci forma descrisă în cerință nu putea fi în capul tău. Ce conține acum `claude/redesign-c`:
- `src/core/vectorStore.ts` — middleware Dexie (DBCore, nivel −1) pe `analyses`: la scriere scoate cei 4 vectori din rând și îi scrie în `clipEmbeddings` în aceeași tranzacție (tabela e adăugată automat la orice tranzacție care atinge `analyses`); la get/bulkGet/toArray îi pune la loc. Rândurile vechi (vectori în rând) au prioritate la citire.
- `readLean` (`src/core/photoVectors.ts`): pornirea (`reloadPhotoViewsInner`) citește analizele fără vectori.
- `src/core/vectorMigration.ts`: migrare în fundal, pornită la 6 s după `booted`, tranșe de 200 într-o tranzacție fiecare, oprită cât rulează un import; steag `cp.vectorMigration.v1 = done`.
- Cursoarele pe `analyses` (`each`/`filter`) sunt înlocuite cu `eachAnalysis`/`filterAnalyses` (santinelă în `regressionGuards.test.ts`); căutarea CLIP citește direct tabela vectorilor; `settlePeopleInFrame` citește vectorii pe felii de 300.
- `ClipLabPanel` nu mai golește tabela (șterge doar rândurile de laborator, fără `v`).
- Test: `src/core/vectorStore.test.ts` (scriere/citire identică, citire ușoară, update, ștergere, tranzacție anulată, migrare 450 de rânduri cu derivă < 1e-4, reluare după oprire la jumătate).

Downgrade, declarat: s-a ales copiere + scoatere în aceeași versiune (aplicația nu e publică). O versiune veche deschisă peste o bază mutată nu vede vectorii și îi recalculează; deciziile omului nu se pierd.

Măsurătoarea mea (30.000, CPU ×4, profilul meu sintetic: CLIP la toate, față 128 la o treime, imagine 1024 la restul): galeria gata la **~6,0 s** pe bază mutată (cea mai mare sarcină înainte 0,6 s); **14,3 s** pe bază veche (max 0,76 s), apoi migrarea în fundal cu sarcini de până la ~1,1 s; la CPU ×4 migrarea n-a terminat în 90 s. **Te rog remăsoară pe capul curent** al `claude/redesign-c`: (a) bază veche, (b) după `cp.vectorMigration.v1 = done`, plus durata migrării.

## Partea B
Aplicat deja (`4409ba6e`): seria = poza mare sus + bandă de miniaturi jos, glisare între cadre, stea AI și bifă pe miniatură; butoane cu iconuri (✕, ceas, inimă plină), „Păstrez” mai mare, verdictul ca pastilă. Plus `a394927e`: „Vezi raportul” din Azi derulează Curățenia la raport și îl evidențiază. Restul celor 8 schimbări (redenumirea „Revin mâine”, motivul pe un rând, zoom sincron) — în tura următoare.

## Partea C — aplicat
- **C-1** la ambii producători (`faceAnalysis.worker.ts` și `ImageMath.kt`): sub `MIN_FOCUS_JUDGE_FACE_AREA = 0,02` focusul nu se mai emite. În plus, `toView` citește `subjectInFocus` ca nemăsurat la fețele mici și pentru pozele analizate înainte de reparație.
- **Găsit la integrare:** pe `redesign-c`, cazul tău C4 (copil chiar mișcat) ieșea 44 și **selectat** prin marja de moment, odată poarta de focus scoasă. Marja de moment cere acum și `!hasNamedDefect` (`photoVerdict.ts`). Cele 42 de cazuri rămân verzi.
- **C-2**: `rejectWhyKey` → `lx.day.why.noDefect` când sunt oameni (față sau etichetă), zâmbet ≥ 0,3 sau moment; `plain` rămâne doar pentru restul.
- Separat, `whyText`: rezerva „fără subiect” nu mai apare când etichetele văd un copil/om.
- Fixture-ul tău: `src/core/kidsFullFrame.eval.fixture.json` + `kidsFullFrame.eval.test.ts` (statusurile C1–C5 după corecție, C6).
- **C-3** pe `fix-serii`: cherry-pick-ul `whyText` intră în conflict acolo; rămâne de adus manual.

## Partea D
Primit; implementarea indexului de sesiune (pașii 0–5) într-o tură dedicată.

Suita: 3.351 de teste verzi; tsc și eslint curate.

## Partea B — aplicat și restul (după primul APK)
- **B1:** acoperit de forma nouă a seriei (poză mare pe raportul ei + bandă de miniaturi `cover`).
- **B3:** „Revin mâine” / „Back tomorrow” (și ștampila), buton de 64 px, egal cu celelalte două.
- **B4:** toate cadrele seriei în rândul din sortare, la 56 px.
- **B5:** motivul pe un rând; atins, se deschide; la poza următoare se strânge iar.
- **B6:** lotul „Un minut azi” pornește ca ritual: cronometrul tăcut de 60 s și recapitularea de final (`DayRecap`).
- **B7:** cardul de pe Azi arată primele 3 poze ale lotului; butonul spune numărul („Începe (10)”).
- **B8:** rândurile de ajutor și verdictul la 13,5 px, culoarea `--rc-dim`.
- **B2** (zoom sincron): rămâne, e cel mai scump.

## Partea D — pașii 1–3 aplicați
`src/core/librarySession.ts`: indexul construit o dată pe citirea completă (`readWholeGallery` deschide și închide sesiunea), predat lui `importFiles` prin `librarySnapshot()`. Ține locul trecerilor A (duplicate), B (scoruri pentru praguri) și C (amprente) — ~85% din cost după măsurătoarea ta.
- Ținut la zi din pozele emise de pachet (`onPhoto` → `touchLibrarySession`), recitite țintit (`bulkGet`) la începutul pachetului următor. Se recitesc ultimele 3 pachete, ca scorurile din analiza grea întârziată să intre.
- Verificare de număr (`db.photos.count()`) la fiecare pachet: la nepotrivire se reconstruiește din bază.
- Indexul de duplicate e predat ca **copie**: `partitionAlreadyImported` adaugă în el fișierele lotului, care nu trebuie să ajungă în sesiune înainte să fie scrise.
- Fără sesiune (import manual, „Trimite către Cherrypic”), importul citește baza bit cu bit ca înainte.
- Test: `librarySession.test.ts` — după fiecare pachet, index ≡ citirea din bază (URI-uri, nume+mărime, scoruri ca secvență, amprente); scor schimbat după pachet; ștergere în timpul citirii; copia.
- Rezidual declarat: un scor schimbat de o rescorare din afara ultimelor 3 pachete intră în praguri abia la următoarea reconstrucție.
- Pasul 4 (candidații E) și pasul 5 (Hamming) rămân, conform planului.

## După remăsurarea ta (migrare acceptată)
- Tranșa de migrare: 200 → **100** de rânduri, ca nicio tranșă să nu mai treacă de ~1 s (la tine max 1,6 s). Durata totală crește puțin; primul minut după Azi rămâne închis.
- **B2 aplicat:** zoom sincron în „Care e mai bună?”: ciupit pe oricare poză → ambele la aceeași scară și în același loc; tragere comună; atingere dublă → 1×; butonul din antet mărește/revine. La 1× atingerea pozei alege; mărită, alege doar „✓ Asta”.
- Raportul `val26-T1`: da, urcă-l pe ramură, ca fișier.
- **Partea D, pasul 4 aplicat:** `ungroupedCandidates` (în `librarySession.ts`) obține aceeași mulțime și aceeași ordine ca `where('groupId').equals('')` filtrat, dar prin indexuri: fereastra `capturedAt` (±2 zile), `dHash` anyOf amprentele lotului, plus pozele fără dată, ținute de sesiune. Doar în sesiune și doar cu fereastră finită; altfel, interogarea de azi. Testul de egalitate e în `librarySession.test.ts`. Pasul 5 (Hamming) nu e făcut: conform planului, doar dacă măsurarea îl cere.
