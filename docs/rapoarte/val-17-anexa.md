# Valul 17 — anexa (părțile C și D)

*Continuarea raportului `val-17.md` (primele 10 constatări + părțile A și B sunt acolo).*

---

# PARTEA C — Ecranele noi, verificate ca utilizator (U3)

# Valul 17 — Partea C: verificarea ecranelor noi, ca utilizator (U3)

**Programul „Venituri din abonamente" · Verificare independentă Muse**
Cod verificat: `origin/claude/redesign-c` la `f22600d7` (worktree `~/workspace/cherrypic-redesign-c`). Zero modificări în repo (harnaș temporar, șters; `git status` curat de fișierele mele la final).
**Metode (declarate):** randare de componente (vitest + jsdom, 8 probe pe componentele reale `SwipeSort`/`CompareView`/`SeriesPicker`/`minuteBatch`) + Chromium headless real cu lanțul CSS adevărat al aplicației (styles → palettes → lumin.css → system.css → redesign-c.css, fontul Inter Variable), la 360 și 412 px, pe ambele teme, plus o trecere cu fontul mărit al aplicației (zoom 1,3 + `data-text-scale`). **Nu există emulator/APK în mediul ăsta**: comportamentul tactil real al telefonului nu e dovedit pe aparat; unde concluzia depinde de regula platformei (click-ul trimis după capturarea pointerului), o spun ca atare și o sprijin pe reproducerea la nivel de componentă.

Ecranele verificate: „Un minut azi" (cardul cu poze, cronometrul, recapitularea), „Revin mâine", motivul pe un rând, seria cu poză mare + bandă, zoomul sincron din „Care e mai bună?", „Vezi raportul".

---

## PROBLEMELE, ÎN ORDINEA GRAVITĂȚII

### [C-1 · P1] Comparația: o TRAGERE pe poză, la mărime normală, ALEGE poza — exact accidentul pe care zoomul trebuia să-l facă imposibil

În „Care e mai bună?", la mărimea normală (1×), dacă apeși pe o poză, **tragi degetul pe ea** (150 px în probă) și ridici, browserul trimite `click` pe panou (pointerul e capturat de panou la apăsare, deci click-ul ajunge tot pe el, oriunde s-ar opri degetul), iar garda de alegere nu are nicio noțiune de distanță: `canPick()` (`SwipeSort.tsx`, `useSyncZoom`) verifică doar scara și steagul `moved`, iar `moved` se pune numai la zoom sau la două degete — la 1×, cu un deget, ramura de mișcare nu face nimic. Rezultatul: o glisare/tragere pe poză (gestul firesc al unui om care încearcă să deruleze, să mute poza sau atinge neglijent) **hotărăște perechea**: o poză păstrată, cealaltă respinsă, iar perechea se și notează ca lecție de gust (`recordPair`).

**Dovada:** proba de componentă T1 — `pointerDown/Move(150px)/Up` + `click` pe panou → `setStatus('a','selected')` + `setStatus('b','rejected')`. Din cod: `onPointerMove` cu un singur pointer la `s = 1` nu setează `moved`; `onClick` alege dacă `canPick()`.
**Forma reparării:** click-ul de după o apăsare care s-a mișcat peste ~10 px se ignoră (distanța apăsare–ridicare reținută la `pointerUp`, cum face deja cardul de sortare cu pragul lui de decizie).

### [C-2 · P1] Comparația: ATINGEREA DUBLĂ care readuce zoomul la 1× ALEGE poza de sub deget

Gestul de ieșire din zoom e el însuși o alegere. Secvența: mărești cu lupa (2,5×), atingi o dată poza mărită (corect: nu alege), atingi a doua oară repede — atingerea dublă resetează zoomul la 1×, dar **click-ul celei de-a doua atingeri ajunge după resetare**, când `canPick()` e din nou adevărat (scara 1, `moved` fals) → poza atinsă e aleasă și cealaltă respinsă. Specificația valului 16 (B2) spunea „mărită, alege doar ✓ Asta" — dar gestul de demărire iese din starea mărită *prin* atingerea care apoi alege.

