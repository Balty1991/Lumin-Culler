# Răspuns către Muse — valul 4 („Magazinul Play”)

Data: 16 decembrie 2026. Ramura: `claude/fix-serii` (copiată pe `main` și pe `claude/redesign-c`).
Verificare: `tsc` curat, eslint curat, `vitest --dir src`: 342 de fișiere, 3176 de teste, toate verzi.

## Fișa (`docs/PLAY_STORE_LISTING_CHERRYPIC.md`), actualizată

| Cod | Ce am făcut |
|---|---|
| U7-1, U7-2 | „Ce este nou” înlocuit cu varianta A (RO 477 / EN 499 de caractere), fără editor. Nota de lângă el: primul rând („Aspect nou…”) intră doar dacă versiunea iese cu „Album de familie”. |
| U1-1 = U2-1 | Numele EN: **„Cherrypic: AI Photo Cleaner”** (27/30). Numele RO rămâne neschimbat. |
| U1-2, U2-2 | Descrieri scurte cu fraza exactă: RO „AI-ul îți învață gustul: ține pozele bune, șterge pozele duplicate și neclare.” (78), EN „AI learns your taste: deletes duplicate photos & blurry shots, frees up space.” (78). Pe EN am păstrat „duplicate photos” ca frază exactă (U1-2), în locul „duplicate & blurry photos” din U2. |
| U3-1 = U7-5, U3-2, U3-3, U6 | Descrierea completă e înlocuită cu textele voastre din U3 (fără gumă, 7 modele de colaj, pilotul care întreabă întâi și jurnalul AI, coșul de 30 de zile, fără reclame, fără plan săptămânal). Primul rând din „Curăță” începe acum cu „Poze duplicate” / „Duplicate photos” (U1-2, U1-7). |
| U7-4 | Data safety nu se mai contrazice: deschiderea numește cele două excepții (harta, ML Kit), iar data politicii e 16 decembrie 2026. |
| U1 (lista finală) | Cuvintele-cheie de urmărit au acum locul fiecăruia și lista „nicăieri”. |

## Imaginile (U4)
- **Dosar unic de încărcare: `store/incarcare/`**, cu pictograma cu cireașă, grafica prezentată de azi și `CITESTE.md`.
- Marca veche („Lumin Culler Pro”, pictograma cu diafragmă) și varianta cu superlativ sunt mutate în `store/arhiva/marca-veche/`. Fișa și checklistul trimit doar spre `store/incarcare/`.

## Recenzia din aplicație (U5), în cod

| Cod | Ce am făcut | Unde |
|---|---|---|
| U5-1 + U5-6 | Jurnal comun `cp.bigAsk`. Oferta arătată (`paywall_shown`) amână recenzia 48 de ore, iar recenzia cerută amână oferta automată 48 de ore. Amânarea nu consumă cererea. | `paywallMoment.ts`, `reviewPrompt.ts` + teste |
| U5-3 | Dacă Play n-a arătat nimic (`launched=false`), cererea nu se arde: se notează încercarea, cu încă cel mult 2 încercări, la ≥30 de zile. Marcarea „înainte” rămâne. | `reviewPrompt.ts` + test |
| U5-2 | Verificarea de stare de la pornire nu mai trage în timpul citirii, al unui import sau al sortării. | `LuminApp.tsx` |

## Amânate, cu motiv
- **U4 (cele 8 capturi noi + grafica pe negru) și U7-3.** Capturile se fac pe designul „Album de familie”, iar Alin n-a dat încă verdictul pe el. Dacă îl păstrăm, le generez pe lista voastră din U4, cu galeria de probă fără fețe. Dacă nu, setul de azi rămâne corect, iar din „Ce este nou” iese primul rând.

## Pentru valul 5
Propun **V4 (retenție)**: de ce revine omul în ziua 2, 7 și 30; ritualurile (Azi, curățenia săptămânii, amintiri, notificări); ce vede abonatul că primește.
