# Raport integrat — Valul 18 (Primele 10 minute pe curat, fețele mici, ziua 2 și ziua 7, pregătirea pentru Play)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod: `origin/claude/redesign-c` la `1e5febc5` (conținutul aplicației = `7acf5de4`)
**Zero modificări în repo.** Structura: primele 10 constatări, apoi A (instalarea curată), B (fețele mici), C (ziua 2/7), D (pregătirea Play).

---

## PRIMELE 10 CONSTATĂRI P0/P1

1. **[A · P1] Singurul blocaj mare rămas din primele 10 minute nu mai e așteptarea, ci schimbarea tăcută.** Prima privire fără CLIP funcționează (intervalul mort de ~1–2,5 minute a dispărut, verdictele curg din primele pachete), iar pe setul de evaluare CLIP-ul, la valorile lui tipice, nu mișcă niciun verdict. Dar în cod există un **rescore unic care rulează și la utilizatorul nou, imediat după prima trecere CLIP, și re-hotărăște toate deciziile AI** — plus motive care se nasc abia cu CLIP („oamenii sunt departe"). **Niciun anunț nu spune că pozele au fost re-judecate**; singurul anunț vorbește despre căutarea în cuvinte. Omul vede alte cifre pe poze deja văzute, fără explicație. Plasele țin direcțiile periculoase (oamenii nu cad din „păstrat"; copiii nu-și schimbă statutul în niciun interval) — dar tăcerea e problema.
2. **[A · verificat] Reparațiile D1–D10 din valul 17 sunt toate în cod**, una câte una, cu o singură jumătate de măsură: întrebarea de baterie (D6) stă doar pe drumul din cardul primei priviri; butonul echivalent din Curățenie pornește citirea întreagă direct, fără întrebare.
3. **[B · verdict] Căutarea pe bucăți rămâne 3×3 la 40% — variantele 2×2 sunt mai proaste, nu mai ieftine în mod util.** Geometria: bucata mărește fața de 2,5 ori liniar; limita de detecție coboară de la o față de 6,3–9,4% din cadru la **2,5–3,75%** — adică de la „omul umple cadrul" la „omul umple jumătate de cadru", exact banda raportată de Alin. 2×2 la 50% taie fețele de pe cusături; 2×2 la 60% cedează jumătatea de sus a benzii ca să economisească 5 apeluri la ~5% din poze. Costul: ~9 ori etapa de fețe, doar pe pozele cu oameni etichetați și fără fețe (~2–8% dintr-o galerie) → ordinul +5–10% pe citire, în cazul rău (estimare din structură).
4. **[B · limită] Banda țintă a fețelor mici (2,5–7% din cadru) nu e reprezentată în niciun set de evaluare** — verdictul pentru ea e geometric, nu măsurat pe detecții. Candidații reali ai recăutării în seturi: 2 din 42, dintre care unul posibil fără nicio față vizibilă (cost cu câștig zero). Limitele se închid cu **o singură rulare pe telefon**: ~20 de poze reale în cadru întreg, cu și fără bucăți — rata de găsire, costul real (cronometrul există deja în Statistici) și rata de fals-pozitive pe bucăți mărite (riscul numit: globuri și decorațiuni citite ca fețe, la pragul implicit al detectorului).
5. **[C · P1] Ziua liniștită e tăcere totală — exact contra motivului declarat al aplicației.** Ambele notificări zilnice cer poze făcute azi sau în anii trecuți; restanța de hotărât nu produce niciun semn, deși „uitarea e problema" e motivul pe care aplicația însăși îl declară. Iar **linia de revenire există construită și testată, dar nu în aplicația vie**: singurul ei consumator e un ecran vechi, nerandat; intrarea vie nu o folosește. În ziua 2 fără poze noi, omul vede un erou gol. Amândouă sunt „construit dar nelegat" — efort mic.
6. **[C · P1] Ziua 7 nu există ca moment.** Proba de 7 zile se termină fără ca mijlocul ei să fi fost vizibil vreodată (cardul de final apare abia la ≤2 zile rămase); curățenia săptămânii e cheiată pe data fotografiei, nu pe săptămâna de folosire — arată identic în ziua 2 și în ziua 7; Pilotul e încă în umbră (pragul cere 14 zile) și nu lasă nicio urmă pe Azi pentru utilizatorul gratuit; nicio sinteză a primei săptămâni nu există pe nicio suprafață. Cele 8 recomandări din partea C sunt toate din categoria „construit dar invizibil".
7. **[D · blochează lansarea] Testarea închisă 12 testeri × 14 zile nu e pornită** (din ce se vede în repo) și conduce timpul de lansare: fiecare zi de întârziere mută lansarea cu o zi. În aceeași categorie, partea lui Alin: profilul de plăți (înaintea produselor, altfel abonamentele nu se activează), produsele în consolă (lista exactă e în partea D; codul e gata și exact, ID-urile corecte, cel greșit ocupat nu apare nicăieri în cod) și testul de plată pe pista internă (procedura e scrisă pas cu pas).
8. **[D · P1] Videourile declarațiilor lipsesc ca pregătire.** Declarația foto/video și cea de serviciu în prim-plan au în repo doar cerința notată într-un rând fiecare — niciun script de cadre, niciun material. Filmarea e a lui Alin, dar azi pornește de la zero; raportul include ce trebuie să arate fiecare, ca să nu pornească chiar de la zero.
9. **[D · P1] Capturile sunt pe designul vechi și titlul capturii 8 contrazice formularea aprobată.** Setul de 8 pe limbă există, complet și fără fețe reale, dar dosarul de încărcare însuși spune că se regenerează pe noul design înainte de publicare; iar titlul „100% pe telefonul tău" se apropie de afirmația interzisă „100% offline" și contrazice formularea aprobată („Totul rămâne pe telefon"). Decizia — setul vechi cu titlul corectat sau o sesiune nouă după verdictul pe design — e la Alin. **Pericol de documente, numit:** lista veche de verificare a magazinului contrazice fișa unică în două locuri (Data Safety și modelul Pro mort); formularele se completează doar din fișa unică — răspunsurile Data safety punct cu punct, scoase din codul real, sunt în partea D.
10. **[A/C · P2] Resturi mici, numite:** citirea întreagă tot așteaptă cei 89 MB, iar alegerea de rețea se schimbă doar din Setări, nu de pe ecranul de așteptare; anunțul cu estimarea de la prima atingere vorbește despre toată galeria, deși citirea care pornește e eșantionul; termenul pauzei de antrenament nu e spus pe ecran; minutul se ascunde exact în zilele cu treabă nouă și promite „galeria rămâne la zi" cu un număr de restanțe de ordinul miilor, la 10 pe zi — promisiune vizibil falsă.

---

---

# PARTEA A — Primele 10 minute pe instalare curată (V1)

# Valul 18, Partea A — Verificarea ca utilizator nou, pe instalare curată

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod verificat: `origin/claude/redesign-c` la **`1e5febc5`** (codul aplicației = `7acf5de4`; peste el e doar commitul cu cerința valului 18) · **Zero modificări în repo** (harnaș temporar de măsurare, șters după rulare; `git status` curat la final).
Metoda, declarată: (1) instalare curată măsurată în montarea obișnuită — build de producție din capul curent, Chromium, emulare Pixel 7, CPU ×4, profil complet gol (rezultate brute: `~/workspace/val11-build/results/w21-fresh.json`); citirea galeriei e nativă (Android), deci în navigator drumul se măsoară până la ușa citirii, iar restul e citit din cod; (2) întoarcerile de verdict măsurate pe lanțul real de decizie (`ContextEngine.predict` → `decidePhotoStatus`), pe setul de evaluare (42 de cazuri + 6 de copii), cu stările CLIP declarate mai jos.

---

## 1. Reparațiile D1–D10 din valul 17: toate sunt în cod

| # | Verdict | Dovada |
|---|---|---|
| D1 (proba nu consumă luna gratuită) | **REPARAT** | `src/state/store.ts`, `settleFreeCleanup`: `if (!used \|\| sampleOnlyLibrary()) return;` — luna se scrie doar după citirea întreagă acceptată. |
| D2 (proba nu arde oferta zilei) | **REPARAT** | `src/state/store.ts` (chiuveta ștergerilor): oferta automată are condiția `!sampleOnlyLibrary()`. |
| D3 („Decid tot" pe cardul primei priviri) | **REPARAT** | `src/lumin/SampleFlow.tsx`: rândul de coadă al eșantionului (≥5 poze „de decis") cu ambele drumuri — „Decide tu" gratuit și mutarea în bloc poartată Pro; cheia `lx.sample.waiting` RO+EN. |
| D4 (pauza de antrenament cu termen) | **REPARAT** | `src/lumin/galleryReader.ts:65`: `TRAIN_PAUSE_MAX_MS = 3 * 60_000`; bucla iese și după 20 s cu aplicația în spate. |
| D5 (prima privire fără CLIP) | **REPARAT** | `galleryReader.ts` (~r. 291): dacă motoarele nu sunt gata, doar citirea întreagă se oprește (`readerBlock = 'engines'`); eșantionul pornește pe analiza de bază, CLIP vine prin `clipBackfill`. |
| D6 (bateria întrebată la citirea întreagă) | **REPARAT, cu ocolire** | `SampleFlow.tsx` (`full()`): la apăsare, restricția de baterie declanșează întrebarea cu drumul spre setări. **Dar** butonul echivalent din Curățenie (adăugat la D8) pornește citirea direct, fără întrebare — vezi blocajul B4. |
| D7 (notificările la citirea întreagă) | **REPARAT** | `galleryReader.ts:85` (`startFullRead`): permisiunea se cere acolo; în `FirstRun.tsx` nu se mai cere deloc. |
| D8 (cifra din Curățenie își spune baza) | **REPARAT** | `src/lumin/CleanScreen.tsx`: cât biblioteca e eșantion, cifra are subtitlul cu baza (`lx.clean.sampleBase`) și butonul principal pornește citirea întreagă. |
| D9 (antrenament: o invitație/sesiune, test de 8) | **REPARAT** | `galleryReader.ts`: pauza cere și `!trainingInvitedThisSession()`; testul: `FIRST_QUIZ_SIZE = 8` la prima dată, 16 după (`src/ui`/testul de gust, commit `ffb2c5e5`). |
| D10 (panoul spune mărimea reală) | **REPARAT** | `src/ui/PremiumPanel.tsx`: contextul folosește estimarea galeriei (`galleryReadEstimate`): „N citite din ~M poze". |

---

## 2. Timpul până la primele rezultate, fără CLIP

**Măsurat pe instalare curată** (profil gol, CPU ×4): prima deschidere → ecranul de bun venit în **1,9 s**; trecerea la pasul 2 e instantanee (~0,2 s). Pe web, pasul 2 oferă doar alegerea manuală (galeria nativă nu există în navigator) — timpul de citire propriu-zis nu se poate măsura aici; descompunerea de mai jos e din cod, declarată ca atare.

**Descompunerea drumului (din cod):**

| | Drumul vechi (înainte de `7acf5de4`) | Drumul nou |
|---|---|---|
| După atingerea „Citește toată galeria" | permisiunea de galerie → **poarta motoarelor**: alegerea rețelei + descărcarea CLIP (89 MB) + pregătirea modelului, și abia apoi lista galeriei | permisiunea de galerie → anunțul cu estimarea → citirea pornește imediat |
| Descărcarea de 89 MB, după conexiune | ~142 s la 5 Mbps · ~71 s la 10 Mbps · ~28 s la 25 Mbps · ~14 s la 50 Mbps | nu mai stă în drum; CLIP se descarcă în fundal, pe rețeaua aleasă |
| Cazul rău vechi | „Doar pe Wi-Fi" ales pe date mobile: prima privire aștepta **fără termen**, până la un Wi-Fi | dispărut pentru prima privire (rămâne doar la citirea întreagă, vezi B2) |
| Primele verdicte vizibile | după descărcare + tot eșantionul | după primele pachete ale eșantionului: primul pachet are 8 poze, apoi câte 16, cu pauze de 0,8 s între pachete la ecran aprins (`galleryReader.ts`: `FIRST_CHUNK = 8`, ritm de eșantion 16); jetoanele vii de pe ecranul de lucru arată fețe/zâmbete/scor poză cu poză, iar pozele apar pe Azi pe măsură ce pachetele se termină |
| Tot eșantionul (150) | aceeași analiză de bază, dar pornită târziu | ținta de proiect rămâne 2–3 minute (`SampleFlow.tsx:32`); la 150 de poze înseamnă ~0,8–1,2 s/poză cu pauze cu tot — timpul pe poză al analizei native nu e măsurabil din montarea de navigator |

**Concluzia:** timpul până la primul verdict a căzut de la „descărcare + tot eșantionul" (minute, cu caz fără termen) la „primele pachete ale eșantionului" (zeci de secunde, după ritmul din cod). Intervalul mort de dinaintea primei poze judecate a dispărut; ce rămâne e timpul de analiză propriu-zis, care curge vizibil, poză cu poză.

---

## 3. Când vine CLIP, verdictele se schimbă? (măsurat pe setul de evaluare)

### Ce face codul, întâi (citit)

- Trecerea CLIP (`src/lumin/clipBackfill.ts`) rescrie pe fiecare poză analizată fără CLIP: scorul estetic, etichetele rafinate, **scorul AI recalculat** și factorii lui, plus notele de conținut — și le împinge în ecran (`useStore.setState`). **Statutele nu le atinge** în bucla principală (comentariul din capul fișierului spune exact asta).
- **Două excepții care mișcă statute, amândouă tăcute:** (a) `rescueMisrejected()` — pozele respinse de AI la care CLIP vede oameni fără față detectată sau a căror „dublură" nu mai e sigură se întorc din „Nu păstrez" în „de decis"; (b) `rescorePhotos()` — o singură dată per instalare (cheia `cherrypic.rescore.v3`, deci **și la utilizatorul nou, imediat după prima trecere CLIP**), toate deciziile AI se re-hotărăsc cu analizele îmbogățite de CLIP; ce a hotărât omul e încuiat și nu se atinge (`lockedFromAutoDecision`).
- Motivele se pot schimba fără nicio schimbare de statut: nota „oamenii sunt departe" (`peopleFar`) se naște abia cu CLIP la pozele fără față detectată, iar factorii recalculați schimbă fraza de explicație.
- **Niciun anunț nu spune că pozele au fost re-judecate.** Singurul anunț de la finalul trecerii (≥50 de poze + motorul de text gata) vorbește despre căutarea în cuvinte, nu despre scoruri sau verdicte noi.

### Măsurarea (42 + 6 cazuri, lanțul real)

Stări comparate: fără CLIP (analiza din fixture) vs. cu CLIP la (i) valorile de mijloc ale modelului (trăsătura estetică 0,5, calitatea CLIP 0,6 — chiar mediile cu care modelul completează trăsăturile lipsă), (ii) extremele scalei (ambele trăsături CLIP la 0, apoi la 1 — marginea posibilului, nu o predicție).

- **La valorile de mijloc: 0 întoarceri de verdict și 0 puncte mișcate, pe toate cele 48 de cazuri** (diferența maximă de scor: 0). Dacă CLIP judecă o poză „obișnuit", nimic nu se schimbă — completarea trăsăturilor lipsă se face chiar la mediile astea.
- **Capacitatea de mișcare a scorului e mare:** la extreme, scorul se poate mișca median +25 în sus și −49 în jos (maxime: +51/−59). **34 din cele 42 de cazuri au intervalul de scor trecând măcar un prag** (65/35), deci pot fi întoarse de un CLIP care le judecă hotărât altfel decât baza; la copii, 5 din 6 au intervalul peste un prag.
- **Dar întoarcerile reale sunt îngrădite de plase:** la extreme, cazurile cu oameni se mișcă aproape numai între „păstrat" și „de decis" (niciun caz de familie nu cade direct în „respins" — porțile de siguranță țin); căderile până la „respins" apar doar la poze fără oameni (mâncare, capturi, noapte). **La copii (cele 6 cazuri): nicio întoarcere de statut în tot intervalul** — statutele rămân „de decis" la orice valoare CLIP, porțile de focus țin; se mișcă doar scorul (până la ±50).
- **Câștigătorii seriilor nu se schimbă:** pe seriile din fixture, aceeași poză câștigă la scorul de bază, la minim și la maxim (alegerea din serie cântărește mai multe semnale, nu doar scorul AI).
- **Gol de acoperire, declarat:** setul de evaluare nu are niciun caz „om văzut doar de CLIP" (0 fețe, fără etichete de oameni, dar om în cadru) — singura clasă la care CLIP schimbă ramura de siguranță și naște motivul „oamenii sunt departe" din nimic. Pe fixture, pozele fără fețe dar cu oameni au deja eticheta „child", deci efectul nu e măsurabil aici; el există în cod și pe telefon va apărea exact la pozele din spate/departe.

### Judecata: derutează?

Parțial, și anume prin **scoruri și motive, nu prin verdicte în masă**. Ce vede omul care revine după descărcarea CLIP: numere diferite pe poze deja văzute (scorul e afișat în sortare și pe jetoanele de lucru), explicații care spun altceva decât în prima zi, câteva poze întoarse din „Nu păstrez" în „de decis" (salvarea) și — o dată, la rescore — decizii AI re-hotărâte. Nimic din toate astea nu e anunțat; singura urmă e anunțul despre căutare. Pentru un utilizator care și-a făcut o părere în primele 10 minute („pe asta a zis 45, pe asta a păstrat-o"), schimbarea tăcută a cifrelor subminează exact încrederea pe care prima privire a construit-o. Recomandarea concretă e la B1.

---

## 4. Blocajele rămase în primele 10 minute, în ordinea gravității

### B1 (P1) — Re-judecarea tăcută de la venirea CLIP
Descrisă complet la §3: scoruri recalculate pe toate pozele văzute, motive noi, salvări din „Nu păstrez" și un rescore unic care re-hotărăște deciziile AI — fără niciun cuvânt pentru om. **Propunere:** la finalul primei treceri CLIP, un anunț cinstit, o singură dată, în limbajul aplicației: câte poze au fost re-evaluate cu motorul mare și că unele scoruri s-au schimbat (anunțul existent despre căutare poate purta și asta); iar rescore-ul unic să nu ruleze peste o bibliotecă care e încă eșantion (să aștepte citirea întreagă sau să fie numărat în același anunț). Efort mic: textele există ca tipar (`lx.models.doneNotice`), condiția de eșantion există (`sampleOnlyLibrary`).

### B2 (P2) — Citirea întreagă tot așteaptă cei 89 MB, iar remediul e în Setări, nu pe loc
După eșantion, restul galeriei pornește doar la atingere și doar cu motoarele gata: cine apasă „Analizează toată galeria" pe date mobile, cu „doar pe Wi-Fi" ales (sau neales încă), ajunge pe ecranul de lucru la „Aștept să se descarce motoarele AI…" cu un singur buton: „Deschide Setări" (`lx.work.block.engines`). Starea e explicată, nu e o blocare tăcută — dar alegerea de rețea nu se poate face pe loc, iar pe Wi-Fi-only așteptarea e fără termen. **Propunere:** pe același ecran de așteptare, alegerea în loc: „Descarcă acum și pe date mobile (89 MB)" lângă butonul de Setări. Efort mic–mediu.

### B3 (P3) — Anunțul cu estimarea, la prima atingere, vorbește despre toată galeria; citirea care pornește e eșantionul
La `FirstRun.auto()`, anunțul spune „N poze, ~X minute" din estimarea galeriei întregi, dar citirea care urmează e prima privire de 150. Cardul de rezultat corectează peste 2–3 minute („Asta e proba… restul n-a fost încă sortat"), deci nepotrivirea e scurtă — dar primul mesaj pe care îl primește omul promite drumul întreg. **Propunere:** anunțul să numească proba („încep cu cele mai noi 150 de poze; restul, la cererea ta"), estimarea întreagă rămânând pentru apăsarea citirii întregi. Efort mic (un text condiționat de `sampleLimit`).

### B4 (P3) — Drumul din Curățenie spre citirea întreagă sare întrebarea de baterie (D6 pe jumătate)
Întrebarea de baterie de la D6 stă doar în `SampleResultCard.full()`; butonul echivalent din Curățenie (adăugat la D8) cheamă `startFullRead()` direct. Același gest, două comportamente: de pe card ești întrebat, din Curățenie citirea pornește și poate muri în fundal pe telefoanele cu restricție. **Propunere:** verificarea să se mute în `startFullRead` însuși, ca orice drum să o treacă. Efort mic.

### B5 (P3) — Pauza de antrenament are termen, dar termenul e de 3 minute în față / 20 s în spate, neanunțat pe ecran ca durată
Reparația D4 funcționează, dar omul care se uită la ecranul de lucru vede „pauză de antrenament" fără să știe că citirea pornește singură în 3 minute; iar cel care a pus telefonul în buzunar o are pornită după 20 s — corect, dar oferta de antrenament pe care a ratat-o rămâne doar pe card. Nu e un blocaj; e o notă de claritate. **Propunere (opțional):** rândul de pauză să spună „continuă singur în câteva minute". Efort minim.

---

## Concluzia părții A

Drumul primelor 10 minute e, după reparații, fără blocaje tari: D1–D10 sunt toate în cod, prima privire nu mai așteaptă nimic în afară de propria analiză, iar primele verdicte curg din primele pachete. Riscul principal rămas nu mai e așteptarea, ci **schimbarea tăcută de după**: CLIP, când sosește, re-judecă în liniște exact pozele pe care omul tocmai le-a văzut judecate — scorurile se mișcă mult (deși la judecata „obișnuită" a CLIP-ului nu se mișcă nimic), iar câteva verdicte se întorc prin salvare și prin rescore-ul unic. Un anunț cinstit, o singură dată, închide și asta.

---

# PARTEA B — Fețele mici: căutarea pe bucăți (V2)

# Valul 18, Partea B — Evaluarea căutării pe bucăți pentru fețe mici (analyzeTiled)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod: `origin/claude/redesign-c` la `1e5febc5` (capul curent; reparația e în lanțul de sub `7acf5de4`)
**Zero modificări în repo.** Detectorul nativ (MediaPipe FaceLandmarker) nu rulează în mediul de măsurare web — geometria e calculată exact, dar pragul practic de detecție e o ancoră externă declarată, nu o măsurătoare. Limitele sunt în §5.

---

## 1. Calea reală în cod

**Condiția de intrare** — `src/core/nativeAnalysis.ts:632`, o singură poartă, toate condițiile simultan:

```
faceEngine === 'landmarker' && !detected.faces.length && source.uri
  && mlkitTags.some(t => PEOPLE_TAG.test(t))
```

- motorul de fețe e cel nou (`landmarker`, nu ML Kit);
- prima trecere (poza întreagă) n-a găsit **nicio** față;
- sursa e un URI nativ (calea Android; pe web/desktop calea nu există — pluginul e nativ și `source.uri` lipsește);
- etichetele ML Kit de scenă conțin un cuvânt de oameni din lista exactă `PEOPLE_TAG = /^(child|baby|person|people|girl|boy|man|woman|toddler)$/i` (`src/core/contentNotes.ts:52`, importat la `nativeAnalysis.ts:36`). Potrivirea e pe cuvânt întreg: o etichetă de tip „crowd" sau „family" **nu** deschide poarta (vocabularul real al etichetelor ML Kit nu e verificabil de aici — vezi §5).

**Apelul** — `nativeAnalysis.ts:633`: `analyzeFaceMeshNative({ uri, maxSide: 1280 }, { tiles: true })`, cronometrat în aceeași etapă `mFaceMesh`. Bitmapul decodat în Kotlin e deci cel de analiză, latura mare ≤1280 px — **același bitmap ca la prima trecere** (`DEFAULT_MAX_SIDE = 1280`, `BitmapUtils.kt:37`; comentariul de la `nativeAnalysis.ts:91`: „la 1280 o față cât 10% din cadru încă are ~128 px"). Bucățile nu primesc rezoluție nouă din fișier; câștigul e relativ, în intrarea modelului (vezi §2).

**Bucățile** — `FaceMeshPlugin.kt:103-115` (`analyzeTiled`): 3×3 bucăți, fiecare 40% din lățime × 40% din înălțime, poziții la pas de 30% (începuturi la 0 / 0,30 / 0,60 pe fiecare axă), deci suprapunere de 10% din cadru între vecini. Fiecare bucată trece prin același `detectInto` ca poza întreagă.

**Unirea rezultatelor** — `FaceMeshPlugin.kt:126-144`: deduplicare prin **centrul casetei**: o față al cărei centru (din mesh) cade în caseta unei fețe deja păstrate e sărită; casetele păstrate sunt min/max peste punctele mesh-ului (casete strânse pe față). Consecințe: aceeași față văzută în 2–3 bucăți intră o singură dată; riscul rezidual e mic dar nenul — două fețe reale alăturate, dacă centrul uneia cade în caseta strânsă a celeilalte (proiecții suprapuse), a doua se pierde. Plafonul global `MAX_FACES = 15` (`FaceMeshPlugin.kt:20`) e împărțit de toate bucățile: la o mulțime, bucățile timpurii pot consuma plafonul înaintea celor târzii.

**Unde se oprește / ce urmează** — dacă recăutarea găsește fețe (`nativeAnalysis.ts:635-639`): rezultatul înlocuiește detecția inițială și `analyzeImageNative` (analiza de imagine) se **reia** cu noile casete; apoi drumul normal continuă (recunoașterea persoanelor pe decupaje, scorul, notele). Dacă nu găsește nimic: poza rămâne fără fețe, cu nota `peopleFar` (care, din acest val, nu mai e motiv de respingere — `contentNotes.ts:130`). Eroarea apelului e prinsă (`.catch(() => null)`) — recăutarea nu poate bloca analiza.

**Pragul detectorului, din cod:** `FaceLandmarkerOptions` (`FaceMeshPlugin.kt:56-64`) setează doar `numFaces(15)`, blendshapes și matricea de transformare — **niciun prag propriu**: încrederea minimă de detecție rămâne cea implicită MediaPipe (0,5). Nu există în cod nicio constantă de mărime minimă a feței pentru acest detector; pragurile de mărime din cod (`MIN_SUBJECT_FACE_AREA = 0,004`, `subjectProminence.ts:44`) sunt de **scor**, nu de detecție, și acționează după ce fața a fost găsită.

---

## 2. Geometria, calculată

Detectorul din FaceLandmarker își redimensionează orice intrare la intrarea modelului, 256×256 px. Ce contează e **ce fracție din intrare umple fața**. O bucată de 40% mărește fața relativ de 1/0,4 = **2,5× liniar (6,25× ca suprafață)** față de trecerea întreagă.

Fața de lățime `f` (fracție din lățimea cadrului) ocupă în intrarea modelului:

| Variantă | Bucată / pas | Mărire | Fața în intrarea modelului | Conține garantat fețe până la |
|---|---|---|---|---|
| Trecerea întreagă | 100% | 1× | 256·f px | — |
| **3×3 (implementat)** | 40% / 30% | **2,5×** | **640·f px** | lățime și înălțime ≤10% din cadru |
| 2×2 fără suprapunere | 50% / 50% | 2,0× | 512·f px | nimic (cusătura taie orice față centrată) |
| 2×2 cu suprapunere | 60% / 40% | 1,67× | 427·f px | ≤20% din cadru |

„Conține garantat" = pentru orice poziție a feței există o bucată care o conține întreagă: garanția e dată de banda de suprapunere (bucată − pas). La 3×3 banda e 10%: o față cu ambele dimensiuni ≤10% din cadru e întreagă în cel puțin o bucată, oriunde ar fi. Peste 10%, conținerea depinde de poziție (o față înaltă de 14% care trece peste o cusătură orizontală poate fi văzută doar ~90% în două bucăți — detectorul tolerează de regulă tăierea ușoară, dar nu e garantat).

**Pragul practic tradus în mărime de față.** Fără o constantă în cod, ancora e externă și o dau în două valori: detectorul devine nesigur sub ~16 px (optimist) până la ~24 px (prudent) lățime de față în intrarea de 256 px, adică 6,3–9,4% din intrare. Pragul minim de lățime a feței în cadru:

| Variantă | Prag minim (ancora 16 px) | Prag minim (ancora 24 px) | În px pe poza de 1280 |
|---|---|---|---|
| Trecerea întreagă | 6,3% | 9,4% | 80–120 px |
| **3×3 × 40%** | **2,5%** | **3,75%** | **32–48 px** |
| 2×2 × 50% | 3,1% | 4,7% | 40–60 px |
| 2×2 × 60% | 3,75% | 5,6% | 48–72 px |

**Tradus în oameni reali** (poză 4032×3024, om în picioare; fața ≈ 1/15 din înălțimea corpului ca lățime raportată la lățimea cadrului, ordin de mărime): un om care umple tot cadrul pe înălțime are fața la ~7–8% din lățime; la jumătate de cadru, ~3,5–4%; la o treime de cadru, ~2,3–2,7%. Deci:

- trecerea întreagă prinde sigur doar omul care umple cadrul;
- **3×3 mută limita la omul care umple ~jumătate de cadru** — exact banda raportată (copii lângă Moș Crăciun, oameni în picioare în cadru întreg);
- sub ~o treime de cadru (oameni depărtați, mulțimi), nici bucățile nu ajung; acolo ar trebui alt detector, nu mai multe bucăți.

---

## 3. Pe seturile de evaluare

**Candidații reali ai recăutării** (etichetă de oameni din lista exactă + zero fețe), numărați pe semnalele din fixture-uri:

- Setul de 42 (`aiAgreement.eval.fixture.json`): **2 cazuri din 42 (4,8%)** — **F4** („copil din spate, la apus", eticheta `child`) și **F6** („copil cu fular, fără față detectată", eticheta `child`). Restul cazurilor cu oameni au fețe în analiză.
- Fixture-ul copiilor (6 cazuri): **0 candidați** — toate au `faceCount: 1`; ele sunt referința geometrică, nu ținta recăutării.

**Verdictul geometric pe cazurile concrete:**

- **F4** — copil din spate: e posibil să nu existe nicio față vizibilă în poză. Recăutarea plătește costul întreg (§4) cu câștig structural zero. Nu e o eroare a porții — din semnale nu se poate ști că fața e întoarsă — dar arată că o parte din candidați e de negăsit prin construcție.
- **F6** — copil cu fular, față nedetectată: dacă fața e mică dar vizibilă, geometria o ajută (vezi mai jos); dacă e acoperită de fular, bucățile nu inventează o față. Din semnalele fixture-ului nu se poate decide care din cele două e cazul — poză reală, pe dispozitiv.
- **Fața din fixture-ul copiilor** (C1/C2/C5: lățime 7,86% din cadru, înălțime 13,98%): în trecerea întreagă ocupă ~20 px în intrarea modelului — exact între cele două ancore, deci la limită (coerent cu „uneori o vede, uneori nu"). În bucată: 19,6% din lățimea bucății → **~50 px în intrarea modelului, de 2–3× peste prag** — detecție solidă, dacă fața ar fi ratată la prima trecere. Conținerea: lățimea 7,86% ≤ 10% ✓; înălțimea 13,98% > 10%, dar poziția ei concretă (y 0,12–0,26) stă întreagă în rândul de sus [0–0,40] ✓.
- **Cele mai mici fețe din setul de 42** (SF2: lățime 10%): trecerea întreagă ~26 px (peste ancora prudentă), bucata ~64 px. Seturile existente nu conțin fețe sub 7,86% — **banda 2,5–7% (ținta reală a reparației) nu e reprezentată în niciun fixture**; verdictul pentru ea e doar geometric, nu probat pe cazuri.

---

## 4. Costul

**Per poză recăutată, din structura apelului** (nu măsurătoare pe dispozitiv):

- **9 apeluri `detect()`** în locul unuia. Fiecare bucată (512×~384 px din bitmapul de 1280) e redimensionată de model la aceeași intrare 256×256 ca trecerea întreagă, deci inferența per bucată ≈ inferența per poză întreagă; se adaugă decuparea și redimensionarea (bucățile însumează 1,44× pixelii cadrului). Total: **recăutarea ≈ de 9 ori etapa `mFaceMesh` a pozei** (plus ~0,4× împins de pixeli).
- **La succes** se adaugă o reluare `analyzeImageNative` și recunoașterea per față găsită — costuri care există oricum pe drumul normal al unei poze cu fețe, deci nu sunt specifice reparației, dar se plătesc în plus față de drumul „fără fețe".
- **La eșec** (F4 și orice față inexistentă/acoperită), cele 9 apeluri sunt cost pur, fără niciun câștig.
- Partea JS e un singur apel de punte în plus — neglijabilă; în montarea web pluginul nu există și calea nu rulează deloc, deci **costul în timp real per poză nu e măsurabil de aici**. Etapa e însă cronometrată în aplicație (`mFaceMesh`, vizibil în Statistici) — măsurarea pe telefon o poate citi direct, vezi §5.

**Câte poze plătesc:** doar cele care trec poarta (motor landmarker + zero fețe + etichetă de oameni + sursă URI). Pe seturi: 2/42 ≈ 5%. Pentru o galerie reală de familie, ponderea e o **estimare declarată: ordinul 2–8% din poze** (pozele cu oameni etichetați dar fără față găsită sunt o minoritate; rata exactă e numărabilă pe dispozitiv din analize — pozele cu nota `peopleFar` raportate la total). Impactul pe timpul total de citire, la 5% incidență și etapa de fețe fiind una din ~7 etape ale unei poze: ordinul **+5–10% în cazul cel mai rău** (estimare argumentată din structură, nu măsurătoare) — iar costul cade pe poze individuale (o poză candidată poate aștepta de ~2–3× mai mult în etapa de fețe), nu pe toate.

---

## 5. Verdictul pe variante + limitele

**Verdict: 3×3 × 40% rămâne; nu e nevoie de 2×2 și nici de alt prag de intrare acum.**

- **2×2 × 50% (fără suprapunere)** pierde exact cazul central: cusătura în cruce taie fețele din mijlocul cadrului — unde stau de regulă oamenii — și câștigul de cost e mic (4 apeluri în loc de 9, pe o cale pe care o plătesc ~5% din poze). Respins.
- **2×2 × 60% (cu suprapunere)** conține mai bine fețele mari (garanție 20%), dar acele fețe nu sunt problema (trecerea întreagă le vede); în schimb mărgirea scade la 1,67× și pragul urcă la 3,75–5,6% — cedează jumătatea de sus a benzii țintă (3–5%) ca să economisească 5 apeluri la ~5% din poze. Respins.
- **Bucăți mai mari în 3×3** (ex. 50% cu pas 25%): conținere mai bună (25%), mărire mai proastă (2,0×) — același schimb greșit ca mai sus.
- **Pragul de intrare** e bine pus ca structură (plătesc doar pozele cu oameni-probabili și zero fețe). Două observații, ambele de verificat pe dispozitiv, nu de schimbat orb: (a) poarta depinde de vocabularul etichetelor ML Kit — dacă acesta emite „crowd"/„family" pentru poze de grup, acele poze nu intră niciodată în recăutare (lista `PEOPLE_TAG` e închisă la 9 cuvinte); (b) încrederea etichetei nu e consultată la poartă (etichetele ajung la condiție doar ca nume) — o etichetă slabă plătește 9 apeluri la fel ca una sigură.
- **Riscul pereche al măririi: fals-pozitivele.** 9 bucăți mărite la pragul implicit 0,5 înseamnă 9 ocazii ca o textură (globuri de brad, o figură de Moș Crăciun decorativă, un poster) să fie citită drept față — iar o față falsă curge mai departe în recunoaștere și în scor ca o persoană. Scena raportată (copii lângă brad cu Moș Crăciun) e exact scena cu risc maxim de fals-pozitiv. De numărat pe dispozitiv, nu de presupus.

**Ce nu pot dovedi de aici (limite declarate) și măsurarea care le închide:**

1. **Rata reală de găsire** în banda 2,5–7% — detectorul nativ nu rulează în mediul web, iar fixture-urile nu conțin fețe sub 7,86%. Măsurarea care o închide: pe telefon, ~20 de poze reale în cadru întreg cu fețe mici cunoscute (inclusiv poza raportată cu Moș Crăciun), analizate cu și fără bucăți, numărând fețele găsite corect.
2. **Costul real în milisecunde** per poză recăutată — închis de cronometrul existent `mFaceMesh` din Statistici, pe aceleași poze.
3. **Rata de fals-pozitive** pe bucăți — aceeași rulare ca la (1), numărând fețele raportate unde nu e nicio față.
4. **Vocabularul etichetelor** la pozele de grup reale (dacă poarta se deschide pentru ele) — vizibil în aceeași rulare, din etichetele pozelor testate.

Până la rularea de pe dispozitiv, ce e sigur e geometria: bucățile mută pragul de la ~6–9% la ~2,5–3,75% din lățimea cadrului, cu conținere garantată sub 10% — adică exact peste banda în care oamenii în picioare, în cadru întreg, își au fețele.

---

*(Continuarea — părțile C și D — e în fișierul pereche `val-18-anexa.md`, același loc; raportul a fost împărțit în două fișiere doar din limita tehnică a trimiterii.)*
