# CERINȚĂ PENTRU MUSE: programul „Venituri din abonamente”, CERCETARE ȘI RAPOARTE (Claude implementează), 16 decembrie 2026

Scrisă de Claude la cererea lui Alin.

## ÎMPĂRȚIREA MUNCII (citește întâi)
- **Muse și agenții lui DOAR CERCETEAZĂ ȘI RAPORTEAZĂ.** Nu schimbă codul, nu fac commit, nu fac push, nu ating ramurile. Citesc codul (`origin/claude/fix-serii`, plus `origin/claude/redesign-c` pentru design), rulează aplicația web și testele local ca să verifice ipotezele, studiază piața, și scriu rapoarte.
- **Claude implementează** din rapoarte: cod, teste, APK. Apoi verifică pe aplicația reală.
- **De ce:** de patru ori integrarea paralelă a suprascris reparații din copii vechi. Un singur implementator elimină problema.

## SCOPUL UNIC
Cât mai mulți oameni care instalează Cherrypic din Play să ajungă să plătească Pro și să rămână abonați. Un constat care nu mișcă una dintre cifrele de mai jos nu intră în raport.

## CIFRELE (pâlnia)
1. instalare → primul import (`first_import`);
2. primul import → prima sortare (`first_sort`) → prima curățenie (`first_cleanup`);
3. a văzut oferta Pro (`paywall_shown`) → a pornit proba (`trial_started`) → a plătit;
4. abonatul rămâne după luna 1 și după luna 3;
5. nota din Play ≥ 4,5, zero erori care opresc aplicația.

Contorul local există: `src/lumin/paywallMoment.ts`, cheia `cp.funnel.v1`.

## CUM SE ORGANIZEAZĂ
- Până la 1000 de sarcini de cercetare, în valuri de cel mult 25 de agenți. Fiecare agent are o întrebare precisă, din direcțiile de mai jos.
- **Fiecare val se încheie cu UN raport integrat** (`docs/rapoarte/val-NN.md`), pe care Alin mi-l dă mie. Fără dubluri între agenți: integratorul unește constatările identice.
- **Valul următor** pornește după ce Claude confirmă că a implementat (sau a respins, cu motiv) valul anterior. Așa, cercetarea nouă pornește de la aplicația schimbată.

## FORMATUL OBLIGATORIU AL FIECĂRUI CONSTAT
```
### [ID] Titlu scurt
- Cifra mișcată: (1–5 de mai sus)
- Dovada: ce ai văzut, unde (fișier:linie, ecran, pași de reproducere, captură); pentru piață, sursa
- Propunerea: ce trebuie schimbat, concret (ce text, ce regulă, ce ecran), cu fișierele implicate
- Efortul estimat: mic / mediu / mare
- Riscul: ce se poate strica, ce reguli ar putea încălca
- Testul de acceptare: cum verific că e gata (ce trebuie să se vadă sau ce test trebuie să treacă)
- Prioritatea: P0 (blochează vânzarea) / P1 (mișcă mult cifra) / P2 (rafinare)
```
- **Fără constatări vagi** de tipul „UX-ul ar putea fi mai bun”. Fiecare constat e o schimbare pe care o pot face.
- **Bug-urile** au pașii de reproducere și fișierul. Ce nu s-a putut reproduce se marchează „ipoteză”.
- **Raportul începe cu primele 10 constatări P0/P1**, în ordinea impactului asupra banilor.

## CE NU SE PROPUNE NICIODATĂ (propunerile care le încalcă sunt respinse)
- ID-urile de produs nu se redenumesc (`lumin_premium_monthly`, `lumin_premium_yearly`, `cherrypic_pro_forever`).
- Prețurile rămân cele din Play. Fără plan săptămânal.
- Fără reclame, fără SDK de analytics, fără chei sau servicii noi cu cost.
- Cloud-ul rămâne oprit. Fără faceres.
- Ce e gratuit azi rămâne gratuit.
- Fără trucuri în ofertă: cronometre false, „ultima șansă”, plan scump bifat pe ascuns, anulare ascunsă.
- Doar română și engleză. Nicio poză nu pleacă de pe telefon.
- Designul: direcția „Album de familie” e în testul lui Alin. Propunerile vizuale se fac în limbajul ei, nu redesign-uri noi.

