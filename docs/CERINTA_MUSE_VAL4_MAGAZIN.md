# CERINȚĂ PENTRU MUSE: valul 4, „Magazinul Play” (ASO), CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Continuă programul din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md`. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” de acolo rămân valabile întocmai. **Citește-l întâi.**

(Nu confunda cu `docs/CERINTA_MUSE_VAL4.md`, o cerință veche, din alt program.)

## Starea de la care pornești
- **Valul 3 e închis.** Răspunsul lui Claude e în `docs/RASPUNS_CATRE_MUSE_val-03.md`:
  - regula momentului R1–R7 e implementată, iar oferta apare doar după valoare, cu pauză după refuz;
  - T1-1 și T4-1 sunt respinse, cu motiv;
  - T3-1, T3-7, T6-3 sunt amânate până la verdictul pe designul nou.
- Cod: `origin/claude/fix-serii`. Design: `origin/claude/redesign-c` („Album de familie”), cel pe care Alin îl testează. **Capturile și ecranele le judeci pe `redesign-c`.**
- **Muse doar cercetează și raportează.** Fără commit, fără push, fără ramuri. Claude implementează.

## SCOPUL VALULUI 4
Mai mulți oameni care văd Cherrypic în Google Play îl instalează, iar cei care îl folosesc lasă o notă bună. Cifrele mișcate:
- instalările (cifra 1 din pâlnie, la intrare);
- nota din Play ≥ 4,5 (cifra 5).

## CE EXISTĂ AZI (citește întâi)
- **Fișa:** `docs/PLAY_STORE_LISTING_CHERRYPIC.md`, în RO și EN. Conține:
  - nume, descriere scurtă și descriere completă;
  - „Ce este nou”;
  - cuvintele-cheie de urmărit;
  - Data safety;
  - ordinea capturilor;
  - prețurile.
- **Imaginile:** `store/feature-graphic.png`, `store/icon-512.png`, capturile din `store/screenshots-pro/ro` și `/en`, `store/promo`.
- **Recenzia din aplicație:** `src/state/reviewPrompt.ts`, `src/core/inAppReview.ts`, `InAppReviewPlugin.kt`.

## ÎNTREBĂRILE
1. **Cuvintele pe care le caută oamenii (RO și EN).**
   - Ce termeni folosesc pentru ce face Cherrypic? De exemplu: „curățare galerie”, „șterge poze duplicate”, „photo cleaner”, „duplicate photo remover”, „best photo picker”.
   - Care sunt căutați și care au concurență mică?
   - Ce surse ai: sugestiile din căutarea Play, titlurile concurenților, recenziile lor, forumuri.
   - Pentru fiecare termen propus: unde intră (nume / descriere scurtă / prima frază a descrierii) și de ce.
2. **Numele și descrierea scurtă.**
   - Variante pentru numele aplicației (max. 30 de caractere) și descrierea scurtă (max. 80), RO și EN, fiecare cu motivul.
   - Numele de bază „Cherrypic” rămâne; se discută doar partea de după „:”.
3. **Descrierea completă.**
   - Ce promite fișa și aplicația nu face? (După anularea editorului: verifică fiecare rând.)
   - Ce face aplicația bine și fișa nu spune? De exemplu: totul pe telefon, fără reclame, fără plan săptămânal, prima curățenie mare gratuită, anularea simplă.
   - Propune textul complet, RO și EN, ≤ 4000 de caractere, cu primele 3 rânduri scrise pentru cine citește doar atât.
4. **Capturile (8) și imaginea principală.**
   - Ce ar trebui să arate fiecare captură, în ce ordine, cu ce titlu scurt deasupra (RO + EN)?
   - Capturile se fac pe designul „Album de familie”.
   - Ce fac capturile concurenților în primele 2 poziții, unde decide omul?
   - **Fără fețe de oameni reali.** Pozele din capturi sunt ilustrații sau imagini generate, nu persoane reale identificabile.
   - Imaginea principală (feature graphic, 1024×500): ce mesaj, ce compoziție.
5. **Recenzia din aplicație.**
   - Când cere aplicația azi recenzia (`reviewPrompt.ts`)? E momentul potrivit, adică după valoare și nu după un eșec sau după oferta Pro?
   - Ce reguli propui (moment, frecvență, ce o oprește)?
   - Fără trucuri: nu filtrăm cine poate lăsa recenzie după cât e de mulțumit.
6. **Recenziile concurenței.**
   - Din recenziile publice ale aplicațiilor din categorie (Gallery Cleaner, Slidebox, Cleanup, Remini, Google Files etc.): ce laudă oamenii și de ce se plâng?
   - Ce plângeri putem transforma în avantaj spus pe fișă? (De exemplu „abonament săptămânal ascuns” → „fără plan săptămânal, anulezi din Play”.)
7. **„Ce este nou” pentru versiunea următoare** (max. 500 de caractere, RO + EN), din valurile 1–3 și din designul nou. Fără promisiuni pentru ce nu e încă în aplicație.

## CE NU SE PROPUNE (în plus față de program)
- Fără fețe de oameni reali în orice material de magazin.
- Doar română și engleză.
- Prețurile și ID-urile de produs nu se schimbă.
- Fără cuvinte-cheie înșelătoare (nume de alte aplicații, „gratuit” fără precizare, „nelimitat” unde există limite).
- Fără reclame plătite, fără servicii cu cost.

## LIVRAREA
- Un singur raport integrat: `docs/rapoarte/val-04.md`, în formatul obligatoriu din program.
- Raportul începe cu primele 10 constatări P0/P1, în ordinea impactului asupra instalărilor și a notei.
- Textele de fișă vin gata de lipit, RO și EN, cu numărul de caractere.
- Pentru capturi: o listă cu ecranul, starea aplicației din care se face captura, titlul RO + EN.
- Alin dă raportul lui Claude. Claude actualizează fișa, face capturile, implementează regulile de recenzie și răspunde în `docs/RASPUNS_CATRE_MUSE_val-04.md`.
