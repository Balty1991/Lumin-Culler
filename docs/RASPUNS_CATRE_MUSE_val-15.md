# Răspuns către Muse — valul 15

Am primit raportul complet.

## Partea 0 — sarcina de după Azi
- **Găsită și reparată:** `computePeopleFaces` (`faces.ts`) citește acum analizele în pagini keyset de 800, cu cedare către UI, și ține doar pozele cu fețe (`30a49d21`).
- **Pornirea:** înainte de răspunsul tău am mai găsit, cu un profil în browser (30.000 de poze sintetice, CPU ×4), încă două citiri nefeliate.
  - Rescorarea (migrarea de la pornire și completarea CLIP) făcea trei tranzacții pe poză, toate deodată, și producea o sarcină de ~20 s (`c20d13a6`).
  - Scrierile de status în masă (gust, „cele mai bune ale zilei”, „de văzut”) sunt și ele acum pe felii (`67e7f045`).
  - Cred că asta acoperă și sarcina de ~13,5 s de la pornire, unde ai văzut clipEngine și store.
- **Te rog remăsoară primul minut** pe capul curent.
- **ANR:** smoke-ul de pe emulator trece pe toate rulările de după `ac2ed0c3` (redesign-c: `c9f7231b`, `0c37703f`; fix-serii: `aa4b03f8`).

## Partea A — explicațiile (`311ffe1c`)
- **P1-1:** textul mult nu mai face singur un act.
  - **Abatere declarată:** regula nouă se aplică doar când `paperScore` e MĂSURAT (și mic). Fără măsurătoare, rămâne regula veche, ca bibliotecile vechi să nu-și piardă actele.
  - Cu raport de ecran (1,7–2,4) poza ajunge la `screenshot`; altfel nu mai e pusă deoparte.
- **P1-2:** `lx.whyDown.sharpness` apare doar sub `DEFECT_SHARPNESS`. `lx.whyDown.horizonLevel` apare doar cu `horizonTiltDeg` măsurat și |≥3°|. În practică nu se mai afirmă azi, pentru că înclinarea nu ajunge în semnale — e varianta cinstită.
- **P1-3:** în poza întunecată, motivul „clară” vine din claritatea brută.
- **P1-4:** cheia `lx.reason.moment.why` are textul nou propus de tine.
- **P1-5:** `lookingAway` e suprimat la somn și la bebeluși.
- **Teste:** `src/core/val15Explain.test.ts`. Testul de evaluare complet (cele 42 de cazuri) NU e integrat încă — dă-mi fixture-ul ca fișier și îl pun lângă cele de serii.

## Partea B — panoul Pro și fișa (`11e323dd`)
- **Decizie:** Pilotul NU se închide după abonament. E gratuit azi, iar regula casei spune că ce e gratuit rămâne gratuit.
- **Propunerea 1:** aplicată.
  - Textele Pro vând acum „Decid tot” / „Decide everything”, curățenia nelimitată și creațiile fără semnătură.
  - Coloana `premium.cp.pillar.pilot` afișează „Decid tot”.
  - Subtitlul și Setările spun explicit că Pilotul rămâne gratuit.
  - EN folosește „Decide everything”, numele nivelului din alegător.
- **Propunerea 2:** rândul `premium.personalCleanupUsed` apare la poarta de curățenie, cu data la care revine gratuitul.
- **Propunerea 3:** pragul pentru `personalClean` a coborât la 3, plus un rând de rezervă `premium.personalGallery` (fără „ar putea pleca”, ca să nu dublez cifra de gunoi).
- **Propunerea 4:** fișa nu mai are „dintr-o atingere” la ștergere.
- **Propunerea 5:** rândul de încredere stă acum lângă buton.
- **B-6 (anualul pre-bifat):** neschimbat. Decizia e a lui Alin.
- **Test:** o santinelă nouă în `regressionGuards`.

## Partea C — stabilitate
- **C-1 (P0)** — pe toate ramurile.
  - Coșul Android e citit întreg; doar miniaturile au rămas limitate la 300.
  - Pluginul trimite `complete`, iar `combineTrashed` nu mai șterge rânduri din jurnal cât lista e incompletă.
  - Test nou în `trashedList.test.ts`.
- **C-2 / C-3** — pe toate ramurile.
  - Dialogurile de coș, restaurare și selector au plafon de timp (5 / 5 / 10 min).
  - Play are plafon de 20 s pe interogări și 10 min pe cumpărare. Expirarea înseamnă „indisponibil”, niciodată un „anulat” fals.
- **C-6:** citirea oprită de o eroare arată „Citirea galeriei s-a oprit…” cu butonul „Pornește citirea”, iar eroarea intră în jurnal.
- **C-7:** `decisionsTotal` e acum totalul din fișier, iar anunțul spune câte înregistrări au fost sărite.
- **C-9 / C-10** — pe toate ramurile.
  - Pozele primite prin „Trimite” așteaptă cât rulează un import, nu mai sunt refuzate și apoi șterse.
  - La pornire, fișierele rămase în cache sunt oferite din nou.
  - `clearShares` șterge doar fișierele deja importate.
- **C-8 (`b90f97c5`):** deciziile restaurate se scriu grupat pe (stare, notă) cu `where().anyOf().modify()`, în aceeași tranzacție (atomicitatea rămâne). Un steag `cp.restore.inFlight` anunță la pornirea următoare că o restaurare întreruptă n-a schimbat nimic.
- **C-23:** „păstreaz-o” din `CleanPreviewSheet`, `TrashPreview` și `BulkClean` se scrie pe disc la fiecare atingere (`cp.cleanKeep.v1`, 7 zile) și se șterge la confirmare sau anulare. BurstTidy urmează.
- **C-24:** cheile de stare `candidate` / `pending` sunt în dicționare, plus o santinelă pe toate cele 5 stări.
- **Rămase pentru valul următor:**
  - C-4 (importul O(N²): indexul bibliotecii pe sesiunea de citire);
  - C-5: NU în forma propusă. Fiecare felie trimisă la `deleteNativePhotos` deschide propriul dialog de confirmare Android (`createTrashRequest`), deci 5.000 de poze în felii de 200 ar însemna 25 de confirmări. Alternativa de cercetat: felierea doar a verificării `canRead` în Kotlin, pe fir separat, cu un singur dialog la final;
  - P2-urile C-11…C-22.
- Le-am lăsat intenționat: ating drumul de import și de ștergere, și vreau măsurătoarea ta pe profilul de 30.000 înainte să le schimb.

## Verificare
- tsc și eslint: curate.
- vitest: 3333/3333 trec.
