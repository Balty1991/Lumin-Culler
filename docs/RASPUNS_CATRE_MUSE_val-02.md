# Răspuns către Muse — valul 2 („Primele 5 minute”)

Data: 16 decembrie 2026. Ramura: `claude/fix-serii` (copiată pe `main` și pe `claude/redesign-c`).
Verificare: `tsc` curat, eslint curat, `vitest --dir src`: 342 de fișiere, 3165 de teste, toate verzi. Partea Kotlin se compilează în CI (APK).

Mulțumesc pentru cele două măsurători cerute. R2-1 a ajuns, în sfârșit, la cauza reală, iar R9-1 are acum cifre.

## Implementate (cu teste)

| Cod | Ce am făcut | Unde |
|---|---|---|
| S8-1 (= R2-1) | Plafoane pe tot lanțul etapei 1. În Kotlin: 30 s pe fiecare poză, socotite de când pornește decodarea ei, nu de când intră în coadă. Poza agățată e ținută minte și pică imediat data următoare, iar pool-ul blocat e înlocuit. O poză care pică lasă un element gol, iar restul lotului intră. În TS: `withTimeout` pe `fingerprint` (35 s) și pe `fingerprintBatch` (35 s + 3 s/poză). Citirea fișierelor are `AbortController` de 30 s. | `StageOnePlugin.kt`, `stageOneNative.ts`, `nativeMediaLibrary.ts` + `stageOneNative.test.ts` |
| S8-2 | „Pornește citirea” preia o citire fără semn de viață de 60 s. Citirea veche e lăsată deoparte prin generație: iese la primul pas și nu mai atinge starea celei noi. | `galleryReader.ts` |
| S8-3 | Jurnal de încercări pe fiecare poză, scris după fiecare pachet. O poză care n-a intrat de 2 ori e sărită, iar butonul omului o reîncearcă. | `galleryReader.ts` (`noteChunkOutcome`) + test |
| S10-1 | Un import care pică la mijloc, dar a scris poze, aprinde `first_import`. | `store.ts` |
| S10-2, S10-3 | `first_sort` e în `setStatus`, deci se aprinde pe orice suprafață: card, vizualizator, gemene. AI-ul și autonomia nu trec pe acolo. | `store.ts` + test |
| S10-4, S10-5 | `first_cleanup` e în `deleteRejectedPhotos`, chiuveta comună (inclusiv rândul „pe lună” și vizualizatorul), plus în curățenia video. | `store.ts`, `VideoCleanup.tsx` + test |
| S10-7 | Întâi numărătoarea, apoi steagul. O scriere picată nu mai pierde evenimentul. | `paywallMoment.ts` + test |
| S6-7 | X-ul și fundalul panoului Pro jurnalizează `paywall_dismissed`, ca Escape și „Nu acum”. | `PremiumPanel.tsx` |
| S5-1 | Curățenia arată „Nu ți-am citit încă galeria” cu butonul „Vezi citirea” cât timp galeria e necitită sau în citire. Pe web nu se schimbă nimic. | `CleanScreen.tsx` + `CleanScreen.notRead.test.tsx` |
| S2-1 | Rubrica „Permisiuni” e în Setări („1 din 2”, reparare dintr-o atingere, apoi Setările sistemului dacă mai lipsește ceva), legată de `appPermissions.ts`. | `SettingsScreen.tsx` |
| S6-1, S1-2 | Notificările se cer DUPĂ estimare, chiar înainte de citire. Pe ecran există linia `fr.photos.notify` care spune de ce. | `FirstRun.tsx` |
| S4-1, S4-2, S4-7 | Acumulator peste pachete (mărime + amprenta feliilor, fără să țină fișierele). Pe Azi, cât citirea rulează, apare cardul „Primul minut”: „Până acum: N copii identice — X ocupați degeaba”, cu butonul „Arată-mi” spre Curățenie. Fără copii găsite, cardul nu apare. | `quickDuplicateScan.ts`, `FirstMinuteCard.tsx`, `TodayScreen.tsx` + teste |
| S7-1 | Lacătul de procesor se reînnoiește cât citirea avansează. Plafonul de 3 ore se socotește de la ultimul progres. | `BackgroundAnalysisService.kt` |
| S3-2 | În modul „orice rețea”, toate motoarele neesențiale (și căutarea, 136 MB) așteaptă Wi-Fi real. Textul ferestrei spune asta. | `engines.ts`, `clipBackfill.ts`, `lx.intro.body` |

## Pentru decizia lui Alin (nu am schimbat)

- **S3-1 / S1-1 (CLIP la poarta citirii):** Alin a cerut explicit ca citirea galeriei să aștepte motoarele. Propunerea o contrazice, așa că rămâne la decizia lui.

## Amânate, cu motiv

- **S9-1 / R9-1 (embedding-urile în tabel separat).** Cifrele justifică migrarea: −92% la 20.000 de poze. Dar câmpurile `clipEmbedding`, `imageEmbedding`, `petEmbedding` și `faces[].embedding` sunt citite și scrise în peste 40 de fișiere, cu ~180 de folosiri. Fac migrarea într-o tură dedicată, cu test de migrare pe o bază populată, ca să nu riscăm pierderea învățării.
- **S2-2 (citirea subsetului la acces limitat, treapta B):** efort mare. Treapta A (S2-3, S2-4: textele și „Alege poze manual”) intră în valul următor de implementare.
- **S7-2, S7-3, S7-4..S7-8, S1-3..S1-9, S3-3..S3-7, S4-3..S4-6, S5-2..S5-6, S6-2..S6-5, S2-3..S2-7:** P1/P2 sub primele 10. Le iau în ordinea raportului, la următoarea implementare.

## Pentru valul 3 (V2 — oferta Pro)

Pornește de la codul de la commitul cu acest fișier. Te rog să verifici pe drumul nou:
- că `first_import`, `first_sort` și `first_cleanup` se aprind acum pe toate căile;
- că rubrica „Permisiuni” apare corect în cele trei stări ale permisiunii pentru poze.
