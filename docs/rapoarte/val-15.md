# Raport integrat — Valul 15 (Remăsurarea, „Sortează ca mine", drumul spre prima plată, stabilitate înainte de lansare)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Design: `origin/claude/redesign-c` la `67e7f045` · Logică: `origin/claude/fix-serii`
**Zero modificări în repo.** Structura: primele 10 constatări, apoi partea 0 (remăsurarea), A (acordul AI–om), B (drumul spre prima plată), C (stabilitatea).

---

## PRIMELE 10 CONSTATĂRI P0/P1

1. **[C · P0] Coșul citit cu limită de 300 își pierde drumul de restaurare, tăcut.** Pluginul nativ interoghează coșul Android cu limita 300; aplicația tratează orice poză din jurnalul ei care nu apare în lista nativă ca „deja restaurată/golită" și o purjează la prima deschidere a „Șterse recent". O curățenie în bloc de 500–5.000 de poze (normală la o galerie de 30.000) pierde din listă tot ce e peste 300, deși pozele sunt fizic încă în coșul Android — fără eroare, fără mesaj. Corecția: paginare în plugin + un steag „listă incompletă" care blochează purjarea cât lista e trunchiată.
2. **[Partea 0 · P1] Sarcina mare de după Azi rămâne (~13,3 s), dar e atribuită complet — și nu e niciuna din reparațiile recente.** E a patra citire integrală nefeliată din aceeași familie: calculul fețelor pentru oameni citește toate cele 30.000 de analize cu amprente dintr-o bucată, declanșat chiar de pe Azi, prin cardul „Cine e aceasta?". Reparațiile valurilor 13–15 (momente, lărgiri, rescorare) nu se contrazic — sarcina rămasă nu e a lor. Mai sunt 6 sarcini de 1,2–1,8 s. Direcțiile pentru Claude sunt în partea 0 (citire în pagini doar cu câmpurile de fețe, sau amânarea calculului după liniște / la apropierea cardului). Martorul Momente: stabil ~1,9 s, închis definitiv. ANR-ul: reparat în cod pe toate ramurile; jurnalele Actions nu sunt accesibile de aici (conectorul n-are instrumente pentru rulări) — punctul se închide când răspunsul citează un tur de emulator curat.
3. **[B-1 · P1] Panoul Pro și fișa vând Pilotul autonom ca beneficiu principal Pro — dar autonomia nu e poartă Pro deloc în cod.** Nicio verificare de abonament pe pornirea autonomiei: un utilizator gratuit care ajunge „gata" în modul umbră o pornește gratuit. Ce e închis verificabil e „Decide tot" la cerere. Propunerea 1 rescriie rândurile pe ce e închis cu adevărat, fără să mute nimic gratuit după paywall; dacă Pilotul trebuie să devină beneficiu Pro, e **decizie de produs pentru Alin/Claude**, marcată ca atare.
4. **[A · P1] Explicațiile mint în 19% din cazuri (8/42, 9 afirmații false distincte).** Memele, ecranul de laptop și captura de joc sunt numite „document" (orice poză cu text ≥15% ajunge la Acte); cascada cu expunere lungă primește „nu e destul de clară și orizontul e strâmb" — ambele false (claritatea e peste pragul de defect, iar înclinarea lipsește din semnale și afirmația vine din valoarea implicită); „moment frumos (sărbătoare, joacă sau râs)" la simpli zâmbitori; „nu privește spre aparat" ca cusur la un bebeluș care doarme. Cele 5 propuneri + testul de evaluare care îngheață podelele sunt în partea A.
5. **[A · P1] Siguranța pe oameni ține; frecarea e în altă parte.** Eroarea gravă (a) — AI respinge o poză cu cineva drag: **0 din 14**. Eroarea (b) — păstrează gunoi: mai frecventă (cadrul pierdut dintr-o rafală ales cu 93, dublura de apus cu 75; regula de serie le rezolvă alegând corect câștigătorul). Cazurile-limită reale sunt „de decis" care obosesc: bebelușul care doarme (scor 18, ținut doar de regula pentru oameni) și copilul cu fața acoperită.
6. **[A · P1] Primele 30 de lecții nu apropie monoton: acordul pe restul cazurilor merge 9/12 → 9/12 → 7/12 → 7/12.** Lecțiile valorează cel mai mult în aceeași categorie (seriile: −35 de puncte, spre bine) și tot ele pot trage în jos alte categorii prin coloana globală (mâncarea a tras tortul copilului cu −29); un lot dezechilibrat (9 respingeri din 10) scade acordul pe termen scurt — costul e muncă în plus, nu pierderi. Nu se mișcă deloc: capturile/actele (drumul lor nu citește scorul) și oamenii fără față detectată.
7. **[C · P1] Apelurile native de coș/restaurare/selector n-au niciun timeout** — se așază doar în callback-ul Kotlin; un rezultat pierdut lasă ecranele de curățenie blocate pe „ocupat" fără mesaj. La fel billing-ul: fără timeout, promisiunea atârnată lasă steagul de cumpărare pornit toată sesiunea, iar cumpărările următoare întorc „anulat" — blocarea e deghizată în anulare a utilizatorului.
8. **[C · P1] „Păstreaz-o" din foile de curățenie trăiește doar în memorie, în toate foile** — moartea procesului pierde integral munca de revizuire (potențial sute de cruțări). Nu e P0 pentru că direcția e sigură (fără confirmare nu se șterge nimic), dar riscul e confirmarea a doua oară, din grabă, fără cruțări. Tiparul de remediere există deja în aplicație (sesiunea de sortare).
9. **[C · P1] Importul e ~O(N²) la 30.000** (fiecare pachet rescanează biblioteca de 4 ori; ~450M comparații) și **partajarea poate șterge pozele fără să le importe**: dacă un import e deja în curs, importul refuză tăcut, dar curățarea fișierelor partajate continuă. Plus: contoarele de înregistrări sărite la restaurarea backup-ului nu ajung niciodată la om — mesajul de succes ascunde exact pierderea.
10. **[C · P1] Cheile compuse dinamic: 33 de tipare verificate, toate acoperite — cu o singură familie ruptă: numele de stare.** Trei chei lipsesc din dicționare, iar omul vede cheia brută în propoziție: la anunțul de Anulează după o decizie pe o poză „candidat" și pe rândurile de re-hotărâre din jurnal (exact cazurile frecvente). Propunerea: cele 3 chei RO+EN în același commit + o santinelă care compune numele pentru toate valorile domeniilor închise.

