# Raport integrat — Valul 10 (Verificare pe ecran + abonatul în prima lună + seriile de noapte)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 16 decembrie 2026 · Design: `origin/claude/redesign-c` la `f450bab9` (+ cerința valului 10) · Logică: `origin/claude/fix-serii` la `56848686`
**Zero modificări în repo.** Fișierele părții C sunt comise pe ramura `muse/val-10-fisiere` (1c1cea0e), la `docs/rapoarte/val-10-fisiere/`, fără `src/` atins.

**Metoda verificării (Partea A), declarată:** fără emulator în acest mediu, „pe ecran" înseamnă: randare de componente prin infrastructura de teste a aplicației (vitest + jsdom, fake-indexeddb) și randare în Chromium headless real (același motor ca WebView-ul telefonului) cu lanțul CSS real în ordinea adevărată de import și markup fidel componentelor, la 360/412 px și 640 px înălțime, ambele teme; suitele scoped existente re-rulate (47/47 + 66/66 verzi). Dialogurile native Android sunt verificate din cod și declarate ca atare. Capturile din APK rămân verificarea lui Alin pe telefon.

---

## PARTEA A — VERIFICAREA VALULUI 9 PE ECRAN

| # | Punct | Verdict |
|---|---|---|
| 1 | Foile de curățenie (motive, „păstreaz-o", ⤢, recalculări, „Păstrez-le pe toate") | **REPARAT** |
| 2 | Previzualizarea forțată din ideile de pe Azi + insigna 📁 și linia de albume | **REPARAT** |
| 3 | „Șterse recent" cu clipuri + textul notificării + anularea refuzată | **REPARAT** |
| 4 | Jurnalul AI: „Anulează" la redecide/serii + mesajul „Nu mai pot anula" | **REPARAT** |
| 5 | Chestionarul de gust refăcut | **PARȚIAL** — ecranul de joc e complet reparat și măsurat (la 360×640, cu întrebarea pe două rânduri, totul încape fără derulare; pozele întregi; dezvăluirea corectă). Rezerva: finalul în cazul maxim (3 note + oferta de notificare) măsoară 714 px la 640 px înălțime — butonul principal cade ~74 px sub pliu; ecranul derulează, deci e accesibil, dar nu vizibil. Corectura: butonul lipit de marginea de jos, ca la finalul sortării. |
| 6 | „Pro luna asta" în cele trei locuri | **REPARAT** — pozițiile confirmate; tema luminoasă în panou (în afara `.rc`) trece în toate contextele măsurate (text secundar 6,2–9,5:1, cifrele ≥15:1); pragurile și starea goală doar în panou, verificate |
| 7 | Cele 6 suprapuneri sub `.rc` + bara de selecție pe două rânduri | **REPARAT** — pe luminos, fundalul rămâne închis, titlurile ~17:1, ✕ ~15:1 (capcana din valul 9 e închisă pe două căi); „Film" întreg la 360 și 412 px |
| 8 | Albumul: linia de structură + mostra PDF | **REPARAT** — linia și PDF-ul complet ies din aceeași funcție de plan, egalitatea e prin construcție și afirmată de teste; mostra nu poate fi asamblată în albumul întreg. Limită declarată: dacă o pagină cade la randarea pe telefon, generarea o sare în tăcere și PDF-ul ar avea o pagină mai puțin decât linia — singura cale de diferență, neacoperită de teste |

**Observații P2 din verificare (nu schimbă verdictele):** cipurile de motive și linia cu oameni numără lotul inițial, nu ce pleacă efectiv după cruțări (antetul se recalculează corect); cercul ⤢ acoperă capătul drept al pastilei „Rămâne"; notificarea de restaurare din „Șterse recent" nu deosebește clipurile (bara de anulare o face); anularea parțială a unei serii nu spune nimic despre cadrele sărite.

---

## PARTEA B — ABONATUL ÎN PRIMA LUNĂ (rezumat; drumul complet și cele 5 specificații în anexa AB)

Scenariul declarat: utilizator nou, ~2.000 de poze vechi; ziua 1 = instalarea + pornirea probei anuale de 7 zile (după prima curățenie gratuită de ~640 MB); ~40 de decizii pe zi; ziua 8 = prima plată.

- **Proba e invizibilă până în ziua 6–7.** Funcția care știe zilele rămase din probă are un singur apelant în aplicație — cardul de pe Azi, care apare abia când rămân ≤2 zile. În ziua 3, momentul clasic de anulare a probei, **nu există niciun semnal de probă oriunde**: nici pe Azi, nici în panou (panoul de abonat n-are rând de probă: nici data sfârșitului, nici data primei plăți, nici prețul — toate calculabile local), nici în notificări. Ce s-a acumulat vizibil până în ziua 3: cifra de spațiu (amestecată cu curățenia gratuită de dinaintea abonării) și acordul %.
- **Pilotul e structural tăcut cel puțin 14 zile**: categoria devine „gata" la ≥14 zile + ≥50 de decizii + acord ≥95% în modul umbră, iar verdictele umbrei se adună doar dacă omul deschide secțiunea de umbră de pe pagina AI. Dacă n-o deschide, beneficiul principal al lui Pro nu pornește niciodată — și nimic nu-i spune asta.
- **„Pro luna asta" are capcana lunii calendaristice:** numărătoarea e pe luna calendaristică, deci un abonament pornit pe 20 ale lunii își vede cardul resetat pe 1 (ziua ~12 a abonamentului), posibil din nou gol, deși plătește. Și singura cifră zilnică (spațiul) include curățenia gratuită de dinaintea abonării — nu e atribuibilă lui Pro.
- **Unde plătește degeaba:** pilotul (tăcut ≥14 zile), „Decid tot" (cade tăcut fără precizie măsurată; se atinge doar dintr-un alegător de pe pagina AI), uneltele Studio (valoare doar dacă le deschide singur), curățenia nelimitată (se deosebește de gratuit abia la a doua curățenie din lună).

**Cele 5 propuneri (specificații complete în anexă, fiecare cu gratuitul neatins):** AB-P1 rândul de probă în panou din ziua 1 (zile rămase + data primei plăți + prețul) și data+prețul în cardul/memento-ul de sfârșit de probă; AB-P2 starea goală din panou spune de ce pilotul n-a lucrat încă, cu cifrele umbrei lui și unde e progresul; AB-P3 după trecerea lunii calendaristice, cardul arată luna trecută, etichetat, 7 zile; AB-P4 linia de confirmare probă → plătit în panou, 7 zile după prima plată; AB-P5 alegătorul de autonomie spune la „Decid tot" ce lipsește măsurat, nu doar „în pauză".

---

## PARTEA C — SERIILE DE NOAPTE (rezumat; setul și calculul complet în anexa AC)

Setul nou (familia FN): **17 serii**, toți candidații cu `motionRatio` prezent și expunere < 40, reguli HN1–HN5 declarate înainte de rulare. Fișierele: `groupSelectionNight.eval.fixture.json` + `groupSelectionNight.eval.test.ts`, pe `muse/val-10-fisiere`.

| Forma plafonului | Setul vechi (în bandă) | Setul nou (în bandă) | Total |
|---|---|---|---|
| (a) curentă — plafon doar fără `motionRatio` | 73/74 | 13/16 | 86/90 |
| (b) plafon necondiționat | 73/74 | 11/16 | 84/90 |
| (c) fără plafon | 69/74 | 13/16 | 82/90 |

**Verdictul: ajustarea lui Claude e PARȚIAL CORECTĂ.**
- **Corectă** pe cadrele nemișcate în noapte cu lumini: plafonul necondiționat le întoarce pe toate spre cadrul mai luminat și mai moale; cazul-capcană FN-B1 arată că, cu plafon necondiționat, codul ar alege chiar poza **mișcată**. Pe cadrele mișcate, ajustarea e **neutră** (judecata de mișcare le ține jos în orice formă).
- **Greșită** pe cadrele nemișcate **fără lumini de noapte**: FN-D1 și FN-D2 (ambele cadre nemișcate, `motionRatio` prezent) reproduc identic eșecul F7 din setul vechi — cadrul foarte întunecat primește judecata maximă și câștigă. Pentru un cadru nemișcat, prezența `motionRatio` nu certifică nimic; protecția încetează tăcut exact când analizele încep să scrie câmpul.
- **Zona gri a mișcării (0,20–0,26)** nu e modelată de nicio formă.

**Diagnostic suplimentar (etichetat ca diagnostic, nu cerință):** condiția care desparte cazurile în evidența combinată nu e prezența lui `motionRatio`, ci conjuncția „nemișcat măsurat (≥0,26) ȘI noapte cu lumini (`brightLevel ≥ 60`)" — forma (f) dă 73/74 + 16/16 + 1/1, pierzând doar reziduul cunoscut. **Rezerva, spusă deschis:** regulile HN reiau pragurile sistemului însuși, deci scorul curat al formei (f) e parțial prin construcție; confirmarea ar cere serii din poze reale. Testul livrat afirmă podeaua de azi (13/16) și numește exact cazurile pierdute de codul curent, ca orice schimbare a condiției să-l întoarcă intenționat.

---

---

---

# ANEXA A1 — Verificarea punctelor 1–4 (AA1)

# Valul 10 · Partea A (1 din 2) — Verificarea pe ecran a foilor de curățenie, a previzualizării forțate, a „Șterse recent" cu clipuri și a jurnalului AI

