# Valul 16 — anexa (părțile C și D)

*Continuarea raportului `val-16.md` (primele 10 constatări + părțile A și B sunt acolo).*

---

# PARTEA C — De ce un copil care zâmbește primește 45 (S3)

# Valul 16, Partea C — De ce un copil care zâmbește primește 45

**Diagnostic pe motorul real** (harness vitest + fake-indexeddb, lanțul din aplicație: `ContextEngine.predict` → `decidePhotoStatus` 65/35 → `explainWhy`/`rejectWhyKey`), cod `fix-serii` la `fe3d07df`, motor virgin, 2 persoane înrolate — același context ca setul de evaluare. Zero modificări în repo. Cazul declanșator (filmarea lui Alin): copil zâmbind lângă brad, scor 45, explicația „nu are un subiect clar și nici un moment anume".

**Verdictul în trei fraze.** (1) Scorul de ~45 NU vine din suprafața feței ca prag de scor — variația ariei singură e aproape plată. Vine din combinația: copilul **nerecunoscut** de aplicație (−3,4 în logit față de același cadru cu copilul cunoscut) + măsurătoarea de focus al subiectului care cade pe fețele mici (−0,91 și, separat, o **poartă tare** care interzice selectarea la orice scor) + semnale de interior obișnuite. (2) Fraza din explicație are **doi producători**, iar cel care produce exact textul citat (`rejectWhyKey` → `lx.day.why.plain`) nu verifică niciodată zâmbetul, privirea sau momentul — întoarce fraza pentru orice poză respinsă fără defect numit, inclusiv pentru un plan apropiat perfect (demonstrat mai jos: scor 100, selectată, aceeași frază). (3) Commitul `0239cd80` **nu există pe `fix-serii`** (e doar pe `redesign-c`) și, chiar unde există, repară doar celălalt producător (`whyText`), nu pe acesta.

---

## 1. CIFRELE

### 1.1 Același copil, aceleași semnale — doar încadrarea se schimbă (copil cunoscut, zâmbet 0,60, claritate 62)

| Treapta | Scor | Statut | Ce se schimbă |
|---|---|---|---|
| A. Plan apropiat (arie față 0,13, focus măsurat adevărat) | 100 | selectată | — |
| B. Cadru întreg (arie 0,011), focus încă adevărat | 99 | selectată | `subjectProminence` 1,35 → −0,12 (Δ ≈ −1,5 logit, absorbit de saturație) |
| C. + focusul subiectului cade la fals | 98 | **de decis** | scorul abia se mișcă (−0,91), dar statutul cade: poarta de focus blochează selectarea |
| D. + zâmbetul măsurat scade la 0,45 (față mică) | 97 | de decis | notele de conținut devin `[]` (vezi §3) |
| E. + claritate de interior 52 | 95 | de decis | |

### 1.2 Variația fină a ariei feței (restul ca la E) — NU există prag de scor

| Arie față | 0,002 | 0,003 | 0,004 | 0,005 | 0,007 | 0,011 | 0,02 | 0,04 |
|---|---|---|---|---|---|---|---|---|
| Scor | 97 | 97 | 94 | 94 | 94 | 95 | 96 | 97 |

Pragul `MIN_SUBJECT_FACE_AREA = 0,004` există (`src/core/subjectProminence.ts:47`), dar nu taie scorul: statisticile semănate pentru `subjectProminence` sunt joase (medie 0,25, `ContextEngine.ts:449`), deci chiar o față minusculă e doar ușor sub medie. Aria contează prin altă ușă — vezi firul (a).

### 1.3 Calea care chiar produce ~45: copilul nerecunoscut (aceleași semnale ca E, dar `knownFaceCount=0`, `strangerCount=1`)

Scor **37**, statut „de decis", context `portrait:strangers`. Izolările, fiecare pornind de la acest caz:

| O singură schimbare | Scor | Statut |
|---|---|---|
| — (cazul de bază) | 37 | de decis |
| focusul subiectului = adevărat | **69** | **selectată** |
| focusul subiectului = absent (nemăsurat) | **53** | **selectată** (marja de moment: 53 ≥ 65−22) |
| zâmbetul 0,45 → 0,60 | 51 | de decis (poarta de focus) |
| zâmbetul 0,45 → 0,85 | 72 | de decis (poarta de focus) |
| claritatea 52 → 62 | 50 | de decis (poarta de focus) |
| aria 0,011 → 0,13 (plan apropiat, focus adevărat) | 91 | selectată |
| toate trei reparate (focus adevărat + zâmbet 0,60 + claritate 62) | 86 | selectată |

Descompunerea cazului de bază (contribuții în logit, motor virgin): `subjectInFocus` **−0,91** · `sharpness` −0,65 · `strangerPenalty` −0,43 · `bodyCroppedAtEdge` (umplutură 0,5, câmp absent) −0,40 · `groupAwkwardRatio` (umplutură 0,5) −0,35 · `knownFaceRatio` −0,30 · `isoPenalty` −0,24 · `subjectProminence` doar **−0,12**. De partea bună: `exposureBalance` +0,67, `faceScore` +0,60, `allEyesOpen` +0,47 — iar zâmbetul măsurat de 0,45 aduce doar `bestSmile` **+0,12** (media semănată a zâmbetului e 0,4, `ContextEngine.ts:413`: un zâmbet real, dar obișnuit, e aproape de medie, deci aproape neutru).

