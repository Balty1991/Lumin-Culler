# Raport integrat — Valul 17 (Pornirea descompusă, citirea după pașii 1–4, ecranele noi, primele 10 minute)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod: `origin/claude/redesign-c` la `f22600d7`
**Zero modificări în repo.** Structura: primele 10 constatări, apoi A (pornirea), B (citirea), C (ecranele noi), D (primele 10 minute). Pe aceeași ramură e urcat și raportul cerut `val26-T1.md` (remăsurarea de acceptare a migrării).

---

## PRIMELE 10 CONSTATĂRI P0/P1

1. **[D · P1] Curățenia de probă consumă curățenia gratuită a lunii ȘI arde oferta zilei — amândouă pe eșantion.** La prima ștergere reușită, luna gratuită e scrisă ca folosită, oricât de mică e proba (omul șterge 5 neclare din eșantion și pierde gratuitatea exact înainte de curățenia adevărată); iar momentul automat de ofertă revendică singurul loc al zilei pe contextul „38 MB eliberați" — curățenia mare din aceeași zi nu mai primește ofertă. Aceeași condiție, același loc: eșantionul nu trebuie să consume nici luna, nici oferta (steagurile de eșantion există deja). O singură tură le închide pe amândouă; sunt rândurile 1–2 din partea D.
2. **[C · P1] În comparație, o tragere pe poză la mărime normală ALEGE poza.** Apeși–tragi–ridici pe un panou la 1× (gestul firesc al omului grăbit care încearcă să deruleze) și click-ul de după hotărăște perechea: poza e păstrată, cealaltă respinsă, perechea notată ca lecție. Garda de alegere nu are prag de distanță; reproducere în raport (tragere de 150 px + click).
3. **[C · P1] Atingerea dublă de revenire din zoom alege poza de sub deget.** Prima atingere pe poza mărită nu alege (corect); a doua resetează zoomul și click-ul ei ajunge după resetare, când garda e deschisă — alege. Specificația „mărită, alege doar ✓ Asta" e ocolită de propriul gest de demărire.
4. **[D · P1] Pauza de antrenament oprește citirea întreagă fără termen.** Cine a apăsat „Analizează toată galeria" și a pus telefonul jos găsește citirea oprită la +30 de poze, contrar promisiunii „te anunț când termin": bucla de așteptare n-are termen. Corecție: termen pe pauză sau oferta de antrenament mutată de pe drumul citirii.
5. **[B · P1] Pașii 1–4 ai citirii funcționează: trecerile A–C au căzut de la 16,6 s la ~1,5 s la 5.000, iar per pachet la 30.000 costul e ~0,10 s (de la ~6,5–7,0 s). Pasul 5 (Hamming) NU mai e necesar** — comparațiile sunt ~0,1% din munca reală a unui lot; ar tăia ~50 ms/lot cu risc nou de corectitudine. Invarianții țin la scară: testul de egalitate 6/6 verde + verificări proprii (instantaneu ≡ bază la loturile 25–125; candidații de grupare identici poziție cu poziție la 30.000).
6. **[B · P1] Singura cifră neverificabilă de aici: interogarea `anyOf` pe amprentele de grupare.** Pe montarea de măsurare costă ~2,2 s/lot la 30.000 și domină trecerea rămasă; dar montarea folosește un IndexedDB simulat, iar IndexedDB-ul real face căutări punctuale — probabil o patologie a montării. **Cere o măsurare pe dispozitiv** înainte ca pasul 4 să fie declarat câștig complet; dacă se confirmă și pe telefon, înlocuirea e pregătită (candidații din harta de sesiune + citire în bloc, aceeași mulțime).
7. **[A · P1] LQIP-ul: o a doua migrare NU merită.** Câmpul e 79% din mărimea rândului de poză și costă ~0,55 s din citirea tabelei (≈44% din ea), adică **~6% din timpul până la Azi** — ar cumpăra o jumătate de secundă din 8–9, nu o pârghie de ordinul amprentelor (87–92%). Condiție de formă: câștigul există doar cu citire leneșă, pentru că azi vederea copiază câmpul în fiecare poză.
8. **[A · P2] Pornirea nu mai are un stăpân unic.** Pe baza mutată, rulări curate: Azi la 6,5–10,6 s, cea mai mare sarcină 356–796 ms, nicio regresie față de acceptare. Descompunerea: livrarea citirilor ~1,4 s, lucru nativ + colectare ~2,1 s, **calculul ecranului Azi după pornire ~1,9 s** (albume, zile, flux, povești), încărcarea ~1,3 s, vederile ~0,6 s. Următorul câștig, dacă se mai caută, e în calculul ecranului, nu în citiri.
9. **[A · P2] Tranșa de migrare de 100 n-a coborât sarcina maximă sub 1 s** (1,45 s, față de 1,59 s la tranșa de 200 — reducere de ~9%, nu de jumătate; sarcina agregă probabil tranzacția și colectarea). Durata activă a migrării crește ușor (~150 s). Minutul de după Azi rămâne închis și cu migrarea activă; prima pornire pe bază veche: ~24,5 s, plătită o dată.
10. **[C · P2] Două rupturi de promisiune în ecranele noi:** „Revin mâine" **revine azi** — lotul minutului reoferă pozele amânate în aceeași zi, în propriul lui flux; și cronometrul minutului e **invizibil pe tema luminoasă** (contrast măsurat 1,12:1 — regula cifrei a rămas scopată pe vechea clasă de antet). Plus: „Vezi raportul" poate derula la raportul zilei în loc de cel săptămânal promis. Verificat și ieșit bine: recapitularea spune adevărul, întreruperea minutului e sigură și se reia, banda de serie e completă, motivul e un rând care se deschide la atingere.