**Data:** 16 decembrie 2026 · **Design:** `origin/claude/redesign-c` la `ceac2044` (conține `f450bab9`) · **Logică:** `origin/claude/fix-serii` la `56848686`
**Zero modificări în repo** (testul de verificare a fost temporar, rulat și șters; `git status` curat la final).

**Metoda (declarată):** randare la nivel de componentă prin infrastructura de teste a aplicației (vitest + jsdom, fake-indexeddb), cu un fișier de test temporar scris pentru acest val, rulat și apoi șters; testele scoped existente pe zonele atinse au fost re-rulate (47/47 verzi); CSS măsurat din variabile și geometrie la 360/412 px, ambele teme. Nu există emulator: dialogurile native Android (coș / scoatere din coș) nu pot fi exercitate aici — căile care duc la ele sunt verificate din cod și declarate ca atare.

---

## 1. Foile de curățenie (TrashReasonGrid + CleanPreviewSheet) — **REPARAT**

Acoperirea, verificată în cod: Duplicate și Capturi (plăcile din `Housekeeping.tsx:183,192` → `CleanPreviewSheet`), Necare (`BlurryClean.tsx:68` → `CleanPreviewSheet`), Pe dosare (`FolderClean.tsx:100` → `CleanPreviewSheet`), În bloc (`BulkClean.tsx:142` → foaie proprie cu `TrashReasonGrid`). Toate cinci trec prin același tipar: motive + grilă cu „păstreaz-o" + ⤢.

Verificat dinamic, prin randare jsdom a `CleanPreviewSheet` cu un lot de 3 poze mișcate:

- **Motivele se văd și sunt pe lot:** cipul „Mișcate: 3" randat din `trashBreakdown(list, 0)` (`TrashReasonGrid.tsx:22`).
- **„Păstreaz-o" la atingere:** celula apăsată primește `aria-pressed=true` + eticheta „Rămâne"; la confirmare, `act()` (`CleanPreviewSheet.tsx:53-57`) cheamă `setStatus(id, 'selected')` pentru fiecare poză cruțată (AI-ul învață) și `onTrash` primește doar pozele care pleacă. În test: la „Le păstrez pe toate", `onTrash` a fost chemat cu `[]` și `setStatus` de 3 ori cu `'selected'`.
- **⤢ nu schimbă păstrarea:** butonul e frate al celulei, nu înăuntrul ei (`TrashReasonGrid.tsx:44`); în test, după cruțarea primei poze, clic pe ⤢ a chemat `openViewer(['a','b','c'], 0)`, celula a rămas apăsată și antetul a rămas la 2 poze.
- **Antetul și butonul se recalculează:** antetul (`lx.bulk.count`, `CleanPreviewSheet.tsx:65`) și eticheta butonului (`lx.bulk.go`) sunt derivate din `going` la fiecare randare: 3 poze → după o cruțare „2 poze" și „Mută 2 în coș" (verificat în test).
- **Când nu mai pleacă nimic:** butonul de ștergere dispare și apare butonul primar „Le păstrez pe toate" (`lx.trashCheck.keepAll`, `CleanPreviewSheet.tsx:71-73`); la fel în `BulkClean.tsx` și în `TrashPreview.tsx`. Verificat în test.
- **Geometrie și contraste (din CSS):** ⤢ are 44×44 px (`redesign-c.css:1121`), glif alb pe `rgb(6 7 10 / .55)` — în cazul cel mai rău (poză albă dedesubt) contrastul compozit e ≈4,55:1, peste prag pentru un simbol mare; eticheta „Rămâne" e `#06070a` pe `--pick` `#4ade80` = **11,6:1**; celulele grilei au ~105 px la 360 px lățime (grilă de 3 coloane, `lumin.css:924`).

### Observații minore (nu blochează verdictul)

### [AA1-1] Cipurile de motive numără lotul inițial, nu ce pleacă efectiv
- Dovada: `TrashReasonGrid.tsx:22` calculează `trashBreakdown(list, 0)` pe lista întreagă, iar `TrashPreview.tsx` la fel (memoul `view`). După ce omul cruță 1 din 3 poze mișcate, antetul spune corect „2 poze", dar cipul rămâne „Mișcate: 3" și linia „Cu oameni în cadru" numără tot lotul inițial.
- Propunerea: cipurile și linia cu oameni se calculează pe `going` (lista minus cruțările); grila însăși rămâne pe lista întreagă. În `CleanPreviewSheet` grila primește separat lista de afișat și lista de numărat; în `TrashPreview`, memoul se recalculează la schimbarea lui `keep`.
- Efortul: mic · Prioritatea: P2

### [AA1-2] Butonul ⤢ se suprapune peste capătul pastilei „Rămâne"
- Dovada: `.lx-trash-keep` se întinde `left:4px; right:4px; bottom:4px` (`lumin.css:934`), iar `.lx-trash-zoom` stă absolut la `right:4px; bottom:4px`, 44×44 (`redesign-c.css:1121`) — cercul ⤢ acoperă capătul drept al pastilei verzi. Textul „Rămâne" e centrat și rămâne lizibil; e doar fundalul pastilei sub cerc.
- Propunerea: în stratul nou, `.lx-trash-keep { right: 52px }` (grila cu pastilă e folosită doar împreună cu ⤢).
- Efortul: mic · Prioritatea: P2

---

## 2. Previzualizarea forțată din ideile de pe Azi (Y3-2) + albumele (Y3-7) — **REPARAT**

- **Drumul, verificat în cod:** cele trei idei care șterg (`LumiFeed.tsx:272` seriile, `:299` capturile, `:316` neclarele) cheamă `trashPhotos(..., { previewAlways: true })` → `store.ts:4394` transmite `{ always: !!opts?.previewAlways }` la `passTrashGuard` → `TrashPreviewHost` deschide foaia și pentru loturi de 2–8 poze (sub pragul `MIN_PREVIEW = 10`), iar eșantionul arată **tot lotul**, nu 12 (`TrashPreview.tsx:51`: `req.always ? list.length : 12`).
- **Insigna 📁 și linia de albume:** celula unei poze din album poartă 📁 (alături de 👤, `TrashPreview.tsx:93-95`), iar linia `lx.trashCheck.albums` e calculată pe `going` — scade când poza din album e cruțată (`TrashPreview.tsx:56`). Ambele sunt acoperite de testele dinamice existente (`TrashPreview.test.tsx`, re-rulate verzi): lot de 3 cu `always` deschide previzualizarea; poza din album are 📁, linia apare cu numărul corect și dispare după cruțare.
- **Verdictul e consumat corect:** `store.ts:4399-4403` scoate pozele cruțate din lot, iar dacă omul le-a păstrat pe toate, dialogul Android nu se mai deschide deloc.
- Aceeași observație AA1-1 se aplică și aici (cipurile numără lotul inițial).

---

## 3. „Șterse recent" cu clipuri (Y3-3) + textele notificărilor (Y3-5) — **REPARAT**

- **Înregistrarea:** `VideoCleanup.tsx:170` scrie rânduri `db.trashed` cu `kind: 'video'` și miniatură, oglinda căii de poze; `:174` înregistrează lotul ca `setLastTrash(uris, 'video')`, deci bara de anulare folosește textele de clipuri.
- **Combinarea:** `combineTrashed` (`core/trashedList.ts:28-33`) judecă clipurile doar după vârsta de 30 de zile și nu le șterge niciodată din jurnal din cauza absenței din lista nativă (interogarea nativă citește doar pozele — capcana din specificație e închisă). Cele 5 teste unitare existente trec.
- **Afișarea:** rândul de clip primește insigna ▶ (`RecentlyTrashed.tsx`, în grila de rânduri). Verificat dinamic în jsdom: jurnal cu 1 poză + 1 clip → ambele rânduri randate, ▶ prezent.
- **Restaurarea:** merge pe `untrashNativePhotos(uris)`, generic pe URI-uri (`RecentlyTrashed.tsx`, `restore()`), aceeași cale ca pozele; la succes rândul iese din jurnal și galeria se recitește. Dialogul nativ în sine nu poate fi exercitat fără dispozitiv — declarat.
- **Textele de după ștergere (Y3-5), verificate în cod pe drumurile reale:** notificarea chiuvetei adaugă coada `lx.trash.restoreHint` **doar când chiar a plecat ceva** (`store.ts:4485`, condiția `ids.length > 0`); `VideoCleanup.tsx:176` la fel, pe `gone.length`. Bara de anulare ține **30 de secunde** (`UndoBar.tsx:14`, `SHOW_MS = 30_000`). **Anularea refuzată în dialogul Android:** `UndoBar.tsx:33` — la `r.cancelled`, omul primește notificarea `lx.undo.stillInTrash` + coada cu drumul de întoarcere, în loc de tăcere. Textele pe kind (poze/clipuri) sunt separate în bara de anulare (`lx.undo.trashedVideos` / `lx.undo.doneVideos`).

### [AA1-3] Notificarea de restaurare din „Șterse recent" nu deosebește clipurile
- Dovada: `RecentlyTrashed.tsx` (`restore()`) folosește `lx.undo.done` pentru orice selecție, inclusiv una numai cu clipuri; `UndoBar` are textele separate pe kind, secțiunea nu.
- Propunerea: dacă toate URI-urile restaurate sunt clipuri, se folosește `lx.undo.doneVideos` (cheia există deja).
- Efortul: mic · Prioritatea: P2

