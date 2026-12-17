# Raport integrat — Valul 16 (Acceptarea S9-1, tipare de triere, scorul copiilor, importul O(N²))

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Design/logică: `origin/claude/redesign-c` la `65fc9a20` · `origin/claude/fix-serii`
**Zero modificări în repo.** Structura: primele 10 constatări, apoi A (remăsurarea pornirii), B (tiparele de triere), C (scorul copiilor), D (importul).

---

## PRIMELE 10 CONSTATĂRI P0/P1

1. **[A · P1 · PARȚIAL] Forma descrisă în cerință nu există în codul de la `65fc9a20` — și dovada e în bază.** Nu există punct de trecere care să scoată vectorii, nicio migrare în fundal, nicio versiune nouă de schemă, niciun steag: după porniri repetate, cele 30.000 de analize au **toate** vectorii în rând, iar tabela separată de amprente are **0 rânduri**. Ce există în loc: citirea analizelor în pagini de 1.000 și construirea vederilor pe felii de 2.000. Dacă forma cu punct de trecere + migrare a fost intenția, ea nu se află în acest cap de ramură — **de confirmat de Claude**.
2. **[A · P1] Martorii de acceptare: 2 din 3.** Blocul unic de 10,8 s a **dispărut** (cea mai mare sarcină înainte de Azi: ~2,2 s) și primul minut după Azi rămâne **închis** (max ~1,5 s; Momente stabil ~1,9 s). Dar timpul până la Azi e **neschimbat**: 19,9–22,4 s, față de ținta 4–6 s. Citirea s-a feliat, nu s-a scurtat — materializarea tuturor vectorilor rămâne costul pornirii. Pârghia pentru timp rămâne cea din planul original: citire proiectată pe câmpurile vederii, cu vectorii încărcați leneș sau mutați efectiv.
3. **[C · P1] Copilul cu 45: cauza principală nu e pragul de suprafață, e necunoașterea.** Același cadru întreg iese 95–100 dacă copilul e **cunoscut** de aplicație și **37** dacă e străin (suma cunoscut/străin e cea mai mare din scor). Suprafața feței singură e aproape plată (94–97 pe toată plaja) — pragul bănuit nu taie nimic.
4. **[C · P1] „Subiect în focus" cade structural pe fețele mici — și e poartă tare.** Se măsoară doar pe cutia feței, contra varianței întregului fundal: un brad cu luminițe câștigă mereu. Un rezultat fals costă scor și, mai grav, **interzice selectarea la orice scor** — cazuri cu 98–100 rămân „de decis" doar din această poartă. Corecția minimă (C-1): semnalul devine „nemăsurat" când cea mai mare față e sub 2% din cadru; cazul declanșator devine 53/selectată, iar defectele reale de focus în plan apropiat rămân prinse.
5. **[C · P1] Explicația citată nu verifică niciodată zâmbetul.** Fraza exactă din filmare are un producător care întoarce același text pentru toate variantele, inclusiv planul apropiat perfect cu scor 100; celălalt producător cere un contact vizual care nu există pe calea de detecție folosită. Reparația din `0239cd80` nu e pe ramura de logică și nici acolo nu atinge producătorul frazei. Corecțiile C-2/C-3 sunt în partea C, iar modelul învățat poate amplifica tiparul (simulat: 37 → 8 după 24 de corecții dezechilibrate) — mărimea pe telefonul lui Alin nu e măsurabilă de aici.
6. **[D · P1] Importul O(N²) e pătratic măsurat, dar accentul din valul 15 era greșit: comparațiile Hamming sunt doar ~1% din cost.** Costul real e 99% în cele patru re-scanări ale bazei per pachet: la 30.000, 11,24 milioane de vizite de înregistrări și ~700 de secunde de treceri pure extrapolate. O reparație care atacă doar Hamming-ul nu mișcă nimic.
7. **[D · P1] Forma sigură de reparare a importului există și primitiva e deja în cod:** index de sesiune construit o dată și actualizat incremental (primitiva de adăugare există, exportată), importurile manuale neschimbate bit cu bit. Pașii 0–5 din partea D au fiecare oracolul lui de identitate (instantaneu de aur întâi — oprire dacă ieșirea nu e deterministă) și steagul lui de oprire; schema bazei și logica pragurilor nu se ating.
8. **[B · P1] Problemele din filmare, confirmate în cod una câte una.** Grila de serie are celule fixe 3:4 cu poza conținută înăuntru: o poză 16:9 umple doar **42%** din celulă — restul e fundal aproape negru („poza pe lat într-un cadru gol"). „Mai târziu" e cel mai mic buton de pe ecran (48 px față de 64), cu simbol criptic și efectul nespus nicăieri. Motivul AI e tăiat la 3 rânduri de text mic, cu alte 4–5 rânduri mărunte sub poză. Comparația n-are zoom deloc, iar rândul de serie arată doar primele 8 cadre. „Un minut azi" n-are cronometru, țintă sau recapitulare pe drumul lui — numele promite un minut pe care fluxul nu-l măsoară.
9. **[B · P1] Lista ordonată de 8 schimbări (partea B), toate doar prezentare/flux:** grila urmează raportul real al pozei; zoom sincronizat în comparație (tiparul curent 2025–2026, convergent în surse); „Mai târziu" devine buton egal cu numele „Revin mâine" / „Back tomorrow"; toate cadrele în rândul de serie; motivul AI pe un singur rând, restul la atingere; minutul își ține promisiunea (inel de 60 s refolosit + recapitulare la final); cardul de pe Azi arată primele poze din lot; textele mici urcate. Fiecare cu schiță textuală de ecran și efectul așteptat.
10. **[A · P2] O rulare de pornire izolată a ieșit la 74 s, declarată și nefolosită la verdicte** (celulă partajată, imediat după reconstrucția build-ului; trei porniri identice ulterioare cad în 19,9–22,4 s și niciun drum de cod nu rulează o singură dată la prima din trei porniri). Rămâne în fișierul brut, transparent.

---

---

# PARTEA A — Remăsurarea pornirii, acceptarea S9-1 (S1)

# Remăsurarea de acceptare S9-1 (valul 16, Partea A) — pornirea după „mutarea amprentelor"

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod măsurat: `origin/claude/redesign-c` la `65fc9a20`
**Zero modificări în repo.** Montare identică cu valurile 11–16: build de producție din capul curent (`vite build --sourcemap`, în copia din `~/workspace/val11-build/app`), profil de 30.000 de poze (copii proaspete ale profilului însămânțat), emulare Pixel 7, CPU ×4. Rezultate brute: `~/workspace/val11-build/results/w18-30000.json`, `w18-30000-retry.json`, `w18-cpuprofile.json` (+ sidecar), `w18-moments.json`; scripturi: `~/workspace/cherrypic-audit/val25-S1-perf.py` / `val25-S1-retry.py` / `val25-S1-profile.py` / `val25-S1-moments.py`.

---

## Constatarea de formă, înainte de cifre (contează pentru cum se citesc (a), (b), (c))

Forma descrisă în cerință — *un punct unic de trecere în stratul bazei care scoate vectorii din rândurile de analiză și îi pune la loc la citire, plus migrarea rândurilor vechi în fundal, câte 200* — **nu există în codul de la `65fc9a20`**. Verificat direct:

- Niciun hook/middleware Dexie, nicio versiune nouă de schemă (baza rămâne v15), nicio buclă de migrare peste `analyses` nicăieri în `src/`; câmpul-steag din plan (`clipPeople`) nu există în cod.
- Singura schimbare pe drumul de pornire față de capul măsurat în R1 (`406f39c0`) e în `reloadPhotoViewsInner` (`src/state/store.ts:1237–1263`, commitul `65fc9a20`): analizele se citesc în **pagini keyset de câte 1.000** (`ANALYSIS_PAGE = 1000`, `store.ts:1269`), cu `yieldToUi()` între pagini, iar vederile se construiesc pe **felii de câte 2.000**, cu cedare. Vectorii rămân **în rândurile de analiză** și sunt citiți toți, pagină cu pagină, în harta `byId`. Comentariul din cod o spune cinstit: „Timpul total rămâne, dar interfața nu mai îngheață."
- **Dovada din bază, după porniri:** verificarea directă a bazei după prima și după a doua pornire arată identic: `analyses` = 30.000 rânduri, dintre care **30.000 cu `clipEmbedding` în rând**, 13.589 cu `imageEmbedding`, 16.411 cu embedding de față; tabela `clipEmbeddings` = **0 rânduri**. Niciun rând n-a fost rescris, niciun vector n-a fost mutat. Formatul bazei nu se schimbă între porniri, pentru că nu există nimic care să-l schimbe.

Prin urmare, măsurătorile cerute se citesc așa: **(a)** = prima pornire pe baza în formatul vechi (vectori în rânduri — singurul format pe care acest cod îl produce și îl consumă); **(b)** = a doua pornire pe aceeași bază, neschimbată; **(c)** = nu există o migrare de cronometrat — am măsurat în locul ei mecanismul care a înlocuit-o (citirea în pagini de la pornire).

---

## Verdictele de acceptare, pe scurt

| Martor | Ținta | Rezultat | Verdict |
|---|---|---|---|
| 1. Blocul unic de 10.817 ms | dispărut | cea mai mare sarcină înainte de Azi: **1.831–2.268 ms** în trei rulări necontențioase | **ÎNDEPLINIT** |
| 2. Timpul până la Azi | spre 4–6 s | **19.872–22.381 ms** (R1: 21.913 ms) — neschimbat | **NEÎNDEPLINIT** |
| 3. Primul minut după Azi | închis (~1,5–1,8 s max) | max **1.493 ms** (proba oficială), 1.241 ms (cu profiler), 1.716 ms (pornirea b) | **ÎNDEPLINIT** |
| Momente, vizita a 2-a | stabil | **1.884 ms**, sarcină maximă nouă **152 ms** | stabil, închis |

**Verdict global: PARȚIAL.** Blocul a dispărut și minutul de după Azi rămâne închis, dar timpul până la Azi nu a coborât spre 4–6 s, pentru că forma implementată feliază citirea integrală în loc s-o elimine: toate cele 30.000 de analize, cu vectorii lor, sunt tot materializate la fiecare pornire.

---

## (a) Pornirea pe baza veche, nemutată (prima pornire, copii proaspete)

Am trei rulări de primă pornire pe copii proaspete ale aceluiași profil; una e valoare izolată și o declar ca atare:

- **Rularea oficială inițială (`30000w18`): Azi la 74.491 ms** — fiecare sarcină umflată de ~2–4× față de celelalte rulări, cu goluri mari între sarcini; primul minut după Azi a avut o sarcină de 5.024 ms, iar prima vizită la Momente 10.594 ms. **O tratez ca rulare contențioasă** (celula de măsură e partajată; rularea a pornit imediat după reconstrucția build-ului) și nu o folosesc la verdicte — motivele: două prime-porniri ulterioare pe copii identice, plus a doua pornire, cad toate în aceeași bandă îngustă (19,9–22,4 s), iar niciun drum de cod nu rulează o singură dată, la prima din trei porniri identice. O las în fișierul brut, nemodificată.
- **Proba oficială repetată (`30000w18c`, fără profiler): Azi la 21.866 ms.** Sarcini înainte de Azi: max **2.198 ms** (la 16.906 ms), încă una de 1.469 ms, apoi 800 / 535 / 492 / 405 ms și o coadă de sarcini de ~280–340 ms — paginile și feliile, vizibile una câte una. Doar **2 sarcini peste 1 s** înainte de Azi.
- **Rularea cu profiler (`30000w18b`): Azi la 22.381 ms** (cu inflația eșantionării), max înainte de Azi **2.268 ms**. Compoziția ferestrei de pornire (timp propriu eșantionat): Dexie `onsuccess` **21,3%** (~4,8 s), colectorul de gunoi **16,5%** (~3,7 s), `store.ts` 2,8%, restul răspândit; **~23% timp de program + ~17,5% inactiv + 5,3% `setTimeout`** — firul cedează și așteaptă între pagini, exact forma proiectată. Nicio punctare CLIP în fereastră.

„Migrarea din fundal fură din primul minut?" — nu există migrare de fundal; lanțul amânat de după Azi rămâne în banda cunoscută (vezi martorul 3).

## (b) Pornirea după „migrare" (a doua pornire, același profil)

**Azi la 19.872 ms.** Înainte de Azi: o singură sarcină peste 1 s — **1.831 ms** (la 11.972 ms) — apoi coada de pagini/felii la ~290–440 ms. În primele 20 s după Azi: max 1.716 ms. Baza, reverificată: identică cu (a), rând cu rând (30.000/30.000 cu vectori în rânduri, `clipEmbeddings` = 0). Între (a) și (b) nu există nicio diferență de stare a bazei — diferența de ~2 s la Azi e variația obișnuită între rulări (banda valurilor: 21,0–25,3 s pe coduri diferite).

## (c) „Migrarea însăși" — ce se poate măsura din ce există

Nu există tranșe de migrare. Ce există și am măsurat, la 30.000 de analize:

- **30 de pagini keyset × 1.000 de analize** + **15 felii × 2.000 de poze** la construirea vederilor, cu `setTimeout(0)` între ele.
- **Cea mai mare sarcină din fereastra citirii:** 2.198 ms (proba oficială), 1.831 ms (pornirea b), 2.268 ms (cu profiler). Paginile individuale se văd ca sarcini de ~300 ms în coadă; sarcinile de 1,5–2,3 s adună mai multe pagini + inserări în hartă + lucru de vedere între două cedări. **Nicio sarcină nu trece de ~2,3 s; blocul de 10.817 ms nu mai există sub nicio formă.**
- **Durata totală a citirii** e, practic, tot timpul până la Azi (~20–22 s): citirea nu s-a scurtat, s-a feliat. Costul ei în profil: materializarea Dexie (~4,8 s timp propriu) + GC (~3,7 s) rămân cele mai mari componente ale pornirii — presiunea de alocare a celor 30.000 de rânduri cu vectori, acum plătită în felii.

## De ce nu coboară timpul până la Azi spre 4–6 s

Ținta de 4–6 s din plan venea din măsurătorile valurilor 2/11: pornirea *fără* materializarea vectorilor. Forma livrată nu face asta: `byId` ține la final toate cele 30.000 de analize **cu** `clipEmbedding` (512 numere), `imageEmbedding` (1024, la 13.589 de rânduri) și embedding-urile de față — aceeași memorie și același volum de materializare ca înainte, doar împărțite în pagini. Pârghia rămasă e exact cea din planul original (pașii X5): citirea proiectată pe câmpurile necesare vederii, cu vectorii încărcați leneș, la cerere — sau mutarea lor efectivă în tabela separată. Până atunci, câștigul real și dovedit al acestei ture e altul: **pornirea nu mai îngheață într-un bloc unic**; omul vede progres și interfața răspunde pe felii, chiar dacă Azi apare tot la ~20 s pe o bibliotecă de 30.000 la CPU ×4.

## Anexă — comparativul (30.000, CPU ×4)

| | R1 (`406f39c0`) | Acum (`65fc9a20`) — proba oficială (a) | Acum — pornirea (b) |
|---|---|---|---|
| Azi apare la | 21.913 ms | **21.866 ms** | **19.872 ms** |
| Cea mai mare sarcină înainte de Azi | **10.817 ms** (bloc unic) | **2.198 ms** | **1.831 ms** |
| Sarcini >1 s înainte de Azi | 1 (blocul) | 2 (max 2,2 s) | 1 (1,8 s) |
| Semnătura pornirii | Dexie 53% / GC 30% într-un bloc | Dexie ~21% / GC ~17%, răspândite + cedări | — |
| Cea mai mare sarcină în primul minut după Azi | 1.759 ms | **1.493 ms** | 1.716 ms (20 s) |
| Momente, vizita a 2-a | 1.855 ms, max 123 ms | **1.884 ms, max 152 ms** | — |
| Baza după pornire | vectori în rânduri | **identic: 30.000/30.000 cu vectori în rânduri** | **identic** |

**Limite:** câte o rulare oficială per stare, ca în toate valurile, plus două rulări de control (profiler + proba repetată) care au prins și izolat valoarea contențioasă — o las declarată, nu ștearsă. Duratele din rularea cu profiler sunt umflate de eșantionare; compoziția e concluzia din ea. Cifrele sunt din browserul de măsură (Chromium, Pixel 7 emulat, CPU ×4); pe telefonul real rapoartele se păstrează, valorile absolute nu. Verificarea bazei s-a făcut prin IndexedDB brut, în pagina aplicației, după măsurătorile de timp (nu le poluează).

---

# PARTEA B — „Un minut azi” și alegerea din serie: tipare și schimbări (S2)

# Valul 16, Partea B — „Un minut azi" și alegerea din serie: modernizare grafică și ușurință

Cercetare + propuneri, zero modificări în repo. Cod judecat: `origin/claude/redesign-c` la `65fc9a20`. Mărimile sunt citite din CSS-ul real (`src/lumin/redesign-c.css`, stratul nou, și `src/lumin/lumin.css`) și din componente; lățimea de referință e 360 px. Problemele din filmarea lui Alin sunt verificate în cod una câte una, în §1.4.

---

## 1. Ecranele reale, azi

### 1.1 Fluxul „Un minut azi"

- **Intrarea** e un card pe Azi: `TodayScreen.tsx:426-436` — apare doar când nu există poze de azi în așteptare, nu se antrenează și există cel puțin 5 poze vechi nehotărâte. Conținut: titlul „Un minut azi" cu ⏱, un rând de text (`lx.minute.sub`: „{count} poze vechi, nehotărâte încă. Câte 10 pe zi și galeria rămâne la zi (mai sunt {left}).", ro.ts:2537) și butonul fantomă „Începe" (ro.ts:2538).
- **Lotul**: `minuteBatch.ts:10-17` — 10 poze vechi (status `review`/`pending`/`candidate`, din zilele trecute), cele mai noi întâi.
- **Ecranul** în care se deschide e același cu sortarea generală: `SwipeSort.tsx` (deschis cu `openSort(minute.ids, titlul)`, TodayScreen.tsx:433). „Un minut azi" NU e ritualul de 60 s (acela e sortarea pozelor de azi, cu cronometru opțional); pentru lotul de 10 nu există cronometru, țintă de timp sau închidere de „minut" — numele promite un minut, ecranul nu-l măsoară și nu-l marchează nicăieri.