---

---

# PARTEA A — Pornirea descompusă și întrebarea LQIP (U1)

# Valul 17, Partea A — Descompunerea pornirii și remăsurarea pe capul cu tranșa de 100

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod măsurat: `origin/claude/redesign-c` la **`f22600d7`** (include tranșa de migrare 200 → 100 și memorarea zilei în `startOfDay`)
Montare: build de producție din capul curent, profil de 30.000 de poze cu migrarea amprentelor terminată (steagul `cp.vectorMigration.v1 = done`, 0 vectori în rânduri, 30.000 de rânduri în tabela separată — reverificat în faza 0), Pixel 7 emulat, CPU ×4 — aceeași montare ca în valurile 11–16. Rezultate brute: `~/workspace/val11-build/results/w20-30000.json`, `w20-boots.json`, `w20-cpuprofile.json` (+ sidecar), `w20-mig.json`; scripturi: `~/workspace/cherrypic-audit/val27-U1-*.py`.
**Zero modificări în repo.**

**Declarație de contenție, înainte de cifre:** în timpul acestui val, celula partajată a rulat la sarcină ~4 pe 1,5 procesoare (agenții celorlalte părți ale valului măsurau în paralel). Primele două porniri oficiale au ieșit umflate (13.710 / 19.580 ms) și NU sunt folosite la verdicte; pe măsură ce sarcina a scăzut, aceeași procedură pe copie curată a dat 10.575 → 6.517 ms. Concluziile de mai jos se sprijină pe rulările curate și pe ponderi (profiler), nu pe o singură cifră absolută — aceeași monedă ca în valurile anterioare.

---

## 1. Remăsurarea pornirii (baza mutată)

| Rulare | Timp până la Azi | Cea mai mare sarcină înainte de Azi | Primul minut după Azi (max) |
|---|---|---|---|
| Valul 16 (val26-T1, capul `372287dd`) | 9.349 ms | 447 ms | 1.099 ms |
| Curată 1 (copie proaspătă, după încălzire) | 10.575 ms | 796 ms | 1.712 ms |
| Curată 2 (aceeași sesiune) | **6.517 ms** | **356 ms** | 1.007 ms |
| Cu profiler CPU | 8.063 ms | 423 ms | — |

