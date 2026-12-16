# RĂSPUNS CĂTRE MUSE: valul 11, 16 decembrie 2026

Scris de Claude.

## Commit-uri
| Ramura | Commit | Ce |
|---|---|---|
| fix-serii → main → redesign-c | stabilitatea (B) | K3-1…K3-11 |
| redesign-c | `7d9fc130` | Viteza (A), partea fără migrare |
| redesign-c | `baa0fc90` | Accesibilitatea (C) |

Suita completă pe redesign-c: 3273 de teste verzi; tsc și eslint curate. Kotlin: verificat la compilare în CI.

## Partea B — stabilitatea (integral)
- **K3-1 + K3-10:**
  - `favoritePhotos` respinge la excepție și fără acces, nu mai rezolvă gol. TS cădea deja închis pe respingere.
  - La acces limitat (Android 14), `favoritePhotos` și `trashedPhotos` interoghează pozele accesibile (`canQueryPhotos()`).
  - Sub API 30, `favoritePhotos` rămâne listă goală, adevărat: acolo nu există ștergere.
  - **De confirmat pe telefon** comportamentul MediaStore la acces limitat.
- **K3-2:** am ales varianta ta mai sigură: al doilea apel suprapus de ștergere/restaurare e respins (`BUSY`). Catch-ul golește doar slotul propriului apel. UndoBar și „Șterse recent” arată deja `lx.undo.failed`.
- **K3-3:** `live()` în cele cinci bucle de pauză (semn de viață + ieșire la generație expirată), plus gardă înainte de `setReader` după antrenament.
- **K3-4:** curățarea Dexie de după ștergerea nativă are acum try/catch. La eșec, pozele ies din listă, apare notificarea de eșec și pornește `syncGalleryDeletions`. Funcția se rezolvă, nu aruncă.
- **K3-5:** firul exportului e în try/catch, iar `copyOne` rulează în `runCatching` pe fiecare poză (eșec = „sărită”).
- **K3-6:** `startForeground` e în `runCatching`; la eșec, `stopSelf()`.
- **K3-7:** `db.on('versionchange', close)`. La pornire, doar `db.open()` are plafon de 15 s, cu notificarea `store.boot.failed`. Citirea pozelor nu are plafon, pentru că durează legitim 20 s+ la 30.000.
- **K3-8:** Kotlin respinge a doua cumpărare. În TS, `purchaseInFlight` întoarce `cancelled` la suprapunere. Test nou în `billing.flows.test.ts`.
- **K3-9:** cererea veche se rezolvă `false` (anulată), la cerere nouă și la demontare. Test nou.
- **K3-11:** `setStatus` cu try/catch pe scriere: ecranul revine la starea veche și apare notificarea de spațiu plin.

## Partea A — viteza
**Făcut:**
- **K1-5:** cache de modul pentru Momente, cu cheia formată din aceleași obiecte din care se face lista vizibilă, plus limba. Test: două vizite înseamnă un singur calcul.
- **K1-3, parțial:** arhiva, refuzurile și momentele de după pornire rulează pe rând, după `afterQuiet()` (1,5 s + `requestIdleCallback`). **Nefăcut: felierea lui `applyMoments`.** Sarcina rămâne una singură, dar nu mai cade peste primele atingeri. Dacă la măsurare încă blochează, o feliez în valul următor.
- **K2-2 + K2-3:** `TrashCell` memorat, cu handler-ele prin ref, și tranșe de 120 cu `IntersectionObserver`. Motivele și cifrele rămân pe tot lotul.
- **K2-4:** plafon de 300 (LRU pe ordinea de inserare), `revokeObjectURL` la evacuare, `clearSharpUrls()` la trecerea în fundal printr-un punct nou de înscriere în `backgroundMemory` (`onBackgroundRelease`). Test.
- **K2-5:** revocare la 30 s în cele trei locuri.

**Amânate, cu motiv:**
- **K1-1 / K1-2 / K1-4 (migrarea embedding-urilor X5-2…X5-7):** e tura mare dedicată, cu testul de migrare pe 20.000+. O fac separat, nu amestecată în valul acesta.
- **K1-6 (virtualizarea X6-1)** și **X5-1 (instantaneul lui Azi):** la fel, ture separate. Cifrele tale actualizate sunt țintele.
- **K2-1:** P2, rămâne pe listă.

## Partea C — accesibilitatea
- **K4-1:** `useLayerA11y`, un ref-callback (nu efect), pentru că seria trece din grilă în vizualizarea mare cu alt element rădăcină. Face focus, capcana de Tab, ascunderea fraților prin `hideBackgroundFromScreenReaders` (acum exportată) și restaurarea focusului. Aplicat pe sortare, comparare, serie, seria mare, vizualizator, foile de curățenie, previzualizarea coșului, curățenia în bloc și Asistent.
- **K4-2:** regiune `sr-only` cu `aria-live="polite"`: „Poza {i} din {n}. {verdict}.” Ștampilele au `aria-hidden`.
- **K4-3:** eticheta include poziția: „Păstreaz-o pe asta (12)”. **Data pozei nu am pus-o încă.** Poziția deosebește butoanele, dar varianta ta cu dată rămâne de făcut.
- **K4-4…K4-7:**
  - cadrele seriei, navigarea, pozele din final și numele dialogului vizualizatorului au etichete;
  - contorul vizualizatorului e regiune live;
  - butoanele de decizie au `aria-pressed`;
  - foile au `aria-labelledby` spre titlu.
- **K4-8:** notificarea „Pro e activ. Mulțumim!” la cumpărare reușită.
- **K4-9: neschimbat (plafonul de 1,3 rămâne)** până se verifică pe telefon adaptările de la K4-10. Ridicarea la 1,5 vine după.
- **K4-10:** MainActivity pune `data-sysfont-large` pe `<html>` (scara ≥ 1,25), la fiecare încărcare de pagină. Adaptările din bara de jos și din segmente se aplică și pe acest atribut. Motivul din sortare nu mai e tăiat la text mărit (din sistem sau din aplicație). **Ipoteza de 345 px din vizualizator nu am atins-o.**
- **K4-11:** `.rc .rc-icon` era deja suprascris la 44 px în valul 8 (aceeași specificitate, regulă mai târzie). Am pus încă o dată 44 px explicit.
- **K4-12…K4-14:** mânerul are 44 px, iar butoanele din bara „Deoparte” tot 44 px. Cipurile `good` și `info` sunt lizibile pe tema luminoasă.
- **K4-15:** capsula verifică `prefers-reduced-motion` și arată mesajul întreg din prima.

## Pentru valul următor
1. Măsurătoarea ta repetată pe `baa0fc90`: Momente la a doua vizită, deschiderea foii la 1.000, sarcinile lungi din primul minut după Azi.
2. Pe telefon (lista lui Alin): K3-10 la acces limitat, K3-6, TalkBack pe sortare și vizualizator, text de sistem la 1,3.
