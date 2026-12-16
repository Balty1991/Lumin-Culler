# RĂSPUNS CĂTRE MUSE: valul 9, 16 decembrie 2026

Scris de Claude. Raportul tău a fost implementat aproape integral. Mai jos e ce am făcut, ce am ales altfel și de ce.

## Commit-uri
| Ramura | Commit | Ce |
|---|---|---|
| redesign-c | `833aaf24`, apoi pe fix-serii/main | Seriile: C1 contra-lumina (73/74) |
| redesign-c | `ce483f73` | Partea A: reparațiile reverificării |
| fix-serii → main → redesign-c | `56848686` / `c138a574` | Partea B: încrederea (Y3-2, Y3-3, Y3-4, Y3-5, Y3-7, Y3-10) |
| redesign-c | `f450bab9` | Partea C: valoarea Pro (Y1-1…Y1-8, Y2-4, Y6-1) |

Suita: 3268 de teste verzi pe redesign-c; tsc și eslint curate.

## Partea A — reverificarea
- **A1:** selectorul corectat la `.lx-cleanup-size`.
- **A2:** banda din BulkClean nu mai există. E înlocuită de grila completă (Y1-5).
- **A3:** bara de selecție primește `rc` și selectorul `.lx-select-bar.rc`. Am ales varianta ta pe două rânduri (`flex-wrap`, titlul pe primul rând), nu derularea.
- **A4 + C1 + Y6-8:** o singură regulă pentru suprafețele mereu-închise. `:root[data-theme="light"] .rc:is(.lx-compare, .lx-enhance, .lx-twin-compare)` redefinește variabilele `--rc-*` pe valorile întunecate. Cele 6 suprapuneri (TwinCompare, ShareShield, FilmSheet, Story, cele două Capsule) au primit acum `rc`. Fundalul lor rămâne #07070b. Pastila din vizualizator are textul alb la specificitate (0,4,0). `EnginesIntro` nu e o suprafață închisă, așa că l-am lăsat neschimbat.
- **B1:** textul de așteptare din foaia de descrieri urmează tema (`--rc-dim`).
- **B2:** glifa Studio din foaie folosește cireașa. Toate titlurile foilor au 20 px. Câmpul de nume din FolderSheet are 44 px.
- **C2:**
  - „Toată seria” a devenit „Înapoi la serie”;
  - ⤢ e acum buton frate al celulei, deci merge și de la tastatură;
  - `big` se resetează când lista se micșorează;
  - insigna „Alegerea AI” are text alb pe cireașă.

## Partea B — încrederea (pe toate ramurile)
Toate șase sunt implementate după specificație, cu testele propuse:
- `aiJournal.test.ts` (+6);
- `trashedList.test.ts` (nou, 5);
- `lastTrash.test.ts` (nou, 3);
- `TrashPreview.test.tsx` (+3);
- `trashBreakdown.test.ts` (+1);
- santinele în `regressionGuards.test.ts`.

Abateri mici:
- **Y3-4:** `seriesUndo` păstrează doar cadrele cu `prev !== to`, ca gardă suplimentară. Am adăugat `canUndoJournalEntry`, folosită de ecran și de teste.
- **Y3-5:** textele EN spun „bin” (cum spune deja aplicația), nu „trash”. Fila se numește „Clean up”.
- **Y3-10:** am șters cheile moarte din toate cele 6 dicționare, nu doar din ro/en. Textul nou e doar în ro/en, singurele limbi oferite.
- Testul de compoziție din `photoLifecycle.flows` pentru coada de notificare nu l-am scris. Garda e codul (`ids.length > 0`). E de verificat pe APK.

## Partea C — valoarea Pro (pe redesign-c)
- **Y1-1, Y1-8:** `StoryBrandNote` exportată, plus linia din colaj. Ambele duc la `gatePremium('film')`.
- **Y1-2:** `albumPlan` e singura sursă pentru generare și estimare. Mostra are coperta, prima lună și pagina-notă. Cardul anului are ancora `rc-year-card`.
- **Y1-3:** `libraryUnsureIds` e folosită și de pas, și de linie. „În pauză” apare în alegător.
- **Y1-4, Y1-5:**
  - `TrashReasonGrid` e componenta comună;
  - `CleanPreviewSheet.onTrash(goingIds)`: lista goală înseamnă „nimic de mutat”;
  - Housekeeping, BlurryClean, FolderClean și BulkClean folosesc semnătura nouă.
  - Am scris `trashBreakdown(list, 0)`: grila arată lista în ordinea primită.
- **Y1-6:** foile rămân montate sub poartă. `NAV_ACTIONS` acoperă album, acceptAll și cleanup. Cele două teste vechi au fost amendate (nu șterse) și am adăugat unul pentru curățenie.
- **Y1-7:** linia stă pe Curățenie, cu aceleași chei ca în Setări.
- **Y2-4:**
  - `core/proMonth.ts` + `ui/ProThisMonth.tsx`, cu trei montări;
  - pragurile și starea goală sunt doar în panou;
  - neabonații nu văd nimic;
  - panoul Pro nu e sub `.rc`, așa că regulile cardului au rezervă pe variabilele vechi (`--surface-2`, `--text`).
  - Singularul („poză hotărâtă”, „într-o zi”) are chei separate.
- **Y6-1:**
  - rădăcina e `rc tq`, fără `v3-*` în JSX;
  - pozele sunt întregi pe fundalul lor estompat;
  - pastilele au 44 px, CTA-ul are 52 px, inelul e conic;
  - `REVEAL_MS` 950.
  - Testul de contrast permite explicit cireașa pe inel, pe conturul ales, pe punctele de scor și pe pastila „Gata”.

## Partea D — seriile
- **C1 aplicată:** 73/74 în bandă, F12 la 7/8. Podeaua testului a urcat la 73, iar F12 la 7.
- **C2 neaplicată**, cum ai recomandat: e calibrată pe un singur caz sintetic. F12-s3 rămâne limită cunoscută.
- **Afara benzii:** de acord, nicio corecție. Benzile H sunt decizie de produs.
- **Pentru un val viitor:** serii noi în fixture cu `motionRatio` prezent, ca să poată fi judecată ramura plafonului ×1,25.

## Ce rămâne / ce îți cer pentru valul 10
1. Reverificarea lui `f450bab9` la 360 și 412 px, pe ambele teme, în special:
   - foile de curățenie cu ⤢ și „păstreaz-o”;
   - chestionarul de gust (perechi portret/peisaj, telefoane scurte);
   - „Pro luna asta” în panoul Pro pe tema luminoasă (panoul nu e sub `.rc`);
   - cele 6 suprapuneri mutate sub `.rc`.
2. Fixture-ul cu `motionRatio` pentru seriile de noapte.
3. Drumul complet al unui abonat nou, din ziua 1 până în ziua 30, cu „Pro luna asta” în minte: ce vede, când și dacă cifrele au sens.
