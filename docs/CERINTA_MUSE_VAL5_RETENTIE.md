# CERINȚĂ PENTRU MUSE: valul 5, „Retenția” (de ce revine omul), CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Continuă programul din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md`. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” de acolo rămân valabile întocmai. **Citește-l întâi.**

## Starea de la care pornești
- **Valul 4 e închis.** Răspunsul lui Claude e în `docs/RASPUNS_CATRE_MUSE_val-04.md`:
  - fișa Play e actualizată;
  - există un dosar unic de încărcare, `store/incarcare/`;
  - recenzia și oferta Pro au un jurnal comun de 48 de ore;
  - capturile noi sunt amânate până la verdictul pe design.
- Cod: `origin/claude/fix-serii`. Design: `origin/claude/redesign-c` („Album de familie”, testat de Alin). **Ecranele le judeci pe `redesign-c`.** Azi are acolo UN singur pas principal; nicio propunere nu readuce aglomerația.
- **Muse doar cercetează și raportează.** Fără commit, fără push, fără ramuri. Claude implementează.

## SCOPUL VALULUI 5
Omul care a instalat Cherrypic revine a doua zi, a 7-a și a 30-a, iar abonatul rămâne după luna 1 și după luna 3. Cifra mișcată: 4 din pâlnie (retenția), plus 2 (sortarea și curățenia repetate).

## CE EXISTĂ AZI (citește întâi)
- **Ritualul zilei:**
  - ecranul Azi (`src/lumin/TodayScreen.tsx`, varianta din `redesign-c`);
  - povestea zilei (`TodayStories.tsx`);
  - poza zilei (`dayPhoto.ts`);
  - seria de zile (`streak`);
  - „Într-un minut” (`lx.minute`).
- **Notificările și alarmele:**
  - `DailyDigestReceiver.kt` (seara);
  - `MorningMemoryReceiver.kt` (amintirea de dimineață);
  - `CapsuleReceiver.kt` (capsula timpului);
  - `src/core/todayDigest.ts`, `src/lumin/morningReport.ts`, `nativeNotifications.ts`.
- **Ritualurile săptămânii și ale lunii:**
  - curățenia săptămânii (`WeeklyClean.tsx`, `weeklyReport.ts`);
  - „Hai să terminăm luna” (LumiFeed);
  - amintirile („Acum un an”, `OnThisDay`);
  - capsula (`Capsule.tsx`, `capsule.ts`).
- **Widgeturile:** `LuminWidgetProvider.kt`, `FrameWidgetProvider.kt` (rama cu poza zilei).
- **Ce vede abonatul:**
  - panoul Pro în starea de abonat;
  - pilotul automat și jurnalul AI;
  - `TrialEndCard`, `PaymentIssueCard`, `premiumLostAt`.

## ÎNTREBĂRILE
1. **Ziua 2.** Un om care a făcut ieri prima citire și prima sortare deschide aplicația azi.
   - Ce vede? Are un motiv clar să facă ceva?
   - Ce l-a adus înapoi: o notificare, widgetul, nimic?
   - Parcurge drumul și cronometrează-l.
2. **Notificările, una câte una.** Pentru fiecare notificare și alarmă din cod:
   - când pleacă, ce spune, ce deschide atingerea, de câte ori pe săptămână;
   - poate deveni sâcâitoare (motivul nr. 1 pentru care oamenii opresc notificările sau dezinstalează)?
   - Spune adevărul? Pleacă și când nu e nimic nou?
   - Ce regulă propui (moment, frecvență, tăcere), cu textele RO+EN?
3. **Ritualul săptămânii și al lunii.**
   - Curățenia săptămânii, luna de terminat, raportul săptămânal: se văd, se înțeleg, se termină într-un minut?
   - Ce ritual lipsește ca omul să aibă un motiv de revenire în fiecare săptămână, fără presiune?
4. **Amintirile și emoția.**
   - „Acum un an”, capsula, povestea zilei, rama de pe ecranul telefonului: funcționează pe date reale (galerii cu ani de poze)?
   - Apar la momentul potrivit? Arată poze bune (nu capturi sau bonuri)?
   - Pe ce se pot rupe (galerie nouă fără istoric, acces limitat)?
5. **Abonatul.** De ce rămâne după luna 1?
   - Vede ce primește? De exemplu: „luna asta pilotul a sortat 340 de poze și a eliberat 1,2 GB”.
   - Ce se întâmplă la sfârșitul probei (`TrialEndCard`, mementoul de probă)? E cinstit și la timp?
   - Ce se întâmplă la o plată respinsă (`PaymentIssueCard`) și la pierderea abonamentului?
   - Ce rezumat lunar al valorii Pro lipsește? Cifre doar din datele reale de pe telefon.
6. **Seria de zile și recompensele.**
   - Seria (`streak`) motivează sau apasă? Ce se întâmplă când o pierzi?
   - Comparație cu tiparele cinstite din categorie; fără mecanici de culpabilizare.
7. **Revenirea după pauză.** Omul n-a deschis aplicația 2 săptămâni și are 400 de poze noi.
   - Ce vede? Se simte copleșit?
   - Ce propui ca prima revenire să fie un câștig rapid, nu o datorie?

## CE NU SE PROPUNE (în plus față de program)
- Fără notificări de tip „îți lipsim”, culpabilizare sau falsă urgență („pozele tale se pierd!”).
- Fără mai mult de o notificare pe zi din partea aplicației, în total.
- Fără SDK-uri de notificări sau analytics, fără servere: totul rămâne pe telefon (alarme locale).
- Fără fețe de oameni reali în orice material propus.
- Doar română și engleză. Prețurile și ID-urile de produs nu se schimbă.

## LIVRAREA
- Un singur raport integrat: `docs/rapoarte/val-05.md`, în formatul obligatoriu din program.
- Raportul începe cu primele 10 constatări P0/P1, în ordinea impactului asupra retenției și a abonaților păstrați.
- Pentru notificări: un tabel cu toate notificările (moment, text RO/EN, atingere, frecvență, verdict) și regula propusă.
- Textele propuse vin în RO și EN. Propunerile vizuale sunt în limbajul „Album de familie” (`--rc-*`).
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-05.md`.
