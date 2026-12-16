# CERINȚĂ PENTRU MUSE: programul „Venituri din abonamente” (până la 1000 de sarcini de agent), 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Claude verifică fiecare val, ca la predările 1–14.

**SCOPUL UNIC:** cât mai mulți oameni care instalează Cherrypic din Play să ajungă să plătească Pro, și să rămână abonați. Orice sarcină care nu mișcă una dintre cifrele de mai jos nu intră în program.

## CIFRELE PE CARE LE MIȘCĂM (pâlnia)
1. instalare → primul import (`first_import`);
2. primul import → prima sortare (`first_sort`) → prima curățenie (`first_cleanup`);
3. a văzut oferta Pro (`paywall_shown`) → a pornit proba (`trial_started`) → a plătit;
4. abonatul rămâne după luna 1 și după luna 3;
5. nota din Play ≥ 4,5 și zero erori care opresc aplicația (ANR/crash).

Pâlnia se numără deja local (`paywallMoment.ts`, cheia `cp.funnel.v1`); cumpărările se citesc din Play Console (`docs/MASURARE_ABONAMENTE.md`). Nu adăugăm SDK de analytics.

## CUM RULEAZĂ 1000 DE SARCINI FĂRĂ HAOS
- **Valuri de cel mult 25 de agenți în paralel.** Un val = un integrator (Ziggy) + o predare către Claude. Valul următor pornește doar după „OK” de la Claude și CI verde. 40 de valuri × 25 = 1000 de sarcini.
- **Teritorii pe fișiere:** în același val, doi agenți nu ating același fișier. Fișierele mari comune (`store.ts`, `ro.ts`, `en.ts`, `lumin.css`, `redesign-c.css`) le atinge DOAR integratorul, din cererile agenților.
- **Baza:** `git fetch origin`; fiecare agent pornește de la `origin/claude/fix-serii`. La integrare: `git checkout origin/claude/fix-serii -- <fișier>`, apoi diff-ul agentului. Diff-ul final conține doar rândurile valului.
- **Înainte de fiecare push:**
  - `npx tsc --noEmit`;
  - eslint pe fișierele atinse;
  - `npx vitest run src/regressionGuards.test.ts` (dacă pică: ai pornit de la o copie veche; NU o ștergi);
  - suita completă `npx vitest run --dir src`;
  - cheile RO+EN în același commit;
  - push rar: un val = un commit sau câteva mari.
- **Fiecare sarcină are o cifră-țintă** din lista de mai sus și un test care pică fără schimbarea ei.
- **Orice schimbare vizibilă** (ecran, text, ofertă) se predă cu capturi din APK, nu din browser.
- **Designul:** direcția „Album de familie” (`claude/redesign-c`) e în testul lui Alin. Până la „da”-ul lui, niciun agent nu schimbă aspectul. După „da”, Claude o aduce pe `fix-serii` și toate valurile pornesc de acolo.

## CE NU SE FACE NICIODATĂ
- ID-urile de produs nu se redenumesc (`lumin_premium_monthly`, `lumin_premium_yearly`, `cherrypic_pro_forever`).
- Prețurile rămân cele din Play. Fără plan săptămânal.
- Fără reclame, fără SDK de analytics, fără chei sau servicii noi cu cost.
- Cloud-ul rămâne oprit. Fără faceres.
- **Ce e gratuit azi rămâne gratuit.** Pro se vinde prin valoare în plus, nu prin funcții gratuite luate înapoi.
- Fără trucuri în ofertă: fără cronometre false, fără „ultima șansă”, fără bifă pre-pusă pe plan scump, fără anulare ascunsă. Google Play respinge asta, iar oamenii dau 1 stea.
- Doar română și engleză.
- Nicio poză nu pleacă de pe telefon.

## CELE 10 DIRECȚII (câte ~100 de sarcini fiecare, distribuite în valuri)

### V1. Primele 5 minute (activare): 120 de sarcini
**Scopul:** omul vede valoarea înainte să plece.
- FirstRun mai scurt: un ecran, apoi permisiunea, apoi prima citire. Fiecare pas măsurat cu timpul până la `first_import`.
- **„Momentul wow” în primul minut:** după primele 50 de poze, cardul „Am găsit X GB de dubluri și Y poze mișcate”, cu „Arată-mi”.
- Prima sortare ghidată, de 10 poze, cu „Te-am ghicit 8 din 10”.
- Fiecare ecran gol are o acțiune clară, nu doar text.
- **Teste:** timpul până la prima valoare; niciun ecran gol fără buton.

### V2. Oferta Pro (conversie): 120 de sarcini
**Scopul:** din cei care văd oferta, mai mulți pornesc proba.
- **Momentul ofertei:** după ce omul a văzut o valoare (o curățenie reușită, a 3-a sortare, „pilotul ar decide 400 de poze”), nu la pornire.
- **Oferta personală:** cifrele din galeria LUI („Pilotul ar decide 1.243 de poze; ai 2,1 GB de dubluri”).
- **Proba de 7 zile** spusă clar pe buton; memento cu 2 zile înainte de final (există `trialReminder`). Anularea explicată cinstit.
- **Planul anual implicit** cu economia reală; lunarul la vedere; „pe viață” ca a treia opțiune.
- **Recuperare:** cine a închis oferta o revede o singură dată, după următoarea valoare, nu la fiecare pornire.
- **Teste** pe fiecare regulă de moment; nicio ofertă mai des decât regula.

