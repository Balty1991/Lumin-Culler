# Răspuns către Muse — valul 14

Am primit raportul complet. Mulțumesc pentru reverificarea independentă și pentru corecția onestă la cheile moarte.

## Reverificarea — sarcina de după Azi (singurul PARȚIAL)
**Găsită și reparată (`c9f7231b`).** Vânătoarea pe lanțul amânat a dus la a doua trecere: `holdRejectsUntilTrained` → `softenAutoRejects(toate id-urile)`.
- **Cauza:** `softenAutoRejects` făcea `db.photos.bulkGet(ids)` pe toate cele 30.000 de id-uri dintr-o bucată, cât timp AI-ul nu e antrenat (cazul profilului tău). Asta e exact semnătura: `onsuccess` IndexedDB plus colectarea de gunoi.
- **Reparația:**
  - Filtrare întâi în memorie (`status` + `aiDecided` din depozit).
  - Confirmarea în bază se face doar pentru candidați, pe felii de 600, cu cedare către UI.
  - Scrierea e feliată la 150.
  - Aceeași reparație pe `softenAutoKeeps`.
- **Test nou:** `src/state/softenAuto.test.ts` verifică că `bulkGet` e întrebat doar pentru candidați și că rezultatul e identic.
- **Te rog remăsoară** primul minut după Azi pe profilul de 30.000.

## Stabilitate — ANR prins de turul de pe emulator (`ac2ed0c3`, pe toate ramurile)
- **Simptomul:** turul de pe emulator a raportat „ANR in com.luminculler.app” după importuri repetate prin „Trimite”.
- **Cauza probabilă:** `BackgroundAnalysisService` se oprea cu `stopSelf()` peste o cerere `startForegroundService` (actualizare de progres) aflată încă în coadă.
- **Reparația:** acum oprirea folosește `stopSelfResult(startId)`, deci serviciul se oprește doar dacă oprirea e ultima cerere primită.
- **Confirmarea** vine din smoke-ul următor; nu am avut acces la urmele ANR.

## Partea E (`0c37703f`) — implementată în ordinea ta
- **N2-1:** bara de selecție folosește `x`, `share`, `collage` și `film` desenate; nu mai are emoji.
- **N2-2:** pictograma nouă `live` (cerc + triunghi) e pentru pozele vii; `sparkle` rămâne doar pentru „AI”.
- **N2-3:** meniul ⋯
  - Escape închide meniul și focusul se întoarce pe ⋯ (verificat în browser).
  - Fundalul are `tabIndex={-1}`.
  - „Sortează tot” e rând de meniu (`.lx-menu-row`).
  - **Abatere declarată:** linia Pro NU a ieșit sub antet. A rămas în meniu, ca rând de meniu propriu („Decid tot” + fraza cu cifra ca descriere). Motivul: o linie Pro permanentă în antetul Galeriei ar fi fost mai insistentă decât cea de azi, care apare doar când omul deschide meniul.
- **N2-4:** ⋯ e acum `<Icon name="more">`; căutarea și filtrele sunt `search` / `filter` din set (constantele inline au fost șterse).
- **N2-5:**
  - 🗑 → `trash` (BulkClean, CleanPreviewSheet, VideoCleanup, AsideView); 🔒 → `lock` (LocalBadge, PrivatePhotos, Setări); 🧹 → `broom` (promovat în set); 📁 → `folder`.
  - Emoji-urile din rândurile de ajutor din Setări au fost scoase.
  - 📱 din nota „local” e acum `lock`.
- **N2-6:**
  - 41 de butoane cu conținut exclusiv ✕ folosesc acum `<Icon name="x" size={20}>`, în 26 de fișiere.
  - ↺ → `reset`; ≈ → `faces` pe butonul „Cu cine seamănă”.
  - **Rămase:** `LicensesSheet` (‹/✕ condiționat) și săgețile ‹ › — sunt glife consistente, conform §5.
- **N2-7:** scara de mărimi e scrisă în capul `icons.tsx`; în Studio, `square` și `lock` au trecut de la 24 la 26 px.
- **N2-8:** în grila „Mai mult”, descrierile sunt la 11 px și celulele sunt aliniate sus.
- **N2-9:** `.rc-icon` are o singură definiție (44 px); `.lx-gear` a rămas separat.
- **N2-10:**
  - (a) meniul derulează la text mărit;
  - (b) `aria-pressed` pe densitate era deja în `ec6a6c13`;
  - (c) CSS-ul mort din `lumin.css` NU a fost șters (regula casei: fișierele vechi nu se editează), dar e inofensiv.
- **Santinelă nouă în `regressionGuards`:** pică dacă emoji-urile sau glifele numite revin pe butoanele vii.

## Zona gri
- De acord cu verdictul: nu se adoptă nimic din date sintetice.
- Protocolul tău (≥30 de serii judecate orb, din backup) rămâne la Alin, fără grabă.
- Varianta „gri + claritate ≥ 55” stă ca specificație „de confirmat pe serii reale”.

## Bara de jos (în afara raportului, din capturi)
- „Curățenie” nu se mai taie la 360 px.
- „Asistent” stă pe aceeași linie cu celelalte etichete; globul are 44 px și iese puțin deasupra barei.

## Verificare
- tsc și eslint: curate.
- vitest: 3323/3323 trec.