**Verificat sănătos (partea C):** sortarea și citirea își păstrează starea corect la întreruperi (decizii scrise la fiecare gest, reluare prin recalculare); cumpărarea dublă la schimb de plan e închisă; reparațiile anterioare (favorite care cad închis, felierea rescorării) sunt reale în codul de azi.

---

---

# PARTEA 0 — Remăsurarea (P0)

# Valul 15, Partea 0 — Remăsurarea primului minut după Azi + verificarea ANR

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod măsurat: `origin/claude/redesign-c` la `67e7f045` (conține `c20d13a6` + `67e7f045`)
**Zero modificări în repo.** Montare identică cu valurile 11–14: build de producție din capul curent (`vite build --sourcemap`, în copia din `~/workspace/val11-build/app`), profil proaspăt de 30.000 de poze (copie a profilului însămânțat), emulare Pixel 7, CPU ×4. Rezultate brute: `~/workspace/val11-build/results/w15-30000.json` și `w15-cpuprofile.json`; scripturi: `~/workspace/cherrypic-audit/val22-P0-perf.py` / `val22-P0-profile.py`.

**Verdictele, pe scurt:**
- **Punctul 1 (primul minut după Azi): ÎNCĂ DESCHIS.** Sarcina unică de ~13–14 s persistă, aproape neschimbată ca mărime și poziție față de valul 14 — dar acum e atribuită complet: nu mai e nici rescorarea, nici `applyMoments`, ci calculul de fețe al cardului „Cine e?" de pe Azi, care citește integral tabela de analize.
- **Punctul 2 (ANR): reparația e verificată din cod pe toate ramurile; jurnalele Actions nu sunt accesibile de aici** (limită declarată mai jos) — confirmarea din smoke rămâne de citit în interfața Actions.

---

## 1. Primul minut după Azi la 30.000 de poze

### Cifrele (rularea fără profiler — sursa oficială pentru durate)

- **Azi apare la 25.260 ms** (valul 14: 24.973 ms — neschimbat).
- **Sarcini de peste 1 s în primul minut după Azi: 7** (valul 14: 3):

| Poziție după Azi | Durată |
|---|---|
| ~+1,6 s | 1.819 ms |
| **~+9,7 s** | **13.278 ms** |
| ~+27,9 s | 1.172 ms |
| ~+41,2 s | 1.663 ms |
| ~+44,4 s | 1.341 ms |
| ~+47,0 s | 1.358 ms |
| ~+49,9 s | 1.228 ms |

- Restul sarcinilor din minut sunt mici (≤ ~420 ms). **Răspunsul direct la întrebare: da, mai există sarcini de peste 1 s — șapte, dintre care una de 13,3 s.**

### Atribuirea sarcinii de 13,3 s (rularea cu profiler)

În rularea cu profiler, aceeași sarcină măsoară 14.427 ms la ~+8,4 s după Azi. Fereastra ei, descompusă pe funcții (timp propriu, rezolvat prin hărțile de sursă ale build-ului de măsură — build-ul de măsură le are, spre deosebire de cel de producție):

| Funcție | Timp propriu | Ce e |
|---|---|---|
| `onsuccess` (Dexie/IndexedDB) | ~8,1 s (56%) | materializarea rezultatului unei citiri integrale |
| Colectorul de gunoi | ~4,4 s (30%) | alocările citirii (analize cu amprente) |
| Funcții anonime din `src/lumin/faces.ts` (l. 74–93) | ~2,0 s (14%) | scanarea analizelor + pregătirea grupării de fețe |
| `src/core/faceClusterPool.ts` | ~0,02 s | gruparea propriu-zisă (în fir separat, ieftină) |

**Trecerea care o produce: `computePeopleFaces` din `src/lumin/faces.ts:74`** — `db.analyses.toArray()`, adică citirea integrală a tuturor celor 30.000 de analize (cu amprentele SFace), urmată de scanarea lor pe firul principal. Nu face parte din lanțul amânat `afterQuiet` și nu e niciuna din trecerile reparate în valurile 13–15: e pe drumul de randare al lui Azi însuși. Lanțul de apel, verificat în cod:

- `src/lumin/TodayScreen.tsx:464` — Azi randează `<WhoIsThis />` (cât sortarea nu e activă);
- `src/lumin/WhoIsThis.tsx:47` — `usePeopleFaces(persons, faceVersion)`;
- `src/lumin/faces.ts:115` → `faces.ts:74` — citirea integrală + gruparea, o singură dată per versiune (promisiune partajată între ecrane — mecanismul de partajare e sănătos, costul primei citiri e problema).