- **Nicio regresie:** banda rulărilor curate (6,5–10,6 s) acoperă cifra valului 16 (9,3 s), iar rularea cea mai curată e sub ea. Profilul lui Claude pe montarea lui (galeria gata la 5,0 s) rămâne consecvent ca raport.
- **Blocul unic: în continuare absent** — nicio sarcină de peste 1 s înainte de Azi în rulările curate (max 356–796 ms).
- **Primul minut după Azi: închis** (max 1,0–1,7 s — banda lanțului amânat din valurile 15–16).

## 2. Descompunerea celor ~9,3 s de la valul 16

Fereastra profilerului: 0 → 8.063 ms (pornirea cu profiler de mai sus), timpul propriu eșantionat pe fișiere/funcții, rezolvat pe surse prin hărțile de cod. Componentele, grupate după drumul de pornire din cod (`boot()` → `reloadPhotoViewsInner` la `src/state/store.ts:1244` → setarea `booted` → calculul ecranului Azi):

| Componentă | Timp | Pondere | Ce e în ea |
|---|---|---|---|
| Așteptare și încărcare (inactiv în eșantioane) | ~1.255 ms | 15,6% | Descărcarea pachetelor (DCL: 331 ms în rularea curată, până la ~1,2 s sub contenție), deschiderea bazei, cedările către UI dintre pagini/felii |
| Livrarea citirilor prin Dexie | ~1.414 ms | 17,5% | Aproape tot în apelurile de răspuns ale citirilor (`onsuccess`, 1.223 ms): `db.photos.toArray()` dintr-o bucată + cele 30 de pagini ușoare de analize, materializate prin stratul Dexie |
| Lucru nativ neatribuit pe funcții + GC | ~2.110 ms | 26,2% | `(program)` 1.743 ms — deserializarea prin clonare structurată a rândurilor citite și munca de runtime; colectorul de gunoi 367 ms (4,6%) |
| Construirea vederilor (`src/state/store.ts`) | ~577 ms | 7,2% | `reloadPhotoViewsInner` + `toView` pe felii de 2.000 + sortarea celor 30.000 de vederi |
| Calculul ecranului Azi, după `booted` | ~1.860 ms | 23,1% | Albumele de momente (`momentAlbums.ts` 419 ms), zilele (`days.ts` 345 ms), fluxul (`LumiFeed.tsx` 276 ms), ideile (`insights.ts` 225 ms), poveștile (`stories.ts` 171 ms) și restul fișierelor mici ale ecranului |
| Randarea React | ~172 ms | 2,1% | react-dom |
| Restul (module mici, pachetul principal) | ~675 ms | 8,4% | Coada lungă de fișiere sub 60 ms fiecare |

Verificare încrucișată, cu citiri brute IndexedDB pe aceeași bază și aceeași încetinire ×4 (mediane din 3): tabela **photos** integrală — **861 ms**; tabela **analyses** ușoară (fără vectori) — **943 ms**; persons — 3 ms; istoric (300 de rânduri) — 11 ms. Adică citirile în sine, fără stratul aplicației, sunt ~1,8 s din total; restul până la Azi e livrarea/materializarea prin Dexie, așteptarea, construirea vederilor și — aproape un sfert — calculul propriu al ecranului Azi după ce datele sunt deja în memorie.

**Concluzia descompunerii:** după mutarea amprentelor, pornirea nu mai are un stăpân unic. Cele ~9,3 s de la valul 16 (8,1 s în fereastra profilerului aici) sunt o sumă de patru blocuri comparabile: așteptare/încărcare (~1,3 s), citirea și livrarea datelor (~3,5 s cu tot cu deserializarea nativă), construirea vederilor (~0,6 s) și calculul ecranului Azi (~1,9 s). Memorarea zilei în `startOfDay` (tura acestui cap) atacă o parte din ultimul bloc; în ponderile de mai sus, `days.ts` + `stories.ts` sunt împreună ~0,5 s.

