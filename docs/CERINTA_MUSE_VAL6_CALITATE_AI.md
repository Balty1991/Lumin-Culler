# CERINȚĂ PENTRU MUSE: valul 6, „Calitatea AI-ului” (unde alege greșit), CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Continuă programul din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md`. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” de acolo rămân valabile întocmai. **Citește-l întâi.**

## Starea de la care pornești
- **Valul 5 e închis.** Răspunsul lui Claude e în `docs/RASPUNS_CATRE_MUSE_val-05.md`. Pe scurt:
  - amintirile respectă oamenii ascunși și pozele respinse;
  - pleacă cel mult o notificare pe zi;
  - textele despre bani spun adevărul;
  - cardurile „revenire”, „Săptămâna ta” și „Pro luna asta” sunt amânate.
- Cod: `origin/claude/fix-serii`. Design: `origin/claude/redesign-c`.
- **Muse doar cercetează și raportează.** Fără commit, fără push, fără ramuri. Claude implementează.

## SCOPUL VALULUI 6
AI-ul alege ca omul: păstrează pozele bune ale celor dragi, scoate ce e într-adevăr ratat și nu greșește acolo unde o greșeală doare. O poză bună a copilului pusă la „Nu păstrez” costă mai multă încredere decât zece dubluri ratate. Cifrele mișcate:
- 2 (omul sortează și curăță, pentru că are încredere);
- 4 (rămâne);
- 5 (nota: „șterge pozele bune” e plângerea nr. 1 din categorie).

## CE EXISTĂ AZI (citește întâi)
- **Verdictul unei poze:** `src/core/photoVerdict.ts`, `scoreThresholds.ts`, `redecide.ts`, `aiDecision.ts`.
- **Seriile și cadrul ales:** `groupVerdict.ts`, `seriesRepair.ts`, `journalSeries.ts`, `burstTimestamp.ts`, plus gruparea din `importPipeline.ts`.
- **Ochii închiși și neclaritatea:** `blinkVerdict.ts`, `blurryClean.ts`, plus semnalele `sharpness` / `fineSharpness` / `exposure` din etapa 1 (`StageOnePlugin.kt`).
- **Fețele și identitatea:** `faceEval.ts`, `docs/EVAL_IDENTITATE.md`, `faceEngine.ts`, `activePersons.ts`.
- **Gustul învățat:** `src/core/learning/` (ContextEngine, memoria de embedding-uri), `trainingGate.ts` (ce reține AI-ul până e antrenat), `holdUntilLearned`.
- **Seturile de evaluare existente:** `qualityEval.fixture.json` + `qualityJudge.eval.test.ts`, `faceEval.test.ts`.

## ÎNTREBĂRILE
1. **Unde doare o greșeală.** Fă harta cazurilor în care AI-ul pune la „Nu păstrez” o poză pe care omul ar păstra-o.
   - Exemple: copil care râde, mișcat; ochi închiși la râs; poză întunecată, dar emoționantă; prima poză cu cineva; poză unică dintr-o zi.
   - Pentru fiecare caz: ce regulă din cod o scoate, cu ce prag, și dacă există o plasă (familia protejată, `keepBestOfDays`, `protectNamedPeople`).
   - Clasează cazurile după cât de des apar și cât de tare dor.
2. **Cadrul ales din serie.** Pe ce criterii se alege câștigătoarea unei serii?
   - Unde poate greși: ochi închiși la unul din grup, zâmbet vs claritate, cadrul cu mai mulți oameni?
   - Măsoară pe un set de serii (construit cu poze sintetice sau publice, fără fețe reale identificabile, sau din fixture-urile existente) cât de des câștigă cadrul pe care l-ar alege un om.
   - Propune regula, cu pragurile.
3. **Neclar și ochi închiși.**
   - Câte poze bune marchează greșit detectorul de neclaritate (`blurryClean`) și cel de clipit (`blinkVerdict`)? De exemplu: fundal estompat (portret), mișcare voită, ochi mijiți la râs, ochelari.
   - Folosește seturile existente; extinde-le acolo unde lipsesc cazuri.
   - Propune pragurile, cu dovada.
4. **Fețele și identitatea.**
   - Unde confundă AI-ul oamenii (frați, copil care crește, ochelari, profil)? Ce spune `EVAL_IDENTITATE.md` și ce lipsește din el?
   - Ce se întâmplă când două persoane sunt confundate: amintiri greșite, albume amestecate, „Nu-l arăta” ocolit?
   - Propune pragurile și regula „nu sunt sigur, întreb”.
5. **Gustul învățat.**
   - Învață AI-ul din corecturile omului ce trebuie? Cât de repede?
   - Poate învăța greșit (o corectură accidentală care schimbă mult)?
   - Cum arată „Te-am ghicit {percent}%” față de realitate? Procentul e cinstit sau umflat?
6. **Explicațiile.**
   - Motivele afișate („Ai păstra-o: e Mia, în lumina caldă…”, motivele de pe card) spun adevărul despre de ce a decis AI-ul?
   - Unde un motiv e generic sau greșit?
7. **Autonomia, sub lupă.**
   - Ce decide singur pilotul pe fiecare nivel?
   - Poate atinge vreodată o poză cu oameni dragi, o favorită sau o poză unică din zi?
   - Verifică în cod, cu cazuri de test.

## CE NU SE PROPUNE (în plus față de program)
- Fără modele noi care cer cloud, chei sau descărcări mari peste ce există (fiecare MB nou cere motiv, iar pe date mobile, Wi-Fi).
- Fără poze cu oameni reali identificabili în seturile de evaluare noi (sintetice, publice cu licență, sau fără fețe). Datele omului nu pleacă de pe telefon.
- Nicio regulă care face AI-ul să șteargă singur. Ștergerea rămâne mereu confirmată de om.
- Doar română și engleză.

## LIVRAREA
- Un singur raport integrat: `docs/rapoarte/val-06.md`, în formatul obligatoriu din program.
- Raportul începe cu primele 10 constatări P0/P1, în ordinea „cât doare greșeala × cât de des apare”.
- Fiecare prag propus vine cu dovada măsurată (set, număr de cazuri, înainte/după), nu doar cu argument.
- Seturile noi de evaluare se descriu exact: ce conțin, de unde vin, licența, unde ar sta în repo. Claude le adaugă ca teste.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-06.md`.
