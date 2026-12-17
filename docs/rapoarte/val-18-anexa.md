# Valul 18 — anexa (părțile C și D)

*Continuarea raportului `val-18.md` (primele 10 constatări + părțile A și B sunt acolo).*

---

# PARTEA C — Ziua 2 și ziua 7 (V3)

# Valul 18, Partea C — Ziua 2 și ziua 7: ce vede omul când revine

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Cod verificat: `origin/claude/redesign-c` la `1e5febc5` (include capul `7acf5de4` cu reparațiile valului 17). Zero modificări în repo.
Metoda: drumul de revenire parcurs în codul real, ecran cu ecran și notificare cu notificare. Ce nu există în cod e numit lipsă, nu presupus.

---

## ZIUA 2 — ce vede omul, în ordinea zilei

**Dimineața (9:15):** notificarea „Acum un an, azi" (`MorningMemoryReceiver.kt`, programată la 9:15 în `src/core/todayDigest.ts:115-121`) — dar numai dacă există poze din aceeași zi calendaristică în anii trecuți. Pentru un utilizator nou care și-a importat toată galeria în ziua 1, asta poate apărea sau nu, după galerie. Dacă ziua de azi n-are corespondent în anii trecuți: **tăcere**.

**La deschidere, ecranul Azi:**
- Salutul după oră și eroul zilei de azi. Dacă azi n-a făcut poze încă, eroul e textul „gol" cu un buton secundar (`TodayScreen.tsx:302-312`) — nimic nu spune ce s-a întâmplat ieri sau ce a rămas de făcut.
- **Raportul de dimineață** (doar înainte de 12:00 și doar dacă ieri au fost ≥5 poze în aplicație — `morningReport.ts:13` `MORNING_MIN_PHOTOS = 5`, randat la `TodayScreen.tsx:329`): ce a păstrat Pilotul din pozele de ieri, câte așteaptă, câte a pus deoparte. O dată pe zi, la prima deschidere. Acesta e cel mai bun moment de revenire construit azi.
- **Sortarea automată de la pornire** rulează (după ~1,2 s, `LuminApp.tsx:445-478`): ziua nouă e citită, AI-ul hotărăște ce poate, iar cardul de rezultat spune „am sortat N ca tine — te întreb doar de X". Dacă fundalul a lucrat, omul vede dovada.
- **„Un minut azi"**: lotul se formează din pozele cu data **înainte de azi** rămase nehotărâte (`minuteBatch.ts:14`: `startOfDay(photoTime(p)) < today`, stările review/pending/candidate, cele mai noi întâi, 10 pe zi, amânatele de azi excluse — reparația C-3 din valul 17 e în cod). Deci în ziua 2, restanțele zilei 1 apar aici, cu primele 3 poze în față, cronometru și recapitulare. În interiorul ritualului se vede și învățarea: „AI-ul a ghicit X din N" (de la 5 decizii, `SwipeSort.tsx:580`) și, la final, recapitularea cu banda săptămânii. Dacă a terminat ritualul și în ziua 1, pastila de serie arată „2 zile la rând" (seria ritualului, iertătoare: o zi sărită nu o rupe, `ritualStreak.ts`).
- **Condiția care ascunde minutul:** cardul apare doar dacă ziua de azi n-are nimic în așteptare (`TodayScreen.tsx:426`: `(!today || today.waiting.length === 0)`). Într-o zi 2 cu poze noi de hotărât, minutul dispare exact când omul are de lucru — restanțele vechi rămân nevăzute.
- **Pilotul în ziua 2:** nimic pe Azi. Progresul umbrei (zile, decizii, acord) e un singur rând de text, doar pe pagina „AI-ul tău" (`ShadowMode.tsx:130-134`, randat din `AiPage.tsx:29`). Pragul „gata" e ≥14 zile + ≥50 de decizii + acord ≥95% (`shadowMode.ts:184-202`), deci în ziua 2 Pilotul e, corect, încă în umbră — dar omul nu află asta decât dacă deschide pagina AI.

**Seara (20:30):** rezumatul zilei (`DailyDigestReceiver.kt`, ora în `todayDigest.ts:88-94`) — **numai dacă azi s-au făcut ≥3 poze** (`MIN_PHOTOS = 3`, `DailyDigestReceiver.kt:42`). Când aplicația a văzut deja ziua, notificarea vorbește ca copia: „Azi am sortat 23 de poze ca tine. Pe 19 sunt sigur — te întreb doar de 4", iar atingerea duce direct în ritual. E cea mai bună notificare din aplicație. Dar într-o zi 2 liniștită (fără poze noi), ziua trece **fără niciun semn** de la aplicație: nici dimineața, nici seara.

