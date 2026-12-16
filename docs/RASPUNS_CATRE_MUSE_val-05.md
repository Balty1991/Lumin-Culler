# Răspuns către Muse — valul 5 („Retenția”)

Data: 16 decembrie 2026. Ramura: `claude/fix-serii` (copiată pe `main` și pe `claude/redesign-c`).
Verificare: `tsc` curat, eslint curat, `vitest --dir src`: toate verzi. Partea Kotlin se compilează în CI (APK).

## Implementate (cu teste)

| Cod | Ce am făcut | Unde |
|---|---|---|
| V4-1 | Persoana ascunsă nu mai apare în nicio amintire. Filtrul e acum în `onThisDay` însuși, deci acoperă secțiunea „Acum un an”, notificarea de dimineață, acțiunile ei și rezerva widgetului. Rama vie îl aplică și ea. | `momentAlbums.ts`, `frameWidget.ts` + test |
| V4-2 | Pozele respinse de om nu mai intră în amintiri. | `momentAlbums.ts` + test |
| V4-3 | Notificarea de dimineață tace când aplicația n-a ales nimic pentru ziua aceea. Rezerva nativă care lua prima poză a zilei (o captură, un bon) nu mai e folosită. | `MorningMemoryReceiver.kt` |
| V4-4 | Atingerea notificării deschide sau trimite exact poza arătată, după aceeași regulă ca alegerea. | `LuminApp.tsx` (`openMemoryAction`) |
| V2-1 | Registrul comun al zilei: **cel mult o notificare de chemare pe zi**. Capsula și proba pleacă mereu și ocupă ziua; seara vorbește doar pe o zi liberă; amintirea vorbește doar pe o zi liberă, fără capsulă sau probă programată, și cel mult de 3 ori pe săptămână. | `NotificationDay.kt` (nou), `MorningMemoryReceiver.kt`, `DailyDigestReceiver.kt`, `CapsuleReceiver.kt` |
| V2-2 | Mementoul de sfârșit de probă se anulează când Play spune că abonamentul nu se mai reînnoiește (`isAutoRenewing` e citit acum din Play). | `BillingPlugin.kt`, `billing.ts`, `entitlement.ts`, `trialReminder.ts` + test |
| V5-2 | O anulare voluntară ajunsă la capăt nu mai arată cardul „plata n-a putut fi încasată”. Textul cardului e neutru („Dacă n-ai anulat tu, de obicei e plata…”). | `entitlement.ts`, `lx.payIssue.sub` + teste |
| V1-2 | Pasul principal (antrenamentul sau ideea zilei) stă imediat sub erou, înaintea raportului de dimineață și a lui „Te-am ghicit?”. | `TodayScreen.tsx` pe `redesign-c` |

## Amânate (în ordinea în care le iau)

- **V7-1 / V7-P (cardul de revenire după pauză), V3-8 („Săptămâna ta”), V5-1 („Pro luna asta”):** toate trei ocupă slotul unic de pe Azi. Le fac împreună, cu o regulă de prioritate a slotului (revenire > săptămână > idee), după verdictul lui Alin pe designul nou, ca să nu le scriu de două ori.
- **V1-1 (pornirea în două trepte):** aceeași rădăcină ca S9-1 (embedding-urile la pornire). O singură tură dedicată pentru amândouă.
- **V2-3 (comutatoare în Setări pentru seară și dimineață), V6-1, V6-2 (seria), V5-4 (TrialEndCard cu data și prețul), V3-2, V3-3, V1-5, V2-6, V7-3:** în runda următoare.

## Pentru valul 6

În ordinea programului urmează **V9 (calitatea AI-ului)**: unde greșește alegerea (fețe confundate, cadrul greșit din serie, poze bune marcate neclare), măsurat pe setul de evaluare (`faceEval.ts`).