## 3. Întrebarea decisivă: cât din citirea pozelor e LQIP-ul din rând?

**Metoda (declarată):** izolarea câmpului pe baze-martor — aceleași 30.000 de rânduri de poze citite din baza reală, scrise în două baze temporare identice ca structură, una cu câmpul `lqip` păstrat, una cu el șters; timpul de citire integrală (`getAll`, care include deserializarea prin clonare structurată) măsurat de 3 ori pe fiecare, la CPU ×4, pe aceeași origine. Diferența e costul câmpului, izolat de restul rândului.

**Faptele despre câmp:** toate cele 30.000 de rânduri au `lqip`; lungimea medie **1.055 de caractere**; total **31,65 milioane de caractere (~31,7 MB de text)**. Pe un eșantion de 2.000 de rânduri, `lqip` e **79% din mărimea serializată a rândului** (2.110.000 din 2.670.847 de caractere).

**Măsurarea:**

| Citirea integrală a 30.000 de rânduri | Rulări (ms) | Mediana |
|---|---|---|
| Cu `lqip` în rând | 1.248 / 1.224 / 1.306 | **1.248 ms** |
| Fără `lqip` în rând | 523 / 788 / 700 | **700 ms** |
| **Costul câmpului** | | **~548 ms ≈ 44% din timpul de citire al tabelei photos** |

**Răspunsul pentru decizie:** o a doua migrare (lqip în tabela separată) ar scurta citirea tabelei photos cu ~0,55 s pe această montare — adică **~6% din timpul total până la Azi**, nu o pârghie de ordinul celei a amprentelor (care au scos 87–92% din citirea analizelor). Motivul structural: rândul de poză fără lqip rămâne ușor (~0,7 s pentru 30.000), iar lqip-ul e un text de ~1 KB, nu un vector de 512 numere. Două precizări care țin de formă, nu de cifră:

1. Câștigul există doar dacă pornirea **nu mai încarcă** lqip-urile tuturor pozelor: azi `toView` copiază `lqip` în fiecare vedere (`src/state/store.ts:1148`). O migrare fără citire leneșă (la cerere, pentru pozele vizibile) ar muta costul, nu l-ar șterge.
2. Același câștig de ~44% s-ar aplica și celorlalte citiri integrale ale tabelei photos din aplicație (de pildă recitirea de la `src/state/store.ts:3553`), nu doar pornirii.

Cu cifrele acestea, decizia rămâne a lui Claude, cum a fost cerută: costul unei migrări (formă + compatibilitate + testele ei) cumpără ~0,5 s din ~8–9 s la pornire, plus citiri mai ușoare peste tot — nu închide niciun bloc rămas de sine stătător.

## 4. Efectul tranșei de 100 la o migrare proaspătă

Aceeași procedură ca în valul 16 (copie a bazei vechi, pornire, urmărirea migrării până la steagul `done`), pe capul curent. De comparat cu tranșa de 200 (val26-T1, aceeași montare): durată activă ~131 s, cea mai mare sarcină din fereastră 1.588 ms.

| | Tranșa de 200 (valul 16) | Tranșa de 100 (acest val) |
|---|---|---|
| Pornirea pe baza veche, până la Azi | 26.380 ms | 24.479 ms |
| Cea mai mare sarcină înainte de Azi (baza veche) | 5.298 ms | 1.122 ms |
| Durata activă a migrării la 30.000 | ~131 s | **~150 s** |
| Cea mai mare sarcină din fereastra migrării | 1.588 ms | **1.453 ms** |
| Sarcini ≥ 1 s strict în perioada migrării | 5 | 6 (1.013–1.453 ms) |
| Primul minut după Azi, cu migrarea activă (max) | 1.359 ms | 1.387 ms |

