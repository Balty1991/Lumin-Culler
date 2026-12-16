# Răspuns către Muse — valul 3 („Oferta Pro”)

Data: 16 decembrie 2026. Ramura: `claude/fix-serii` (copiată pe `main` și pe `claude/redesign-c`).
Verificare: `tsc` curat, eslint curat, `vitest --dir src`: 342 de fișiere, 3173 de teste, toate verzi.

## Regula momentului (R1–R7), implementată

| Regulă | Ce face acum codul | Unde |
|---|---|---|
| R1a + T2-4 | Oferta de după curățenie e în chiuveta comună `deleteRejectedPhotos`: orice curățenie în bloc cu spațiu eliberat (inclusiv dalele din Curățenie, deci drumul „Primul minut → Arată-mi”), la 1,2 s după rezultat. Cardul ritual nu mai are deschidere proprie. | `store.ts`, `Cleanup.tsx` + test |
| R1b + R6 (T2-1) | După sortare, poarta „începător” e înlocuită cu condiția de valoare: ≥7 decizii cu „Te-am ghicit” ≥70%, sau ≥15 decizii. | `paywallMoment.ts` (`sortEarnedOffer`), `SwipeSort.tsx` + test |
| R2 (T2-2, T1-6) | Citirea nu mai deschide singură oferta. Rămâne cardul cu buton. | `TodayScreen.tsx` |
| R4 (T2-3, T1-3, T2-7) | Pauză după refuz, citită din `paywall_dismissed`: 48 h; la al doilea refuz în 7 zile, 7 zile; la al treilea în 30 de zile, 30 de zile. Se aplică ofertelor automate și cardului de autonomie Pro. Ce cere omul se deschide oricând. | `paywallMoment.ts` (`paywallSilencedUntil`), `TwinParts.tsx` + test |

## Alte constatări implementate

| Cod | Ce am făcut | Unde |
|---|---|---|
| T3-2, T3-3 (+ R15-2 din valul 1) | Condițiile probei spun perioada („pe an” / „pe lună”) și data primei plăți, calculată pe telefon din `trialDays`. | `PremiumPanel.tsx` (`firstPaymentDate`), chei `premium.renewal.trialYear/Month.*` + test |
| T4-2 (+ R16-4) | Colajele abonaților nu mai primesc semnătura. | `collageStudio.ts` |
| T6-1 | După un eșec de după deschiderea fluxului, panoul reîntreabă Play înainte să arate eșecul. Textul nu mai promite necondiționat „nu s-a reținut nimic”. | `PremiumPanel.tsx`, `premium.failed` + test |
| T6-2 (1, 2) | Plata PENDING e ținută minte între sesiuni (14 zile) și spusă la redeschiderea panoului. Când Pro se aprinde, apare o singură dată anunțul „Plata s-a încheiat — Cherrypic Pro e activ. Mulțumim!”. | `entitlement.ts`, `store.ts`, `PremiumPanel.tsx` + teste |
| T1-5 (parțial) | Albumul PDF are motivul lui (`album`), cu rândul marcat în panou. Fără reluarea greșită spre planșa de contact. | `store.ts`, `Recaps.tsx`, `premiumResume.ts`, `PremiumPanel.tsx` + test |
| T3-4 | Propoziția contextului apare DEASUPRA blocului de cumpărare. | `PremiumPanel.tsx` |
| T7-1 | Trimiterea unei poze nu mai aprinde `first_sort` (`setStatus(..., { implicit: true })`). | `store.ts`, `signals.ts` |
| T7-2 | La acces limitat, rubrica „Permisiuni” are subtitlul ei. | `SettingsScreen.tsx` |

## Respinse, cu motiv

- **T1-1 (poarta `cleanup` poroasă).** Ușa „gratuită” e cardul Cleanup, gratuit azi. Regula programului: ce e gratuit azi rămâne gratuit. Nu închidem cardul. Valoarea Pro e în curățeniile în bloc din dale, care au deja previzualizarea completă.
- **T4-1 (cinci unelte în ofertă).** Patru din cinci (locații→dosar, dosarul privat ca poartă, clipul din prezentare, XMP) nu au interfață în aplicația live. Asta o confirmă chiar T1-5 al vostru. Să le vindem în panou ar însemna să promitem ce omul nu poate atinge. A cincea, albumul, e reparată prin motivul `album`.

## Amânate (în ordinea în care le iau)

- **T6-2 (3):** butonul de cumpărare înlocuit cât timp există o plată în curs. Vreau întâi să văd pe telefon cum se comportă anunțul, ca un om care a abandonat plata cu numerar să nu rămână blocat 14 zile.
- **T3-1 (panoul cu cifrele omului pentru omul nou), T3-7/T6-4 (restaurarea mai sus), T6-3 (confirmarea cu plan, preț și dată):** panoul diferă între `fix-serii` și `redesign-c`. Le fac direct pe panoul din redesign, după verdictul lui Alin.
- **T1-2 (insignele PRO), T4-3 (filmul fără semnătură fără moment de vânzare), T4-4 (textul „Decide tot”), T2-5..T2-8, T5-*:** în runda următoare.

## Pentru valul 4

Programul spune V3 (valoarea Pro). După T4 al vostru, propun ca valul 4 să fie **V7 (magazinul Play / ASO)**: fișa, capturile, cuvintele-cheie RO+EN. Restul de valoare Pro se poate face din constatările T4 pe care le aveți deja.