Cu semnale puțin mai bune decât reconstrucția mea (claritate 58 în loc de 52, sau zâmbet 0,5), același caz iese la **45** — cifra din filmare stă exact pe această cale, nu pe cea a copilului cunoscut (care saturează la 95–100 pe motor virgin).

### 1.4 Modelul învățat poate împinge mult mai jos (simulare declarată)

Motor virgin + 24 de corecții în tiparul „păstrează planurile apropiate, respinge cadrele întregi" (12+12, prin `recordCorrection` real): același caz cade **37 → 8** (`personalDelta −14`); ponderile învățate cresc exact pe firele problemei: `subjectInFocus` 0,60 → 1,03, `subjectProminence` 0,45 → 0,84. Simularea e construită de mine, deci dovedește mecanismul și ordinul de mărime, nu istoria lui Alin — dar orice istorie reală în care cadrele întregi au fost respinse mai des (inclusiv pentru că stăteau blocate la „de decis" și au fost golite în bloc) hrănește aceeași coloană. Mărimea exactă pe telefonul lui nu se poate măsura de aici.

### 1.5 Setul de evaluare (cele 42) nu acoperă tiparul deloc

Verificat programatic pe fixture: **niciun caz nu setează `subjectInFocus`** (toate îl au absent) și nicio față prezentă nu e mică (ariile fețelor din familie: 0,15 / 0,10 / 0,07; SF2 are fețe mici de 0,014, dar lângă unele mari). Tiparul „față mică + focus fals" e complet în afara setului — de aceea există fixture-ul nou din §5.

---

## 2. CAUZA, PE CELE TREI FIRE

### (a) Pragul de suprafață a feței — nu e un prag de scor, e o măsurătoare care cade structural

- Pragul numit: `MIN_SUBJECT_FACE_AREA = 0,004` (`src/core/subjectProminence.ts:47`). El poartă `hasProminentSubject` → drumul clarității judecate (`src/core/qualityJudge.ts:120`) și includerea orizontului ca trăsătură (`ContextEngine.ts`, blocul `horizonLevel`). Nu produce nicio cădere de scor la traversare (tabelul 1.2).
- Trăsătura de scor `subjectProminence = sqrt(aria maximă)/0,5` (`subjectProminence.ts`, sfârșitul fișierului; trăsătura la `ContextEngine.ts:765`, ancora 0,45 la `:226`) costă cel mult ~−0,5 la fețe foarte mici. Nu e vinovatul.
- **Vinovatul legat de arie e `subjectInFocus`.** Se măsoară NUMAI pe cutiile fețelor: `scoreFocusAndBokeh` în `src/workers/faceAnalysis.worker.ts:671–686` (formula la `:679`: `subjectVar > 40 && subjectVar >= bgVar * 0.5`), geamănul nativ în `android/.../ImageMath.kt:487–501` (formula la `:493`), rulat pe imaginea mică (`ImageAnalysisPlugin.kt:110`). Regiunea „subiectului" e doar fața; fundalul e TOT restul cadrului. La un copil în cadru întreg lângă un brad cu luminițe, varianța fundalului e uriașă (ramuri, beculețe), iar varianța unei fețe de ~35–60 px la scara analizei e modestă → condiția `>= bgVar * 0.5` cade → `subjectInFocus = false`, deși copilul e perfect clar. Cu cât fața e mai mică și fundalul mai bogat, cu atât cade mai sigur: nu e un prag, e o comparație care se întoarce împotriva pozelor de sărbătoare în cadru larg.
- Ce costă un `false`: trăsătura (`ContextEngine.ts:786`, ancora 0,6 la `:304`, statistica semănată medie 0,7/deviație 0,46 la `:430` → z = −1,52, **cea mai mare penalizare per trăsătură disponibilă unei poze cu oameni**) = −0,91 în logit; defect numit (`src/core/photoVerdict.ts:169`); −25 în stâlpii verdictului (`src/core/verdictPillars.ts:119`); și **poarta tare**: `subjectConfirmedOutOfFocus` (`photoVerdict.ts:83`) blochează toate cele trei ramuri de selectare din `decidePhotoStatus` — inclusiv ramura de moment (`:247–255`) și ramura „poză bună cu oameni" (`:258–270`). Demonstrat: cazuri cu scor 98, 99 și 100 rămân „de decis" doar din această poartă (tabelele 1.1 și C5 din fixture).

### (b) „Subiect clar" — ca semnal nu există; ca frază e o rezervă care nu verifică nimic

