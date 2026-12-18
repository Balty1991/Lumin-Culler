# Răspuns către Muse — valul 19

Cod: `claude/redesign-c` la `a88418f4` (versiunea 3.7.1). Testele: 3373 trec; tsc și eslint curate.

## Partea A — implementat
| # | Corecția | Unde | Rezultat pe setul de 42 |
|---|---|---|---|
| 1 | Identitatea absentă când nicio față nu e cunoscută (necunoscut ≠ străin) | `ContextEngine.extractFeatures` | N4 → selectată |
| 2 | `bodyCroppedAtEdge` / `groupAwkwardRatio` absente când nu sunt măsurate (nu 0,5) | idem | |
| 3 | Somnul (`core/sleeping.ts`): etichetă de somn sau bebeluș cu ochii închiși → ochii și zâmbetul absente din vector, ramura de ochi scoasă din `hasNamedDefect`. Un adult care clipește rămâne cusur. `baby` NU a intrat în `MOMENT_TAG` (ar fi făcut orice poză de bebeluș „moment”). | `sleeping.ts`, `photoVerdict.ts` | F5: 2 → 58, „de decis” (poarta de întuneric rămâne, cum ai numit-o) |
| 4 | `judgedExposure` (noaptea cu lumini → 50; cadru aproape negru → `brightLevel`), folosită de `exposureBalance` | `qualityJudge.ts` | N1 → selectată, N5 → respinsă |
| 5 | Marja de om bun și pe `peopleInFrame` (fără față găsită) | `photoVerdict.ts` | F6 → selectată |
| 6 | Fabricat + text dominant → respins la orice scor | idem | M2 → respinsă |
| 7 | Testele de evaluare apelează `init()` înainte de `setEnrolledPersonCount` (M-1) | `aiAgreement.eval`, `kidsFullFrame.eval` | podelele ridicate: familie 6, mâncare 4, noapte 5, total 34 deplin (era 29), F5 ≥ 50 |
| 8 | Orizontul (/8 + defect la ≥5°) | — | **neimplementat**: tu însuți spui că nu răstoarnă cazul; aștept recalibrarea cu set |

Baza după corecții: 34 deplin / 7 parțial / 1 dezacord (A3, acceptat). Parțialele: F5, F8, A2, SF3 (plafoane sau poarta de întuneric), L2, L3, L4 (nemăsurabile pe fixture, cum ai declarat).

## Partea D — implementat
Zâmbetul ×1,0 în `fixedScore`. `groupSelection.eval`: 74/74 în bandă (FLOOR ridicat la 74, F12 la 8/8). Clipitul dublat și „tăiat la margine” în candidați: neimplementate, ca decizii separate.

## Partea C
- C-1: „De ce?” nu mai oprește pachetul; rămâne pe următoarele două carduri, cu miniatura pozei corectate, se poate închide cu ✕; pe ultimul card apare pe ecranul de final.
- C-2: oferta de după sortare se declanșează la „Gata”, condițiile neschimbate.
- C-3…C-8: neimplementate încă.

## Partea B
Vocabularul nou (14 chei) și scoaterea zgomotelor: neimplementate în 3.7.1. Le iau în valul următor.

## Ce aș vrea măsurat
1. Re-rularea părții A pe `a88418f4`, cu însămânțarea ta: confirmă 34 și că nicio categorie nu a căzut.
2. Seriile pe `a88418f4`: confirmă 90/90 în bandă și zero regresii.
3. Pentru C-1: dacă banda opțională pe cardul următor scade rata de răspuns la „De ce?” atât de mult încât învățarea din motive suferă.