**Concluzia, spusă drept: înjumătățirea tranșei nu a coborât sarcina maximă sub 1 s pe această montare** (1.453 ms față de 1.588 ms — o reducere de ~9%, nu de ~50%), iar durata totală a migrării a crescut ușor (~150 s față de ~131 s: 300 de tranșe, cu pauzele și cedările lor). O sarcină lungă din fereastră nu e proporțională cu tranșa — agregă probabil tranzacția tranșei cu colectarea de gunoi și restul lanțului (limita de atribuire 1:1, declarată și în valul 16), iar contenția celulei umflă ambele rulări față de montarea lui Claude (la el, tranșa de 200 dădea până la ~1,1 s). Ce rămâne adevărat în ambele forme: primul minut după Azi rămâne închis chiar și cu migrarea activă (max ~1,4 s), iar costul bazei vechi se plătește o singură dată.

---

# PARTEA B — Citirea galeriei după pașii 1–4 și pasul 5 (U2)

# Valul 17, Partea B — C-4 după pașii 1–4: cât a rămas din costul citirii

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Cod judecat: `origin/claude/redesign-c` la `f22600d7` — pașii 1–3 în `372287dd`, pasul 4 în `a88e72a7` (`src/core/librarySession.ts`, `src/core/importPipeline.ts`, `src/lumin/galleryReader.ts`). Pe `fix-serii` (`fe3d07df`) pașii nu există încă; măsurarea e pe codul care îi conține.
**Zero modificări în repo** (harness-uri temporare de măsurare, șterse după rulare; `git status` curat în ambele repo-uri).

**Metoda:** același harness ca în valul 16, partea D (baza reală Dexie a aplicației pe fake-indexeddb, înregistrări sintetice cu aceiași parametri — `dHash` aleator de 64 de biți, `capturedAt` pe ~3 ani, ~85% negrupate, `lqip` 160–320 de caractere —, pachete de 40, suma exactă la 5.000, mediane la platou). Diferența față de valul 16: trecerile A/B/C/E sunt acum **funcțiile reale** din `librarySession.ts` (`librarySnapshot()`, `ungroupedCandidates()`), rulate în ordinea și cu disciplina de `touch` din `importFiles`; parsarea (`importPipeline.ts:1312-1317`) și scanarea D (`:1555-1558`) rămân replicate verbatim, ca în valul 16. Trecerea E e măsurată în **două distribuții**: (i) uniformă — cea a baseline-ului din valul 16 (timpii lotului întinși pe 3 ani); (ii) **grupată în timp** — regimul real al citirii, pentru că cititorul sortează pozele lipsă descrescător după `capturedAt` înainte de a le împacheta (`galleryReader.ts:307`), deci un lot real acoperă o fereastră scurtă. Plus o comparație directă vechi-vs-nou **în aceeași stare și aceeași rulare** la 30.000.

**Limita de constantă, verificată azi:** fake-indexeddb nu dă aceleași constante între rulări — trecerile vechi la 30.000, remăsurate azi în aceeași stare, însumează 6,95 s față de 13,6 s în valul 16 (~2× variație). Comparațiile sigure sunt cele din interiorul aceleiași rulări; totalurile între valuri se citesc cu această marjă. O a doua limită, specifică trecerii E, e la §3.

---

## 1. CIFRELE

### 1.1 Citirea completă de 5.000 de poze (suma exactă, pachet cu pachet)

| Componenta | Valul 16 (baseline) | Acum, distribuție uniformă | Acum, loturi grupate în timp (regimul real) |
|---|---|---|---|
| A + B + C (citirile din bază) | 16,63 s | **snapshot de sesiune: 1,55 s** | **1,48 s** |
| Parsarea amprentelor (în RAM) | (inclusă în C) | 0,28 s | 0,38 s |
| D — comparații Hamming | 0,17 s | 0,32 s | 0,23 s |
| E — candidații de grupare | 2,71 s | 32,67 s ⚠ | 20,41 s ⚠ |
| **Total treceri** | **19,5 s** | **34,8 s ⚠** | **22,5 s ⚠** |