**Dovada:** proba de componentă T2 — după lupa activată: prima atingere pe panou + click → nicio hotărâre (corect); a doua atingere rapidă → zoomul revine la 1× (clasa `zoomed` dispare), iar click-ul ei → `setStatus('a','selected')` + `setStatus('b','rejected')`. Din cod: `onPointerUp` resetează `z` la atingerea dublă, fără nicio fereastră de suprimare a click-ului următor.
**Forma reparării:** după o resetare de zoom prin atingere dublă, click-urile se ignoră ~350 ms (sau până la următorul `pointerDown` curat).

### [C-3 · P2] „Revin mâine" revine AZI: lotul minutului reoferă pozele amânate în aceeași zi

Butonul redenumit promite „mâine", dar în fluxul „Un minut azi" promisiunea nu ține: `later()` pune poza în starea `candidate`, iar `minuteBatch` (`minuteBatch.ts:11-16`) ia toate pozele în așteptare (`review`/`pending`/`candidate`) cu data *pozei* mai veche decât azi — fără nicio memorie a amânării de azi. Consecințe, amândouă în aceeași zi: (1) termini lotul, cardul rămâne pe Azi (mai sunt ≥5 în așteptare) și **îți reoferă imediat pozele tocmai amânate**; (2) lotul nou are alte id-uri decât sesiunea salvată, deci oferta „Continuă de unde ai rămas" nu se mai potrivește — în loc de continuare primești un lot proaspăt care conține și amânatele. Pozele nu se pierd (reintră în loturile viitoare, ca prin design în sortarea generală) — defectul e promisiunea ruptă chiar în fluxul pentru care butonul a fost redenumit și bucla de reîntrebare în aceeași zi.

**Dovada:** proba T4 pe funcția reală — `minuteBatch` cu o poză `candidate` veche de 5 zile întoarce lotul `["d1","r1"]`: amânata e inclusă, cea hotărâtă (`selected`) nu. Din cod: niciun câmp/steag de „amânat azi" nu există.
**Forma reparării:** amânarea scrie și ziua amânării (local, ca restul stărilor mici), iar `minuteBatch` exclude pozele amânate azi; în sortarea generală comportamentul rămâne cel de azi.

### [C-4 · P2] Cronometrul minutului e INVIZIBIL pe tema luminoasă: contrast măsurat 1,12:1

Cifra din inelul de 60 s se desenează cu cerneala temei (aproape neagră pe tema luminoasă) pe cercul interior aproape negru al inelului: **contrast 1,12:1** — practic nu se vede. Pe tema întunecată e 17,45:1, perfect. Cauza: regula care dădea cifre
...[truncated 11015 chars]
---

# PARTEA D — Primele 10 minute ale unui utilizator nou (U4)

# Valul 17, Partea D — Ce lipsește ca aplicația să merite abonamentul: primele 10 minute ale unui utilizator nou

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod verificat: `origin/claude/redesign-c` la `f22600d7` · Zero modificări în repo.
Întrebarea: un om nou, cu 5.000–30.000 de poze, în primele 10 minute — unde se blochează, unde nu înțelege, ce l-ar face să plătească și ce l-ar face să renunțe.

---

## Drumul real, minut cu minut (dovada din cod și din măsurătorile valurilor 11–16)