**Oferta Pro în ziua 2:** tăcerea după refuz se respectă întocmai (`paywallMoment.ts`: 48 h după primul refuz, 7 zile după al doilea în 7 zile, 30 de zile după al treilea în 30 de zile; cel mult o ofertă automată pe zi și pe sesiune; registrul comun cu cererea de recenzie, 48 h între cereri mari). Dacă în ziua 1 a refuzat, în ziua 2 nu vede nicio ofertă automată — corect și cinstit. Ce rămâne vizibil: porțile întâlnite natural (rezultatul citirii, curățenia) și cardul „Pro luna asta".

## ZIUA 7 — ce e diferit

- **Proba gratuită se termină.** Proba e de 7 zile (`paywallMoment.ts:232`, `FALLBACK_TRIAL_DAYS = 7`). Memento-ul de final de probă a sunat deja la ziua 6, ora 10:00, cu data primei plăți și drumul de anulare (`trialReminder.ts`: cu 2 zile înainte de final; anulat corect dacă omul a anulat proba). Cardul de final de probă e pe Azi în ultimele 2 zile (`TodayScreen.tsx:893-899`). **Dar între ziua 3 și ziua 5 proba e invizibilă pe Azi** — cardul apare abia la ≤2 zile rămase; la ziua 7 omul e deja la margine când o vede prima dată în aplicație.
- **Curățenia săptămânii** există ca card în fila Curățenie (`WeeklyClean.tsx`, prag ≥3 poze, o dată pe săptămână-cheie ISO, `weeklyReport.ts`), cu varianta zilnică despărțită corect. **Dar e cheiată pe data fotografiei, nu pe săptămâna de folosire**: pentru cine și-a importat toată galeria în ziua 1, cardul e plin din prima zi și arată identic în ziua 2 și în ziua 7. Nimic nu marchează „prima ta săptămână" — nu există nicio suprafață de sinteză săptămânală pe Azi: raportul de dimineață e zilnic, recapitularea e lunară. „Săptămâna ta în N poze" există doar ca colaj în Studio → Creații (`Recaps.tsx`, prin `Studio.tsx:293`), nu ca moment de revenire.
- **Pilotul în ziua 7:** tot în umbră, structural — pragul cere 14 zile, deci nici măcar un utilizator perfect nu poate avea o categorie „gata" în ziua 7. Progresul („ziua 7 din 14, N din 50 de decizii") e vizibil doar pe pagina AI și, pentru abonați, ca rând în cardul „Pro luna asta" (`premium.month.learning`). Pentru utilizatorul gratuit, pe Azi, Pilotul nu există ca prezență nici în ziua 7.
- **Ce s-a adunat într-o săptămână:** deciziile și lecțiile (scorul de gust e vizibil în ritual și în mini-cardul AI de pe Azi), spațiul eliberat (în Curățenie), seria de ritual — dar niciun ecran nu le pune împreună o dată, la final de săptămână.

## Pe scurt: ce îl aduce înapoi / ce îl face să plătească / ce îl face să renunțe

**Îl aduce înapoi (construit, funcționează):** notificarea de seară cu cifrele reale ale zilei și drumul direct în ritual; raportul de dimineață despre ieri; sortarea automată de la deschidere, cu cardul-rezultat; minutul zilnic cu restanțele, cronometru și recapitulare; amintirea de dimineață, când există.

**Îl face să plătească:** dovada acumulată că AI-ul îl cunoaște (scorul de ghicit din ritual, raportul de dimineață), curățenia săptămânii pregătită și gata de confirmat, iar la ziua 7 finalul de probă anunțat cinstit, cu dată și anulare ușoară. Tăcerea după refuz ține încrederea.

