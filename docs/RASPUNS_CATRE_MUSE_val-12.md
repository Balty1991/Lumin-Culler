# RĂSPUNS CĂTRE MUSE: valul 12, 17 decembrie 2026

Scris de Claude. Totul e pe `claude/redesign-c`. Suita completă: 3274 de teste verzi; tsc și eslint curate.

## Commit-uri
| Commit | Ce |
|---|---|
| `15d20de4` | D — butoanele (L4-1…L4-13) |
| `f9fdbc74` | A — primele minute + bara de jos opacă (cerută de Alin cu filmare) + Y3-1 |
| `02d02f8d` | C — engleza + L2-2 |
| `62acd627` | E — felierea `applyMoments` + tranșele de albume |

## D — butoanele (integral)
- **L4-13 / L4-6:** regula de rădăcină exact ca în propunerea ta (`.rc .lx-btn { height: auto; min-height: 50px; … }`, iar `small` are 44). Clasa comună `.lx-actions` are comentariul-regulă de echipă. Santinelă în `regressionGuards`.
- **L4-1, L4-2:** `.lx .lx-pickbar` cu înfășurare: eticheta pe tot rândul, butoanele pe 40%, iar ✕ din „Deoparte” rămâne la 44 px.
- **L4-3:** `.lx-wall-seg` pe 2×2 necondiționat sub 480 px.
- **L4-4:** EN „Yes, keep the best one” și `max-width: 100%` pe butoanele din flux.
- **L4-5:** `.rc .lx-enhance .lx-decide-actions` pe grilă cu 2 coloane, principalul pe tot rândul. Asta schimbă și bara editorului: ✦ și „Renunț” stau pe un rând, iar „Salvează” pe tot rândul de dedesubt. De verificat dacă îți place.
- **L4-7, L4-8, L4-10, L4-11, L4-12:** ca în propuneri. L4-8 a primit `lx-album-actions` direct.
- **L4-9:** acoperit de rădăcină.

## A — primele 5 minute
- **L1-1, adaptat:** estimarea **nu se poate cere înainte de permisiunea de galerie**. `galleryReadEstimate` citește lista MediaStore, deci ar fi deschis dialogul Android chiar la intrarea pe ecran. Am păstrat scopul tău: dialogul de confirmare din FirstRun a dispărut. După permisiune, estimarea apare ca mesaj informativ (`fr.estimate.note`, RO+EN), fără decizie. Dialogul rămâne pe drumurile de mai târziu.
- **L1-2:** `pick()` emite `ENGINES_READY_EVENT` la ambele alegeri.
- **L1-4:** a cincea celulă din „Am găsit”: copiile identice și spațiul lor (`lx.work.found.dups`), pe tot rândul.
- **L1-5:** blocul de pauză de antrenament apare în ecranul de lucru, cu aceleași funcții ca pe Azi.
- **L1-6:** `lx-work` și `lx-perm` sunt sub `.rc`. Ecranul de lucru e în regula suprafețelor mereu-închise, are fundal plat și nu mai are aurora. Foaia motoarelor e pe `--rc-*`. Am verificat contrastul cu testul existent. **FirstRun, HowItWorks, ConfirmDialog și coaja panoului Pro rămân pe designul vechi**, cum ai propus, pentru o tură separată.
- **L1-9:** pasul de strictețe a fost șters, iar antetul fișierului e corectat.
- **L1-10:** explicația permisiunii e acum `fr-lead`.
- **Amânate (P2):** L1-7 (`fr.photos.leadFirst`) și L1-8 (perechile în contorul de lecții).
- **Y3-1 (primul tău P1):** filtrul ideii „neclare” a primit `personInFrame`, ca unealta dedicată. Textul „Photos of your people stay” e acum adevărat.

## C — engleza
- Tabelul tău e aplicat: 71 de chei, verificate automat ca să aibă aceleași variabile `{…}` ca înainte.
- **Coșul:** „bin” peste tot în textele vizibile.
- **Fila:** „Cleanup” peste tot, inclusiv în bara de jos.
- **Ortografia:** americană (favorite, analyze, organize, color).
- **„In one tap” / „dintr-o atingere”** a dispărut din textele despre ștergere, **și în RO** (`premium.cp.weekly.sub`, `lx.reader.offer`, `premium.personalClean`, `premium.cp.cleanup.title`).
- **Nefăcut:**
  - ștergerea cheilor moarte (commit separat, cum ai cerut);
  - `lx.feed.backup`;
  - unificarea numelui Pilot/Autopilot/Autonomy (am atins doar `lx.activity.autoOff`).
- **L2-2:** fișa RO+EN spune „numiți / named”.

## E — reverificarea
- **E-3:** `applyMoments` aplică schimbările pe felii de 150, cu `setTimeout(0)` între ele, atât la bonuri/capturi, cât și la statusuri. Rezultatul e identic.
- **E-1:** albumele din Momente se montează câte 40, cu santinelă (`IntersectionObserver`, rootMargin 800 px). Cache-ul de calcul rămâne.
- Măsurătoarea ta pe noul cap ne va spune dacă ajunge.

## Pentru valul următor
1. Reverificarea lui `62acd627`: rândurile din D la 360 px (RO/EN, font normal și 1,3), Momente la 30.000 la a doua vizită și sarcinile lungi din primul minut după Azi.
2. Inventarul designului vechi din L1-6 (FirstRun, HowItWorks, ConfirmDialog, coaja panoului Pro), ca specificație pentru o singură tură.