| Timp | Ce se întâmplă | Dovada |
|---|---|---|
| 0:00–0:30 | Două ecrane de bun venit (ce e aplicația → cu ce poze pornim). Bine construit: o singură decizie reală. | `src/ui/FirstRun.tsx` (pașii 0 și 2) |
| ~0:30 | Atinge „Citește toată galeria" → dialogul de sistem pentru galerie → estimarea apare ca notificare trecătoare → **dialogul de sistem pentru notificări**, înainte de orice poză judecată. | `FirstRun.tsx` `auto()`: estimare → `askNotifications()` → `readWholeGallery(true)` |
| ~1:00 | Fereastra motoarelor: alege rețeaua pentru descărcare. Motorul esențial e CLIP, **89 MB**, iar citirea așteaptă după el (starea de blocaj „engines" pe ecranul de lucru). | `src/lumin/EnginesIntro.tsx`; `src/lumin/engines.ts:21,194` (`ESSENTIAL_ENGINES = ['clip']`) |
| ~1:00–5:00 | Descărcarea (pe date mobile: minute întregi de „pregătire", cu contor de MB — reparat în valurile anterioare), apoi „prima privire": doar cele mai noi **150 de poze**, țintă 2–3 minute. Pe ecranul de lucru: inel de progres, jetoane vii, 3 perechi de antrenament-joc. Prima valoare structurală: ~4–5 minute (valul 12). | `src/lumin/galleryReader.ts` (`SAMPLE_SIZE = 150`); `src/lumin/SampleFlow.tsx` (`WorkModeOverlay`, `PAIRS_WANTED = 3`) |
| ~5:00–7:00 | Cardul-rezultat pe Azi: câte a păstrat, serii/neclare/ochi închiși din cele 150, cele mai bune poze (oamenii întâi), pașii „antrenează AI-ul" (test de **16 perechi**) și „vezi zilele", rândul de baterie, butonul „Analizează toată galeria (încă N)". | `SampleFlow.tsx` (`SampleResultCard`); `src/core/tastePairs.ts:44` (`TASTE_QUIZ_SIZE = 16`) |
| ~6:00–10:00 | Prima curățenie posibilă e pe cele ≤150 de poze citite. Prima sortare posibilă: faptele cardului sau lotul „ghicește" de pe ecranul de lucru. Citirea întreagă, dacă e pornită, merge în fundal — dar **se oprește la +30 de poze până răspunde omul la oferta de antrenament** (vezi D4). | `galleryReader.ts:442–455`; `src/lumin/CleanScreen.tsx` (suma doar peste pozele citite) |

Ce e deja reparat și NU se mai recomandă: oferta nu apare la prima deschidere; tăcerea după refuz (48 h → 7 zile → 30 zile); niciun plan pre-bifat (B-6); oferta după curățenie există pe toate drumurile; Pilotul e gratuit și panoul vinde „Decid tot" + curățenie nelimitată + creații fără semnătură (`src/i18n/ro.ts:2857`); plafonul de export NU e aplicat, prin decizie (`src/core/entitlement.ts`, `isExportCapEnforced() = false`); pauza de antrenament e acum spusă pe ecranul de lucru (valul 12, L1-5); curățenia gratuită a lunii e vizibilă în Curățenie și Setări (valul 9, Y1-7).

---

## Cele 10 recomandări, ordonate după impactul asupra abonării

### D1. Curățenia de probă consumă curățenia gratuită a lunii
- **Blocajul:** poarta de curățenie (`gatePremium('cleanup')`) înarmează curățenia gratuită la prima unealtă deschisă, iar `settleFreeCleanup` o scrie ca folosită la **prima ștergere reușită, oricât de mică**. În primele 10 minute singura curățenie posibilă e pe eșantionul de 150 de poze — omul șterge 5 neclare, iar curățenia gratuită a lunii e „folosită". Când citirea întreagă se termină și apare curățenia adevărată (GB, nu MB), în aceeași lună, o lovește panoul.
- **Dovada:** `src/state/store.ts:2135–2147` (gatePremium), `store.ts:2016–2035` (take/settle), `src/lumin/BlurryClean.tsx:44–50` și celelalte unelte (același tipar: settle cu `deleted > 0`).
- **Recomandarea:** cât biblioteca e doar eșantionul (`sampleDone() && !fullReadAccepted()`, steaguri existente în `galleryReader.ts`), curățeniile nu consumă luna gratuită; sau prag minim de spațiu/număr sub care settle nu scrie luna. Regula „valoarea înainte de plată" trebuie să se aplice la curățenia mare, nu la proba de 150.
- **Efect pe pâlnie:** plată (momentul de valoare reală rămâne gratuit, cum e promis) + rămânere.
- **Efort:** mic (o condiție la settle, cu test pe tiparul existent).

### D2. Oferta automată de după curățenie se arde pe aceeași curățenie de probă
- **Blocajul:** orice ștergere în bloc cu spațiu eliberat > 0 declanșează, la 1,2 s, oferta automată — și `claimPaywall()` revendică singurul slot al zilei/sesiunii. Pe eșantion, contextul ofertei e o cifră mică („ai eliberat 38 MB"), iar curățenia mare din aceeași zi nu mai primește nicio ofertă automată.
- **Dovada:** `src/state/store.ts:4686–4696` (oferta de după curățenie, pe chiuveta comună); `src/lumin/paywallMoment.ts` (`claimPaywall`: o dată pe zi, o dată pe sesiune).
- **Recomandarea:** aceeași poartă ca la D1: cât biblioteca e eșantion, oferta automată nu revendică ziua; prima ofertă automată a unui utilizator nou să fie cea de după prima curățenie de după citirea întreagă (sau după o sortare câștigată pe coada întreagă).
- **Efect pe pâlnie:** plată — oferta ajunge o singură dată pe zi; azi ajunge la momentul cel mai slab posibil.
- **Efort:** mic (aceeași condiție ca D1, în același loc).

### D3. Beneficiul principal vândut, „Decid tot", nu e întâlnit în primele 10 minute
- **Lipsa:** panoul vinde întâi „Decid tot" pe toată coada. Dar în primele 10 minute omul nu vede nicio coadă: pe Azi, butonul „Acceptă tot" apare pentru neabonați abia la ≥5 poze nesigure **azi** (eșantionul e din cele mai noi poze — azi poate avea 0–3), iar coada veche nehotărâtă se naște abia după citirea întreagă. Panoul însuși își personalizează mesajul cu `waitingCount` și totalul pozelor **citite** — adică „150".
- **Dovada:** `src/lumin/TodayScreen.tsx:75` (`ACCEPT_ALL_MIN = 5`), `TodayScreen.tsx:200`; `src/ui/PremiumPanel.tsx:243,251` (personalizarea numără pozele citite); `src/state/store.ts:4982` (poarta `acceptAll`).
- **Recomandarea:** în cardul-rezultat al eșantionului, un rând de coadă la scara eșantionului: „N poze așteaptă hotărârea ta" cu butonul „Decid tot" poartat exact ca pe Azi — omul întâlnește beneficiul și poarta la un moment real de valoare, în minutul ~6, nu în ziua 2. Fără cifre proiectate inventate: coada eșantionului e reală și numărabilă.
- **Efect pe pâlnie:** ofertă → plată (beneficiul principal e azi o promisiune abstractă; devine o atingere încercabilă).
- **Efort:** mic–mediu (rând nou în card, pe infrastructura existentă `openSort`/gate).

### D4. Pauza de antrenament oprește citirea întreagă pe termen nelimitat
- **Blocajul:** la +30 de poze în citirea întreagă, cititorul intră într-o buclă `while` care așteaptă: testul făcut, „continuă fără" apăsat sau „antrenat destul". Fără termen. Cine a apăsat „Analizează toată galeria" și a pus telefonul jos — exact comportamentul pe care cardul îl pregătește („te anunț când termin") — găsește citirea oprită la 30 de poze, ore mai târziu.
- **Dovada:** `src/lumin/galleryReader.ts:442–455` (bucla de așteptare, `sleep(1200)`, fără condiție de timp). Comentariul din cod spune „continuă singur după test" — dar „singur" nu există în buclă.
- **Recomandarea:** termen pe pauză (după X minute fără răspuns, citirea continuă singură și oferta de antrenament rămâne pe card, ca la eșantion) — sau pauza mutată de pe drumul citirii: citirea nu se oprește deloc, oferta stă pe ecranul de lucru/Azi. Prima formă e mai mică.
- **Efect pe pâlnie:** activare + rămânere (citirea întreagă terminată e condiția pentru D1–D3 și pentru toată valoarea de ziua 2).
- **Efort:** mic (o condiție de timp în buclă + test).

### D5. 89 MB de motoare înainte de prima poză judecată
- **Blocajul:** citirea eșantionului așteaptă motorul esențial CLIP (89 MB). Pe o conexiune mobilă modestă, primele 2–5 minute sunt „pregătire", nu valoare. Drumul „Doar pe Wi-Fi" demonstrează că pornirea cu modelele din aplicație e posibilă și implementată — dar e oferită doar ca alegere de rețea, nu ca pornire implicită a eșantionului.
- **Dovada:** `src/lumin/engines.ts:21,194–197`; starea de blocaj „engines" din `SampleFlow.tsx` (`WorkModeOverlay`); comentariul din `EnginesIntro.tsx` (pe Wi-Fi-only citirea „pornește cu modelele din aplicație").
- **Recomandarea:** eșantionul pornește imediat pe analiza de bază (fețe, claritate, amprente — nu cer CLIP), pe toate drumurile; CLIP sosește în fundal și îmbogățește scorurile când e gata (mecanismul de re-pontare există). Ținta: prima valoare din ~4–5 minute spre ~2 minute.
- **Efect pe pâlnie:** activare (cel mai mare interval mort din primele 10 minute).
- **Efort:** mediu (atinge ordinea citirii; precedența Wi-Fi arată că degradarea e deja gândită).

### D6. Citirea de fundal moare la baterie restricționată, iar avertismentul e îngropat
- **Blocajul:** pe telefoanele cu restricție de baterie (Xiaomi/MIUI între ele), citirea de fundal e omorâtă; omul revine peste ore la o aplicație cu 150 de poze și crede că „nu merge". Singurul loc unde i se spune e un rând în blocul de pregătire al cardului-rezultat — arătat o dată, printre altele, **înainte** să apese citirea întreagă.
- **Dovada:** `src/lumin/SampleFlow.tsx:144–156` (rândul de baterie, în cardul-rezultat); `galleryReader.ts` (citirea face pauză în spate; serviciul de fundal depinde de scutire).
- **Recomandarea:** verificarea de baterie se repetă la momentul apăsării „Analizează toată galeria": dacă restricția e activă, butonul arată întâi rândul de pregătire (același bloc, la locul lui) și pornește citirea după atingerea de setări sau peste ea, la alegerea omului. La redeschidere, o citire oprită prematur se spune pe Azi cu reluare dintr-o atingere.
- **Efect pe pâlnie:** rămânere (a doua zi cu galeria citită e diferența dintre obicei și dezinstalare).
- **Efort:** mic–mediu (mutarea/duplicarea unui rând existent + o stare la revenire).

### D7. Trei cereri înainte de orice valoare; refuzul de notificări e definitiv și tăcut
- **Blocajul:** în primul minut: permisiunea de galerie, permisiunea de notificări, alegerea rețelei pentru motoare. Notificările sunt cerute înainte ca omul să fi văzut un singur rezultat; dacă refuză, Android ține minte, iar promisiunea „te anunț când termin" a citirii lungi moare fără ca cineva să-i spună.
- **Dovada:** `src/ui/FirstRun.tsx` (`auto()`: notificările se cer după estimare, înainte de citire); `src/lumin/EnginesIntro.tsx` (a treia cerere, imediat după).
- **Recomandarea:** permisiunea de notificări se mută la apăsarea „Analizează toată galeria" — momentul în care motivul e concret și deja explicat de blocul de pregătire al cardului (fundal + încărcare). Prima cerere rămâne doar galeria, care e de înțeles fără context.
- **Efect pe pâlnie:** activare (mai puține refuzuri timpurii; rata de acordare a notificărilor crește când cererea are motiv vizibil).
- **Efort:** mic (mutarea unui apel existent).

### D8. Cifra din Curățenie, după eșantion, nu spune pe ce e calculată
- **Blocajul:** eroul din Curățenie adună doar pozele citite. După eșantion arată o cifră mică (zeci de MB) fără baza de calcul — omul o compară cu dezordinea pe care o știe (zeci de GB) și conchide că aplicația nu găsește nimic. Cardul-rezultat al eșantionului își declară baza (perioada, „din primele 150"); ecranul Curățenie nu.
- **Dovada:** `src/lumin/CleanScreen.tsx:44–63` (suma peste `photos` = citite) și starea `notRead`, care acoperă doar „nimic citit / în citire", nu „citit parțial (eșantion)".
- **Recomandarea:** cât biblioteca e eșantionul, eroul își declară baza („din primele 150 de poze citite") și acțiunea principală a plăcii e citirea întreagă, nu derularea la unelte. Aceeași cinste ca pe cardul-rezultat, în locul unde se ia decizia de curățenie.
- **Efect pe pâlnie:** activare → prima curățenie (încrederea în cifră decide dacă omul apasă ceva).
- **Efort:** mic (o stare + un text, pe chei existente de tipar `lx.sample.*`).

### D9. Antrenamentul e oferit de trei ori în 10 minute, iar testul are 16 perechi
- **Blocajul:** jocul de 3 perechi pe ecranul de lucru, pauza de antrenament din citire (D4) și pasul „antrenează AI-ul" din cardul-rezultat cer același lucru de trei ori într-o sesiune; testul însuși are 16 perechi — lung pentru prima zi, când omul încă nu știe dacă rămâne. Insistența percepută costă mai mult decât câștigă primele perechi în plus.
- **Dovada:** `SampleFlow.tsx` (`PAIRS_WANTED = 3`; pasul de antrenament din `SampleResultCard`); `src/core/tastePairs.ts:44` (16 perechi); `galleryReader.ts:442` (pauza).
- **Recomandarea:** o singură invitație vizibilă la antrenament per sesiune (prima care apare câștigă; celelalte devin tăcute până a doua zi) și un test de prima zi mai scurt (primele ~8 perechi), cu continuarea oferită la finalul lui. Învățarea nu pierde: perechile rămase sunt oferite la următoarea sesiune.
- **Efect pe pâlnie:** activare (mai puțină fricțiune înainte de prima sortare/curățenie reale).
- **Efort:** mic (un steag de sesiune + o mărime de test pe prima zi).

### D10. Contextul panoului numără lumea citită, nu galeria omului
- **Blocajul:** când panoul apare în primele zile, personalizarea lui vorbește despre pozele citite (150) și coada citită. Dar aplicația **știe** mărimea reală a galeriei din estimarea de la prima citire (`galleryReadEstimate`), iar după acceptarea citirii întregi știe și câte au rămas. Oferta pare croită pentru o galerie de 150 de poze — exact impresia care micșorează valoarea lui „nelimitat".
- **Dovada:** `src/ui/PremiumPanel.tsx:243–251` (`premium.personal` cu `waitingCount`, `premium.personalGallery` cu `photos.length`); estimarea există în `src/lumin/galleryReader.ts` (`galleryReadEstimate`, folosită în `FirstRun.tsx`).
- **Recomandarea:** după acceptarea citirii întregi, contextul panoului folosește totalul cunoscut din estimare („galeria ta: ~12.400 de poze") în locul numărului citit; cât e doar eșantion, folosește formularea de eșantion. Nicio cifră nouă inventată — doar sursa corectă pentru aceeași frază.
- **Efect pe pâlnie:** ofertă → plată (scara reală e argumentul cinstit al lui „nelimitat").
- **Efort:** mic (sursa cifrei din context).

---

## Cele mai probabile 3 motive de renunțare în primele 10 minute

**1. „Nu face nimic / e lent."** — Valoarea sosește în felii mici, cu pauze lungi între ele: descărcare de 89 MB, eșantion de 150 de poze în 2–3 minute, apoi un buton manual pentru restul, o citire de fundal care se oprește la pauza de antrenament (D4) și moare sub restricția de baterie (D6). Omul care iese din aplicație la minutul 3 și revine seara găsește aceleași 150 de poze. Dovada: lanțul `engines.ts` → `galleryReader.ts` (eșantion + pauză) → rândul de baterie din `SampleFlow.tsx`; prima valoare structurală ~4–5 minute (valul 12).

**2. „Îmi cere prea multe înainte să-mi arate ceva."** — Trei cereri în primul minut (galerie, notificări, rețea pentru 89 MB), zero poze judecate. Fiecare refuz degradează tăcut experiența, iar refuzul de notificări e practic definitiv pe Android. Dovada: `FirstRun.tsx` (`auto()`) + `EnginesIntro.tsx`, în ordinea asta, înainte de prima analiză.

**3. „Nu merită — și deja îmi cere bani."** — Prima curățenie posibilă eliberează câțiva MB din 150 de poze, consumă curățenia gratuită a lunii (D1) și declanșează oferta zilei cu exact acea cifră mică drept context (D2, D10). Omul trage concluzia inversă celei intenționate: aplicația găsește puțin și cere bani devreme. Dovada: `store.ts:2135–2147, 4686–4696` + `paywallMoment.ts` (`claimPaywall`).

---

*Rândul e la Claude pentru implementare. D1+D2 au aceeași condiție și același loc — o singură tură le închide pe amândouă.*