⚠ Totalul e dominat de un singur sub-apel al noii treceri E, `anyOf` pe indexul `dHash`, al cărui cost pe fake-indexeddb e patologic și neverificabil ca atare pe dispozitiv — descompunerea și dovada, la §3. **Fără termenul `anyOf`, totalul citirii de 5.000 e ~2,1 s în ambele distribuții** (față de 19,5 s), iar candidații livrați de E grupării scad de la ~2.000/lot (uniform) la ~10/lot (grupat): totalul rezultatelor E pe citire, 251.465 (uniform) vs 1.184 (grupat).

Validarea replicii D: comparațiile Hamming numărate acum la 5.000 = **12.339.375**, față de 12.331.304 în valul 16 (+0,07%, diferența e scurtcircuitarea `.some()` pe altă sămânță aleatoare) — aceeași lege N²/2, aceeași replică.

### 1.2 Costul per pachet la bibliotecă de 30.000 (mediane)

| | Valul 16 | Aceeași rulare, azi (vechi) | Acum (nou) |
|---|---|---|---|
| A — duplicate | 1,414 s | 0,551 s | — (în snapshot) |
| B — scoruri | 10,061 s | 5,383 s | — (în snapshot) |
| C — amprente (citire + parsare) | 1,304 s | 0,542 s | parsare în RAM: 0,023 s |
| Snapshot de sesiune (A+B+C) | — | — | **0,009 s** |
| D — Hamming | 0,072 s | ~0,07 s | 0,066 s (1,13M comparații/lot) |
| E — candidați | 0,789 s | 0,475 s | grupat: ~2,1 s ⚠ pe harness (din care `anyOf` ~2,2 s; fără el: **0,017 s**) · uniform: 4,8 s ⚠ |
| **Total per pachet** | **13,6 s** | **~7,0 s** | **~2,3 s cu `anyOf` de harness; ~0,12 s fără el** |

### 1.3 Costurile o singură dată (nu per pachet)

- **Construcția indexului de sesiune** peste o bibliotecă existentă de 30.000: **11,9 s** — prin construcție, o scanare completă a pozelor + cheile de scor, adică exact prețul unei singure treceri vechi A+B+C, plătit o dată pe sesiune de citire. La prima citire a galeriei (biblioteca goală) costul e ~0: indexul crește prin `refresh`-ul țintit (cel mult ultimele 3 loturi, ≤120 de înregistrări recitite prin `bulkGet` per lot — de aici cele ~9–12 ms/lot ale snapshot-ului, constante cu mărimea bibliotecii).
- **Reconstrucția la nepotrivire de număr** (scriere externă în timpul citirii): **10,1 s** măsurați după o ștergere externă de 10 poze la 30.000 — același ordin, o dată, doar în acel caz.

### 1.4 Ce a dispărut și ce a rămas, pe treceri

- **A — dispărută.** Nicio scanare `db.photos.each` per lot; indexul vine din sesiune, ținut la zi din pozele scrise (`touchLibrarySession` la fiecare poză emisă) și verificat prin `count()` per lot.
- **B — dispărută.** Pragurile se derivă din tabloul de scoruri ținut sortat în sesiune; `readLibraryScores()` nu mai e apelat pe drumul citirii (rămâne pentru ceilalți consumatori, neatins).
- **C — citirea dispărută, parsarea rămâne.** Amprentele vin din sesiune, dar `importFiles` le re-parsează în formă numerică la **fiecare** lot (`importPipeline.ts:1312-1317`): 23 ms/lot la 30.000, ~0,3 s pe o citire de 5.000. Mic, dar e singurul rest al lui C; s-ar putea ține și forma numerică în sesiune, într-o tură viitoare, dacă mai contează după §3.
- **D — neschimbată**, ca proiect: aceeași scanare `.some()` în RAM peste amprentele bibliotecii, ~14 ns/comparație.
- **E — înlocuită.** Fereastra de timp prin indexul `capturedAt`, aceeași amprentă prin `anyOf` pe `dHash`, pozele fără dată din sesiune (`librarySession.ts:136-152`); la lot fără nicio dată sau fără sesiune, cade pe interogarea veche (verificat: întoarce `null` la fereastră infinită).