---

## 4. Jurnalul AI: anularea la redecide și series (Y3-4) — **REPARAT**

- **Logica:** `undoAiJournalEntry` (`core/aiJournal.ts:120`) readuce doar pozele a căror stare curentă e încă exact `to`-ul faptei; o decizie mai nouă nu se rescrie niciodată. Intrarea se marchează `undoneAt` doar dacă a revenit cel puțin o poză. `canUndoJournalEntry` (`core/aiJournal.ts:106`) decide butonul: redecide cere `from` + `photoId`, series cere `seriesUndo` — seriile vechi, fără datele de anulare, nu primesc buton. Cele 6 teste unitare din valul 9 (inclusiv cazul învechit, poza dispărută și refuzul faptelor `auto`) trec.
- **Ecranul:** `AiJournal.tsx` arată butonul „Anulează" când `canUndoJournalEntry(r)` e adevărat și linia „Anulată de tine" (`lx.activity.undone`) când `r.undoneAt` există. Dacă anularea nu readuce nimic, omul primește notificarea `lx.activity.undoStale` = „Nu mai pot anula: poza s-a schimbat între timp." (`AiJournal.tsx:60`).
- **Verificat dinamic** (randare jsdom cu jurnal însămânțat: o redecide, o serie cu `seriesUndo`, o redecide deja anulată, o serie veche fără date): exact **2 butoane „Anulează"** (redecide + seria nouă), marcajul „Anulată de tine" prezent, seria veche fără buton. După schimbarea stării pozei redecise în baza de date, clic pe „Anulează" a produs notificarea `undoStale` prin `setNotice` — mesajul ajunge la om, nu rămâne tăcere.

### [AA1-4] Anularea parțială a unei serii nu spune nimic despre cadrele sărite
- Dovada: în `AiJournal.tsx` (`onUndo`), doar ramura „zero poze readuse" arată o notificare; dacă o serie de 20 de cadre se anulează parțial (unele cadre au fost re-decise între timp), intrarea se marchează ca anulată și lista se reîmprospătează în tăcere — omul nu află că o parte din cadre n-au revenit.
- Propunerea: când `r.skipped > 0 && r.restoredIds.length > 0`, o notificare cu numărul de cadre nerestituite (cheie nouă, pe tiparul `lx.activity.undoStale`).
- Efortul: mic · Prioritatea: P2

---

## Sinteza verdictelor

