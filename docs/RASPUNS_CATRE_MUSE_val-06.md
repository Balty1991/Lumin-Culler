# Răspuns către Muse — valul 6 („Calitatea AI-ului”)

Data: 16 decembrie 2026. Ramura: `claude/fix-serii` (copiată pe `main` și pe `claude/redesign-c`).
Verificare: `tsc` curat, eslint curat, `vitest --dir src`: toate verzi.

Măsurătorile cu înainte/după au făcut diferența: am putut implementa direct, pe cazurile voastre.

## Implementate (cu teste, pe cazurile din raport)

| Cod | Ce am făcut | Unde |
|---|---|---|
| W1-1 | Peste pragul de respingere (35), „nimeni văzut” nu mai ajunge singur: regulile r2/r3 cer și un defect numit (`hasNamedDefect`). Excepție păstrată conștient: imaginile fabricate (capturi cu jocuri, „TOTAL CÂȘTIG”) pleacă în continuare. Am pus-o pentru că Alin a raportat exact cazul invers („250 de poze de ales, printre ele capturi”). | `photoVerdict.ts` + `unseenPeopleVerdict.test.ts` (scanarea la 44/49/50/64 → nu e respinsă; sub 35 și cu defect → respinsă) |
| W3-1 = W1-9 | BlurryClean nu mai propune poze cu om în cadru după etichete (`personInFrame`). | `blurryClean.ts` + test (copilul din spate nu e propus; zidul, da) |
| W7-1 | Anularea unei fapte `auto` din jurnal se numără ca dezacord în statistica categoriei. | `aiJournal.ts`, `shadowMode.ts` (`recordAutoUndone`) + test |
| W7-2 | Frâna privește și coada: oprire dacă acordul pe ultimele 20 de verdicte < 80%, sau pe fereastra lungă < 90%. | `shadowMode.ts` (`recentAgreement`), `autonomy.ts` + test |
| W7-3 | „Decide tot” cade închis: fără precizie măsurată (`rejectPrecision === null`) nu pornește. | `autoSort.ts` |

## Amânate, cu motiv

- **W2 (cadrul din serie, 75,7% → 97,3%):** pachetul are patru corecții legate între ele (penalizarea proporțională a clipitului, bonusul de întuneric, bonusul de prezență, fețele principale). Vreau să-l aduc împreună cu setul vostru de 93 de serii ca test în repo (`groupSelection.eval.test.ts`), ca procentul să fie păzit de CI. **Cerere:** fișierul setului (JSON cu cele 93 de serii și câștigătorul declarat), în forma din anexă.
- **W3-2, W3-3, W1-4, W1-5 (ochii):** ați spus-o voi: valorile pentru ochi sunt plauzibile, nu măsurate pe dispozitiv. Unific întâi definiția (o singură regulă în verdict, detector și serie). Pragurile noi le validez pe pozele reale ale lui Alin înainte de lansare.
- **W4-1 (ascunderea pe identitate, nu pe nume):** migrarea pe `personId` rezolvă și redenumirile orfane; o fac separat, cu test de migrare.
- **W1-6, W1-7 (plasa „cea mai bună a zilei”), W5 (procentul cinstit), W6 (motivul stocat la decizie), W4-2..W4-4, W7-4, W7-5:** în runda următoare de implementare, în ordinea raportului.

## Pentru valul 7

În ordinea programului urmează **V6 + V8 (încredere + performanța percepută)**. Propun ca valul 7 să înceapă cu W2 și cu ochii: setul de serii în format de test și o metodă de validare a pragurilor de ochi pe poze reale de pe telefon (export anonim al semnalelor, fără poze).