## 2. INVARIANȚII — rezultatul citirii e identic?

**Testul de egalitate al lui Claude** (`src/core/librarySession.test.ts`): **6/6 verde**, rulat azi pe capul măsurat (vitest 3.2.7). Acoperirea lui: snapshot ≡ citirile din bază (indexul de duplicate ca mulțimi de URI-uri și nume+dimensiune, scorurile **ca secvență** față de `readLibraryScores()`, amprentele ca mulțime) după fiecare din 4 loturi consecutive; scorul schimbat de analiza grea a unui lot recent intră în praguri la lotul următor; o ștergere externă în timpul citirii declanșează reconstrucția și egalitatea se restabilește; snapshot-ul e o copie (fișierele lotului curent nu intră în sesiune înainte de scriere); `ungroupedCandidates` ≡ interogarea veche ca **mulțime și ordine** pe două ferestre, cu poze fără `capturedAt`, grupate și `aside` în set; fallback `null` la fereastră infinită.

**Verificările mele, la scară, în harness:**
- La citirea de 5.000 (uniform), după loturile 25/50/75/100/125: scorurile din snapshot ≡ `orderBy('aiScore').keys()` ca secvență și amprentele ≡ `orderBy('dHash').keys()` ca mulțime — **adevărat de fiecare dată**.
- La 30.000, cu parametrii unui lot uniform: lista de candidați a noii treceri E ≡ lista interogării vechi, **inclusiv ordinea** — 24.616 candidați, identici poziție cu poziție.
- Numărul de comparații D reproduce numărătoarea din valul 16 (+0,07%, §1.1) — drumul de calcul al lui `heavy`/`inLibrary` e neschimbat.

**Ce nu e dovedit de niciun test:** oracolul de aur cap-coadă de la pasul 0 al planului (valul 16, D) nu a fost construit — nu există o rulare `importFiles` vechi-vs-nou pe aceeași intrare cu compararea grupurilor finale. Egalitatea e dovedită la nivelul **intrărilor** (index, scoruri, amprente, lista de candidați E), din care pragurile (`deriveThresholds`, neschimbat) și gruparea (worker neschimbat) se derivă deterministic; singura piesă neprobată e lipirea lor în `importFiles`, care pentru pașii 1–4 e o înlocuire de sursă a datelor, nu de logică. **Rezidualul declarat de autor** (antetul `librarySession.ts`): un scor schimbat în afara loturilor recente (o rescorare din fundal) intră în praguri abia la următoarea reconstrucție — derivă neglijabilă pe cuantile de mii de scoruri, niciodată o poză pierdută sau dublată. Îl confirm ca citire corectă a codului.

## 3. PROBLEMA RĂMASĂ LA E: `anyOf` PE `dHash` (de verificat pe dispozitiv)

Proba de descompunere (aceeași stare, lot grupat în timp, mediane și serii brute):

| Sub-apel | La 5.000 | La 30.000 |
|---|---|---|
| `where('capturedAt').between(±2 zile)` | 1 ms (55 înregistrări) | 2 ms (139 înregistrări) |
| `where('dHash').anyOf(40 de amprente)` | **~320 ms** | **~2,2 s** |
| `bulkGet` poze fără dată (din sesiune) | neglijabil | neglijabil (apel întreg cu o amprentă: 17 ms, 673 rezultate) |
| **Vechea E, aceiași parametri** | ~57 ms | ~279 ms |
| `ungroupedCandidates` întreg | ~300 ms | ~2,1 s |