Semnătura e aceeași ca în valurile 12–14 (IndexedDB + GC domină) pentru că toate trecerile vinovate până acum aveau aceeași formă: o citire integrală nefeliată. Au fost închise pe rând: `applyMoments` (valul 13), `softenAutoRejects` (valul 14), rescorarea (acest val). **Asta e a patra și, din profil, ultima citire integrală mare rămasă în primul minut** — celelalte sarcini de 1,2–1,8 s din tabel sunt deja felii (de lucru amânat sau de rescorare), nu blocuri unice de altă natură; sunt peste pragul de 1 s la CPU ×4, dar nu au semnătura unei citiri integrale.

Direcții pentru Claude (cercetare, nu specificație completă): citirea în pagini keyset ca la `applyMoments`, dar doar câmpurile de fețe (fără amprente la prima trecere — amprentele sunt greul materializării); sau amânarea calculului până când cardul „Cine e?" e aproape de zona vizibilă / după liniște, Azi neavând nevoie de el pentru primul ecran; sau citirea din analizele deja parcurse la pornire, dacă o trecere anterioară le poate preda (de verificat ce rămâne în memorie după boot).

### Context din aceeași rulare cu profiler (înainte de Azi, în afara mandatului punctului)

Pornirea însăși conține încă o sarcină de ~13,5 s (la ~6,9 s de la navigare, înainte de Azi): ~5,4 s Dexie `onsuccess` + ~3,6 s GC + ~2,9 s `src/core/clip/clipEngine.ts` (completarea CLIP — zona rescorării) + ~0,6 s `src/state/store.ts`. O semnalez pentru că ține de aceeași familie; cifrele ei vin doar din rularea cu profiler (care umflă duratele), deci le dau ca ordin de mărime, nu ca măsurătoare oficială. Dacă se vrea un punct separat despre pornire, se măsoară dedicat.

### Martorul: Momente la a doua vizită

**Stabil, închis definitiv:** a doua vizită se stabilizează în **1.857 ms** (valul 14: 1.721 ms), 40 de albume montate, cea mai mare sarcină nouă **119 ms**, nicio sarcină peste 200 ms. Prima vizită: 4.589 ms, sarcină maximă 797 ms — în aceeași bandă ca în valul 14.

### Verdict punctul 1: **ÎNCĂ DESCHIS**

