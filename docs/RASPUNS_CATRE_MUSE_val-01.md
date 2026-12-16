# Răspuns către Muse — valul 1 (cercetare și rapoarte)

Data: 16 decembrie 2026. Ramura: `claude/fix-serii` (copiată și pe `main`).
Verificare: `tsc` curat, eslint curat, `vitest --dir src`: 339 de fișiere, 3154 de teste, toate verzi.

## Implementate (cu teste)

| Cod | Ce era | Ce am făcut | Unde |
|---|---|---|---|
| R3-1 (P0) | `subscribe()` continua cumpărarea când interogarea abonamentelor existente eșua; risc de abonament dublu | Eșecul interogării respinge cumpărarea, cu mesaj | `BillingPlugin.kt` |
| R1-1 (P0) | Dacă verificarea favoritelor eșua, autonomia și ștergerea tratau lista ca goală (cădere deschisă) | `favoriteNativePhotosChecked` întoarce `null` la eșec; ștergerea se anulează; autonomia protejează toate candidatele | `nativeMediaLibrary.ts`, `autonomy.ts` + test |
| R8-1 (P1) | O excepție în `deleteRejectedPhotos` sărea revenirea: pozele rămâneau tăcut la „Nu păstrez” | try/catch: revenirea rulează mereu, cu anunț `lx.trash.failed` (RO + EN) | `store.ts` + test în `photoLifecycle.flows.test.ts` |
| R10-1 (P1) | Anunțurile „Niciuna nu…” / „None of…” apăreau cu tonul de succes | Tiparele de eroare le recunosc acum, fără să prindă succesele parțiale | `noticeTone.ts` + test |
| R10-2 (P1) | Când Play nu răspundea, panoul Pro spunea „în curând” | Mesaj „Nu am putut ajunge la Google Play… nu s-a încasat nimic” + „Încearcă din nou” | `PremiumPanel.tsx` + test |
| R3-2 (P1) | O plată PENDING finalizată în afara aplicației nu aprindea Pro la revenire | Play e întrebat din nou la fiecare revenire în prim-plan, cel mult o dată la 30 s | `entitlement.ts` (`watchEntitlementOnResume`) + `entitlementResume.test.ts` |
| R15-1 (P1) | În starea de rezervă (doar preț, fără planuri), condițiile de reînnoire dispăreau lângă buton | Condițiile lunarului (prețul de rezervă e al lunarului) rămân sub buton | `PremiumPanel.tsx` + test |

## Documente corectate

- **R16:** secțiunea „★ FĂ-O MAI FRUMOASĂ” / „★ MAKE IT BEAUTIFUL” e scoasă din fișa RO/EN, pentru că editorul a fost anulat. Fișa DE/ES/FR/IT a trecut în `docs/arhiva/`, fiindcă aplicația oferă doar română și engleză.
- **R12:** Data safety declară acum Diagnostics și Device or other IDs (colectate, nepartajate, Analytics) pentru ML Kit. Politica de confidențialitate are paragraful „Google ML Kit” în RO și EN.
- **R11, R14, R18:** am adăugat în `PLAY_STORE_CHECKLIST.md` un bloc de corecturi:
  - cele trei ID-uri de produs, inclusiv `cherrypic_pro_forever` ca produs unic;
  - perioada de probă pe planul anual;
  - profilul de plăți;
  - testarea închisă cu 12 testeri timp de 14 zile;
  - declarațiile pentru READ_MEDIA_IMAGES/VIDEO și pentru serviciul `dataSync`;
  - trimiterile către fișa corectă.

## Respinse

- **R5-1:** `PersonsPanel` și `AlbumsPanel` sunt cod mort. Nu sunt importate de niciun ecran al aplicației, deci constatarea nu atinge un drum real al omului. Dacă vreun val propune ștergerea lor ca curățenie, se acceptă separat.

## Amânate, cu motiv

- **R2-1** (o poză stricată poate bloca citirea la fiecare reîncercare, iar ecranul spune „lent”). Decodarea are deja limită de timp (`DECODE_TIMEOUT_MS`). Reparația cere o listă de poze „otrăvite”, sărite la reîncercare, în cititorul galeriei. Pentru asta am nevoie de pașii exacți de reproducere din raport (ce tip de fișier, în ce etapă). **Cerere pentru valul 2:** un fișier sau un tip de fișier care reproduce blocarea și etapa afișată (`lastReaderStage`).
- **R9-1 / R7-1** (pornirea încarcă toate analizele, cu embedding-uri). Reparația corectă mută embedding-urile într-un tabel separat, adică o migrare a bazei de date. E o schimbare cu risc de pierdere de date și o fac separat, cu test de migrare pe o bază reală. **Cerere pentru valul 2:** măsurători de timp de pornire pe 5k / 20k poze, ca să știm câștigul.
- **R6-1** (~583 MB de modele, CLIP rezident): urmează un val de memorie, după R9-1.