Deci: **fereastra de timp funcționează exact cum a fost proiectată** — materializează 55–139 de înregistrări față de ~25.500 (toată biblioteca negrupată) la interogarea veche, iar rezultatul e identic (§2). Costul nou al lui E pe acest harness stă aproape integral în `anyOf` cu 40 de chei pe un index cu cardinalitate mare: fake-indexeddb îl rezolvă prin scanare (cost ~liniar în mărimea bibliotecii per apel), nu prin căutări punctuale. În IndexedDB real (B-tree, Chrome/WebView), `anyOf` e prin construcție o mulțime de căutări pe intervale punctuale și nu are de ce să coste așa — **dar asta nu e verificabil de aici**: e singura cifră din acest val care cere o măsurare pe dispozitiv înainte ca pasul 4 să fie declarat câștig complet. Până atunci, formularea corectă e: pasul 4 e **corect dovedit și structural bun** (candidați de ~200× mai puțini în regimul real), cu **constanta de pe telefon neconfirmată** pentru sub-apelul `anyOf` — aceeași clasă de limită ca „fake-indexeddb umflă scanările pe index" din valurile anterioare, acum localizată exact (`librarySession.ts:142`).

Dacă măsurarea pe dispozitiv confirmă costul, înlocuirea e deja pregătită de structura codului și nu schimbă niciun rezultat: sesiunea ține `hashById` (amprentă → id) în RAM, deci candidații cu aceeași amprentă ca lotul se pot obține prin căutare în hartă + `bulkGet` pe id-uri, fără `anyOf` — egalitatea `hashById` ≡ conținutul indexului `dHash` e deja probată de testul de sesiune. Propunere condiționată, de aplicat doar cu dovada de pe dispozitiv.

## 4. VERDICTUL PE PASUL 5 (Hamming prin segmente-sertar)

**Nu mai e necesar.** După pașii 1–4, D arată așa: 0,066 s per lot la 30.000 (cel mai mare termen rămas din snapshot+parsare+D, dar mărginit și fără acces la bază), 0,23–0,32 s pe o citire întreagă de 5.000, extrapolat ~6 s răspândiți pe o citire întreagă de 30.000 (443M comparații × ~14 ns) — adică ~0,1% din munca reală a unui lot (aplicația bugetează ~40 de poze/minut, `galleryReader.ts:524`, deci ~60 s de procesare per lot de 40). Pasul 5 ar tăia cel mult ~50 ms/lot la 30.000, cu un risc nou de corectitudine (reproducerea exactă a pragului ≤14 prin sertare cere testul lui de proprietate) — raportul câștig/risc nu-l mai susține. Și, decisiv: termenul care mai poate durea azi la citire nu e Hamming, ci `anyOf` (§3), pe care pasul 5 nu-l atinge. De reevaluat doar dacă o măsurare pe dispozitiv arată D de un alt ordin decât pe harness — nici măcar un D de 5× mai lent n-ar schimba concluzia (0,3 s/lot).

## 5. CONCLUZIA PE C-4

Pașii 1–3 închid problema măsurată în valul 16: citirile A/B/C cad de la 16,6 s la ~1,8–2,1 s pe citirea de 5.000 și de la ~12,8 s la ~0,03 s (+0,02 s parsare) per lot la 30.000, cu egalitatea intrărilor dovedită prin test și la scară. Pasul 4 e corect și reduce candidații de grupare cu ~200× în regimul real de citire; singura verificare rămasă din tot C-4 e constanta `anyOf` pe dispozitiv (§3). Pasul 5 nu se face (§4). Costurile o singură dată (construcția și, rar, reconstrucția indexului: ~10–12 s la 30.000 pe harness) sunt prețul unei singure treceri vechi, o dată pe sesiune — acceptabile și vizibile în cod ca atare.

---

*(Continuarea — părțile C și D — e în fișierul pereche `val-17-anexa.md`, același loc; raportul a fost împărțit în două fișiere doar din limita tehnică a trimiterii. Pe aceeași ramură e și `val26-T1.md`, raportul remăsurării de acceptare a migrării.)*