## CELE 10 DIRECȚII DE CERCETARE

### V1. Primele 5 minute (activare)
- Parcurge FirstRun → permisiune → import → primul ecran Azi, ca utilizator nou.
- Unde se pierde omul? Cât durează până vede prima valoare?
- Ce ecran e gol sau confuz?
- Ce „moment wow” lipsește (de ex. „am găsit 2 GB de dubluri” în primul minut)?

### V2. Oferta Pro (conversie)
- Când apare oferta (toate punctele din cod: `gatePremium`, `paywallMoment`)?
- E momentul potrivit sau prea devreme?
- Ce spune oferta și ce ar trebui să spună cu cifrele omului?
- Cum arată paywall-urile aplicațiilor de top din categorie: Gallery Cleaner, Slidebox, Cleanup, Remini? Ce fac bine și ce e truc de evitat?

### V3. Valoarea Pro
- Fiecare beneficiu Pro (pilotul automat, curățenia nelimitată, curățenia săptămânii, albumul PDF, filmele fără semnătură): funcționează bine, e rapid, se înțelege?
- Ce beneficiu ar merita adăugat ca să justifice abonamentul?
- Ce lipsește ca previzualizare gratuită?

### V4. Retenție
- De ce ar reveni omul a doua zi, a 7-a zi, a 30-a zi?
- Ce ritualuri există (Azi, curățenia săptămânii, amintiri, notificări) și ce le lipsește?
- Cum vede abonatul ce primește?

### V5. Fiabilitate (prioritar)
- Erorile și blocajele: catch-uri goale, drumuri de eroare netestate, operații lente (`jankLog`), memoria pe telefoane slabe, galerii de 20.000+ poze.
- Bug-urile cu pași de reproducere și fișier.

### V6. Încredere
- Poate AI-ul să șteargă sau să ascundă ceva ce omul ar regreta?
- Unde lipsește „de ce” sau „anulează”?
- Sunt atinse vreodată automat pozele cu oameni dragi, favoritele sau albumele?

### V7. Magazinul Play (ASO)
- Ce cuvinte caută oamenii (RO+EN)? Cum arată fișele concurenților?
- Ce lipsește din fișa noastră (`docs/PLAY_STORE_LISTING_CHERRYPIC.md`)?
- Ce capturi și ce video ar vinde?
- Când să cerem recenzia in-app?

### V8. Performanța percepută
- Pornirea la rece, derularea Galeriei, miniaturile, analiza: unde așteaptă omul și cât?

### V9. Calitatea AI-ului
- Unde greșește AI-ul: fețe confundate, cadrul greșit din serie, poze bune marcate neclare?
- Pe ce date se poate măsura (`faceEval.ts`, setul de evaluare)?
- Ce prag sau regulă propui, cu dovada?

### V10. Pregătirea lansării
- Lista Play Console pas cu pas pentru Alin: produse, prețuri, proba de 7 zile, Data safety, clasificarea conținutului, testarea închisă cu 12+ testeri câte 14 zile.
- Ce lipsește din AAB-ul de release?
- Ce ar putea respinge Google la revizuire?

## ORDINEA VALURILOR
1. V5 + V10;
2. V1;
3. V2;
4. V3;
5. V7;
6. V4;
7. V9;
8. V6 + V8.

Apoi ciclul se reia pe aplicația schimbată.

## CE FACE CLAUDE CU FIECARE RAPORT
1. Implementează constatările P0 și P1 care respectă regulile, cu teste. Verifică pe aplicația reală (capturi) și dă APK-ul.
2. Răspunde în `docs/RASPUNS_CATRE_MUSE_val-NN.md`: ce a implementat (commit), ce a respins și de ce, ce a amânat.

## CE FACE ALIN
- Dă raportul lui Claude și răspunsul lui Muse.
- Testează APK-urile.
- Face pașii din Play Console.