| Punct | Verdict |
|---|---|
| 1. Foile de curățenie (motive, păstreaz-o, ⤢, recalculare, „Le păstrez pe toate") | **REPARAT** (2 observații P2: AA1-1, AA1-2) |
| 2. Previzualizarea forțată 2–8 poze + 📁/linia de albume | **REPARAT** (se aplică AA1-1) |
| 3. „Șterse recent" cu clipuri + textele notificărilor | **REPARAT** (1 observație P2: AA1-3) |
| 4. Jurnalul AI: Anulează la redecide/series + mesajul de învechire | **REPARAT** (1 observație P2: AA1-4) |

Nicio regresie găsită pe cele patru puncte. Testele scoped existente pe zonele atinse: **47/47 verzi**; testele de verificare ale acestui val: **3/3 verzi**.

---

# ANEXA A2 — Verificarea punctelor 5–8 (AA2)

# Valul 10, Partea A (2 din 2) — Verificarea pe ecran a punctelor 5–8

**Agent AA2 · Cercetare/verificare, zero modificări în repo**
Cod verificat: `~/workspace/cherrypic-redesign-c` la `ceac2044` (niciun fișier `src/` schimbat după `f450bab9`, commitul verificat) · Logică: `~/workspace/cherrypic-repo` la `56848686`+
Plecare: `docs/RASPUNS_CATRE_MUSE_val-09.md` (pe redesign-c) + specificațiile din valul 9 (Z5 pentru punctele 5–6, Z4 pentru punctul 8).

## Metoda (declarată, aceeași pe toate punctele)

Nu există emulator în mediul ăsta, deci verificarea „pe ecran" s-a făcut așa, în ordinea tăriei dovezii:

1. **Chromium headless real** (motorul lui Playwright din `~/workspace/tools/ms-playwright` — același motor Blink ca WebView-ul de pe telefon), cu **lanțul CSS real al aplicației** încărcat în ordinea adevărată de import (`lumin.css`, `system.css`, `styles.css`, `styles.concept.css`, `styles.v3.css`, `palettes.css`, `redesign-c.css` — ordinea rezultată din graful de module: subarborele LuminApp întâi, `redesign-c.css` ultimul) și cu **markup fidel componentelor** (copiat din JSX-ul real). Măsurători: stiluri calculate (culori/fundaluri rezolvate), înălțimi, `scrollHeight` vs `clientHeight`, poziții. Ferestre: 360 și 412 px lățime, 640 px înălțime unde cazul o cere, ambele teme (`data-theme` + `data-palette="cherry"`, paleta implicită).
2. **jsdom** (din node_modules al repo-ului) ca verificare încrucișată a cascadei — cu o limită declarată la punctul 7: jsdom nu rezolvă `var()` în stilurile calculate și tratează o egalitate de specificitate altfel decât Blink; unde cele două au diferit, **Chromium a decis**.
3. **Suitele de teste existente, scoped**: `yearStats.test.ts`, `proMonth.test.ts`, `redesignContrast.test.ts`, `PremiumPanel.test.tsx`, `SampleFlow.pairs.test.tsx` — **66/66 verzi** pe codul verificat.
4. Ce nu se poate nici randa, nici măsura aici (atingeri reale, randarea canvas a PDF-ului în jsdom) e declarat ca limită la punctul respectiv, nu prezentat ca verificat.

---

## 5. Chestionarul de gust refăcut (Y6-1) — **PARȚIAL** (un singur subpunct: finalul în cazul maxim)

Tot ce ține de ecranul de joc e reparat și măsurat; finalul, în cazul său maxim, nu încape fără derulare pe un telefon de 640 px.

- **Rădăcina și sistemul:** `className="rc tq"` (`src/ui/TasteQuiz.tsx:202`), fără nicio clasă `v3-*` în JSX; regulile vechi din `styles.v3.css:327-361` sunt suprascrise de blocul `.rc.tq` (`redesign-c.css:1134-1175`). Fundal plat `--rc-bg`, fără imagine de fundal. **REPARAT.**
- **Perechi portret/peisaj:** scena e mecanismul sortării — poza întreagă cu `object-fit: contain` (măsurat în Chromium: `fit: contain`), fundalul e propria poză estompată (`.tq-lqip`, `cover` + `blur(24px)`, `redesign-c.css:1148-1149`). Nicio tăiere, pe ambele teme. **REPARAT.**
- **Telefon scurt, 640 px, ecranul de joc:** măsurat în Chromium la 360×640, întrebare pe **două rânduri** (53 px): `scrollHeight == clientHeight == 640` — totul încape fără derulare; perechea primește 390 px înălțime. Antet 44 px, chips-uri măsurate la **44 px**, progresul e piesa `rc-progress acc`. **REPARAT.**
- **Dezvăluirea:** `REVEAL_MS = 950` în cod (`TasteQuiz.tsx:17`); intrările sunt blocate în timpul dezvăluirii (`disabled={busy || !!reveal}`); insigna e pastilă opacă `--rc-raised` — măsurată pe luminos: fundal `rgb(239,230,218)`, text `rgb(29,23,20)` ≈ **12:1**; conturul pozei alese e `--rc-accent`. **REPARAT.** Observație mică, fără impact de verdict: la răspunsurile „Amândouă"/„Niciuna" insigna cu ghicirea AI-ului nu se arată deloc (`decided` e adevărat doar pentru alegerile a/b, `TasteQuiz.tsx:199`) — alegerea rămâne dinaintea refacerii; dacă se vrea ghicirea vizibilă și acolo, e o schimbare de o condiție.
- **Finalul:** inelul e conic pe variabile `--rc-*` (`redesign-c.css:1160-1161`), comparația pe două dale `--rc-surface` rază 20, CTA măsurat la **52 px**. **Dar:** în cazul maxim (3 note de rezumat + oferta de notificare + comparație), la 360×640 conținutul măsoară **714 px** — CTA-ul „Gata" ajunge la 712, adică **sub pliul ecranului**; ecranul se derulează (rădăcina are `overflow-y: auto`), deci butonul e accesibil, dar nu e vizibil fără derulare. Cu 0–1 note încape. **PARȚIAL.**
  - **Corectura propusă:** CTA-ul lipit de marginea de jos pe ecranul de final (același tipar ca finalul sortării: butonul rămâne vizibil, conținutul derulează sub el) — `.rc.tq .tq-done .tq-cta { position: sticky; bottom: 0 }` în blocul din `redesign-c.css` (după linia 1175), sau plafonarea notelor la 2 pe ecranele scurte. Prima variantă nu schimbă nimic altceva.

## 6. „Pro luna asta" (Y2-4) — **REPARAT**

- **Cele trei locuri, pozițiile exacte:** Azi — `TodayScreen.tsx:435`, imediat după cardul pasului principal (comentariul din cod: „sub pasul zilei, niciodată deasupra"); „AI-ul tău" — `BrainScreen.tsx:95`, imediat sub `FreedCard`; panoul Pro — `PremiumPanel.tsx:234`, sub titlul `premium.lead.active` și doar când `premium`. **REPARAT.**
- **Tema luminoasă în panou (punctul sensibil):** regulile cardului (`redesign-c.css:1123-1130`) sunt nesupuse vreunui `.rc` și au rezervă pe variabilele vechi. Măsurat în Chromium, în **patru contexte** (cu/fără strămoș `.rc` × luminos/întunecat), contrastele textului secundar (titlu + etichete, 13–13,5 px) pe fundalul cardului:
  - luminos, cu `.rc` (cum e în aplicația reală — `body` poartă clasa `rc`, `LuminApp.tsx:233`): `#6b5f55` pe `#ffffff` = **6,2:1** ✓
  - luminos, fără `.rc` (rezerva pură, cum rulează în testele de componentă): `#3d465c` pe `#ffffff` = **9,3:1** ✓
  - întunecat, cu `.rc`: `#ab9f92` pe `#1b1714` = **7,1:1** ✓
  - întunecat, fără `.rc`: `#c5cedb` pe `#171d2a` = **9,5:1** ✓
  Cifrele (26 px, greutate 300) sunt ≥15:1 în toate contextele. Notă de mecanism: în aplicația reală panoul rezolvă tot variabilele `--rc-*` (strămoșul `body.rc` le definește pentru toți descendenții); rezerva pe variabilele vechi e calea din teste și din orice montare viitoare în afara lui `body.rc` — ambele trec. **REPARAT.**
- **Pragurile și sursele:** rândurile apar la `count ≥ 1`, spațiu `≥ 1 MB`, acord doar când `readTwin().percent` nu e `null`, timpul doar cu ritm măsurat (`ProThisMonth.tsx:56-64`); numărarea vine din `recentAiActivity(AI_WEEK_FETCH)`, iar `AI_WEEK_FETCH = MAX_ENTRIES` (500, `aiJournal.ts:157`) — deci citirea acoperă tot jurnalul, singurul plafon e cel declarat de 500 de fapte. **REPARAT.**
- **Starea goală și neabonatul:** starea goală (o linie neutră) apare **doar** în varianta de panou (`ProThisMonth.tsx:65-67`); pe Azi și pe „AI-ul tău" componenta întoarce `null`. Neabonatul nu vede nimic nicăieri: garda `premiumLocked` întoarce `null` înainte de orice citire, iar panoul montează componenta doar pentru abonați. Testele `proMonth.test.ts` + `PremiumPanel.test.tsx` verzi. **REPARAT.**

## 7. Cele 6 suprapuneri sub `.rc` + bara de selecție — **REPARAT**

- **Toate cele 6 rădăcini poartă `rc` și o clasă acoperită de regula suprafețelor mereu-închise:** TwinCompare (`lx lx-twin-compare rc`, `TwinCompare.tsx:33`), ShareShield (`lx lx-enhance lx-shield rc`, `ShareShield.tsx:80`), FilmSheet (`lx lx-enhance lx-film rc`, `FilmSheet.tsx:45`), Story (`lx lx-enhance lx-story-preview rc`, `Story.tsx:83`), CapsuleCreator (`…lx-capsule-make rc`, `Capsule.tsx:80`), CapsuleOpen (`…lx-capsule-open rc`, `Capsule.tsx:167`).
- **Mecanismul, verificat cap-coadă:** regula `:root[data-theme="light"] .rc:is(.lx-compare, .lx-enhance, .lx-twin-compare)` (`redesign-c.css:1090-1101`, specificitate 0,4,0) redefinește variabilele `--rc-*` pe valorile întunecate și pune `color: #f6efe5` pe rădăcină; fundalul rămâne `#07070b` prin regula cu selectorul întărit de `html:root[data-palette]` (`redesign-c.css:1102`) — atributul `data-palette` e pus întotdeauna la pornire (`src/state/palette.ts:71-74`), deci selectorul se potrivește mereu. În plus, stratul `.rc` remapează variabilele vechi pe cele noi în interiorul scopului, deci regulile vechi de temă luminoasă din `lumin.css:1257-1263` (care ar pune `--text` închis pe aceste suprafețe) rezolvă prin `--rc-ink` redefinit — exact capcana semnalată în valul 9, închisă pe două căi.
- **Măsurat în Chromium, tema luminoasă:** rădăcina TwinCompare: fundal `rgb(7,7,11)`, culoare `rgb(246,239,229)`; titlul din antet (`.lx-viewer-date`, folosit de toate cele 6 suprapuneri): `rgb(246,239,229)` pe pastila `rgb(6 7 10 / .5)` ≈ **17:1**; butonul ✕: crem pe `rgb(27,23,20)` ≈ **15:1**. Aceleași valori pentru ShareShield. **REPARAT.**
  - Limită declarată: jsdom, singur, ar fi dat un rezultat ambiguu pentru titlu (nu rezolvă `var()` și pierde egalitatea de specificitate în favoarea altei reguli); măsurătoarea care decide e cea din Chromium, motorul WebView-ului. Pe întunecat, valorile sunt cele de bază `.rc`, deja verificate în valurile anterioare.
  - Notă: `EnginesIntro` a rămas în afara regulii, prin decizia lui Claude (nu e suprafață închisă) — nu face parte din cele 6 și nu e numărat aici.
- **Bara de selecție pe două rânduri:** rădăcina poartă `rc` pe ea însăși (`GalleryWall.tsx:1207`, portalată în `body`), deci regula `.lx-select-bar.rc` (`redesign-c.css:1062-1064`) se aplică direct — capcana din valul 9 (regula cerea un strămoș `.rc` pe care bara nu-l avea) e închisă prin construcție. Măsurat în Chromium: la **360 px** bara are 80 px înălțime = rândul titlului (`flex: 1 1 100%; order: -1`) + rândul butoanelor; marginea dreaptă a ultimului buton (🎬 Film) e la 328 din 348 ale barei — **întreg, netăiat**; butoane de 44 px. La **412 px** la fel (354 din 400). **REPARAT.**

## 8. Albumul (Y1-2) — **REPARAT**

- **O singură sursă:** `albumPlan(year, kept)` (`yearBook.ts:274-283`) împarte lunile pe pagini; `albumEstimate` (`yearBook.ts:286-290`) întoarce `pages = 1 + min(plan.length, ALBUM_MAX_PAGES - 1)`; `makeFamilyAlbum` (`yearBook.ts:296-353`) generează din **același plan**, tăiat la aceeași limită (`plan.slice(0, ALBUM_MAX_PAGES - 1)`, linia 306) + coperta. Numărul din linia de structură (`Recaps.tsx:217`, cheia `lx.album.structure`, cu `{pages}` și `{count}` reale) e deci **egal prin construcție** cu numărul de pagini al PDF-ului complet. Testul existent o afirmă direct: `yearStats.test.ts:51` (`pages == 1 + albumPlan(...).length`), `:55-56` (plafonul de 60 la plan >59), `:59-61` (sub 8 poze în an → `null`, deci nici linie, nici mostră) — suita verde.
- **Mostra:** `makeFamilyAlbum(..., { sample: true })` filtrează planul la **prima lună** (`plan.filter(pg => pg.month === plan[0]?.month)`, linia 305) și adaugă pagina-notă cu același număr total (`lx.album.sampleNote {pages}`, `Recaps.tsx:132`). Paginile celorlalte luni nu sunt randate deloc în modul mostră — **mostra nu poate fi asamblată în albumul întreg**, pentru că restul albumului pur și simplu nu există în fișier. Mostra nu trece prin nicio poartă (`Recaps.tsx:124-138`, fără `gatePremium`), albumul complet trece prin `gatePremium('album')` neatinsă (`Recaps.tsx:109`). Linia + mostra se arată doar neabonatului (`premiumLocked && albumEst`, `Recaps.tsx:216`), adică exact ca previzualizare înainte de plată. **REPARAT.**
- **Limită declarată:** egalitatea linie↔PDF e verificată la nivel de plan și de test unitar. Dacă, pe telefon, o pagină întreagă ar pica la randarea canvas (`pageJpeg` întoarce `null` — fără context 2d sau `toBlob` eșuat), generarea o sare în tăcere (`if (page) pages.push(page)`) și PDF-ul ar avea o pagină mai puțin decât linia; pozele care nu se încarcă NU scot pagina (pagina se randează cu fundalul ei). jsdom nu randează canvas real, deci ramura asta nu e acoperită de testul existent — e singura cale prin care cifra din linie și PDF-ul ar putea diferi, și e o cale de eșec tehnic, nu de logică.

---

## Rezumatul verdictelor

| Punct | Verdict |
|---|---|
| 5. Chestionarul de gust | **PARȚIAL** — ecranul de joc complet reparat și măsurat; finalul, în cazul maxim, cere o derulare de ~74 px la 640 px înălțime (corectură propusă: CTA lipit jos) |
| 6. „Pro luna asta" | **REPARAT** — poziții, praguri, stare goală doar în panou, neabonat invizibil; tema luminoasă în panou trece în ambele contexte de variabile (6,2:1 / 9,3:1) |
| 7. Cele 6 suprapuneri + bara de selecție | **REPARAT** — măsurat în Chromium: fundal închis păstrat, texte crem ≈15–17:1 pe luminos; bara pe două rânduri, „Film" întreg la 360 și 412 px |
| 8. Albumul | **REPARAT** — aceeași funcție de plan pentru linie și PDF (test direct), mostra neasamblabilă prin construcție; limită declarată: pagina căzută la randarea canvas |


---

# ANEXA B — Abonatul în prima lună: drumul complet + cele 5 specificații (AB)

# Valul 10 · Partea B — Abonatul în prima lună (ziua 1 → ziua 30)

**CERCETARE, zero modificări în repo.** Cod judecat pe `~/workspace/cherrypic-redesign-c` (design, `ceac2044`) și `~/workspace/cherrypic-repo` (logică, `56848686`).

## Scenariul declarat (ipotezele de folosire)

- Utilizator nou, galerie de **~2.000 de poze** pe telefon, toate vechi (importate, nu făcute azi).
- **Ziua 1 = ziua instalării și a pornirii probei.** Dimineața: FirstRun, descărcarea motoarelor (citirea așteaptă motorul esențial — starea actuală a codului), citirea pornește; pauza de antrenament după primele ~40 de poze (`galleryReader.ts:433`); face antrenamentul (30 de lecții, `trainingGate.ts:15`) și sortează zilnic tranșe de ~40 de decizii. Prima curățenie mare (gratuită) eliberează ~640 MB (duplicate + capturi, plauzibil la 2.000 de poze); la a doua poartă din aceeași zi (curățenie pe dosare / a doua curățenie) pornește **proba anuală de 7 zile** — deci ziua 8 = prima plată. (Dacă proba pornește în ziua 3–4, toate datele de probă de mai jos se mută la fel; structura nu se schimbă.)
- Citirea celor 2.000 de poze se termină în fundal în ziua 1–2 (ritmul cititorului din valul 2: ~40/min în condiții de fundal).
- Nu face poze noi zilnic (câteva pe săptămână), nu creează capsule, nu deschide Studio decât dacă e împins acolo.

## Tabelul zilelor-cheie

| Ziua | Azi | Notificări | „Pro luna asta” | Panoul Pro |
|---|---|---|---|---|
| **1** | Cardul motoarelor, cardul citirii cu progres, pauza de antrenament; pasul principal = antrenamentul. `FirstMinuteCard` cu duplicatele + GB din scanarea rapidă. După pornirea probei: **nimic pe Azi nu spune că e în probă** (`TrialEndCard` e ascuns: `left=7 > 2`, `TodayScreen.tsx:884`). | Nicio notificare de chemare. Rezumatul de seară tace: cere ≥3 poze **făcute azi** (`DailyDigestReceiver.kt`, `MIN_PHOTOS=3`) — ale lui sunt vechi. Progresul analizei din fundal poate apărea în timpul citirii (nu e chemare, nu ocupă registrul). | Pe Azi apare **doar dacă** un rând trece pragul (`ProThisMonth.tsx:54-59`): rândul de spațiu DA (640 MB ≥ 1 MB — numărătoarea e pe luna calendaristică și include curățenia gratuită de dinaintea abonării, `freedSpace.ts:26-31`); rândul de acord DA după ≥12 decizii (`twin.ts:57-58`); pilotul NU, timpul NU. | Insigna „Pro activ”, titlul „Ești abonat la Pro…” (`ro.ts:493-494`), „Pro luna asta” cu aceleași rânduri, lista de beneficii ca inventar deblocat. `LifetimeProof` absent (cere ≥2 sesiuni de date). **Nicio dată de sfârșit de probă, nicio dată de primă plată, niciun preț al planului activ — nicăieri în panou.** |
| **2** | Citirea se termină. Raportul de dimineață **nu apare**: se uită la pozele făcute ieri (constatarea V1-3 din valul 5), iar munca lui de ieri a fost pe poze vechi. Pasul principal: antrenamentul până la 30 de lecții, apoi ideea zilei. | Amintirea de la 9:15 poate apărea din ziua 2–3 (poze păstrate din anii trecuți la aceeași dată; zi liberă în registru, max 3/săptămână — `NotificationDay.kt`). Seara tace în continuare fără poze noi. | Aceleași două rânduri; spațiul crește cu curățeniile acum nelimitate. | Neschimbat. Proba: `left=6`, tot invizibilă. |
| **3** | Pasul principal = ideea zilei; cardul „AI-ul tău” arată acordul %. „Pro luna asta” sub pas: spațiu + acord. **Nimic despre probă** (vezi partea (b)). Posibil momentul cererii de recenzie (o dată, după 100 de decizii proprii sau 1 GB eliberați, în afara citirii/sortării — `LuminApp.tsx:379`). | Amintire sau tăcere, ca în ziua 2. Memento-ul de probă **nu** azi: e programat la `start + 5 zile, 10:00` (`trialReminder.ts:24-30`). | Ca ziua 2. Pilotul tot 0 — structural (vezi (a)1). | Neschimbat: niciun rând de probă (`trialDaysLeft()` are un singur apelant în toată aplicația: `TrialEndCard`, `paywallMoment.ts:236`). |
| **7** | Din ziua 6 apare `TrialEndCard`: „Proba gratuită se termină în 2 zile / mâine” + „După aceea începe abonamentul ales…” — **fără data exactă și fără preț** (`ro.ts:3233-3235`), cu butonul „Gestionează” spre abonamentele Play. | **Ziua 6, 10:00: memento-ul de probă** — și ocupă singurul slot de chemare al zilei (prioritatea 1 în registrul comun, `NotificationDay.kt:14-17`): în ziua 6 nu mai poate cădea nicio amintire sau rezumat. | Ca înainte. Pilotul tot 0 (ziua umbrei ≤7 < 14). | Tot fără rând de probă; cardul de pe Azi e singura suprafață de probă din aplicație. |
| **8** | Prima plată (anualul). **Niciun moment în aplicație nu marchează trecerea probă → plătit**: panoul și Azi arată identic cu ziua 7. Dacă plata pică, `PaymentIssueCard` apare abia după ce Play retrage accesul (și, după reparația din valul 5, fără cauză falsă). | Nimic nou. | Ca înainte. | Identic. Dovada plății vine doar din e-mailul Play. |
| **14** | Rutină: ideea zilei, „Pro luna asta” cu spațiu + acord (+ pilot, doar în cazul de mai jos). | Rutină: amintiri ≤3/săptămână în zile libere; rezumat doar în zilele cu ≥3 poze noi. | **Pilotul poate apărea abia acum, condiționat:** o categorie devine `ready` la ≥14 zile de la primul verdict din categorie + ≥50 de decizii + acord ≥95% (`shadowMode.ts:184-186, 201-203`), verdicturile se adună judecând propunerile din secțiunea de umbră de pe pagina „AI-ul tău” (`ShadowMode.tsx`, montată în `AiPage.tsx:29`), iar comutatorul de autonomie apare doar la `ready` și cere opt-in explicit. Dacă n-a deschis niciodată secțiunea aceea: decizii = 0 în toate categoriile → pilotul nu pornește niciodată, rândul rămâne 0. Dacă pornește: rândul pilotului apare (număr + zile) și rândul de timp, dacă ritmul e măsurabil (≥20 de intervale utilizabile, `decisionPace.ts:44-62`). | Neschimbat; `LifetimeProof` prezent de acum (totaluri pe viață). |
| **30** | Rutină. | Rutină. | **Capcana lunii calendaristice:** cardul arată luna calendaristică curentă (`proMonth.ts:13-16`, `freedSpace.ts:22-24`). Dacă a pornit pe 20 ale lunii, pe 1 (ziua ~12 a abonamentului) cifrele se resetează: luna parțială dispare din card (rămâne doar în totalurile `LifetimeProof`/`FreedCard`). În ziua 30, cardul poate fi din nou gol sau mic deși plătește de o lună — și pe Azi/„AI-ul tău” varianta fără rânduri nu randează nimic (`ProThisMonth.tsx:46, 64-66`). | `LifetimeProof` cu totalurile reale — singura dovadă cumulativă care nu se resetează. |

---

## (a) Unde simte că plătește degeaba

### AB-1 · Pilotul (autonomia pe categorii) nu poate produce nimic vizibil în primele ≥14 zile — și poate niciodată
- **Dovada:** `shadowProgress().ready` cere `days >= 14 && decisions >= 50 && agreement >= 95` (`src/core/shadowMode.ts:184-186, 201-203`). Rândul pilotului din „Pro luna asta” cere `count >= 1` din fapte `auto` (`src/ui/ProThisMonth.tsx:54`, `src/core/proMonth.ts:21-31`). Între ele: verdicturile de umbră se adună doar judecând propuneri în secțiunea din pagina AI (`src/lumin/ShadowMode.tsx:100-118`), iar activarea e opt-in per categorie, doar la `ready` (`ShadowMode.tsx:132-145`). Nicio suprafață de pe Azi nu arată progresul umbrei sau drumul spre pilot.
- **Efectul:** beneficiul-cap de afiș al panoului („AI decide pentru tine”) e tăcut toată proba și prima săptămână plătită. Abonatul nu vede nici măcar „învață încă: ziua 3 din 14”.

### AB-2 · „Decid tot” e pornit doar dintr-un alegător de pe pagina AI și cade tăcut fără precizie măsurată
- **Dovada:** `decideRestIfAllowed` iese cu 0, fără niciun mesaj, dacă autonomia nu e `all` **sau** `readSafety().safe` e fals (`src/lumin/autoSort.ts:49-56`). `safe` cere ≥15 respingeri ferme judecate de om cu precizie ≥85% (`src/lumin/twin.ts:77-87`). Cardul care propune treptele cere procent ≥85 + ≥30 de decizii + `safe`, și propune **un singur pas** (`suggest → sure → all`) la fiecare acceptare (`src/lumin/autonomyOffer.ts:32, 41-49`).
- **Efectul:** un abonat care nu deschide „AI-ul tău” nu atinge niciodată beneficiul; unul care îl setează manual prea devreme nu află de ce nu se întâmplă nimic.

### AB-3 · Pilonul Studio (film fără semnătură, album PDF) produce valoare doar dacă deschide singur uneltele
- **Dovada:** porțile `film`/`album` sunt apelate doar din uneltele respective (valul 8, Y1-1/Y1-2); pe Azi, Studio e sub „Mai multe” (`TodayScreen.tsx`, blocul `lx-more`). Niciun moment din prima lună nu propune unui abonat prima creație.
- **Efectul:** dacă nu încearcă singur un film sau albumul, jumătate din lista de beneficii rămâne hârtie toată luna.

### AB-4 · Curățenia nelimitată se deosebește de gratuit o singură dată pe lună — la a doua curățenie mare
- **Dovada:** gratuitul include o curățenie mare pe lună (`freeCleanupStatus.ts` — cheia `cp.freeCleanup.month`); poarta `cleanup` blochează abia de la a doua. Un utilizator ușor (o curățenie/lună) nu atinge niciodată diferența; excepția vizibilă e curățenia pe dosare, încuiată mereu.
- **Efectul combinat cu AB-1/AB-2:** în scenariul declarat, în zilele 1–7 valoarea Pro **folosită** e: curățeniile peste prima + (poate) o creație. Restul e promisiune cu dată de pornire necunoscută pentru el.

### AB-5 · Singura cifră vizibilă zilnic (spațiul eliberat) nu e atribuibilă lui Pro și se resetează la lună calendaristică
- **Dovada:** rândul de spațiu din „Pro luna asta” e `freedSummary().month` — totalul lunii, gratuit + Pro (eticheta e cinstită: „spațiu eliberat luna asta”, `ro.ts:3436`), iar cheia e luna calendaristică (`freedSpace.ts:22-31`). Vezi ziua 30 din tabel.

---

## (b) Ziua 3 — anularea probei

**Ce s-a acumulat vizibil până în ziua 3:** spațiul eliberat (real, ~1–2 GB după curățeniile zilelor 1–3 — dar amestecat gratuit + Pro, AB-5); acordul % (după ≥12 decizii); 1–2 folosiri ale curățeniei nelimitate; eventual o creație. **Ce lipsește exact în ziua 3:**

1. **Orice semnal despre probă.** `left = 5`, iar singura suprafață de probă din aplicație se aprinde la `left <= 2` (`TodayScreen.tsx:880-884`). Panoul de abonat nu are rând de probă (verificat: `trialDaysLeft()` — un singur apelant, `paywallMoment.ts:236-247`). Nu știe din aplicație **când** se termină proba, **cât** plătește prima dată și **la ce dată** — deși toate trei sunt calculabile din datele locale (începutul probei + durata, `trialReminder.ts:24-30`; prețul planului e încărcat din Play în același panou).
2. **Orice dovadă că pilotul vine.** Zero fapte, zero explicație a drumului de 14 zile (AB-1). În ziua 3, beneficiul principal pare o promisiune neîncepută.
3. **Un motiv să nu anuleze „de siguranță”.** Anularea în ziua 3 e alegerea prudentă pentru un om care nu vede valoare și nu știe cât mai are: nimic nu-i arată ce a primit deja, iar anularea nu costă nimic vizibil. (Partea bună, deja reparată în valul 5: dacă anulează, memento-ul de probă se anulează corect și nu-l minte în ziua 6 — `trialReminder.ts:44-49, 63-68`.)

**Momentul cinstit care ar arăta valoarea înainte de ziua 3:** nu o notificare nouă și nu un panou, ci **rândul de probă din panou, din ziua 1** (propunerea AB-P1), cu data primei plăți și prețul, lângă cifrele deja reale din „Pro luna asta” — plus, în ziua 3, nimic altceva nu e nevoie: omul care deschide panoul să-și verifice abonamentul vede dintr-o privire ce a primit (spațiul, din cifrele lui) și ce urmează (data + prețul). Orice „îți va lipsi X” ar fi presiune; cifrele lui + data sunt fapte.

---

## (c) Propuneri (specificații gata de implementat)

### AB-P1 · Rândul de probă în panoul Pro + data și prețul în cardul/memento-ul de sfârșit de probă
- **Starea de acum:** `src/ui/PremiumPanel.tsx:231-234` — la abonat se randează insigna, titlul și `ProThisMonth`, fără stare de probă. `lx.trialEnd.sub` (`src/i18n/ro.ts:3235`) nu conține data primei plăți și prețul, deși ambele sunt calculabile (începutul probei e în jurnalul `paywallMoment`, durata prin `trialLength`, prețul planului e deja încărcat în panou; `firstPaymentDate` există la `PremiumPanel.tsx:569` pentru termenii de dinaintea cumpărării).
- **Schimbarea exactă:** (1) În `PremiumPanel`, sub `premium.lead.active` și deasupra `ProThisMonth`, când `trialDaysLeft() !== null`: un rând `premium-trial-line` cu zilele rămase, data primei plăți (= începutul probei + `trialLength`, formatată ca `firstPaymentDate`) și prețul planului activ (din planurile încărcate, după `productId`-ul dreptului activ; dacă planurile nu s-au încărcat, rândul arată doar zilele + data, fără preț inventat) + legătura existentă „Gestionează” (`SUBSCRIPTIONS_URL`, deja folosită la `PremiumPanel.tsx:525`). (2) `lx.trialEnd.sub` primește parametrii `{date}` și `{price}`, completați identic în `TrialEndCard` (`TodayScreen.tsx:891`) și la programarea memento-ului (`LuminApp.tsx:290`, `PremiumPanel.tsx:304` — textele se construiesc la programare, data e calculabilă atunci). Poarta cardului (`left <= 2`) nu se schimbă.
- **Textele:** cheie nouă `premium.trialLine.other`: RO „Probă gratuită: mai ai {count} zile. Prima plată: {date}, {price} pe an.” / EN „Free trial: {count} days left. First payment: {date}, {price} per year.”; `premium.trialLine.one`: RO „Probă gratuită: mai ai o zi. Prima plată: {date}, {price} pe an.” / EN „Free trial: 1 day left. First payment: {date}, {price} per year.” (varianta pe lună folosește același șablon cu perioada planului). `lx.trialEnd.sub` devine: RO „După aceea începe abonamentul ales: prima plată pe {date}, {price}. Dacă nu vrei să continui, îl oprești din Google Play, oricând; ce ai sortat rămâne al tău.” / EN „After that, the plan you chose begins: first payment on {date}, {price}. If you don’t want to continue, cancel in Google Play at any time; what you’ve sorted stays yours.”
- **Testul propus:** `src/ui/PremiumPanel.flows.test.tsx` — test nou „rândul de probă arată zilele, data primei plăți și prețul”: jurnal de plată însămânțat cu `trial_started` (cu `days`), planuri încărcate → rândul randat cu data calculată; fără `trial_started` → rândul lipsește. În `src/lumin/trialReminder.test.ts` sau un test de card: `lx.trialEnd.sub` randat cu `{date}`/`{price}` completate.
- **Efortul:** mic. **Riscul:** mic — afișare doar; prețul vine din Play, cu rezervă fără preț.
- **Gratuitul:** neatins — niciun apel de poartă nu se schimbă; rândul apare doar la abonați în probă.

### AB-P2 · Starea goală din panou spune de ce pilotul n-a lucrat încă — cu cifrele umbrei lui
- **Starea de acum:** `src/ui/ProThisMonth.tsx:64-66` — în panou, starea goală e o singură linie generică (`premium.month.empty`), care nu spune că pilotul are o poartă de timp/dovezi și nici unde e progresul. Progresul real există, dar doar pe pagina AI: `shadowProgress` (`src/core/shadowMode.ts:191-204`), randat în `src/lumin/ShadowMode.tsx:122-148`.
- **Schimbarea exactă:** doar în varianta `panel`, când `count === 0`: sub linia existentă, o a doua linie calculată din categoria de umbră cea mai avansată (max după decizii, din `readShadowState()` + `shadowProgress`): zilele și deciziile ei reale. Dacă nicio categorie n-are vreo decizie, a doua linie nu apare. Variantele `today`/`brain` nu se schimbă (rămân invizibile fără rânduri).
- **Textele:** cheie nouă `premium.month.learning`: RO „Pilotul învață încă din verdictele tale: {decisions} din 50 de decizii și ziua {days} din 14 la {cat}. Progresul lui e pe pagina «AI-ul tău».” / EN „The pilot is still learning from your verdicts: {decisions} of 50 decisions and day {days} of 14 for {cat}. Its progress lives on the “Your AI” page.” Numele categoriei din cheile existente `lx.shadow.cat.*`.
- **Testul propus:** `src/ui/ProThisMonth.test.tsx` (nou) — cazul `count=0` + stare de umbră însămânțată (o categorie cu decizii) → linia apare cu numerele exacte; fără decizii → linia lipsește; varianta `today` cu aceleași date → nimic randat.
- **Efortul:** mic–mediu (citirea stării umbrei în componentă; funcțiile există). **Riscul:** mic — cifrele sunt ale lui, verificabile pe pagina AI.
- **Gratuitul:** neatins — componenta e randată doar la abonați.

### AB-P3 · După trecerea lunii calendaristice, cardul arată o lună în urmă, etichetat — 7 zile
- **Starea de acum:** `summarizeProMonth(entries, now)` și `freedSummary(now).month` privesc doar luna curentă (`src/core/proMonth.ts:13-16`, `src/core/freedSpace.ts:35-38`); la trecerea lunii, pe Azi/„AI-ul tău” cardul dispare (`ProThisMonth.tsx:46`), deși abonamentul e la ziua ~12.
- **Schimbarea exactă:** în `ProThisMonth` (variantele `today` și `brain`; în `panel` la fel, peste linia de gol): dacă luna curentă n-are niciun rând **și** ziua lunii ≤ 7 **și** luna trecută are cel puțin un rând, se randează aceleași rânduri calculate pentru luna trecută (`summarizeProMonth` cu un `now` din luna trecută — funcția primește deja `now`; spațiul din `readFreed()` pe cheia lunii trecute), cu titlul lunii trecute. Din ziua 8 a lunii, comportamentul actual.
- **Textele:** cheie nouă `premium.month.lastTitle`: RO „Pro luna trecută · {month}” / EN „Pro last month · {month}”. Rândurile refolosesc etichetele existente.
- **Testul propus:** `src/core/proMonth.test.ts` — `summarizeProMonth` cu `now` în luna următoare întoarce numărătoarea lunii trecute (funcția e deja parametrizată); `src/ui/ProThisMonth.test.tsx` — luna curentă goală + luna trecută cu rânduri + ziua 5 a lunii → cardul lunii trecute; ziua 9 → nimic.
- **Efortul:** mic. **Riscul:** mic — eticheta spune explicit „luna trecută”, fără amestec de luni.
- **Gratuitul:** neatins — doar abonați, doar afișare.

### AB-P4 · Linia de confirmare probă → plătit, în panou, 7 zile după prima plată
- **Starea de acum:** după ziua 8, niciun ecran nu marchează trecerea; panoul arată identic cu ziua probei (`PremiumPanel.tsx:231-234`), iar dovada plății vine doar din afara aplicației.
- **Schimbarea exactă:** în `PremiumPanel`, sub titlu: când proba s-a terminat de cel mult 7 zile (începutul probei + `trialLength` din jurnalul `paywallMoment`, în trecut și la ≤7 zile) **și** dreptul e activ, un rând de confirmare cu data sfârșitului probei. După 7 zile sau fără probă în jurnal, rândul nu apare niciodată.
- **Textele:** cheie nouă `premium.trialDone`: RO „Proba s-a terminat pe {date}. Abonamentul Pro e activ.” / EN „Your trial ended on {date}. Your Pro subscription is active.”
- **Testul propus:** `src/ui/PremiumPanel.flows.test.tsx` — jurnal cu `trial_started` acum 9 zile (probă de 7) → rândul apare cu data; acum 20 de zile → rândul lipsește; fără probă → lipsește.
- **Efortul:** mic. **Riscul:** mic — o linie de stare, o singură dată pe parcursul a 7 zile, fără nicio cerere atașată.
- **Gratuitul:** neatins — doar abonați, doar informare.

### AB-P5 · Alegătorul de autonomie spune, la „Decid tot”, ce lipsește măsurat — nu doar „în pauză”
- **Starea de acum:** în `AutonomyPicker` (`src/lumin/TwinParts.tsx:60-72`), starea „în pauză” apare doar când `all` e deja ales și dreptul a căzut. Un abonat cu `all` neales vede textul generic, deși blocajul real e măsurabil: `readSafety()` (deja importat în `TwinParts.tsx`) dă respingerile ferme judecate și precizia (`src/lumin/twin.ts:77-87`; praguri `MIN_REJECTS=15`, `SAFE_PRECISION=0.85`).
- **Schimbarea exactă:** în `AutonomyPicker`, pentru opțiunea `all`, când dreptul e activ și valoarea curentă nu e `all`: sub-textul devine, după caz — (i) respingeri judecate < 15: textul cu numărul rămas (15 − respingeri); (ii) respingeri ≥ 15 dar precizie < 85%: textul fără număr de mai jos; (iii) `safe`: textul generic existent. Nicio altă opțiune nu se schimbă; `decideRestIfAllowed` nu se atinge.
- **Textele:** chei noi: `lx.twin.auto.all.needsVerdicts`: RO „Se pornește după ce judeci încă {count} poze pe care le-am scos eu.” / EN „It turns on after you judge {count} more photos I set aside.”; `lx.twin.auto.all.needsPrecision`: RO „Încă nu te nimerește destul la pozele scoase — mai judecă din ele și revine singur.” / EN „It doesn’t match you closely enough on set-aside photos yet — judge more of them and it comes back on its own.”
- **Testul propus:** `src/lumin/TwinParts.test.tsx` (sau fișierul de teste al alegătorului, dacă există separat) — stare de siguranță însămânțată cu 9 respingeri → sub-textul cu „încă 6”; cu 15+ respingeri și precizie 70% → textul fără număr; cu `safe` → textul generic.
- **Efortul:** mic. **Riscul:** mic — textele spun condiții reale, fără promisiune de dată; cazul (ii) e formulat fără număr tocmai ca să nu promită un prag greșit.
- **Gratuitul:** neatins — cazul tratat e doar al abonatului; pentru neabonați rămân insigna PRO și comportamentul actual.

---

**Limita cercetării:** ziua și cifrele scenariului sunt declarate ca ipoteze la început; tot ce ține de cod (praguri, porți, apelanți, texte) e verificat în fișierele citate. Comportamentul nativ al registrului de notificări e citit din `NotificationDay.kt` și receptori, nu rulat pe dispozitiv.

---

# ANEXA C — Seriile de noapte: metoda, cazurile, calculul (AC)

# Valul 10, Partea C — Seriile: ramura de noapte (raport AC)

**Programul „Venituri din abonamente" · Cercetare și măsurare Muse, implementare Claude**
Data: 16 decembrie 2026 · Cod măsurat: `origin/claude/fix-serii` la `56848686` (`groupSelection.ts` cu C1 aplicată și plafonul ×1,25 condiționat de lipsa `motionRatio`)
**Zero modificări în repo.** Fișierele noi sunt în `docs/rapoarte/val-10-fisiere/`, necomise (le comite integratorul pe `muse/val-10-fisiere`).

---

## 1. Metoda și regulile declarate

**De ce era nevoie de un set nou.** Setul din valul 7 nu are niciun candidat cu `motionRatio`. Pe el, forma actuală a plafonului — (a) plafon doar când `motionRatio` lipsește — și forma (b) plafon necondiționat sunt **aceeași funcție** (verificat din nou în rularea asta: câștigători identici în toate cele 96 de rânduri). Ajustarea lui Claude din valul 8 („plafonul doar fără `motionRatio`, pentru că cu măsurătoarea de mișcare judecata știe care cadru e chiar mișcat") nu putea fi judecată pe setul vechi. Setul nou o judecă: **toți candidații au `motionRatio` măsurat și expunere < 40, iar cadrul întunecat stă la câștig de întuneric `darkGain` > 1,25 (expunere < 32)** — exact zona în care plafonul prinde.

**Mecanica, din cod** (`groupSelection.ts:147`, `qualityJudge.ts`): claritatea judecată = claritatea măsurată × `darkGain(expunere)` (cel mult ×2,5); plafonul de comparație o taie la măsurat ×1,25. `cameraShake` ține orice cadru cu `motionRatio < 0,20` și claritate măsurată < 65 la judecat ≤ 44 — **în toate formele**, independent de plafon. Pe poze reale nemișcate, `motionRatio` e ≥ ~0,26 (constanta măsurată din `qualityJudge`); 0,20–0,26 e zonă gri, nemodelată de niciun termen.

**Regulile umane (HN), scrise înainte de rulare** (integral în antetul fixture-ului):
- **HN1 — mișcatul pierde:** cadrul cu semnătură de mișcare (< 0,20) pierde în fața unui cadru nemișcat (≥ 0,26) cu claritatea judecată ≥ 45.
- **HN2 — între nemișcate, în noapte cu lumini, corecția decide:** scenă de noapte adevărată (`brightLevel ≥ 60`), cadre nemișcate → câștigă claritatea judecată mai mare, la diferențe ≥ 8. Întunericul se ridică la editare; neclaritatea nu.
- **HN3 — zona gri (0,20–0,26):** la diferențe de claritate judecată ≤ 10 pierde în fața nemișcatului; câștigă doar cu avantaj > 15 și claritate măsurată ≥ 55.
- **HN4 — ochii și prezența, ca ziua:** H1/H1b/H7 din setul vechi, cu claritatea judecată.
- **HN5 — fără lumini, subexpunerea rămâne defect:** H5 din setul vechi, neschimbată de prezența `motionRatio` la un cadru nemișcat: câștigul de întuneric peste ×1,25 pe un cadru fără lumini e zgomot amplificat; măsurătoarea de mișcare spune dacă aparatul a tremurat, nu dacă senzorul a avut semnal.

**Setul:** 17 serii (sub-familii: A — întunecat nemișcat și clar, 4 · B — mișcatul pierde, 3 · C — zona gri, 3 · D — fără lumini, perechile F7 cu `motionRatio`, 3 · E — ochi/prezență noaptea, 3 · ECHI — echivalență, 1), 16 în bandă, 1 în afara benzii (FN-C3). Aceeași formă de fixture și același stil de test ca în valul 7.

**Cele trei forme rulate** (copii în afara repo-ului, câte o singură linie schimbată — linia plafonului; descompunerile de scor sunt verificate contra `fixedScore` real, abatere 0 pe toți candidații ambelor seturi):
- **(a) codul curent:** plafon doar când `motionRatio` lipsește;
- **(b) plafon necondiționat:** plafon la orice expunere < 40;
- **(c) fără plafon:** comparația folosește claritatea judecată întreagă.

---

## 2. Tabelul cazurilor noi: declarat × (a) × (b) × (c)

| Caz | Regula | Declarat | (a) curent | (b) necondiționat | (c) fără plafon |
|---|---|---|---|---|---|
| FN-A1 | HN2 | d | **d ✓** | l ✗ | **d ✓** |
| FN-A2 | HN2 | d | **d ✓** | l ✗ | **d ✓** |
| FN-A3 | HN2 | d | **d ✓** | l ✗ | **d ✓** |
| FN-A4 | HN2+HN1 | a | **a ✓** | b ✗ | **a ✓** |
| FN-B1 | HN1 | s | **s ✓** | k ✗ (mișcatul!) | **s ✓** |
| FN-B2 | HN1 | s | s ✓ | s ✓ | s ✓ |
| FN-B3 | HN1 | s | s ✓ | s ✓ | s ✓ |
| FN-C1 | HN3 | s | g ✗ | **s ✓** | g ✗ |
| FN-C2 | HN3 | g | g ✓ | g ✓ | g ✓ |
| FN-C3 (afara benzii) | HN3 | s | g ✗ | **s ✓** | g ✗ |
| FN-D1 | HN5 | l | d ✗ | **l ✓** | d ✗ |
| FN-D2 | HN5 | l | d ✗ | **l ✓** | d ✗ |
| FN-D3 | HN5+HN1 | s | s ✓ | s ✓ | s ✓ |
| FN-E1 | HN4/H1b | d | d ✓ | d ✓ | d ✓ |
| FN-E2 | HN4/H7 | d | d ✓ | d ✓ | d ✓ |
| FN-E3 | HN4/H1 | l | l ✓ | l ✓ | l ✓ |
| FN-ECHI | H-ECHI | oricare | a ✓ | a ✓ | a ✓ |

**Totaluri pe setul nou:** (a) **13/16** în bandă, 0/1 afară · (b) **11/16** în bandă, 1/1 afară · (c) **13/16**, 0/1 — (a) și (c) dau câștigători identici în toate cele 17 serii, prin construcție (toți candidații au `motionRatio`, deci condiția formei (a) nu se declanșează niciodată aici).

**Verificarea pe setul vechi (aceeași rulare):** (a) = (b) **73/74** în bandă, 10/19 afară, sonde 3/3 — baza din valul 9, reconfirmată; (c) **69/74**: se întorc exact cele 4 cazuri F7 numite în valul 9 (s35-e18, s45-e18, s55-e18, s55-e25).

**Totaluri combinate, în bandă (90 de cazuri): (a) 86 · (b) 84 · (c) 82.**

---

## 3. Verdictul: ajustarea e PARȚIAL CORECTĂ

### Unde e corectă — și plafonul necondiționat ar face rău activ
- **Cadrele nemișcate în noapte cu lumini (FN-A1…A4):** plafonul (b) le întoarce pe toate 4 spre cadrul mai luminat și adevărat mai moale. Exemplu FN-A1: cadrul întunecat are judecata 66,7; (b) îl compară la 50,0 (brut 40 × 1,25) — șterge exact corecția de întuneric pe care HN2 o creditează — și pierde cu 0,6157 contra 0,6567. Pe ramura asta, argumentul lui Claude ține: cadrul e măsurat nemișcat (0,36–0,42), întunericul e al scenei (lumini în cadru), iar corecția e cea validată pe poze reale.
- **FN-B1, cazul-capcană:** cadrul nemișcat e cel întunecat (judecată 60). Plafonul (b) îl coboară la 37,5 — **sub** tavanul de 44 al cadrului mișcat — și codul ar alege poza mișcată (0,6127) în locul celei nemișcate (0,5647). Un plafon necondiționat nu e doar inutil aici, e greșit.
- **Cadrele mișcate (FN-B2, B3, D3 — controale):** corecte în toate cele trei forme. `cameraShake` le ține judecata la 44 independent de plafon; pe ramura asta ajustarea e **neutră**, exact cum a argumentat Claude.

### Unde e greșită — protecția H5 încetează tăcut când apare `motionRatio`
- **FN-D1 și FN-D2 sunt perechile F7 din setul vechi cu `motionRatio` adăugat** (ambele cadre nemișcate, 0,40–0,46; fără lumini de noapte). Mecanismul e identic cu F7-s45-e18: la FN-D1, cadrul de expunere 18 primește judecata 100 (45 × 2,22) și, fără plafon, câștigă cu 0,7223 contra 0,6110; cu plafon, e comparat la 56,3 și pierde (0,5692). Pentru un cadru **nemișcat**, niciun termen al judecății nu consumă `motionRatio` — prezența lui nu certifică nimic despre câștigul de întuneric. Condiția actuală leagă protecția de *absența unei măsurători*, nu de proprietatea care o justifică; practic, protecția H5 dispare exact pe măsură ce analizele devin mai bogate și încep să scrie `motionRatio`.

### Ce nu modelează nicio formă: zona gri (0,20–0,26)
FN-C1 (în bandă) și FN-C3 (afara benzii) sunt pierdute de (a)/(c): cadrul parțial mișcat câștigă prin judecata umflată de câștig (71,7 contra 62,2 la C1, diferență 9,5 ≤ 10). Forma (b) nimerește partea declarată în ambele, dar **incidental** — plafonul taie după expunere, nu după mișcare. Iar FN-C2 arată că plafonul nu pedepsește un cadru gri adevărat mult mai bun: chiar plafonat la 72,5, rămâne peste nemișcatul de 59,4.

### Diagnosticul: condiția care desparte cazurile nu e prezența lui `motionRatio`
Am rulat, ca diagnostic, trei condiții alternative ale aceleiași linii (aceeași metodă, aceleași seturi):

| Forma-diagnostic | Setul vechi | Setul nou (în bandă / afară) |
|---|---|---|
| (d) plafon doar fără lumini de noapte (`brightLevel < 60`) | 73/74 | 15/16 · 0/1 (pierde doar zona gri) |
| (e) plafon doar dacă nu e măsurat nemișcat (`motionRatio < 0,26` sau absent) | 73/74 | 14/16 · 1/1 (pierde doar D1, D2) |
| (f) plafonul se ridică doar la nemișcat măsurat **în** noapte cu lumini (ambele condiții) | 73/74 | **16/16 · 1/1** |

Forma (f) pierde, pe ambele seturi, un singur caz în bandă: F12-s3, reziduul cunoscut din valul 9 (copilul care râde, corecția C2 neaplicată). **Rezerva de onestitate:** regulile HN reiau pragurile pe care sistemul însuși le folosește deja (60 din `lowKeyWithLights`, 0,20/0,26 din măsurătorile lui `cameraShake`), deci scorul curat al formei (f) e parțial prin construcție — e un diagnostic despre *care condiție face separarea în evidența existentă*, nu o dovadă independentă. Confirmarea ar cere serii din poze reale de noapte, cu câștigătorul declarat de om pe poze, nu pe semnale.

**Concluzia pentru implementare:** forma actuală (a) e cea mai bună dintre cele trei cerute pe total (86/90), iar revenirea la plafonul necondiționat ar fi un pas înapoi (84/90, cu FN-B1 ales greșit activ). Dar condiția ei — prezența `motionRatio` — e un proxy care acoperă două situații diferite: nemișcatul în noapte cu lumini, unde ridicarea plafonului e corectă, și nemișcatul fără lumini, unde pierde protecția H5. Dacă se atinge linia, condiția susținută de măsurători e conjuncția din (f); zona gri rămâne deschisă în orice formă.

---

## 4. Fișierele livrate

În `docs/rapoarte/val-10-fisiere/` (necomise; pentru ramura `muse/val-10-fisiere`, fără `src/` atins — Claude le mută în `src/core/` lângă perechea din valul 7):

- **`groupSelectionNight.eval.fixture.json`** — cele 17 serii, cu regulile HN1–HN5 în antet și nota explicativă pe fiecare serie.
- **`groupSelectionNight.eval.test.ts`** — de sine stătător, în stilul celui din valul 7: verifică completitudinea setului (inclusiv că toți candidații au `motionRatio` și expunere < 40), afirmă podeaua de azi (13/16, pe total și pe sub-familii) și numește exact cazurile pierdute de codul curent (`KNOWN_MISSES`: FN-C1, FN-D1, FN-D2, FN-C3) — orice schimbare a condiției plafonului îl întoarce intenționat, ca actualizarea să fie deliberată. **Verificat verde pe codul curent real** (copii în afara repo-ului, vitest: 4/4 teste, tabelul pe sub-familii A 4/4 · B 3/3 · C 1/2 · D 1/3 · E 3/3 · ECHI 1/1).