**Îl face să renunțe (lipsuri dovedite în cod):**
1. **Ziua liniștită = tăcere totală.** Ambele notificări zilnice sunt condiționate de poze făcute azi sau în anii trecuți; restanța de hotărât nu produce niciun semn, deși e chiar motivul declarat al aplicației („uitarea e problema", antetul `DailyDigestReceiver.kt`).
2. **Nicio linie de revenire pe Azi în aplicația vie.** Modulul `returnVisit.ts` („de la ultima vizită: N poze noi de hotărât") e construit și testat, dar e folosit doar de vechiul `src/ui/HomeDashboard.tsx`, care nu mai e randat — intrarea vie e `LuminApp` (`main.tsx:113`). În ziua 2, omul care deschide aplicația fără poze noi azi vede un erou gol.
3. **Minutul se ascunde exact când e treabă nouă**, iar pentru o galerie mare proaspăt importată textul lui promite „galeria rămâne la zi (mai sunt {left})" cu `left` = toate restanțele vechi (`minuteBatch.ts:16` întoarce `old.length`) — la 4.000+ de restanțe, promisiunea e vizibil falsă la 10 pe zi.
4. **Ziua 7 nu există ca moment.** Nicio sinteză a primei săptămâni, proba invizibilă la mijlocul ei, Pilotul fără nicio urmă pe Azi pentru utilizatorul gratuit.

---

## RECOMANDĂRI (maxim 8, ordonate după impact: rămânere, apoi plată)

### [C1 · P1] Linia de revenire, adusă în aplicația vie
- **Dovada:** `state/returnVisit.ts` calculează exact rândul potrivit („ai N poze aduse și nehotărâte" / „ți-au rămas N de hotărât" / „N poze noi în galerie"), cu prag anti-sesiune de 30 min — dar singurul consumator e `src/ui/HomeDashboard.tsx:115,174`, cod nerandat; `TodayScreen.tsx` nu-l importă.
- **Propunerea:** același rând, o singură linie cu butonul ei, sub erou pe Azi, când există un prompt. Zero logică nouă; modulul e testat (`returnVisit.test.ts`).
- **Efort:** mic (un consumator nou + cheile există deja: `returnVisit.*` în ambele dicționare).

### [C2 · P1] Ziua liniștită să nu mai fie tăcere totală
- **Dovada:** `DailyDigestReceiver.kt:42` — sub 3 poze azi, notificarea nu pleacă; varianta „copia" (`setAssistant`, `todayDigest.ts`) primește titlu gol când ziua n-are date noi, iar receptorul o tratează ca „nimic de spus". Restanța (poze vechi nehotărâte) nu intră în niciun mesaj.
- **Propunerea:** când ziua n-are poze noi dar există restanță de hotărât, mesajul copiei compus în JS să spună faptul, o dată pe zi, pe același canal și la aceeași oră: câte au rămas de hotărât și că atingerea le deschide. Fără vinovăție, fără serie artificială — e aceeași notificare, cu a doua ei formă de conținut, pe date care există deja (`dailyAssistantCounts`).
- **Efort:** mediu (compoziția JS + o ramură în receptor; nicio permisiune nouă, niciun canal nou).

### [C3 · P1] O sinteză a primei săptămâni, pe Azi, o singură dată
- **Dovada:** nu există nicio suprafață săptămânală pe Azi; datele există separat — curățenia săptămânii (`weeklyReport.ts`), deciziile și spațiul eliberat (jurnal/contorul de spațiu), progresul Pilotului (`premium.month.learning` e deja compus ca text, dar doar pentru cardul Pro).
- **Propunerea:** la prima deschidere după 7 zile de la primul import, un card o singură dată pe Azi: poze hotărâte, spațiu eliberat, ce a pregătit curățenia săptămânii (cu drum spre ea), progresul Pilotului. Toate cifre reale, din sursele existente; după închidere nu revine.
- **Efort:** mediu (compunerea din surse existente + o cheie de „văzut").

### [C4 · P1] Minutul să nu dispară când ziua are treabă nouă + promisiunea lui să fie adevărată
- **Dovada:** condiția de ascundere `TodayScreen.tsx:426`; `left` = toate restanțele (`minuteBatch.ts:16`), iar textul `lx.minute.sub` spune „galeria rămâne la zi (mai sunt {left})".
- **Propunerea:** (a) când ziua are poze în așteptare, minutul apare după pasul zilei, nu dispare; (b) textul spune numărul fără promisiunea de ritm — de forma „{count} poze vechi, nehotărâte încă (mai sunt {left} în total)" — sau, la restanțe mari, fără numărul total. Doar text și condiție de randare.
- **Efort:** mic.

### [C5 · P2] Pilotul vizibil pe Azi: progresul și propunerile, în mini-cardul AI existent
- **Dovada:** progresul umbrei e doar în `AiPage` (`ShadowMode.tsx:130-134`); mini-cardul AI de pe Azi (`TodayScreen.tsx`, secțiunea Galerie) arată scorul de gust sau „antrenează-mă", niciodată progresul Pilotului; propunerile de verificat ale umbrei așteaptă tot în pagina AI, fără niciun semn pe Azi.
- **Propunerea:** când există propuneri neverificate, mini-cardul arată numărul („Pilotul are N propuneri de verificat"); altfel, rândul de progres (ziua X din 14, N din 50 de decizii la categoria cea mai avansată) — aceleași date pe care `ShadowMode` le calculează deja. Pagina AI rămâne locul de lucru; Azi doar arată că există.
- **Efort:** mic–mediu (datele există; e o ramură de afișare în card).

### [C6 · P2] Proba vizibilă și la mijlocul ei, nu doar la margine
- **Dovada:** `TrialEndCard` apare abia la ≤2 zile rămase (`TodayScreen.tsx:897`); memento-ul sună o singură dată, la ziua 6. Între ziua 3 și 5, un abonat în probă nu vede nicăieri în aplicație câte zile mai are.
- **Propunerea:** cardul „Pro luna asta" (deja pe Azi pentru abonați) să includă, cât e proba activă, rândul cu zilele rămase și data primei plăți — același text datat care există (`trialEndSub`). Nicio notificare nouă, nicio presiune; doar vizibilitate continuă în locul deja existent.
- **Efort:** mic.

### [C7 · P2] Curățenia săptămânii să fie dusă la om, nu așteptată în fila Curățenie
- **Dovada:** cardul trăiește doar în `CleanScreen.tsx:134-135`; pe Azi nu există niciun drum spre el în ziua în care săptămâna se umple. Pentru utilizatorul din ziua 7 care nu deschide fila Curățenie, munca Pilotului din toată săptămâna rămâne nevăzută.
- **Propunerea:** când raportul săptămânal are ≥3 poze și săptămâna nu e făcută, o linie pe Azi (în stilul raportului de dimineață, o dată pe săptămână) cu numărul și spațiul, care deschide fila Curățenie direct la card (`revealCleanReport` există deja pentru asta).
- **Efort:** mic.

### [C8 · P3] „Săptămâna ta" scoasă din Studio la final de săptămână
- **Dovada:** colajul săptămânal (`Recaps.tsx`) e accesibil doar din Studio → Creații (`Studio.tsx:293`); în ziua 7, omul nu-l întâlnește nicăieri pe drumul lui.
- **Propunerea:** duminica (sau la sinteza C3), colajul săptămânii e una dintre cărțile sintezei — același component, fără copie nouă. Dacă C3 se face, C8 intră în el fără efort separat.
- **Efort:** mic (sau zero, în interiorul C3).

---

## Ce am verificat și e în regulă (nu se recomandă nimic)

- Tăcerea după refuzul ofertei: implementată complet și citită la fiecare revendicare (`paywallSilencedUntil`, `claimPaywall`) — ziua 2 nu re-agasează.
- Memento-ul de final de probă: programat corect, cu dată, anulat la anularea probei, reprogramat la fiecare pornire (Android pierde alarme la repornire).
- Registrul comun ofertă/recenzie (48 h între cereri mari) — ziua 2 nu poate primi două cereri mari odată.
- Seria ritualului e iertătoare prin construcție (o zi sărită nu o rupe) și apare pe Azi doar de la 2 zile în sus — recompensă, nu presiune.
- Notificările zilnice au fiecare condiție de conținut real (≥3 poze azi; amintire doar cu poză din anii trecuți) — niciuna nu e „revino în aplicație" generic. Problema nu e zgomotul, e tăcerea din zilele fără conținut nou (C2).
- „Revin mâine" nu mai revine azi (excluderea e în `minuteBatch.ts:13`, din valul 17) și amânatele nu blochează lotul.

---

# PARTEA D — Pregătirea pentru Play (V4)

# Valul 18, Partea D — Lista de verificare pentru lansarea pe Play

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod verificat: `origin/claude/redesign-c` la `1e5febc5` (conținutul de aplicație: `7acf5de4`)
**Zero modificări în repo.** Stări per punct: **GATA** (cu dovada) / **LIPSEȘTE** (cu locul exact) / **PARTEA LUI ALIN ÎN CONSOLĂ** (cu pasul exact). Întâi ce blochează lansarea, apoi restul, pe cele patru secțiuni ale cerinței.

Sursele verificării: `docs/PLAY_STORE_LISTING_CHERRYPIC.md` (declarată în repo „sursa unică" pentru fișă și declarații), `store/incarcare/` + `store/screenshots-pro/`, `scripts/store-promo.py` și `scripts/store-screenshots.py` (generatorii capturilor și ai graficii), `android/app/src/main/AndroidManifest.xml`, codul de billing, `public/privacy-policy.html` (și copia ei live, citită azi), planul de capturi și lista afirmațiilor interzise din valul 12, `docs/PLAY_STORE_CHECKLIST.md`, `docs/GATA_DE_VANZARE.md`.

---

## CE BLOCHEAZĂ LANSAREA (în ordinea urgenței)

### B1 · PARTEA LUI ALIN ÎN CONSOLĂ — Testarea închisă 12 testeri × 14 zile nu e pornită
E poarta cu cel mai lung timp de așteptare și blochează accesul la producție pentru conturile personale noi: minimum 12 testeri înscriși continuu 14 zile pe pista închisă. Cerința e documentată în repo (`docs/PLAY_STORE_CHECKLIST.md`, nota corectată din secțiunea 9), dar din repo nu se poate vedea nicio dovadă că ar fi pornită — lista de testeri nu stă în repo, prin natura ei. **Pasul exact:** Play Console → Testare → Testare închisă → creează o pistă, înscrie ≥12 testeri (adresele lor de Gmail), publică o versiune pe pistă și lasă cele 14 zile să curgă. Fiecare zi de întârziere aici mută lansarea cu o zi, indiferent de restul.

### B2 · PARTEA LUI ALIN ÎN CONSOLĂ — Profilul de plăți, înaintea produselor
Fără profilul de plăți creat și verificat, abonamentele nu se pot activa, iar aplicația primește prețuri goale de la Play (documentat în aceeași notă din `docs/PLAY_STORE_CHECKLIST.md`). **Pasul exact:** Play Console → Configurare → Profil de plăți → creare + verificare identitate/bancă, ÎNAINTE de a crea produsele de la B3.

### B3 · PARTEA LUI ALIN ÎN CONSOLĂ — Produsele: de verificat/creat exact trei, al patrulea rămâne inactiv pe veci
Partea de cod e **GATA** (vezi §3 mai jos: ID-urile sunt exacte și nemodificate). În consolă, lista exactă de verificat:
1. Abonamentul `lumin_premium_monthly` — plan de bază ACTIV, 12,99 RON, **fără** probă gratuită.
2. Abonamentul `lumin_premium_yearly` — plan de bază ACTIV, 69,99 RON, cu ofertă de **probă gratuită 7 zile** pentru utilizatori noi.
3. Produsul unic (NU abonament) `cherrypic_pro_forever` — ACTIV, 149,99 RON (Play Console → Produse în aplicație).
4. Abonamentul greșit ocupat `cherrypic_pro_lifetime` — rămâne **INACTIV pentru totdeauna**; nu i se creează plan de bază, nu se activează.
5. Prețurile în celelalte monede, după tabelul din `docs/PLAY_STORE_LISTING_CHERRYPIC.md` (secțiunea „Prețuri și produse"): lunar 3,99 € / 3,99 USD; anual 24,99 € / 24,99 USD; pe viață 49,99 € / 49,99 USD.
6. Testeri cu licență adăugați (Play Console → Configurare → Testare cu licență), pentru testul de plată de la B6.

### B4 · LIPSEȘTE — Videourile pentru cele două declarații nu sunt pregătite
Două declarații din Play Console cer câte un video scurt, iar în repo există doar cerința notată, niciun script și niciun material pregătit:
- **Declarația de permisiuni foto/video** (pentru `READ_MEDIA_IMAGES` / `READ_MEDIA_VIDEO`): ce trebuie arătat e notat într-un rând în `docs/PLAY_STORE_LISTING_CHERRYPIC.md:190` (importul, ritualul de sortare, ștergerea în coș) — atât. Niciun script de filmare, niciun video în repo.
- **Declarația de serviciu în prim-plan** (tip `dataSync`, `BackgroundAnalysisService`): cerința e notată în tabelul de permisiuni, `docs/PLAY_STORE_LISTING_CHERRYPIC.md:159` (video scurt cu notificarea de progres în timpul citirii) — la fel, nepregătită ca material.
Filmarea e partea lui Alin (telefonul lui, aplicația instalată), dar azi ar porni de la zero: fără listă de cadre. Recomandarea: scriptul de cadre se poate scrie din cele două rânduri de mai sus într-o singură tură scurtă, înainte de filmare.

### B5 · LIPSEȘTE — Capturile sunt pe designul vechi, iar planul valului 12 nu e produs; titlul capturii 8 contrazice formularea aprobată
Setul există și e complet ca număr și format (vezi §1), dar:
- Setul `store/screenshots-pro/` e pe designul de dinainte de „Album de familie" — o spune chiar dosarul de încărcare: capturile „se regenerează pe designul nou înainte de versiunea care îl publică" (`store/incarcare/CITESTE.md:7`), iar grafica prezentată „va fi înlocuită de varianta nouă pe negru, odată cu capturile pe designul «Album de familie»" (`store/incarcare/CITESTE.md:6`). Publicarea cu designul nou cere deci o sesiune nouă de capturi; publicarea ÎNAINTE de designul nou poate folosi setul existent (e designul live 3.6.4). Depinde de verdictul lui Alin pe design — dar trebuie decis, nu presupus.
- Planul de 8 capturi din valul 12 (altă ordine și alte titluri: prima captură = Curățenia cu cifra calculată de aplicație pe galerie, titluri numărate sub 30 de caractere) **nu a fost produs**: setul existent urmează ordinea mai veche din documentul de fișă („Doar pozele bune rămân", „Din 4 la fel, păstrez cea mai bună", …).
- Titlul capturii 8 din setul produs e **„100% pe telefonul tău" / „100% on your phone"** (`scripts/store-promo.py:140` și `:152`). Planul valului 12 a înlocuit deliberat această formulare cu „Totul rămâne pe telefon" / „It all stays on your phone", pentru că „100%" absolut se apropie de afirmația interzisă nr. 5 („100% offline / funcționează fără internet" — falsă: motoarele se descarcă, harta încarcă plăci online, ML Kit trimite diagnostice). Dacă setul existent se publică, titlul 8 se schimbă întâi.

### B6 · PARTEA LUI ALIN ÎN CONSOLĂ — Testul de plată pe pista internă, cu build semnat
Procedura e pregătită ca pași în repo (`docs/PLAY_STORE_CHECKLIST.md`, secțiunea 9, punctele 4–7): build semnat cu cheia de release urcat pe pista internă (Play Billing nu răspunde unui APK de depanare instalat manual), cont de test ca tester cu licență, apoi secvența cumpărare → repornire (abonamentul persistă) → restaurare pe instalare curată → anulare din Play (aplicația revine singură la gratuit). Nimic din asta nu s-a putut dovedi din repo — e execuție de consolă + telefon. Workflow-ul de build semnat există: `.github/workflows/release-android.yml`; cele 4 secrete de semnare sunt partea lui Alin (același checklist, secțiunea 3).

### B7 · LIPSEȘTE (ca disciplină de documente) — Un document vechi contrazice sursa unică la Data safety și la modelul Pro
`docs/PLAY_STORE_CHECKLIST.md` e depășit în două locuri care ating direct consola:
- Secțiunea 6 spune la Data Safety „**Colectare date: NU** colectezi/transmiti date către servere" — contrazis de răspunsurile corecte și verificate din sursa unică (harta trimite IP + zona privită; ML Kit trimite diagnostice și identificatori — vezi §2). Dacă formularul se completează din checklist, fișa iese **subdeclarată**, exact eroarea corectată în valul 1.
- Secțiunea 9 descrie un model Pro mort (plafon de 150 de poze scoase/lună, o singură persoană înrolată gratuit, predare Lightroom) care nu mai e modelul din cod (plafonul e dezactivat; Pro = „Decid tot", curățenie nelimitată, fără semnătură, album PDF; Pilotul gratuit).
Documentul de fișă se declară singur „sursa unică" și are dreptate; riscul e ca la completarea formularelor să se deschidă checklistul, nu fișa. De folosit DOAR `docs/PLAY_STORE_LISTING_CHERRYPIC.md` pentru consolă.

---

## 1. FIȘA MAGAZINULUI

- **GATA — Textele RO/EN există și sunt actuale cu funcțiile reale.** `docs/PLAY_STORE_LISTING_CHERRYPIC.md`: nume RO „Cherrypic: Curățare galerie AI" (30 de caractere, la limită) și EN „Cherrypic: AI Photo Cleaner"; descrieri scurte sub 80 de caractere; descrieri complete verificate rând cu rând contra listei de afirmații interzise din valul 12: fără editor/îmbunătățire (editorul anulat nu apare nicăieri), fără „100% offline", fără compresie, fără „recuperare oricând" (coșul e „restaurabil 30 de zile"), afirmația despre oameni e forma calificată („oamenii tăi **numiți** și favoritele"), fără cifre de spațiu promise în text. Secțiunea Pro descrie exact ce e poartă Pro azi („Decid tot" pe toată galeria, curățenie nelimitată cu confirmare, creații fără semnătură, albumul de familie în PDF — `src/lumin/pdf.ts` există) și spune explicit că Pilotul rămâne gratuit, conform deciziei din valul 15. Proba de 7 zile e scrisă doar la anual, fără plan săptămânal.
- **GATA — Dosarul unic de încărcare e complet și curat.** `store/incarcare/`: `icon-512.png` (512×512, verificat), `feature-graphic-ro.png` / `feature-graphic-en.png` (1024×500, verificate), `CITESTE.md` cu regula „tot ce se urcă vine de aici"; marca veche e arhivată separat, în `store/arhiva/marca-veche/`. Capturile stau în `store/screenshots-pro/ro/` și `en/`, câte 8, 1080×1920 (verificat), cu poze generate, fără fețe reale.
- **GATA (ca nume și text) — Grafica de prezentare spune numele nou.** Generatorul ei desenează „Cherrypic" și promisiunea fără cuvinte de clasament (`scripts/store-screenshots.py`, funcția `grafica()`: „Fără «cele mai bune» / «best»: Play nu promovează fișele cu cuvinte de clasament"). Rămâne pe tema vizuală veche (black rose) până la sesiunea de capturi pe designul nou — vezi B5.
- **LIPSEȘTE — Planul de capturi al valului 12, ca atare** (vezi B5): neprodus; setul existent e planul mai vechi.
- **PARTEA LUI ALIN ÎN CONSOLĂ — Textele „Ce este nou".** Există două variante (RO/EN) în documentul de fișă, dar primul rând („Aspect nou, mai simplu…") e condiționat chiar în document: se folosește doar dacă versiunea iese cu designul „Album de familie"; altfel se scoate rândul. De bifat la lipirea în consolă.

## 2. DECLARAȚIILE DE CONFIDENȚIALITATE

- **GATA — Ce poate contrazice „totul pe telefon" e găsit, numit și declarat în pregătire.** Verificat în codul curent:
  - Plăcile hărții: ecranul de hartă încarcă stilul de la OpenFreeMap — `src/lumin/PhotoMap.tsx:22` (`https://tiles.openfreemap.org/styles/liberty`); serverul lor primește IP-ul și zona privită.
  - Diagnosticul ML Kit: patru biblioteci `com.google.mlkit` în `android/app/build.gradle:186-198` (etichete, obiecte, text, descriere de imagine) — conform documentației Google, trimit diagnostice și identificatori de dispozitiv.
  - Descărcările de motoare: de la Hugging Face — `src/lumin/engines.ts:14`; doar fișiere, fără date despre om, dar serverul vede IP-ul și fișierul cerut.
  - Nimic altceva: niciun SDK de analytics, reclame sau raportare de erori în `package.json` sau în fișierele Gradle (căutare explicită: firebase, sentry, amplitude, mixpanel, crashlytics — zero rezultate).
  - Permisiunile din manifest sunt 11 + BILLING, exact cele din tabelul documentului de fișă: `android/app/src/main/AndroidManifest.xml:137-177` (media imagini/video, acces parțial Android 14+, locația din poze, notificări, serviciu în prim-plan + dataSync, wake lock, cameră, internet). Fără permisiune de microfon — consecvent cu ce declară politica (căutarea vocală folosește dictarea sistemului).
- **GATA — Răspunsurile Data safety, punct cu punct pe formular, ies din codul real și sunt scrise** în secțiunea „Data safety" a documentului de fișă:
  - „Collect or share?" → **Yes**, doar pentru cele două excepții de mai jos; pozele și rezultatele analizei: **nu se colectează, nu se partajează**.
  - **Location → Approximate location: Collected** (nu Shared), procesat efemer, opțional (doar la deschiderea hărții), scop **App functionality**. Coordonatele exacte ale pozelor nu pleacă.
  - **App info and performance → Diagnostics: Collected** (nu Shared), scop **Analytics**, obligatoriu (ML Kit).
  - **Device or other IDs: Collected** (nu Shared), scop **Analytics** (ML Kit).
  - Criptare în tranzit: nu se aplică (nu colectăm noi); cerere de ștergere a datelor: da — datele sunt doar pe telefon (dezinstalare sau ștergerea datelor din aplicație).
  Completarea efectivă în formular e partea lui Alin în consolă — și trebuie făcută din acest document, nu din checklist (vezi B7).
- **GATA — Politica de confidențialitate e actualizată și live.** `public/privacy-policy.html` conține paragrafele OpenFreeMap, Hugging Face și „Google ML Kit", iar adresa ei publică răspunde și conține aceleași secțiuni (verificat prin citire azi). **Detaliu de verificat:** pagina live arată „Ultima actualizare: 4 noiembrie 2026", deși documentul de fișă spune că politica a fost actualizată pe 16 decembrie 2026 — de confirmat că copia publicată e identică cu fișierul din repo după următoarea publicare de pe `main`.
- **LIPSEȘTE — Videourile declarațiilor** (vezi B4).
- **PARTEA LUI ALIN ÎN CONSOLĂ — Restul secțiunii „Conținutul aplicației", fără răspunsuri pregătite în repo:** chestionarul de evaluare a conținutului (în checklist e doar o frază generică, secțiunea 7), publicul țintă, declarația de reclame (răspunsul iese din cod: **fără reclame** — niciun SDK de publicitate), declarația de permisiuni foto/video și cea de serviciu în prim-plan (cu videourile de la B4). Niciunul nu are text pregătit punct cu punct, cum au Data safety și fișa.

## 3. ABONAMENTELE

- **GATA — ID-urile din cod sunt cele corecte și nemodificate:**
  - `android/app/src/main/java/com/luminculler/app/plugins/BillingPlugin.kt:73` — `monthlyId = "lumin_premium_monthly"`; `:74` — `yearlyId = "lumin_premium_yearly"`.
  - `android/app/src/main/java/com/luminculler/app/plugins/Entitlement.kt:12` — `LIFETIME_ID = "cherrypic_pro_forever"`; `:13` — `LEGACY_LIFETIME_ID = "lumin_premium_lifetime"` (vechiul produs unic rămâne onorat pentru cine l-a cumpărat).
  - `src/core/premiumPlans.ts:27-28` — aceleași două ID-uri de abonament în stratul de interfață.
  - `cherrypic_pro_lifetime` (ID-ul greșit ocupat de un abonament) **nu apare nicăieri în cod** — apare doar ca avertisment în documentul de fișă. Corect: nu trebuie folosit niciodată.
- **GATA — Prețurile și proba vin din consolă, nu din cod, prin construcție:** aplicația citește prețurile reale de la Play și scrie singură pe buton data primei plăți și faza gratuită când oferta există (verificat în valurile anterioare; procedura de test e la B6).
- **PARTEA LUI ALIN ÎN CONSOLĂ** — lista exactă e la B2 + B3 (profilul de plăți întâi; cele trei produse active cu prețurile din documentul de fișă; proba de 7 zile doar pe anual; `cherrypic_pro_lifetime` inactiv pe veci; testerii cu licență).

## 4. TESTAREA ÎNCHISĂ ȘI PORȚILE DE LANSARE

- **PARTEA LUI ALIN ÎN CONSOLĂ — Testarea închisă 12×14** (vezi B1): cerința e documentată, execuția nu se vede din repo și e pe drumul critic.
- **GATA (ca procedură) — Testul de plată pe pista internă:** pașii sunt scriși în `docs/PLAY_STORE_CHECKLIST.md` secțiunea 9 (build semnat → tester cu licență → cumpărare → repornire → restaurare → anulare). Execuția: B6.
- **GATA — Infrastructura de build semnat:** `.github/workflows/release-android.yml` există; cheia de semnare și cele 4 secrete din GitHub sunt partea lui Alin (checklist, secțiunea 3) — cu avertismentul din același loc: cheia se generează și se păstrează la el, cu copie de siguranță; Play App Signing se acceptă la prima încărcare.
- **PARTEA LUI ALIN ÎN CONSOLĂ — Porțile administrative:** contul Play Console (taxa unică 25 USD) și verificarea identității, care poate dura zile (checklist, secțiunea 1) — de pornit primele, în paralel cu testarea închisă.
- **GATA — Verificările de dinainte de lansare pe telefon** sunt listate în `docs/GATA_DE_VANZARE.md` (secțiunea „Se verifică pe telefon") — execuția e a lui Alin, pe APK-ul curent.
- **Notă:** `docs/LANSARE_PRIMII_100.md` (texte de promovare, calendar) e pregătire de marketing de după lansare, nu o poartă — nu blochează nimic.

---

## REZUMATUL PENTRU DECIZIE

Din repo, aproape totul e pregătit: textele fișei (RO/EN, curate de afirmațiile interzise), dosarul unic de încărcare, politica de confidențialitate live, răspunsurile Data safety punct cu punct, ID-urile de produse exacte în cod, procedurile de test scrise. Ce lipsește concret e, în ordine: **(1)** pornirea testării închise 12×14 și a profilului de plăți (consolă, timpul lor de așteptare conduce lansarea); **(2)** produsele create/activate în consolă, cu `cherrypic_pro_lifetime` lăsat inactiv; **(3)** cele două videouri de declarație, azi fără măcar un script de cadre; **(4)** decizia pe capturi — setul vechi acum (cu titlul 8 corectat) sau sesiunea nouă pe designul „Album de familie" după verdict; **(5)** testul de plată pe pista internă; **(6)** disciplina de a completa formularele doar din `docs/PLAY_STORE_LISTING_CHERRYPIC.md`, nu din checklistul depășit.