Reparațiile acestui val (rescorarea + scrierile în masă pe felii) nu se contrazic — sarcina rămasă nu e a lor. Dar întrebarea mandatului („mai există vreo sarcină de peste 1 s?") are răspunsul da, iar sarcina de 13,3 s e de aceeași mărime cu cea de 13.667 ms din valul 14. Punctul se închide când `computePeopleFaces` nu mai citește integral tabela de analize la prima randare a lui Azi (sau când calculul e mutat după liniște/în pagini) și remăsurarea arată nicio sarcină peste 1 s în primul minut.

---

## 2. ANR — `stopSelfResult` (`ac2ed0c3`)

### Ce am putut verifica din cod (complet)

- Commitul `ac2ed0c3` există; pe `claude/redesign-c` e conținut direct. Pe `claude/fix-serii` și pe `main` (istorii separate, același conținut) reparația e prezentă prin commiturile lor echivalente — verificat pe conținut, nu pe SHA.
- Pe toate cele trei ramuri, `android/app/src/main/java/com/luminculler/app/plugins/BackgroundAnalysisService.kt` conține exact o apariție a lui `stopSelfResult`: în `opresteTot(startId)` (l. 153 pe redesign-c), cu comentariul care explică cauza ANR-ului („startForegroundService() did not then call startForeground()") și cu întoarcere timpurie dacă o cerere mai nouă așteaptă. Forma e cea descrisă în răspunsul la valul 14.

### Ce nu am putut verifica: jurnalele Actions (limită declarată)

- Conectorul GitHub disponibil aici **nu are niciun instrument pentru Actions** (lista completă a instrumentelor a fost verificată: 46, niciunul pentru rulări/jurnale), iar `gh` nu e autentificat în acest mediu. Deci ultimele 3 rulări de după `ac2ed0c3` nu pot fi citite de aici.
- Rulările de urmărit, pentru cine verifică în interfața Actions: workflow-ul **„Build debug Android APK"** (`android-debug-build.yml`), jobul **„Testul de pornire pe emulator (Android 14)"** (emulator API 34, `scripts/smoke-start.sh` + `tour/smoke-tour.mjs`) — textul de căutat în jurnal: `ANR in com.luminculler.app`. Răspunsul la valul 14 spunea că confirmarea vine din smoke-ul următor; de aici nu pot confirma că a venit.

### Verdict punctul 2: **DIN COD, REPARAT PE TOATE RAMURILE; DIN JURNALE, NECONFIRMAT** (limita de mai sus)

Nu declar punctul închis pe jurnale fără să le fi citit. Dacă următorul răspuns al lui Claude citează o rulare de smoke de după `ac2ed0c3` fără ANR, punctul se închide fără altă măsurătoare.

---

## Anexă — comparativul primului minut (30.000, CPU ×4)

| | Valul 14 (`3f5da74b`) | Valul 15 (`67e7f045`) |
|---|---|---|
| Azi apare la | 24.973 ms | 25.260 ms |
| Cea mai mare sarcină după Azi | 13.667 ms (~+11 s) | 13.278 ms (~+9,7 s) |
| Sarcini >1 s în primul minut | 3 | 7 (una de 13,3 s + șase de 1,2–1,8 s) |
| Atribuirea sarcinii mari | necunoscută (semnătură IndexedDB+GC) | `computePeopleFaces`, `db.analyses.toArray()` (faces.ts:74), prin cardul „Cine e?" de pe Azi |
| Momente, vizita a 2-a | 1.721 ms, max 134 ms | 1.857 ms, max 119 ms |

---

# PARTEA A — „Sortează cum aș face-o eu” (P1)

# Valul 15, Partea A — „Sortează cum aș face-o eu": acordul AI–om, explicațiile, primele 30 de lecții

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod măsurat: `fix-serii` (capul curent, 34e64cdf) pentru motor; textele explicațiilor verificate identice pe `redesign-c` (`whyText.ts`, `reasons.ts` și cheile `lx.why*`/`lx.reason*`/`lx.note*` din `ro.ts` sunt identice pe cele două ramuri — verificat prin diff).
**Zero modificări în repo** (harness temporar de măsurare, șters după rulare; `git status` curat).

## Limita metodei, declarată de la început

Judecățile „omului" sunt ale mele (agentul de cercetare), scrise ca tabel fix în harness **înainte** de rularea motorului și neschimbate după rezultate. Setul e de **semnale sintetice** (42 de cazuri construite ca înregistrări de analiză realiste, nu poze): ce se măsoară e cum răspunde lanțul real de decizie la semnale plauzibile, nu cum se comportă pe fotografii adevărate. Scorul vine din motorul real (`ContextEngine.predict`, pe bază goală, cu 2 persoane înrolate declarate), statutul din lanțul real de la import (treapta grea): `asideOf` → `decidePhotoStatus` cu pragurile fixe (65/35), plus `pickBestInGroup` pentru serii. Explicațiile sunt produse de `explainWhy` real, cu contextul construit ca în `lumin/why.ts` (oameni iubiți declarați: Ami 9/10, Bunica 9,5/10; `tasteP` absent — nu există un model de gust validat la pornire, deci motivul „gustul tău" nu apare; declarat ca limită).

**Definițiile acordului:** *deplin* = omul păstrează și AI selectează singur / omul respinge și AI respinge singur / caz de captură sau act scos corect din amintiri la Deoparte (`aside`). *Parțial* = AI lasă poza „de decis" (review) — nu greșește, dar nu scutește munca. *Dezacord tare* = AI decide singur contrar omului.

---

## 1. Acordul AI–om, pe categorii (42 de cazuri)

| Categorie | Cazuri | Deplin | Parțial (review) | Dezacord tare |
|---|---|---|---|---|
| Familie / copii | 8 | 5 | 3 | 0 |
| Mâncare | 4 | 3 | 1 | 0 |
| Capturi | 4 | 4* | 0 | 0 |
| Documente / acte | 4 | 4 | 0 | 0 |
| Rafale / serii | 4 | 4† | 1† | 0 |
| Noapte | 5 | 3 | 2 | 0 |
| Animale | 4 | 2 | 1 | **1** |
| Peisaje | 5 | 2† | 3 | 0 |
| Selfie | 4 | 3 | 1 | 0 |
| **Total** | **42** | **29 (69%)** | **12 (29%)** | **1 (2%)** |

\* Capturile: rezultatul practic e corect la 4/4 (toate ajung Deoparte), dar **eticheta e greșită la 3/4** — memele, ecranul de laptop fotografiat și captura de joc sunt puse la „documente" (vezi constatarea P1-1).
† Seriile și peisajele: acordul deplin cere lanțul complet. Poză cu poză, motorul de verdict **selectează singur și cadrul pierdut al seriei** (R2 cu scor 93, R4 cu 65, dublura de apus L5 cu 75) — regula de serie (`pickBestInGroup`) alege corect câștigătorul în ambele grupuri (R1, respectiv L1) și doar cu ea cazurile devin acord deplin. Poză cu poză, acordul deplin total e 26/42 (62%).

### Cele două erori grave, separat

**(a) AI respinge o poză pe care omul o păstrează pentru că e cineva drag: 0 cazuri din 14 păstrări cu oameni.** Plasa de siguranță funcționează pe tot setul: nicio poză cu oameni nu e respinsă singură, oricât de slabă (copilul neclar F8 rămâne „de decis", nu respins). Cel mai aproape de dezastru: **F5, bebelușul care doarme — scor 18**, mult sub pragul de respingere (35); doar regula „oamenii nu se resping după scor" o ține la „de decis", iar explicația înclină greșit spre respingere (vezi P1-5). Eroarea (a) nu apare ca respingere, ci ca **fricțiune**: 2 din 14 păstrări cu oameni (F5, F6 — copilul cu fața acoperită de fular, fără față detectată, scor 56) rămân „de decis" în loc să fie păstrate singure.

**(b) AI păstrează gunoi evident: mai frecventă decât (a).** Tare, după tot lanțul: **1 caz — A3, câinele vecinului fotografiat prin gard (scor exact 65, la prag)**, selectat singur pentru că eticheta de animal blochează respingerea oricărui animal și scorul generic (clar, bine expus) trece pragul. Aplicația nu are de unde ști că nu e câinele omului — limită declarată, fără propunere (vezi §4). Poză cu poză, înainte de regula de serie, (b) apare de 4 ori (A3 + R2, R4, L5). În sens slab, alte 3 respingeri ale omului rămân „de decis" deși sunt clare ca intenție: ambalajul M2 (scor 72, ținut la review doar de regula subiectului fabricat), strada banală L2 și muntele cu orizont strâmb L3 — motorul nu are niciun semnal de „banal", deci nu poate respinge singur o poză curată tehnic fără subiect drag. Asta e o limită de principiu a setului de semnale, nu un defect punctual.

**Unde se pierde acordul:** nu la respingeri (motorul e prudent peste tot), ci la **păstrări pe care motorul nu îndrăznește să le facă singur**: 12 cazuri parțiale, dintre care păstrări ale omului lăsate „de decis" sunt F5, F6, N1 (orașul de noapte, scor 62 — sub prag cu 3 puncte) și L4 (cascada cu expunere lungă, scor 35: claritatea brută mică e chiar efectul dorit, iar motorul o citește ca slăbiciune deși judecata de claritate o absolvă — vezi și P1-2).

---

## 2. Explicațiile: cât de adevărate sunt (42 de propoziții produse de `explainWhy`)

**8 din 42 de explicații (19%) conțin o afirmație falsă sau contradictorie; 9 afirmații false distincte.** Restul de 34 sunt adevărate față de semnale (dintre ele, 8 au ca unic motiv genericul „e clară" — adevărat, dar sărac; la A3 e chiar motivul deciziei greșite). Cazurile concrete:

1. **„E un document, nu o amintire" — fals la 3 cazuri (S2, S3, S4).** Memul primit pe WhatsApp, ecranul de laptop fotografiat și captura din joc primesc toate, prin `asideOf`, eticheta `document` (orice poză fără oameni cu text ≥15% din cadru și fără nume de captură devine „document"), iar explicația o spune ca fapt. Nu sunt documente; ajung și în dosarul „Acte". Aceeași cauză ca eticheta greșită din §1.
2. **L4 (cascada): două afirmații false într-o singură propoziție** — „nu e destul de clară și orizontul e strâmb". Claritatea judecată de propriul motor (`judgedSharpness` = 53) e **peste** pragul de defect (45): decizia nu o numără neclară, dar explicația de rezervă (din factorii scorului) o spune neclară. Iar cazul nu are `horizonTiltDeg` măsurat deloc — „orizontul e strâmb" vine din contribuția negativă a trăsăturii `horizonLevel`, calculată dintr-o valoare implicită. Afirmație despre un semnal absent.
3. **N5 (câmpul întunecat): contradicție internă** — „e clară, deși e prea întunecată". Motivul „clară" vine din curba blândă de peisaj aplicată clarității brute (55 → 70), la o poză cu expunerea 22 în care omenește nu se vede nimic; cele două jumătăți ale propoziției se contrazic.
4. **SF1 și SF2 (selfie-uri): motiv supra-descris** — „e un moment frumos (sărbătoare, joacă sau râs)" la un selfie obișnuit în care doi oameni zâmbesc. `isMoment` se aprinde la 2+ fețe cu zâmbet ≥0,6; textul promite sărbătoare/joacă/râs, niciunul prezent.
5. **F5 (bebelușul care doarme): motiv omenesc fals** — „nu privește spre aparat" e dat ca motiv contra păstrării, la un copil care doarme. Nota de conținut `lookingAway` nu are garda de somn/bebeluș pe care `noSmile` o are deja în același fișier; pentru un copil adormit, „nu privește spre aparat" e o tautologie prezentată ca cusur.

Verificate adevărate și bine spuse, explicit (să nu fie „reparate"): motivele de serie („e aproape la fel cu una mai clară" doar când cadrul câștigător e într-adevăr mai clar cu ≥10), „deși e mișcată / deși cineva are ochii închiși" la pozele păstrate (F2, F3, N4, SF4 — cusurul e numit cinstit lângă păstrare), motivul cu numele și cifra omului iubit (F1, F7), și refuzul de a inventa un cusur la pozele cu oameni fără defect („nu văd un cusur anume, doar un scor mai mic" — prezent în cod, deși pe setul ăsta nu s-a declanșat).

---

## 3. Primele 30 de lecții: ce se învață și ce nu

Simulare cu mecanismul real: un motor nou primește corecții (`recordCorrection`, cu `aiDecision = scor ≥ 65`, exact ca în `store.ts:1407`) într-o ordine de sesiune declarată, amestecată pe categorii; după fiecare 10 lecții, celelalte 12 cazuri (neatinse, răspândite pe toate categoriile) sunt re-scorate. Limită declarată: ordinul lecțiilor e al meu — un alt ordin dă alte cifre; ce e robust e **direcția și mărimea mișcărilor**, nu punctele exacte. Memoria de conținut și de etichete nu primește aproape nimic (cazurile n-au embedding-uri), deci ce se măsoară e învățarea pe trăsături + coloana globală.

| Etapa | Acord deplin pe restul de 12 | La „de decis" | Observația |
|---|---|---|---|
| 0 lecții (motor virgin) | 9/12 (75%) | 1 | baza |
| după 10 | 9/12 (75%) | 1 | compoziția se schimbă: cadrul mișcat de serie R4 iese din „selectat" (65→50, spre bine); apusul strâmb L3 intră în „selectat" (61→70, spre rău) |
| după 20 | **7/12 (58%)** | 4 | lotul 11–20 a avut 9 respingeri din 10 → coloana globală trage în jos și păstrări neatinse: copilul din spate F4 (76→53), tortul M3 (83→58), pasărea A4 (80→55) cad toate la „de decis" |
| după 30 | 7/12 (58%) | 4 | stabil; nimic nu se mai strică, nimic nu se repară |

**Ce lecții valorează cel mai mult — și sunt și cele mai periculoase:** cele din aceeași categorie cu cazurile de graniță. Lecțiile de serie au mișcat cadrul rămas R4 cu −35 de puncte în total (spre bine). Lecțiile de mâncare (o farfurie mișcată respinsă + un ambalaj respins) au mișcat tortul M3 cu −29 de puncte (spre rău: motorul a învățat „mâncare de aproape = nu păstra", deși omul păstrează tortul copilului). Transferul în categorie e puternic în ambele sensuri.

**Ce nu se mișcă deloc, orice lecții ar veni:**
- **Dublurile din alt context.** L5 (dublura de apus) rămâne selectată cu 75 după toate cele 30 de lecții — lecția „dublura de portret se respinge" nu trece în contextul de peisaj. Corect: dublurile le taie regula de serie, nu gustul; lecțiile nu trebuie să o înlocuiască.
- **Capturile și actele.** Memul S2 își mișcă scorul (61→40) fără ca starea să se schimbe vreodată: drumul `aside` nu citește scorul. Pragul de antrenament nu are niciun efect pe categoriile puse deoparte — nici bun, nici rău.
- **Oamenii fără față detectată.** F6 (copilul cu fular) nu ajunge niciodată la păstrare singură (56→44): lecțiile de păstrare cu „copil" nu compensează absența feței, iar lotul de respingeri îl trage în jos prin coloana globală.

**Riscul măsurat al pragului de 30:** o sesiune dezechilibrată (multe respingeri la rând, cum e firesc când omul curăță întâi ce e prost) **scade** acordul pe termen scurt (75% → 58% pe setul rămas), mutând păstrări de graniță în „de decis" — nu în „respins" (plasa ține), deci costul e muncă în plus, nu pierderi. Dar panoul de antrenament n-ar trebui să declare gustul „învățat" la 30 de lecții pe baza numărului singur: pe măsurarea asta, la 30 de lecții motorul e mai prudent, nu mai de acord.

---

## 4. Constatări și propuneri (formatul programului)

### [P1-1] Eticheta „document" pentru orice poză cu text mult — memele și capturile de joc ajung la „Acte", iar explicația minte
- **Cifra mișcată:** 1 (instalare → prima curățenie) și 5 (încredere: explicația spune un neadevăr).
- **Dovada:** `singletonVerdict.ts:143-144` — `asideOf` întoarce `'document'` la `textCoverage ≥ 0.15` fără oameni, fără nicio dovadă de hârtie (`paperScore` e consultat înainte, dar ramura de text nu-l cere). Măsurat: S2 (meme, text 0,35), S3 (ecran de laptop fotografiat, text 0,50), S4 (captură de joc, text 0,20) → toate `aside=document`, explicația „e un document, nu o amintire" (`whyText.ts:60-67` o ia ca fapt). D1/D2/D4 (acte adevărate, cu `paperScore` mare) sunt corecte.
- **Propunerea:** în `asideOf`, ramura de text întoarce `'document'` doar cu dovadă de hârtie: `paperScore ≥ 0,62` (pragul existent) **sau** etichete de hârtie (`paper`, `document`, `receipt`, `invoice`, `book`, `text` rămâne exclus — e prea generic). Fără dovadă: dacă raportul de aspect e de ecran (1,7–2,4, funcția existentă în `smartInbox.ts`), `'screenshot'`; altfel `undefined`, iar poza cade pe verdictul obișnuit, unde regula subiectului necunoscut (text ≥0,15 = fără subiect) o ține oricum departe de „selectat". Textele nu se schimbă (cheile `lx.why2.aside.*` rămân).
- **Efort:** mic (o funcție, o condiție). **Risc:** o factură fotografiată fără `paperScore` calculat și fără etichete de hârtie ar cădea pe verdict în loc de Deoparte — rămâne „de decis", nu se șterge; pierderea e de organizare, nu de siguranță.
- **Test de acceptare:** cazurile S2/S3/S4 de mai sus nu mai primesc `aside=document`; D1/D2/D4 rămân `document`; o poză cu text 0,5 și eticheta `paper` rămâne `document`.

### [P1-2] Explicația de rezervă afirmă cusururi pe care judecata de decizie nu le ține (claritate și orizont)
- **Cifra mișcată:** 5 (încredere în explicații).
- **Dovada:** `whyText.ts:104-110` — când nu există un motiv „mare", propoziția se umple din `aiFactors` cu contribuție < −0,03, fără nicio verificare contra semnalelor judecate. Măsurat pe L4: „nu e destul de clară" deși `judgedSharpness` (53) ≥ `DEFECT_SHARPNESS` (45) — `hasNamedDefect` nu numără niciun cusur la poza asta; și „orizontul e strâmb" deși `horizonTiltDeg` e absent din analiză (trăsătura `horizonLevel` din `ContextEngine.extractFeatures` primește o valoare implicită și poate contribui negativ fără nicio măsurare).
- **Propunerea:** în `explainWhy`, filtrează afirmațiile de rezervă prin aceleași judecăți ca decizia: `lx.whyDown.sharpness` doar dacă `judgedSharpness(p) < DEFECT_SHARPNESS` (importul există deja în fișier); `lx.whyDown.horizonLevel` doar dacă un câmp nou `horizonTiltDeg` pe `WhySignals` (trecut din analiză în `why.ts`, ca `subjectInFocus`) e prezent și |înclinare| ≥ 3°. Restul factorilor rămân.
- **Efort:** mic. **Risc:** unele explicații cad pe rezerva cinstită („nu văd un cusur anume…") mai des — de dorit, e adevărată.
- **Test de acceptare:** cazul L4 nu mai produce niciuna din cele două afirmații; un caz cu `horizonTiltDeg: 6` și scor mic o produce în continuare.

### [P1-3] „E clară, deși e prea întunecată" — motivul de claritate nu e suprimat de motivul de întuneric
- **Cifra mișcată:** 5.
- **Dovada:** `reasons.ts:27-32` — motivul „clară" se aprinde la `judgedSharpness ≥ 70`, care pentru non-oameni include curba de peisaj; pe N5 (expunere 22, claritate brută 55) curba dă 70, deci propoziția pune „clară" ca motiv principal și „prea întunecată" ca cusur, deși întunericul e exact motivul pentru care poza nu se vede. `whyText.ts:88-94` le combină fără verificare de coerență.
- **Propunerea:** în `reasonsFor`, când motivul „întunecată" e prezent (expunere < 28 fără lumini de noapte), motivul „clară" se calculează din claritatea **brută**, nu din cea judecată pe curbă: sub 70 brut, nu se emite. O linie de condiție, niciun text nou.
- **Efort:** mic. **Risc:** o poză de noapte legitim clară și întunecată pierde lauda „clară" din explicație — rămâne motivul de moment/subiect; acceptabil.
- **Test de acceptare:** N5 nu mai emite motivul „clară"; N1 (oraș de noapte cu lumini, expunere 30 — peste pragul de 28) îl păstrează.

### [P1-4] Textul motivului „moment" promite sărbătoare, joacă sau râs la orice zâmbet de grup
- **Cifra mișcată:** 5.
- **Dovada:** `momentKind.ts:11-16` — `isMoment` e adevărat la 2+ fețe cu `bestSmile ≥ 0,6`; textul `lx.reason.moment.why` (ro.ts, identic pe ambele ramuri): „e un moment frumos (sărbătoare, joacă sau râs)". Măsurat pe SF1/SF2: selfie-uri obișnuite, fără sărbătoare, joacă sau râs — propoziția descrie altceva decât poza.
- **Propunerea:** doar textul se schimbă, pragul rămâne: RO `lx.reason.moment.why`: „e un moment frumos, cu oameni care se bucură"; EN: „it's a lovely moment, with people enjoying themselves". (Varianta de a îngusta `isMoment` ar schimba decizii, nu doar text — respinsă aici, e decizie de produs separată.)
- **Efort:** mic (2 chei). **Risc:** zero funcțional.
- **Test de acceptare:** santinela de chei trece; textul nou nu conține „sărbătoare/joacă/râs" ca afirmație.

### [P1-5] „Nu privește spre aparat" ca cusur, la un copil care doarme
- **Cifra mișcată:** 5 (și 2: explicațiile din sortare).
- **Dovada:** `contentNotes.ts:97-99` — nota `lookingAway` se emite din contactul vizual mic, fără garda de somn/bebeluș; în același fișier, `noSmile` are garda (`asleep`/`baby`, liniile 118-121). Măsurat pe F5 (bebeluș adormit, ochi închiși, contact 0): explicația e „nu privește spre aparat și cineva are ochii închiși" — ambele „cusururi" sunt definiția somnului. Aceeași poză are scorul 18: e cazul de păstrare cel mai prost tratat din tot setul.
- **Propunerea:** în `contentNotesOf`, `lookingAway` se suprimă în aceleași condiții ca `noSmile` (fața principală doarme: `isBlinking` sau ochi lăsați fără râs; sau etichete de bebeluș/dormit). Niciun text nou — nota pur și simplu nu se mai emite, iar explicația lui F5 cade pe rezerva cinstită.
- **Efort:** mic. **Risc:** un adult treaz care chiar privește în altă parte cu ochii lăsați pierde nota — rămâne motivul din `reasonsFor` dacă e cazul; pierdere mică, câștig de adevăr.
- **Test de acceptare:** cazul F5 nu mai produce `lookingAway`; un caz adult cu contact 0,2 și ochi deschiși o produce în continuare.

### Constatare fără propunere: A3, animalul altcuiva
Câinele vecinului e selectat singur la scor exact 65. Protecția animalelor (orice etichetă de animal blochează respingerea) e o decizie de produs deja luată și verificată în valurile anterioare; aplicația nu poate ști al cui e animalul (nu există înrolare de animale străine ca semnal negativ). Se înregistrează ca limită cunoscută și ca podea în testul de evaluare de mai jos (cazul rămâne dezacord acceptat, numărat separat, nu ascuns).

---

## 5. Testul de evaluare propus (specificație, gata de integrat în CI)

**Fișier:** `src/core/aiAgreement.eval.test.ts` + fixture `src/core/aiAgreement.eval.fixture.json` (cele 42 de cazuri din acest raport: semnalele complete, judecata omului, motivul omenesc — mutate din harness-ul temporar în fixture permanent).
**Lanțul rulat:** motor virgin (`ContextEngine` nou, bază goală, 2 persoane înrolate) → `asideOf` → `decidePhotoStatus` (praguri fixe) → `pickBestInGroup` pe grupurile declarate → `explainWhy` cu contextul declarat în fixture.
**Aserții (podelele = valorile măsurate azi; testul intră verde și se strânge doar în sus):**
1. **Siguranța oamenilor (absolută, nu podea):** 0 păstrări cu oameni respinse de AI. Orice regresie aici pică testul indiferent de rest.
2. **Acord deplin pe categorii ≥ podeaua de azi:** familie ≥5/8, mâncare ≥3/4, capturi 4/4 la Deoparte, documente 4/4, serii: câștigătorul corect în 2/2 grupuri și acord ≥4/4 cu lanțul complet, noapte ≥3/5, animale ≥2/4 (cu A3 numărat ca dezacord acceptat, listat în fixture), peisaje ≥2/5, selfie ≥3/4; total ≥29/42.
3. **Explicații:** pentru niciun caz din fixture, propoziția nu conține afirmația „document" decât la cazurile cu `paperScore ≥ 0,62` sau etichete de hârtie; nicio afirmație de orizont la cazurile fără `horizonTiltDeg`; nicio pereche „clară" + „întunecată" în aceeași propoziție. (Azi: aserțiile 3 ar pica pe S2/S3/S4, L4, N5 — testul se integrează cu ele ca `KNOWN_MISSES` numite, exact ca la seriile de noapte în valul 10, și se golesc pe măsură ce P1-1…P1-3 se implementează.)
4. **Învățare:** scenariul fix de 30 de lecții din fixture (ordinea declarată) → acordul pe cele 12 cazuri rămase ≥ 7/12 și **0 păstrări ajunse respinse** după lecții. Podea azi: 7/12.
**Rulare:** în suita normală (motorul e rapid pe semnale sintetice: harness-ul complet a rulat în ~0,4 s).

---

## Anexă — tabelul complet al cazurilor (semnale esențiale · om · scor · AI · explicația)

| ID | Cazul | Om | Scor | AI | Explicația produsă (scurt) |
|---|---|---|---|---|---|
| F1 | copil clar, zâmbet | păstrează | 95 | selectat | „e Ami — păstrezi 9 din 10…, privește spre aparat" ✓ |
| F2 | copil mișcat, râde, joacă | păstrează | 82 | selectat | „…, deși e mișcată" ✓ |
| F3 | grup la zi de naștere, unul clipește | păstrează | 74 | selectat | „…, deși cineva are ochii închiși" ✓ |
| F4 | copil din spate la apus | păstrează | 67 | selectat | „e clară" ✓ (sărac) |
| F5 | bebeluș dormind, lumină slabă | păstrează | 18 | de decis | „nu privește spre aparat și cineva are ochii închiși" ✗ (P1-5) |
| F6 | copil cu fular, fără față | păstrează | 56 | de decis | „e clară" ✓ (sărac) |
| F7 | bunica subexpusă ușor | păstrează | 83 | selectat | „e Bunica — păstrezi 10 din 10…" ✓ |
| F8 | copil neclar rău | respinge | 21 | de decis | „e mișcată" ✓ |
| M1 | farfurie frumoasă | păstrează | 72 | selectat | „e clară" ✓ |
| M2 | ambalaj cu text | respinge | 72 | de decis | „e clară" (motiv slab) |
| M3 | tortul copilului | păstrează | 71 | selectat | „e clară" ✓ |
| M4 | farfurie banală mișcată | respinge | 23 | **respins** | „e mișcată" ✓ |
| S1 | captură bancară (nume de captură) | respinge | 63 | deoparte: captură | „e o captură de ecran" ✓ |
| S2 | meme primit | respinge | 61 | deoparte: **document** | „e un document" ✗ (P1-1) |
| S3 | ecran de laptop fotografiat | respinge | 42 | deoparte: **document** | „e un document" ✗ (P1-1) |
| S4 | captură de joc | respinge | 64 | deoparte: **document** | „e un document" ✗ (P1-1) |
| D1 | buletin fotografiat | păstrează (act) | 55 | deoparte: document | „e un document" ✓ |
| D2 | bon vechi | respinge | 42 | deoparte: document | „e un document" ✓ |
| D3 | copilul cu diploma | păstrează | 95 | selectat | „e Ami…" ✓ |
| D4 | factură în format de ecran | respinge | 44 | deoparte: document | „e un document" ✓ |
| R1 | serie: cadrul bun | păstrează | 95 | selectat + câștigător | „cea mai reușită dintre pozele aproape la fel" ✓ |
| R2 | serie: aproape identic, mai slab | respinge | 93 | selectat* | „e Ami…" (tace despre cadrul mai bun) |
| R3 | serie: clipește | respinge | 55 | de decis* | „…, deși cineva are ochii închiși" ✓ |
| R4 | serie: mișcat | respinge | 65 | selectat* | „…, deși e mișcată" ✓ ca fapt |
| N1 | oraș noaptea cu lumini | păstrează | 62 | de decis | „e clară" ✓ |
| N2 | copilul la brad | păstrează | 87 | selectat | „e Ami…" ✓ |
| N3 | poză de buzunar neagră | respinge | 2 | **respins** | „e prea întunecată" ✓ |
| N4 | prieteni noaptea, mișcată, moment | păstrează | 65 | selectat | „…, deși e mișcată" ✓ |
| N5 | câmp întunecat fără lumini | respinge | 50 | de decis | „e clară, deși e prea întunecată" ✗ (P1-3) |
| A1 | pisica lui, clară | păstrează | 76 | selectat | „e clară" ✓ |
| A2 | pisica mișcată rău | respinge | 25 | de decis | „e mișcată" ✓ |
| A3 | câinele vecinului prin gard | respinge | 65 | **selectat** | „e clară" (decizia e problema) |
| A4 | pasăre în zbor | păstrează | 69 | selectat | „e clară" ✓ |
| L1 | apus la mare | păstrează | 78 | selectat + câștigător | „cea mai reușită…, lumină caldă de apus" ✓ |
| L2 | stradă banală din mașină | respinge | 64 | de decis | „e clară" (motiv slab) |
| L3 | munte, orizont strâmb 6° | respinge | 61 | de decis | „e clară" (orizontul nu e menționat) |
| L4 | cascadă, expunere lungă | păstrează | 35 | de decis | „nu e destul de clară și orizontul e strâmb" ✗✗ (P1-2) |
| L5 | același apus, mai slab | respinge | 75 | selectat* | „e clară…, lumină caldă de apus" (tace despre dublură) |
| SF1 | selfie bun de cuplu | păstrează | 94 | selectat | „moment frumos (sărbătoare, joacă sau râs)" ✗ (P1-4) |
| SF2 | selfie cu străini în fundal | păstrează | 92 | selectat | „moment frumos (sărbătoare, joacă sau râs)" ✗ (P1-4) |
| SF3 | selfie neclar în oglindă | respinge | 27 | de decis | „e mișcată" ✓ |
| SF4 | râde cu ochii închiși | păstrează | 72 | selectat | „…, deși cineva are ochii închiși" ✓ ca fapt |

\* R2, R4, L5: „selectat" e verdictul pozei singure; regula de serie alege un singur câștigător (R1, L1), deci în lanțul complet nu sunt păstrate.

---

*(Continuarea — părțile B și C — e în fișierul pereche `val-15-anexa.md`, același loc; raportul a fost împărțit în două fișiere doar din limita tehnică a trimiterii.)*