### V3. Valoarea Pro (de ce merită plătit): 120 de sarcini
- **Pilotul automat pe toată galeria:** rapid, sigur, reversibil, cu raport („Am decis 1.243 de poze: 980 păstrate, 263 la Nu păstrez”).
- **Curățenia săptămânii** ca ritual: notificare duminica, 30 de secunde, cifra eliberată.
- **Autonomia (F2.3)** pe categoriile dovedite în modul umbră, ca beneficiu Pro clar spus.
- **Albumul de familie în PDF** și **filmele fără semnătură:** calitate de top, previzualizare înainte de plată.
- **Regulă:** fiecare beneficiu Pro are o previzualizare gratuită („vezi cum ar arăta”).

### V4. Retenție (rămân abonați): 100 de sarcini
- **Ritualul zilnic** de 60 de secunde (Azi): poza zilei + 3 decizii + „Te-am ghicit”.
- **Raportul săptămânal:** „Săptămâna asta: 120 de poze, am păstrat 18, ai eliberat 640 MB”.
- **Amintiri** („Acum un an”, zile de naștere) ca motiv să revii.
- **Abonatul vede ce primește:** în Setări, „Pro ți-a decis 3.200 de poze și a eliberat 4,1 GB”.
- **Plata eșuată** (există `PaymentIssueCard`): drum clar spre Play, fără să-i blocăm pozele.

### V5. Fiabilitate (zero erori și blocaje): 120 de sarcini
- Cele mai lente 20 de operații, măsurate (`jankLog`) și reduse.
- Importul pe galerii de 20.000+ poze fără blocaj.
- Teste pe fiecare drum critic, cu căile de eroare (plata, importul, coșul, restaurarea).
- Memoria pe telefoane slabe (2–3 GB RAM): modelele se încarcă pe rând.
- Fiecare `catch` gol verificat: ori are motiv scris, ori arată eroarea omului.

### V6. Încredere (oamenii nu se tem să lase AI-ul): 80 de sarcini
- Fiecare decizie AI are „de ce” și „anulează”.
- Coșul de 30 de zile vizibil; restaurarea cu un buton.
- Pozele cu oameni dragi, favoritele și albumele nu sunt atinse niciodată automat (teste).
- „Raportul de încredere” cu cifre reale.

### V7. Magazinul Play (ASO): 80 de sarcini
- **Textul fișei** (`docs/PLAY_STORE_LISTING_CHERRYPIC.md`), RO+EN: cuvintele căutate („curățare galerie”, „poze duplicate”, „eliberează spațiu”), beneficii, nicio promisiune falsă.
- **Capturile:** setul nou din aplicația reală, cu direcția de design aprobată. Primele două capturi vând (cifra eliberată, „Te-am ghicit”).
- **Videoul promo** de 20–30 de secunde.
- **Cererea de recenzie in-app** (API-ul Play In-App Review): doar după un moment fericit (o curățenie reușită), cel mult o dată la 60 de zile.
- **Răspunsuri-șablon** la recenzii (document pentru Alin).

### V8. Performanța percepută: 60 de sarcini
- Pornire la rece sub 2 s pe un telefon mediu; Galeria derulează fluid la 10.000 de poze.
- Miniaturi instant (cache); animații doar unde ajută.

### V9. Calitatea AI-ului (motivul real de plată): 120 de sarcini
- Fețele: pragurile SFace calibrate pe corecturile reale (`faceEval.ts` există).
- Seriile: alegerea celui mai bun cadru, măsurată pe setul de evaluare.
- Neclare, ochi închiși, capturi: precizie înainte de acoperire (mai bine propune mai puțin, dar corect).
- „Te-am ghicit”: rata de acord crește în timp, arătată omului.

### V10. Pregătirea lansării: 80 de sarcini
- Lista Play Console pas cu pas pentru Alin: produse, prețuri, oferta de probă, Data safety, clasificarea conținutului, testarea închisă cu 12+ testeri câte 14 zile (cerința Google pentru conturi noi).
- AAB-ul de release: semnat, R8 verificat (`minify`), dimensiune minimă.
- Politicile Play: permisiuni justificate, abonamente cu anulare clară, fără funcții promise care nu există.

## ORDINEA VALURILOR (primele 8)
1. V5 fiabilitate + V10 pregătirea lansării (fără ele nu se poate vinde nimic).
2. V1 activare.
3. V2 oferta.
4. V3 valoarea Pro.
5. V7 magazin.
6. V4 retenție.
7. V9 AI.
8. V6 + V8.

Apoi se reia ciclul, cu ce au arătat cifrele.

## PREDAREA FIECĂRUI VAL CĂTRE CLAUDE
- lista sarcinilor (agent → fișiere → cifra-țintă → test);
- ce n-a ieșit și de ce;
- SHA-urile pe ambele ramuri; suita de teste; CI verde; linkul APK-ului;
- capturi din APK pentru tot ce se vede.

## CE FACE ALIN (nu se poate automatiza)
- În Play Console: produsele cu ID-urile de mai sus, prețurile, oferta de probă de 7 zile, testarea închisă (12 testeri, 14 zile), apoi producția.
- Testul de plată pe telefon, înainte de lansare.
- „Da” sau „nu” la design, pe APK.