### 1.2 Ecranul de sortare (SwipeSort.tsx)

Structura, de sus în jos:

1. **Bara de sus** (`rc-topbar`, SwipeSort.tsx:557-570): ✕ (închidere), titlul lotului, contorul „3 / 10" (`rc-count`), butonul „Înapoi" cu iconiță + text. La ritual se adaugă inelul cu secundele rămase.
2. **Bara de progres** (`rc-progress`, :573-575): o linie subțire, lățimea = index/total. Există, dar e doar o linie — fără cifre lângă ea în afara contorului mic din bară.
3. **Scena cu cardul** (`lx-deck rc-stage`, :530-555): cardul următor dedesubt (invizibil în stratul nou: `redesign-c.css:1027` pune opacitate 0 pe `.under`), cardul curent peste. Poza e randată de două ori: fundal estompat (ascuns în stratul nou, `redesign-c.css:1025`) + poza întreagă cu `object-fit: contain` (redesign-c.css:1026) pe fundalul cardului `var(--rc-raised)` (redesign-c.css:1065). Trei ștampile apar la tragere: „Păstrez" / „Nu azi" / „Mai târziu".
4. **Umbra de jos** (`rc-shade`, :578-642), în ordine:
   - rândul seriei (dacă poza e într-o serie): butonul „Compară" / „Alege din N cadre" + miniaturi de 46×46 px, **doar primele 8 cadre** (`series.slice(0, 8)`, SwipeSort.tsx:509);
   - blocul AI (`lx-card-ai`, :592-607): insigna de verdict („AI: aș păstra-o" / „nu sunt sigur" etc., 13 px, redesign-c.css:1037) + motivul (`.lx-why`, 15 px/1,4, **tăiat la 3 rânduri** cu line-clamp, redesign-c.css:1035) + nota de serie (13 px);
   - rândul de feedback: lecția („Am notat…") sau întrebarea „De ce?" cu pastile de motive;
   - **butoanele de acțiune** (:625-637): trei cercuri — ✕ „Nu azi" 64×64, ↷ „Mai târziu" **48×48** (redesign-c.css:1049), ♥ „Păstrez" 64×64 — cu etichetele de 13 px sub cerc (redesign-c.css:1048).
5. **Gesturile existente** (SwipeSort.tsx:443-487): tragere orizontală cu prag de decizie 96 px (COMMIT_PX:44), tragere în sus = „Mai târziu" (doar dacă mișcarea e mai mult verticală; tragerea în jos e blocată prin construcție), bătaie haptică la trecerea pragului, zbor de 220 ms. Aceleași acțiuni există și ca butoane. „Înapoi" desface exact ultimul pas.
6. **Ce face „Mai târziu"**: `later()` (:345-356) pune poza pe status `candidate` — adică rămâne în mulțimea de așteptare și revine într-un lot viitor. Nicăieri pe ecran nu se spune asta; nici numele, nici ștampila, nici butonul nu spun unde pleacă poza și când revine.

### 1.3 Alegerea din serie — două ecrane

**„Care e mai bună?" (CompareView, SwipeSort.tsx:660-696)** — pentru serii de 2 cadre: portal pe tot ecranul, antet cu titlu, două panouri; orientarea se alege din dimensiunile reale (late → una sub alta, înalte → alăturate). Pozele sunt `object-fit: contain` în panouri flexibile (redesign-c.css:1057-1061), insigna „★ Alegerea AI" pe cadrul preferat de AI, pastila „✓ Asta" pe fiecare panou; atingerea panoului = alegerea. Rândul de ajutor de jos (`.lx-hint`, **12,5 px**, lumin.css:57): „Atingi poza pe care o păstrezi; cealaltă iese. Așa învăț cel mai repede ce-ți place." **Nu există zoom** — niciun gest de pinch sau scalare în tot SwipeSort.tsx.

**„Care rămâne din serie?" (SeriesPicker, SwipeSort.tsx:703-777)** — pentru serii de 3+ cadre: portal pe tot ecranul, antet cu titlul + contorul, apoi **grila**: `grid-template-columns: repeat(2, 1fr)`, `aspect-ratio: 3/4` pe celulă, poza cu `object-fit: contain` în celulă, fundalul celulei `#0d0b0a` (redesign-c.css:1067-1070). Cadrul ales primește chenar alb + bifă; insigna AI pe cadrul preferat. Fiecare celulă are un buton ⤢ de 44 px (ținta minimă, din valurile anterioare) care deschide **vizualizarea mare**: un cadru pe tot ecranul, trecere cu glisare stânga/dreapta sau săgeți de 44×64, cu „Înapoi la toate" + „Păstrez asta" jos. Confirmarea finală e butonul primar „Păstrez asta" sub grilă, dezactivat până la o alegere (alegerea AI e pre-selectată).

### 1.4 Problemele din filmare, verificate în cod

| Problema din filmare | Verdict | Dovada |
|---|---|---|
| Poze mici în alegerea din serie | **CONFIRMAT** | Grila are celule fixe 3:4 (portret) cu poza `contain` înăuntru. La 360 px, celula ≈ 168×224 px; o poză obișnuită 4:3 ocupă 168×126 px (56% din celulă), una pe lat 16:9 ocupă 168×95 px (42%). Restul e fundalul aproape negru al celulei. |
| Spații negre, poza pe lat într-un cadru gol | **CONFIRMAT** | Aceeași cauză: raportul celulei e fix și nu urmează poza; fundalul celulei e `#0d0b0a` (redesign-c.css:1068). Pe cardul de sortare, poza întreagă e tot `contain` pe scena înaltă, cu benzile din culoarea suprafeței cardului sus/jos (redesign-c.css:1026, 1065). |
| Butonul „Mai târziu" neclar | **CONFIRMAT structural** | E cel mai mic buton de pe ecran (48×48 față de 64×64), cu simbolul ↷, eticheta în culoarea slabă (`--rc-dim`, greutate 500, redesign-c.css:1049-1051), iar efectul lui (poza revine într-un lot viitor) nu e spus nicăieri. |
| Text mic și înghesuit | **CONFIRMAT parțial** | Motivul AI e 15 px (corect), dar verdictul și nota de serie sunt 13 px, rândurile de ajutor din comparație și grilă sunt 12,5 px (`.lx-hint`, lumin.css:57), iar sub card, între scenă și butoane, se înghesuie: rândul de serie (46 px) + verdict + motiv (până la 3 rânduri) + nota de serie + lecția/„De ce?" — patru-cinci rânduri de text mic înainte de butoane. |
| Explicații greșite la poze bune | **Nu ține de Partea B** | Mecanismul de prezentare (un rând de motiv) e aici; conținutul și scorul sunt Partea C. Schimbarea B5 de mai jos ține cont de ea: rândul unic de motiv trebuie să poată spune și ce e bun, nu doar defecte. |

---

## 2. Cercetarea 2025–2026: tiparele curente

### 2.1 Gesturi de glisare pentru triere (păstrez / nu / mai târziu)

Tiparul dominant în aplicațiile de curățenie foto din 2025–2026 rămâne **o poză pe tot ecranul, o direcție = o decizie, ștampilă vizibilă înainte de a ridica degetul**: PhotoBroom (2026, „Swipe to Clean") și Swipewipe (MWM) rulează exact bucla asta — dreapta păstrez, stânga nu — cu două rafinări față de ce avem noi:

- **Decizia doar se marchează, nimic nu pleacă pe loc**: totul intră într-o tavă de revizuire, golită o singură dată, cu restaurare dintr-o atingere. (La noi echivalentul există deja prin construcție: „Nu azi" nu șterge, coșul e separat — deci nu e o schimbare de propus, e de păstrat.)
- **A patra direcție e folosită pentru „important", nu pentru „mai târziu"**: la Swippez (2025), sus = favorit (ștampilă galbenă), jos = arhivare în album; gesturile verticale au sensuri „grele", citibile. Studiul de caz SwipePhoto (2025) formulează regula: „o poză umple ecranul, o direcție codifică alegerea, o animație închide bucla" + „teancuri care se pot termina: progresul vizibil bate fluxul infinit".
- Pragurile și feedback-ul curent: ștampila apare în timpul tragerii (nu după), o singură culoare per gest, butoanele de jos dublează gesturile pentru cine preferă atingerile (Swippez: „The buttons at the bottom do the same").

**Ce înseamnă pentru noi:** cele trei direcții ale noastre sunt bune și deja dublete de butoane; slăbiciunea e a treia direcție — „în sus" e gestul cel mai puțin descoperibil și butonul lui e cel mai mic. Tiparul curent nu rezolvă asta cu un gest mai bun, ci cu un **nume care spune consecința** (vezi B3).

Surse: PhotoBroom, „The Best Swipe-to-Delete Photo Apps for iPhone in 2026" (photobroom.com/best/swipe-to-delete-photo-apps/); Swippez case study, 2025 (byalessio.com/en/projectswippez.html); SwipePhoto case study, 2025 (idui.ru/projects/swipe-photo/index.html).

### 2.2 Comparația a 2–4 poze din serie

Tiparul curent, convergent în cel puțin patru produse active în 2025–2026 (pick THE shot, Photo Compare, Zoom Compare, Fovea Compare View):

1. **Față în față pe tot ecranul, la aceeași scară** — cele două cadre umplu ecranul, fără celule cu raport fix care nu urmează poza.
2. **Zoom sincronizat**: pinch pe oricare poză mărește ambele la același nivel și aceeași zonă („zoom into the eyes simultaneously across all candidates" — Fovea); Zoom Compare (v1.2, dec. 2026) adaugă: **zoomul se păstrează când schimbi cadrul** (atingi marginea și treci la cadrul următor la același zoom).
3. **Alegerea prin atingerea pozei** (nu a unui buton separat), cu feedback animat; la pick THE shot, seriile mai lungi se restrâng prin dueluri succesive cu indicator de rundă și progres.
4. Decizia dintr-o comparație e despre **detaliu** (ochi, zâmbet, claritate) — de aceea zoomul sincron e piesa centrală, nu un moft: fără el, la cadre aproape identice omul alege la întâmplare.

**Ce înseamnă pentru noi:** avem fața în față și atingerea-alegere, dar fără niciun zoom și cu grila pe celule 3:4. Cele două lipsuri sunt exact problemele 1–2 din filmare. Pentru serii de 3+, tiparul „dueluri succesive" e o alternativă la grilă, dar grila reparată (celule care urmează raportul pozei + vizualizarea mare cu zoom) e schimbarea mai mică la noi, pentru că vizualizarea mare există deja.

Surse: pick THE shot (App Store, v2.1.0, 2026; descrierea produsului: „Zoom into both photos simultaneously"); Photo Compare (Google Play, actualizat 2026: „Zooming and panning is synchronized"); Fovea, „Compare View" (get-fovea.app/wiki/culling/compare); Zoom Compare: Pick best photos (App Store, v1.2, dec. 2026).

### 2.3 Explicarea alegerii AI într-un singur rând

Literatura de tipare XAI (explainability.design, „Attribution", v2.0, 2026; AI Design Playbook, 2025–2026; Appeneure, „Explainable AI in App UX", 2026) converge pe aceleași reguli pentru explicația de lângă o decizie:

- **Un motiv principal, în limbaj simplu, lângă conținut** — nu o listă; factorii secundari stau la cerere („de ce?" → detaliu). Adâncimea explicației se potrivește cu miza: o sugestie reversibilă cere un rând scurt.
- **Direcția, nu doar greutatea**: se arată ce a ajutat ȘI ce a tras în jos; pentru un verdict de păstrare, rândul spune întâi ce e bun.
- **Sinceritate de formulare**: factorii sunt asociații, nu cauze dovedite; la semnale incerte, formularea e tentativă („pare", „nu se vede bine") — niciodată un defect afirmat dintr-un semnal nemăsurat (exact clasa de greșeală din filmare și din valurile 13/15).
- Explicația trebuie construită din **semnalele reale** ale deciziei, nu generată după fapt.

**Ce înseamnă pentru noi:** structura există (verdict + motiv), dar motivul poate ocupa 3 rânduri (redesign-c.css:1035) și stă înghesuit cu nota de serie și lecția. Forma curentă a tiparului e: **un rând de motiv** (cel mai tare semnal, cu direcție), restul la atingere. Asta rezolvă și „înghesuitul", fără să piardă informația.

Surse: explainability.design/patterns/attribution/ (v2.0, mai–nov. 2026); aidesignplaybook.site (cap. „Explainability as a design layer"); appeneure.com/blog/explainable-ai-in-app-ux-personalization-patterns (2026).

### 2.4 Progresul și recompensa de final de sesiune

- **Progresul vizibil bate fluxul infinit** (SwipePhoto, 2025): teancuri care se pot termina, cu bara de progres și contor — la noi ambele există, dar contorul e mic în bara de sus și bara e o linie subțire.
- **Recompensa de final = rezumatul concret al sesiunii**, nu puncte abstracte: ce ai păstrat (pozele, mari), ce ai eliberat, timpul luat. Studiul de tipare Duolingo (dec. 2025) numește structura „session summary": câștigul afișat proeminent + progresul spre ținta zilnică + urma săptămânii — toate trei există deja la noi în `DayRecap`/`RitualDone` (top 3 poze păstrate, timpul, săptămâna cu zilele bifate, card de trimis), dar **doar pe drumul ritualului de azi**; la „Un minut azi" finalul arată doar `RitualDone` generic, fără recapitularea celor 10 poze (DayRecap se randează doar `ritual && decisions > 0`, SwipeSort.tsx:646-647).
- **O singură coloană de progres, nu cinci sisteme** (meta-analiza de gamificare, 2024–2025): mecanismele îngrămădite peste sarcina omului scad aderarea; o mecanică coerentă (la noi: zilele la rând + pozele decise) ajunge.

Surse: SwipePhoto case study (2025); Duolingo UI Patterns research (dec. 2025, github.com/angel225588/vox-langauge-app); Bricqs, „User Onboarding Gamification" (2026, bricqs.co/guides/onboarding-gamification) — „utilizatorii care văd linia de sosire au de 2–3 ori mai multe șanse s-o atingă".

---

## 3. Lista ordonată de schimbări

Fiecare schimbare: problema → schimbarea concretă (doar prezentare/flux, în limbajul „Album de familie", stratul `redesign-c.css` + clasele existente) → efectul așteptat → efortul. Textele noi sunt RO+EN.

### B1. Grila de serie urmează poza, nu un raport fix (celule pe raportul real)

- **Problema:** celulele 3:4 cu poza `contain` lasă 44–58% din celulă goală la pozele obișnuite; pozele par mici și „în cadru gol" (filmare; redesign-c.css:1067-1070).
- **Schimbarea:** celula își ia raportul din poză (raportul real e deja în înregistrare — CompareView îl citește la SwipeSort.tsx:671-675). Grila devine 2 coloane cu rânduri pe raportul natural al cadrelor din serie (într-o serie, cadrele au aproape mereu același raport): poza umple celula cap-coadă (`object-fit: cover` devine sigur, pentru că celula are deja raportul pozei; pentru rapoarte amestecate, celula ia raportul majoritar și restul rămân `contain`, dar pe celula corectă). Insigna AI și bifa rămân lipite de poză.
- **Efectul:** pozele din grilă cresc cu ~1,8× ca suprafață vizibilă la 4:3 și ~2,4× la 16:9; dispare cadrul gol — problema principală din filmare.
- **Efort:** mediu (CSS + citirea raportului la randarea grilei, după tiparul existent din CompareView).

### B2. Zoom sincronizat în „Care e mai bună?" + zoom în vizualizarea mare din serie

- **Problema:** comparația a două cadre aproape identice se face azi fără niciun zoom (verificat: niciun gest de scalare în SwipeSort.tsx); diferențele care contează (ochi închiși, zâmbet, claritate) nu se văd la mărimea panoului.
- **Schimbarea:** pinch pe oricare panou mărește ambele panouri la același nivel, centrat pe aceeași zonă relativă; tragerea mișcă ambele; atingerea dublă revine la 1×. Zoomul se păstrează când, din vizualizarea mare a seriei, treci la cadrul următor (tiparul Zoom Compare). În vizualizarea mare (`lx-series-big`), pinch mărește cadrul curent. Alegerea rămâne: atingerea panoului la 1× = aleg; la zoom, atingerea nu alege (doar butonul „✓ Asta" de pe panou alege).
- **Efectul:** alegerea din serie devine o decizie pe detaliu, nu pe impresie; e tiparul central al tuturor produselor de comparație din 2025–2026.
- **Efort:** mare (gesturi + randare la rezoluție mai mare în panouri). E cea mai scumpă schimbare din listă; B1 și B3–B6 nu depind de ea.

### B3. „Mai târziu" devine un buton care spune unde pleacă poza

- **Problema:** buton de 48×48 (cel mai mic), simbol ↷, etichetă slabă, consecință nespusă (§1.4).
- **Schimbarea:** butonul crește la 64×64, la fel ca celelalte două; simbolul devine un ceas simplu (sau săgeata circulară actuală, dar la aceeași greutate vizuală); eticheta nouă spune consecința, nu doar amânarea: RO „Revin mâine" / EN „Back tomorrow" — pentru că exact asta face codul (poza rămâne în așteptare și intră în loturile următoare, `later()` la SwipeSort.tsx:345-356). Ștampila de la glisarea în sus ia același text. În ecranul de final, pozele amânate se numără separat (vezi B6), ca omul să vadă că nu s-au pierdut.
- **Efectul:** a treia decizie devine citibilă dintr-o privire; dispare teama că „mai târziu" aruncă poza undeva.
- **Efort:** mic (CSS pe o regulă + două chei de text + ștampila).

### B4. Rândul de serie din sortare: toate cadrele, miniaturi mai mari

- **Problema:** rândul arată doar primele 8 cadre (`slice(0, 8)`, SwipeSort.tsx:509), la 46×46 px — la o rafală de 15, 7 cadre sunt invizibile din sortare, iar la 46 px nu se disting expresiile.
- **Schimbarea:** miniaturile cresc la 56×56 px și rândul le arată pe toate (derulare orizontală există deja); contorul „3 / 15" de pe miniatura curentă rămâne în bara de sus. Butonul „Alege din N cadre" rămâne intrarea în grilă.
- **Efectul:** seria se poate parcurge din sortare fără să deschizi alt ecran; niciun cadru ascuns.
- **Efort:** mic (o constantă de tăiere scoasă + o mărime în CSS).

### B5. Motivul AI: un singur rând, cu direcție; restul la atingere

- **Problema:** motivul poate avea 3 rânduri și se înghesuie cu verdictul, nota de serie și lecția (în total 4–5 rânduri de text de 13–15 px sub poză); tiparul curent (§2.3) e un rând.
- **Schimbarea:** `.lx-why` devine un rând (ellipsis), cu cel mai tare semnal al deciziei, formulat cu direcție: la păstrare, întâi ce e bun („Zâmbet clar, ochii deschiși" / „Clear smile, eyes open"); la respingere, întâi defectul principal. Atingerea rândului deschide detaliul (factorii, ca azi în „De ce?" după corectură — mecanismul există). Nota de serie („Din 6 cadre, pe asta aș păstra-o") se mută în rândul seriei, lângă butonul de comparare, nu sub motiv. Formularea rămâne legată de semnalele reale (regula din valurile 13/15; conținutul motivelor e Partea C, prezentarea e aici).
- **Efectul:** sub poză rămân două rânduri de text în loc de patru-cinci; ecranul respiră, iar motivul se citește dintr-o privire — exact „explicarea într-un rând" cerută.
- **Efort:** mediu (CSS + alegerea rândului principal în `personalWhy` — funcția există, SwipeSort.tsx:253; detaliul e mutarea, nu rescrierea).

### B6. „Un minut azi" își ține promisiunea: țintă vizibilă și final de minut

- **Problema:** numele promite un minut, dar ecranul nu-l măsoară; finalul lotului de 10 e generic, fără recapitulare (§1.1, §2.4).
- **Schimbarea:** (a) în ecranul lotului, bara de sus arată ținta ca timp, nu doar ca număr: „3 / 10 · sub un minut" devine progresul principal (contorul există; se adaugă textul de țintă sub titlu, o singură dată, la prima poză: RO „10 poze, cam un minut" / EN „10 photos, about a minute"); (b) cronometrul ritualului (inelul de 60 s, deja construit pentru sortarea de azi) se folosește și aici, în aceeași formă tăcută — după 60 s spune doar „Minutul a trecut. Termini când vrei." (cheia `lx.ritual60.over` există, ro.ts:2709); (c) finalul lotului primește aceeași recapitulare ca ritualul: cele mai bune poze păstrate (până la 3, mari), câte ai amânat (cu numele nou din B3), timpul luat și urma săptămânii — `DayRecap` există (SwipeSort.tsx:761+) și se randează azi doar pe ritual; se randează și la lotul „Un minut azi".
- **Efectul:** minutul devine o sesiune care se termină cu o recompensă concretă (pozele tale bune, mari), nu cu o listă de butoane; tiparul „teanc terminabil + rezumat" din §2.4.
- **Efort:** mediu (condiția de randare a recapitulării + inelul refolosit pe lotul de minut; fără mecanisme noi).

### B7. Cardul de intrare de pe Azi arată prima poză, nu doar text

- **Problema:** cardul „Un minut azi" e doar text + un buton fantomă (TodayScreen.tsx:426-436) — cel mai slab card de pe un ecran al cărui limbaj e „pozele în față".
- **Schimbarea:** cardul primește o bandă cu primele 3 poze din lot (miniaturi reale, după tiparul eroului de pe Azi) și textul scurtat la un rând: titlul + „{left} rămase" se mută în subtitlul existent; butonul devine „Începe (10)" — RO „Începe" / EN „Start", cu numărul în etichetă. Nimic altceva nu se mișcă pe Azi.
- **Efectul:** omul vede ce îl așteaptă înainte să atingă; intrarea în minut e o decizie pe poze, nu pe o promisiune.
- **Efort:** mic-mediu (JSX în card + miniaturile deja randabile prin `Thumb`).

### B8. Textele mici urcă la pragurile aplicației

- **Problema:** rândurile de ajutor din comparație și grilă sunt 12,5 px (`.lx-hint`, lumin.css:57), verdictul și nota de serie 13 px — sub corpul de 15 px al motivului și sub ce folosește restul designului nou.
- **Schimbarea:** în ecranele de sortare/comparație/grilă, `.lx-hint` urcă la 13,5–14 px cu culoarea `--rc-dim` (nu `--text-faint`), verdictul rămâne insignă dar la 13,5 px; nicio altă mărime nu se atinge. La text de sistem mărit, rândurile de ajutor nu se mai taie (regula existentă pentru `.lx-why` la `data-sysfont-large`, redesign-c.css:1259, se extinde la `.lx-hint` din aceste ecrane).
- **Efectul:** „textul mic și înghesuit" dispare ca plângere pe aceste ecrane; ierarhia rămâne (motivul e tot cel mai mare).
- **Efort:** mic (reguli în stratul nou, cu scop pe ecranele de sortare).

---

## 4. Schițe textuale

Schițele descriu așezarea în limbajul existent; nu sunt un design nou.

### 4.1 Cardul „Un minut azi" pe Azi (după B7)

```
┌──────────────────────────────────────────────┐
│ ⏱ Un minut azi                    [ Începe ] │
│ [poză][poză][poză]  10 poze vechi            │
│                     mai sunt 137 în așteptare │
└──────────────────────────────────────────────┘
```
RO: titlu „Un minut azi", buton „Începe". EN: „One minute today", „Start". Banda de poze = primele 3 din lot.

### 4.2 Ecranul de sortare / minutul (după B3, B4, B5, B6)

```
┌──────────────────────────────────────────────┐
│ ✕   Un minut azi · 10 poze, cam un minut  ↩ Înapoi │
│ ▓▓▓▓▓░░░░░░░░░░░░░░░░░░░  3 / 10            │
│                                              │
│              [ POZA ÎNTREAGĂ ]               │
│           (fundalul scenei, contain)         │
│                                              │
│ [56px][56px][56px]… seria: 15 cadre [Alege]  │
│ ● AI: aș păstra-o                            │
│ Zâmbet clar, ochii deschiși        (atinge ›)│
│   ( ✕ Nu azi )  ( ◷ Revin mâine )  ( ♥ Păstrez ) │
│        64px           64px            64px   │
└──────────────────────────────────────────────┘
```
Un rând de motiv, nota de serie mutată în rândul seriei, trei butoane egale. La glisare, ștampilele rămân: „Păstrez" / „Nu azi" / „Revin mâine" (EN: „Keep" / „Not today" / „Back tomorrow").

### 4.3 „Care rămâne din serie?" (după B1, B8)

```
┌──────────────────────────────────────────────┐
│ ✕   Care rămâne din serie?              15   │
│ ┌────────────────┐ ┌────────────────┐        │
│ │                │ │   ★ Alegerea AI │        │
│ │   POZA 4:3     │ │   POZA 4:3      │        │
│ │   (umple       │ │   (umple        │        │
│ │    celula)     │ │    celula) ✓    │        │
│ └────────────────┘ └────────────────┘        │
│ ┌────────────────┐ ┌────────────────┐        │
│ │   POZA 4:3     │ │   POZA 4:3      │        │
│ └────────────────┘ └────────────────┘        │
│ Atinge cadrul pe care îl păstrezi; ⤢ îl      │
│ deschide mare. Restul trec la „Nu păstrez".  │
│ [        Păstrez asta        ]               │
└──────────────────────────────────────────────┘
```
Celulele iau raportul cadrelor (aici 4:3): niciun spațiu gol în celulă. EN: „Which one stays?", butonul „Keep this one".

### 4.4 „Care e mai bună?" (după B2, B8)

```
┌──────────────────────────────────────────────┐
│ ✕   Care e mai bună?                         │
│ ┌───────────────┐ ┌───────────────┐          │
│ │               │ │ ★ Alegerea AI │          │
│ │    POZA A     │ │    POZA B     │          │
│ │  (pinch =     │ │  (același     │          │
│ │   zoom pe     │ │   zoom)       │          │
│ │   ambele)     │ │               │          │
│ │  [ ✓ Asta ]   │ │  [ ✓ Asta ]   │          │
│ └───────────────┘ └───────────────┘          │
│ Atingi poza pe care o păstrezi; cealaltă     │
│ iese. Ciupirea mărește ambele poze la fel.   │
└──────────────────────────────────────────────┘
```
La poze late, cele două panouri se așază unul sub altul, ca azi. Text nou de ajutor, RO: „Atingi poza pe care o păstrezi; cealaltă iese. Ciupirea mărește ambele poze la fel." / EN: „Tap the one you'd keep; the other is set aside. Pinch to zoom both photos together."

### 4.5 Finalul minutului (după B6)

```
┌──────────────────────────────────────────────┐
│            Gata în 48 s                      │
│        Ziua ta în 3 poze                     │
│   [ POZA ]  [ POZA ]  [ POZA ]               │
│   7 păstrate · 2 „Nu azi" · 1 revine mâine   │
│   Săptămâna ta:  ● ● ● ○ ● ○ ○               │
│ [          Am terminat          ]            │
└──────────────────────────────────────────────┘
```
RO/EN cu cheile existente ale recapitulării (`lx.ritual60.*`) + o numărătoare nouă a amânatelor: RO „{count} revin mâine" / EN „{count} back tomorrow".

---

## 5. Ce NU se propune

- Nicio funcție nouă sau scoasă: glisarea în 3 direcții, compararea, grila, vizualizarea mare, recapitularea și inelul de 60 s există toate — schimbările le rearanjează și le măresc, nu le înlocuiesc.
- Niciun redesign nou: totul rămâne în limbajul „Album de familie" (suprafețele, pastilele și butoanele existente).
- Conținutul motivelor și scorul (de ce un copil care zâmbește primește 45) sunt Partea C; aici se schimbă doar forma rândului de motiv (B5), care trebuie să poată spune și ce e bun.
- Duelurile succesive pentru serii lungi (tiparul pick THE shot) NU sunt propuse: grila reparată (B1) + vizualizarea mare existentă acoperă cazul cu mai puțină muncă și fără un flux nou de învățat.

## Surse (cercetarea §2)

- PhotoBroom, „The Best Swipe-to-Delete Photo Apps for iPhone in 2026" — photobroom.com/best/swipe-to-delete-photo-apps/
- Swippez, studiu de caz de design, 2025 — byalessio.com/en/projectswippez.html
- SwipePhoto, studiu de caz, 2025 — idui.ru/projects/swipe-photo/index.html
- pick THE shot, App Store (v2.1.0, 2026) — apps.apple.com/ng/app/pick-the-shot/id6760644031
- Photo Compare, Google Play (actualizat 2026) — play.google.com/store/apps/details?id=ch.want.imagecompare
- Fovea, „Compare View" — get-fovea.app/wiki/culling/compare
- Zoom Compare: Pick best photos, App Store (v1.2, dec. 2026) — apps.apple.com/sl/app/zoom-compare-pick-best-photos/id6757706187
- Attribution: AI UX Pattern, v2.0, 2026 — explainability.design/patterns/attribution/
- AI Design Playbook, cap. Explainability — aidesignplaybook.site
- Explainable AI in App UX: 5 Personalization Patterns, 2026 — appeneure.com/blog/explainable-ai-in-app-ux-personalization-patterns
- Duolingo UI Patterns research, dec. 2025 — github.com/angel225588/vox-langauge-app (docs/research/DUOLINGO_UI_PATTERNS.md)
- User Onboarding Gamification, 2026 — bricqs.co/guides/onboarding-gamification

---

*(Continuarea — părțile C și D — e în fișierul pereche `val-16-anexa.md`, același loc; raportul a fost împărțit în două fișiere doar din limita tehnică a trimiterii. Fixture-ul nou al părții C e în `val-16-fisiere/`.)*