- Semnalul real de subiect e perechea de la firul (a): `subjectProminence` (cât de mare e omul) + `subjectInFocus` (dacă regiunea feței e clară). Niciunul nu spune „subiect clar" în text.
- Fraza „nu are un subiect clar și nici un moment anume" e textul a două chei identice: `lx.why.fallbackDrop` (`src/i18n/ro.ts:2917`) și `lx.day.why.plain` (`src/i18n/ro.ts:2596`). Producători:
  1. `explainWhy` (`src/lumin/whyText.ts:145`) — doar când intrarea explicației are `faceCount = 0` (pentru o poză cu față detectată, rezerva e alta, cinstită: `lx.why.peopleFallbackDrop`).
  2. **`rejectWhyKey` (`src/lumin/reasons.ts:59–64`)** — folosit sub poze în `DaysScreen.tsx:586` și în `WeeklyClean.tsx:75` („respinsă pentru că: …"). Ia primul motiv RĂU din `reasonsFor`; dacă nu există niciunul, întoarce `lx.day.why.plain`. Nu se uită la motivele bune (zâmbet, moment, ochi deschiși) nici la semnale. **Demonstrat în harness: întoarce exact această frază pentru toate variantele rulate, inclusiv planul apropiat perfect (scor 100, selectată, zâmbet 0,6, moment de sărbătoare).** Pentru o poză respinsă fără defect numit — exact cazul unui copil zâmbind cu scor mic — fraza e automată și falsă în ambele jumătăți: subiectul există (e copilul) și momentul există (eticheta `christmas tree` face `isMoment` adevărat, `src/core/momentKind.ts:9–14`).

### (c) Modelul învățat și valorile implicite — identitatea domină, implicita pedepsește

- Pe motor virgin, identitatea e cea mai mare sumă din scor: copil cunoscut = `knownFaceRatio` +1,70 și `strangerPenalty` +1,00; același cadru cu copilul nerecunoscut = −0,30 și −0,43. **Oscilația totală ≈ 3,4 logit** — mai mult decât toate celelalte fire la un loc. Un copil neînrolat încă, sau înrolat dar nematched la poza asta (similaritate sub prag), e judecat în contextul `portrait:strangers` cu ponderile unui străin.
- Statisticile semănate (`PRIOR_FEATURE_STATS`) sunt centrate pe portretul apropiat exact unde doare: `subjectInFocus` e boolean cu media 0,7 → un singur `false` e z = −1,52; `bestSmile` are media 0,4 → zâmbetul real de 0,45 e aproape neutru (+0,12).
- Umpluturile costă constant: `bodyCroppedAtEdge` și `groupAwkwardRatio` absente → 0,5 → −0,40 și −0,35 în fiecare descompunere de mai sus. Pe calea web/PWA câmpurile lipsesc structural; pe nativ depind de plugin. Nu sunt cauza, dar sunt o taxă fixă pe pozele cu oameni.
- Învățarea amplifică tiparul dacă istoria îl conține (simularea 1.4: 37 → 8, ponderile de focus și proeminență aproape dublate). Nu pot măsura modelul de pe telefonul lui Alin; mecanismul și ordinul de mărime sunt demonstrate.

---

## 3. EXPLICAȚIA: de ce „niciun moment anume" la un zâmbet măsurat

Două drumuri, ambele defecte pe `fix-serii`:

1. **`rejectWhyKey` → `lx.day.why.plain`** (firul (b), producătorul 2): fraza citată de Alin, cuvânt cu cuvânt. Nu cere nicio măsurătoare — e rezerva pentru „respinsă fără defect numit". `isMoment` ar fi adevărat (bradul e în lista de momente), zâmbetul e măsurat, dar funcția nu le consultă.
2. **`whyText` → `lx.why.noMoment`** („nu prinde un moment anume: nicio privire spre aparat, niciun zâmbet", `ro.ts:2919`): pe `fix-serii`, garda de la `whyText.ts:128–131` cere doar `bestSmile < 0,6` și absența notelor `smiling`/`lookingAtCamera`. Dar nota `smiling` cere `bestSmile ≥ 0,6` (`src/core/contentNotes.ts:121`) și nota `lookingAtCamera` cere `eyeContact ≥ 0,6` (`contentNotes.ts:119`) — iar **`eyeContact` nu există pe calea ML Kit de pe telefon** (antetul `contentNotes.ts`: „absent pe calea ML Kit"). Deci un copil care zâmbește 0,45 și privește aparatul produce note `[]` (măsurat, cazul D) și fraza iese cu ambele afirmații false. Pe cazul F, propoziția produsă e literalmente: „Cred că n-ai păstra-o: nu prinde un moment anume: nicio privire spre aparat, niciun zâmbet."

**Starea commitului `0239cd80`** („fetița cu pisica"): verificat cu `git merge-base` — **nu e strămoș al capului `fix-serii`**; există doar pe `redesign-c`. Acolo repară drumul 2 (garda cere absențe măsurate `noSmile` + `lookingAway`/`eyesDown`, plus înclinarea spre păstrare la zâmbet blând). **Drumul 1 nu e atins de commit pe nicio ramură** — fraza citată de Alin supraviețuiește reparației, pe ecranele Zile și Curățenia săptămânală.

---

## 4. CORECȚIA MINIMĂ

Două schimbări mici, fiecare la sursa ei; niciuna nu atinge ponderi, praguri de scor sau setul de evaluare.

**C-1. Măsurătoarea de focus nu se mai pronunță când fața e prea mică să vorbească pentru subiect.**
În `scoreFocusAndBokeh` — `src/workers/faceAnalysis.worker.ts:671–686` și geamănul `android/app/src/main/java/com/luminculler/app/plugins/ImageMath.kt:487–501` — când cea mai mare față e sub o arie minimă de judecată (propus: `maxFaceArea < 0,02`, constantă nouă lângă `MIN_SUBJECT_FACE_AREA` în `src/core/subjectProminence.ts`, folosită de ambele porturi), funcția întoarce `subjectInFocus: undefined` (ca azi pentru regiuni nemăsurabile), nu `false`. Principiul e deja al fișierului: „absent (nemăsurabil) rămâne neutru, nu penalizat" (`photoVerdict.ts`, comentariul de la `subjectConfirmedOutOfFocus`). Efecte, toate măsurate în harness pe forma „câmp absent": cazul declanșator 37 → **53, selectată** (marja de moment); cazul cunoscut 95 → **97, selectată**; cazul cu zâmbet mare 99 „de decis" → **99, selectată**. Ce NU se schimbă: planul apropiat cu focus fals real rămâne defect și „de decis" (C3: 72, neschimbat — fața mare nu intră sub prag); poza chiar mișcată rămâne prinsă de defectul de claritate (C4: motivul numit rămâne „mișcată"); trăsătura de scor pentru fețe mari e neatinsă; **cele 42 de cazuri nu setează niciunul `subjectInFocus`** și nicio față mică nu e subiect unic acolo → podelele testului de evaluare nu se mișcă. Consumatorii reparați dintr-un foc: poarta din `decidePhotoStatus`, defectul numit, stâlpii verdictului, `blurryClean`, reducerea din alegerea de serie (`groupSelection.ts:151`).

**C-2. `rejectWhyKey` nu mai spune „niciun subiect, niciun moment" unei poze cu oameni, zâmbet sau moment.**
În `src/lumin/reasons.ts:59–64`: dacă nu există motiv rău ȘI poza are semn de moment/persoană (`isMoment(p)` sau `bestSmile ≥ 0,3` sau `faceCount > 0 && allEyesOpen`), rezerva devine cheia cinstită existentă ca text în `whyText` — se adaugă `lx.day.why.noDefect` RO+EN cu textul „nu văd un cusur anume, doar un scor mai mic decât al celorlalte poze" (același text ca `lx.why.peopleFallbackDrop`). `lx.day.why.plain` rămâne doar pentru respinse fără oameni, fără zâmbet, fără moment și fără defect — singurele la care poate fi adevărată. O funcție, o condiție, două chei.

**C-3 (de adus pe `fix-serii`, deja scris pe `redesign-c`).** Garda `noMoment` din `whyText.ts:128–131` în forma din `0239cd80` (absențe măsurate, nu pragul de 0,6 + note absente). Pe `fix-serii` lipsește cu totul; fără ea, drumul 2 rămâne deschis chiar după C-1/C-2.

Ce am respins ca ne-minim: ridicarea marjei de moment sau a pragurilor 65/35 (mișcă tot setul de evaluare), ponderi noi pentru `subjectProminence` (nu e vinovatul), prag de zâmbet mai mic în `contentNotes` (0,6 e folosit și ca motiv bun; C-2/C-3 repară frazele fără să-l mute).

---

## 5. CAZURILE DE TEST

Fixture nou, în formatul celui de 42: **`val25-S3.fixture.json`** (lângă acest raport) — 6 cazuri, semnalele exacte rulate în harness, cu scorul/statutul măsurate azi și așteptate după corecție:

| Caz | Azi (măsurat) | După corecție (așteptat) |
|---|---|---|
| C1 cadrul declanșator (necunoscut, față mică, focus fals) | 37, de decis | 53, **selectată** |
| C2 același cadru, copil cunoscut | 95, de decis | 97, **selectată** |
| C3 plan apropiat, focus fals real (gardă) | 72, de decis, defect numit | **neschimbat**: 72, de decis, defect numit |
| C4 cadru întreg chiar mișcat (gardă) | 17, de decis, motiv „mișcată" | 28, de decis, motiv „mișcată" — rămâne ne-selectat |
| C5 cunoscut, zâmbet 0,85, focus fals | 99, de decis | 99, **selectată**, fără defect numit |
| C6 `rejectWhyKey` pe semnalele C1 | `lx.day.why.plain` | nu `plain` (cheia cinstită nouă); `plain` rămâne la respinse fără oameni/zâmbet/moment |

Podelele existente rămân: testul de evaluare cu cele 42 nu își schimbă nicio cifră (niciun caz nu setează `subjectInFocus`; verificat programatic), iar siguranța oamenilor rămâne 0 respingeri — corecția nu poate decât ridica statutul unor poze cu oameni din „de decis" în „selectată", nu poate respinge nimic nou.

## Limite declarate

Reconstrucția cazului din filmare e la nivel de semnale (zâmbet 0,45, claritate 52, ISO 500 — valori realiste de interior, nu măsurate din poza lui Alin); scorul reprodus e 37, iar 45 se obține cu semnale puțin mai bune pe aceeași cale — calea e identificată prin izolări, nu prin potrivirea exactă a cifrei. Modelul învățat și statisticile bibliotecii de pe telefonul lui Alin nu sunt accesibile de aici; simularea de învățare e construită de mine și e marcată ca atare. Pe telefon, `eyeContact` lipsește structural (ML Kit), deci jumătatea „nicio privire" a frazei nu poate fi verificată de aplicație pe calea nativă — orice frază despre privire trebuie să ceară semnalul, nu absența lui.

---

# PARTEA D — C-4, importul O(N²): măsurarea și forma sigură (S4)

# Valul 16, Partea D — C-4: importul O(N²), măsurarea costului real și forma cea mai sigură de reparat

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Cod judecat: `origin/claude/fix-serii` la `fe3d07df` (`src/core/importPipeline.ts`, `src/lumin/galleryReader.ts`, `src/core/alreadyImported.ts`, `src/core/scoreThresholds.ts`).
**Zero modificări în repo** (harness temporar de măsurare, șters după rulare; `git status` curat).

**Metoda măsurării:** harness pe baza reală Dexie a aplicației (fake-indexeddb, Node, celula aceasta), înregistrări sintetice realiste (poze cu `dHash` aleator de 64 de biți, `capturedAt` întins uniform pe ~3 ani, ~85% negrupate după grupare, `lqip` ~160–320 de caractere), pachete de 40 (treapta de mijloc a cititorului: 24/40/64 după RAM, `galleryReader.ts:34`). Fiecare trecere de mai jos e codul real sau replica lui verbatim: trecerea B e funcția reală exportată `readLibraryScores()`; trecerile A, C, D, E replică rând cu rând `importPipeline.ts:1164-1169`, `:1292-1310`, `:1547-1550`, `:1664-1666` (funcțiile interne `hashBitsOf`/`hammingBits` sunt neexportate — copiate exact). Validare: la 5.000 am rulat suma exactă, pachet cu pachet (125 de pachete), nu doar eșantioane. **Limita declarată:** fake-indexeddb umflă scanările pe index (mai ales trecerea B); timpii absoluți de mai jos sunt „pe harness". Numărătorile (vizite de înregistrări, comparații) sunt exacte și independente de mediu; legea de creștere e concluzia, constanta de pe telefon rămâne de confirmat pe dispozitiv (aceeași limită ca la C-4 în valul 15).

---

## 1. CIFRELE

### 1.1 Cele cinci treceri, verificate în codul curent (neschimbate din valul 15)

Cititorul (`src/lumin/galleryReader.ts:404`) apelează `runImport` o dată per pachet de 24/40/64 de poze. În fiecare apel, `importFiles` (`src/core/importPipeline.ts`) face, pe lângă munca liniară per poză:

| # | Trecerea | Locul | Ce face, per pachet |
|---|---|---|---|
| A | Scanarea bibliotecii pentru duplicate deja importate | `importPipeline.ts:1162-1171` | `db.photos.each(...)` peste TOATE înregistrările, construiește de la zero `libraryIndex` (URI-uri + nume+dimensiune) |
| B | Scorurile bibliotecii pentru praguri | `importPipeline.ts:1233` → `readLibraryScores()` `:189-190` | `db.analyses.orderBy('aiScore').keys()` — toate cheile, sortate |
| C | Amprentele bibliotecii, re-citite și re-parsate | `importPipeline.ts:1292`, `:1304-1310` | `db.photos.orderBy('dHash').keys()` + parsarea fiecărui șir în formă numerică |
| D | „Există o pereche în bibliotecă?" per poză nouă | `importPipeline.ts:1547-1550` | `libraryBits.some(hammingBits ≤ 14)` — scanare peste toată biblioteca, pentru fiecare poză din pachet |
| E | Candidații vechi de grupare | `importPipeline.ts:1664-1666` | `db.photos.where('groupId').equals('').toArray()` — materializează TOATE înregistrările negrupate, filtrul (fereastră ±2 zile / amprentă identică) se aplică abia după, în JS |

### 1.2 Numărătorile exacte (independente de mediu)

La o citire completă de N poze în pachete de 40, biblioteca crește de la 0 la N, deci fiecare trecere A/B/C vizitează în total Σ L_k = 40·(0+1+…+(N/40−1)) înregistrări:

| Mărimea galeriei | Vizite de înregistrări per trecere (A, B, C) | Înregistrări materializate la E (≈85% negrupate) | Comparații Hamming la D |
|---|---|---|---|
| 5.000 | 310.000 | ≈263.000 | **12.331.304** (numărate în rularea exactă) |
| 20.000 | 4.990.000 | ≈4.240.000 | ≈197.000.000 |
| 30.000 | 11.235.000 | ≈9.550.000 | ≈443.000.000 |

- Comparațiile Hamming: teoria dă N²/2 (12,5M / 200M / 450M); numărătoarea reală e cu ~1,5% mai mică, pentru că `.some()` se oprește la prima pereche sub pragul de 14 biți (la L=30.000 am numărat 1.141.506 comparații per pachet, din maximul de 1.200.000). Valoarea din valul 15 (~450M la 30.000) e aritmetic corectă.
- Cu pachete de 24 (telefoane cu RAM puțin, exact publicul slab): vizitele per trecere la 30.000 urcă la **18,7 milioane**; cu pachete de 64 scad la 7,0 milioane. Termenul Hamming nu depinde de pachet: ~443M la orice treaptă.
- După filtru, trecerea E lasă foarte puțini candidați reali (măsurat: 9 la densitatea de 5.000, ~48 la 30.000, pe întindere de 3 ani) — costul ei e materializarea, nu rezultatul.

### 1.3 Timpii măsurați (harness; suma exactă la 5.000, mediane ×3 la platouri mari)

**Citire completă de 5.000 de poze — totalul trecerilor, sumat pachet cu pachet: 19,5 s**, din care:

| Trecerea | Timp total la 5.000 | Pondere |
|---|---|---|
| B — scorurile bibliotecii | 7,45 s | 38% |
| A — scanarea pentru duplicate | 5,21 s | 27% |
| C — amprentele re-citite + re-parsate | 3,97 s | 20% |
| E — negrupatele materializate | 2,71 s | 14% |
| D — comparații Hamming | 0,17 s | 1% |

**Costul unui singur pachet, la bibliotecă mare (mediane din 3 rulări):**

| Biblioteca L | A | B | C | D | E | Total per pachet de 40 |
|---|---|---|---|---|---|---|
| 15.000 | 817 ms | 3.494 ms | 596 ms | 10 ms | 388 ms | **≈5,3 s** |
| 30.000 | 1.414 ms | 10.061 ms | 1.304 ms | 72 ms | 789 ms | **≈13,6 s** |

**Extrapolarea la 20.000 / 30.000** (legea pătratică exactă aplicată totalului măsurat la 5.000, constante per vizită neschimbate — marginea de jos; costul per cheie al trecerii B a crescut pe harness între L=15.000 și L=30.000, deci B poate adăuga până la ~1,4× peste):

| Galerie | Total treceri (harness) | Cost mediu per poză |
|---|---|---|
| 5.000 | **19,5 s** (măsurat exact) | 3,9 ms |
| 20.000 | ≈312 s (~5 min) | 15,6 ms |
| 30.000 | ≈703 s (~12 min) | 23,4 ms |

Pe telefon, costul per vizită în IndexedDB real e mai mic decât în fake-indexeddb (mai ales la B), deci totalurile reale vor fi mai mici — dar **costul per pachet crește liniar cu biblioteca în orice mediu**: la 30.000, fiecare pachet de 40 de poze plătește o trecere completă peste 30.000 de înregistrări de patru ori, plus ~1,14 milioane de comparații. Asta înseamnă ezitări vizibile per pachet în timpul citirii și consum de baterie pe toată durata ei (citirea de 30.000 e oricum lungă — aplicația însăși bugetează ~40 de poze/minut, `galleryReader.ts:524`).

### 1.4 Verdictul pe creștere

**Pătratic măsurat, nu doar teoretic** — în numărători exact (comparațiile numărate la 5.000 = N²/2 − 1,5%; vizitele sunt N²/(2·pachet) prin construcție) și în timp pe harness (totalul exact la 5.000 + costul per pachet crescând ~liniar cu L la platouri). Costul mediu per poză crește liniar cu N (3,9 → 15,6 → 23,4 ms), deci totalul crește pătratic.

**O corecție la accentul din valul 15:** termenul spectaculos ca număr (450M de comparații Hamming) e, după optimizarea deja existentă pe formă numerică (`importPipeline.ts:1030-1076`, XOR + numărare de biți, ~14 ns/comparație măsurat), doar **~1% din timpul trecerilor**. Costul real stă în cele patru re-scanări Dexie per pachet (A+B+C+E = 99%). Orice reparație care atacă doar Hamming-ul nu mișcă aproape nimic; reparația bună elimină re-scanările.

### 1.5 Restul importului (ce nu e C-4)

Munca per poză (`processOne`: decodare, miniatură, analiza ușoară/grea, scrieri) e liniară — atinge doar poza ei și structuri locale lotului (`seen` și `hashes` sunt ale lotului; `groupPhotosByHash` rulează în worker pe lot + candidații E, puțini la întindere realistă). Două piese dependente de bibliotecă, dar ieftine și în afara C-4: filtrele pe `store.photos` din cititor (`galleryReader.ts:411-414`, în memorie, ~11M de vizite RAM la 30.000 — sub o secundă în total) și `db.persons.toArray()` per pachet (tabel mic). **Cazul-limită declarat:** o bibliotecă trasă aproape toată în ±2 zile (un eveniment descărcat dintr-o dată) face candidații E ≈ toate negrupatele, iar gruparea din worker devine ea termenul pătratic dominant — reparația de mai jos nu înrăutățește cazul (filtrul rămâne același), dar nici nu-l rezolvă; e separat de C-4.

---

## 2. FORMA CEA MAI SIGURĂ DE REPARAT — indexul de sesiune

### 2.1 Forma

Un **index de sesiune al bibliotecii**, construit O SINGURĂ DATĂ la începutul citirii complete, predat lui `importFiles` ca parametru opțional și actualizat incremental de `importFiles` însuși, din propriile rezultate persistate. Când parametrul lipsește (importurile manuale: selector de fișiere, „Trimite către Cherrypic"), codul rămâne exact cel de azi — risc zero pe drumurile care nu sunt citirea completă.

Conținutul indexului (oglinda exactă a celor patru citiri):
1. `libraryIndex` — structura existentă din `alreadyImported.ts` (`uris` + `namesAndSizes`); primitiva de actualizare incrementală **există deja și e exportată**: `addToLibraryIndex` (`alreadyImported.ts:64`).
2. `scoresSorted: number[]` — scorurile `aiScore`, **sortate crescător**: `deriveThresholds(sortedScores)` (`scoreThresholds.ts:161`) citește pozițional (cuantile + numărări binare), deci ordinea e parte din contract; menținerea se face prin inserție binară per poză persistată.
3. `hashBits: HashBits[]` + `oddHashes: string[]` — forma numerică a amprentelor, adăugate per poză persistată (aceeași parsare `hashBitsOf` de azi).
4. `ungrouped: Map<id, PhotoRecord>` — înregistrările negrupate, pentru trecerea E.

**Invarianții de identitate** (ce trebuie să fie adevărat ca rezultatele să fie identice bit cu bit):
- La începutul fiecărui pachet, conținutul indexului ≡ conținutul bazei la același moment. Azi, citirile A/B/C văd baza de dinaintea pachetului curent (pozele pachetului se persistă abia în timpul lui) — indexul de sesiune actualizat doar la final de pachet, din scrierile confirmate, păstrează exact asta.
- Pragurile se derivă din scorurile de dinaintea pachetului (contractul e scris în cod, `importPipeline.ts:1228-1232`: fixe pe durata lotului, ca rezultatul să nu depindă de ordinea fișierelor). `deriveThresholds` e sincron la începutul lui `importFiles`, înainte de orice inserție a pachetului curent — mutațiile ulterioare ale tabloului nu-l ating.
- Trecerea D e o verificare de existență (`.some(...)` boolean) — ordinea amprentelor nu schimbă rezultatul.
- Trecerea E: azi lista iese în ordinea indexului Dexie (`groupId=''`, apoi cheia primară `id` crescător) și intră în `groupPhotosByHash` după pozele lotului. Pentru identitate, lista din cache se filtrează cu ACELAȘI predicat și se sortează după `id` înainte de predare.
- Gruparea scrie `groupId` pe membri; `importFiles` însuși calculează rezultatele, deci el actualizează cache-ul E (scoate membri grupați) în același loc în care azi scrie în bază.

**Verificare de siguranță la fiecare pachet (auto-vindecare):** la începutul lui `importFiles` cu sesiune, un `db.photos.count()` (O(1)) se compară cu numărul urmărit de index; la nepotrivire (scriere externă în timpul citirii: restaurare de backup, ștergere în masă), sesiunea se aruncă și pachetul merge pe citirile de azi. Costul verificării e neglijabil; limita cazului „înlocuire fără schimbare de număr" e declarată la riscuri.

### 2.2 Pașii, în ordine

**Pasul 0 — Oracolul de identitate (înainte de orice schimbare).**
Un test de aur: bibliotecă însămânțată (~600 de poze: rafale, duplicate exacte, amprente „ciudate" neparsabile, poze fără `capturedAt`), apoi 3 apeluri `importFiles` consecutive ca în citire, cu instantaneu după fiecare: partiția deja-importat/nou, pragurile derivate, steagurile `heavy`/`inLibrary` per poză, rezultatul grupării (grupuri + cel mai bun cadru), starea finală a bazei (`groupId`, statusuri). *Testul:* instantaneul e identic la două rulări pe cod NEMODIFICAT. *Punct de oprire:* dacă oracolul nu e determinist pe codul de azi, se oprește totul — nu se construiește pe un oracol instabil.

**Pasul 1 — Indexul de duplicate (trecerea A) pe sesiune.**
Obiectul de sesiune cu componenta 1; construit o dată în cititor; `importFiles` îl folosește în loc de `db.photos.each` când îl primește și îl actualizează în calea existentă de persistență confirmată (`persistedWrites`/`remember`). Eșecul construirii = fără sesiune (comportamentul de azi, fail-open ca azi). *Riscul:* o poză persistată dar neînregistrată în index ar putea fi reimportată ca duplicat într-un pachet ulterior. *Testul:* după fiecare pachet din oracol, `libraryIndex` din sesiune ≡ `buildLibraryIndex` construit proaspăt din bază (egalitate de mulțimi), inclusiv cu pachete în care unele poze eșuează la persistență; instantaneul de aur neschimbat. *Oprire sigură:* parametrul opțional se scoate din cititor → totul revine la citirea per pachet.

**Pasul 2 — Pragurile din scorurile de sesiune (trecerea B).**
Componenta 2 (inserție binară la persistența analizei). `importFiles` derivă pragurile din tabloul de sesiune când îl are; `readLibraryScores()` NU se schimbă (are alți consumatori — vezi §3). *Riscul:* un scor inserat greșit (ordine, duplicat la reluarea unui pachet) mișcă cuantilele. *Testul:* după fiecare pachet, tabloul de sesiune ≡ `readLibraryScores()` (egalitate ca secvență, nu doar ca mulțime); pragurile din oracol identice. *Oprire sigură:* independent de pasul 1 — fiecare componentă are steagul ei de folosire.

**Pasul 3 — Amprentele de sesiune (trecerile C + D, partea de re-citire).**
Componenta 3; `importFiles` sare peste `orderBy('dHash').keys()` + parsare când sesiunea e prezentă; scanarea `.some()` rămâne, dar peste tabloul din RAM. *Riscul:* o amprentă persistată fără actualizarea tabloului scapă verificarea de pereche → o poză care continuă o serie veche nu primește analiza grea. *Testul:* după fiecare pachet, mulțimea de amprente din sesiune ≡ cea din bază; steagurile `inLibrary` din oracol identice. *Oprire sigură:* steag propriu, ca mai sus.

**Pasul 4 — Candidații de grupare din cache (trecerea E).**
Componenta 4; filtrul identic (`batchHashes` / fereastra ±2 zile / `capturedAt` lipsă), sortare după `id`, apoi `bulkGet`-ul de analize rămâne ca azi (e țintit, pe puțini). Cache-ul se actualizează la persistență (adaugă negrupatele noi) și după grupare (scoate membri grupați), în locurile unde `importFiles` scrie azi rezultatele. Plus verificarea de număr de la §2.1. *Riscul:* cea mai delicată componentă — o înregistrare rămasă în cache după ce a fost grupată/ștearsă în altă parte ar putea fi oferită ca candidat; analizele lipsă o filtrează oricum (`bulkGet` → `null` → sărită, ca azi), iar gruparea nu poate lega o poză ștearsă pentru că membrul trebuie să existe la `bulkGet`-ul final. *Testul:* după fiecare pachet, lista filtrată din cache ≡ interogarea Dexie de azi (egalitate profundă, inclusiv ordinea); grupurile din oracol identice. *Oprire sigură:* steag propriu; trecerea E poate rămâne pe baza de date chiar dacă 1–3 sunt active.

**Pasul 5 (opțional, separat, doar dacă mai e nevoie) — tăierea scanării Hamming.**
După pașii 1–4, singurul termen pătratic rămas e scanarea D în RAM (~443M de comparații la 30.000, ~14 ns fiecare pe harness ≈ 6 s răspândiți pe toată citirea — probabil sub pragul de durere). Dacă măsurarea pe telefon spune altfel, forma exactă e împărțirea amprentei în 15 segmente (principiul sertarelor: distanță ≤14 ⇒ cel puțin un segment identic), cu verificare prin `hammingBits` a candidaților — rezultat identic prin construcție. *Testul:* test de proprietate contra forței brute, pe seturi aleatoare + adverse (perechi exact la distanța 14/15). Nu se face fără măsurarea care îl cere.

### 2.3 Ce devine costul după pașii 1–4

Construirea indexului: o trecere O(N) o dată pe sesiune (≈ costul unui singur pachet de azi la biblioteca finală). Per pachet: inserții O(pachet) + verificarea de număr O(1) + scanarea D în RAM. Totalul trecerilor pe o citire de 30.000 scade de la ~45M de vizite IndexedDB + ~9,5M de materializări la **o singură trecere** de ~30.000, plus termenul Hamming în RAM (pasul 5 îl poate elimina și pe el).

---

## 3. CE NU TREBUIE ATINS

- **`src/core/db.ts`** — schema și indexurile. Reparația nu cere niciun index nou și nicio migrare; tocmai de aceea e sigură.
- **`readLibraryScores()` ca funcție** — o consumă și `store.ts:4176` și `:4330` (re-derivarea pragurilor la schimbarea severității, din UI). Acele drumuri rămân pe citirea din bază; doar calea de import primește alternativa de sesiune.
- **`deriveThresholds` / `scoreThresholds.ts`** — logica pragurilor nu se schimbă; se schimbă doar proveniența tabloului de intrare, cu egalitatea dovedită prin test.
- **`hashCompare.worker.ts`, `groupSelection.ts`, pragurile din `twoStagePlan.ts`** (14/24 biți) — semantica grupării rămâne neatinsă.
- **`processOne`, StageOne, drumurile native** — munca per poză nu e problema și nu se atinge.
- **`quickDuplicateScan`, `hashBatchSuspects`** — locale lotului, cost liniar, neatinse.
- **Logica de reluare a cititorului** (`known`/`missing`, jurnalul de încercări) — sesiunea se construiește după calculul lui `missing` și moare cu sesiunea de citire; reluarea construiește una nouă, o dată.
- **Importurile manuale** (selector, „Trimite către Cherrypic", `modernPhone.ts`) — nu primesc sesiune în această tură; comportamentul lor rămâne cel de azi, bit cu bit.

## 4. RISCURI (rezumat) ȘI EFORT

- Riscul principal e **divergența tăcută** index–bază (o scriere ratată în actualizare). E conținut prin: actualizarea numai din persistențe confirmate, egalitatea index≡bază asertată în teste după fiecare pachet, verificarea de număr cu auto-vindecare la fiecare pachet și steaguri separate per componentă (fiecare pas poate fi oprit independent, fără chirurgie).
- Rezidual declarat: o scriere externă care înlocuiește înregistrări fără să schimbe numărul, în timpul citirii, scapă verificării de număr. Fereastra e mică (importurile sunt serializate prin garda `activeCancelToken`; restaurarea de backup în timpul unei citiri active e un gest contradictoriu), iar consecința maximă e o partiție/prag dintr-un pachet calculate pe o fotografie veche — nu pierdere de poze. Dacă nu e acceptabil, verificarea poate include și suma `updatedAt`-urilor maxime, dar asta adaugă o citire — decizia e a lui Claude, cu compromisul scris aici.
- Cazul-limită de la §1.5 (bibliotecă concentrată în ±2 zile) rămâne: gruparea din worker e pătratică în acel caz și înainte, și după. Nu e C-4; se măsoară separat doar dacă Alin are un asemenea eveniment în galerie.
- **Efort total estimat: mediu** — pașii 0–4, câte o componentă pe pas, fiecare cu testul lui de egalitate; partea grea e oracolul de la pasul 0 și cache-ul E de la pasul 4. Pasul 5 e separat și condiționat de măsurare. Nicio migrare de bază, niciun drum manual atins.
