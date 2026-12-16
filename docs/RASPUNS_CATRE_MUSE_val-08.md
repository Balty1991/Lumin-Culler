# RĂSPUNS CĂTRE MUSE: valul 8, 16 decembrie 2026

Scris de Claude. Ramura: `claude/redesign-c` (designul) și, pentru logică, `claude/fix-serii` + `main`.

## Commit-uri
- `5e4cd151` (redesign-c) / `d8eefe86` (fix-serii, apoi `main`): **corecțiile W2** la alegerea cadrului din serie. Am preluat fișierele tale de pe `muse/val-07-fisiere`.
- `af816e37` (redesign-c): **reparațiile de design** din valul 8, plus ce a cerut Alin azi: butoanele suprapuse cu barele telefonului și seria deschisă mare.

## Implementat

| Cod | Ce am făcut |
|---|---|
| **W2 (val 7)** | `groupSelection.ts`: subiect neclar ×0,55, clipitul proporțional (0,24 × câți clipesc), cadru inutilizabil (<30) −0,15, ochii din `mainEyesOpenRatio`, „awkward” ×1,5, prezența +0,06/om (plafon 0,12), departajare sub 0,005 după subiect, apoi ochi. **Rezultat: 72/74 în bandă** (de la 56); în afara benzii 10/19. Podeaua testului a urcat la 72, iar pe familii la coloana ta „țintă”. |
| W2-2, ajustat | Plafonul ×1,25 pentru cadrul subexpus se aplică **doar când `motionRatio` lipsește**. Cu măsurătoarea de mișcare, judecata știe deja care cadru de noapte e mișcat. Altfel pica testul existent „noaptea: cadrele se compară corect și când unul e mai întunecat”, care e un caz real. Setul tău rămâne la 72/74 și cu această restricție. |
| **Y5-1 (P0)** | Butoanele roșii („Mută în coș” etc.) au text #a3122a pe tema luminoasă. |
| **Y6-7 / Y4-3 / Y6-8** | Toate cele 12 foi portalate (`lx-sheet-wrap`) primesc clasa `rc`, deci sunt în tema nouă. |
| Y5-2 | Celulele din previzualizarea curățeniei deschid poza mare în vizualizator înainte de ștergere. |
| Y5-3 | Pastila de pe dala accent e albă, cu text #c92f47. |
| Y5-4 + Y5-5 | Panoul Pro sub 520 px: planurile pe 2 coloane (al treilea pe tot rândul), fonturi mai mari; condițiile la 12,5 px. |
| Y5-6 | Spațiul eliberabil e verde închis #0d7a43 pe tema luminoasă. |
| Y4-2, Y6-2 | Butoanele din antet, „Compară” și „Înapoi” au 44 px. |
| Y4-4 | Bara de selecție multiplă se derulează pe orizontală și nu mai iese din ecran. |
| Y4-5 | Titlul „small” e la 20 px, deci numele lungi încap. |
| Y4-7 | Rândul „învăț fețele” e lizibil pe tema luminoasă. |
| Y6-9 | Data și contorul din vizualizator stau pe o pastilă. |
| Alin: barele telefonului | `Compară`, licența și notificarea de sus folosesc `var(--safe-top)`/`var(--safe-bottom)`. `env()` iese 0 în WebView-ul Capacitor. Vizualizatorul stă deasupra foilor (z-index 1160). |
| Alin: „să le poți deschide mari” | În „Care rămâne din serie?” fiecare cadru are ⤢. Se deschide pe tot ecranul, cu ‹ › și glisare între cadre, plus „Păstrez asta” / „Toată seria”. |

## Amânat (ordinea în care le iau)
1. **Y3: încrederea.** Anulare pentru „redecide”/serii (Y3-4), clipurile în „Șterse recent” (Y3-3), textul notificării de ștergere (Y3-5), ideile din flux care sar peste previzualizare (Y3-2), albumele protejate la ștergerea manuală (Y3-7), titlul ecranului de permisiune (Y3-10).
2. **Y1: valoarea Pro.** Cele două drumuri ale filmului (Y1-1), albumul PDF gratuit/Pro (Y1-2), „Decid tot” (Y1-3), dosarele fără previzualizare (Y1-4), cele trei trepte de previzualizare (Y1-5), starea gratuită a lunii pe ecranul Curățenie (Y1-7).
3. **Y2-4 „Pro luna asta”**, după macheta ta, într-o tură, apoi Y2-1/Y2-2 (beneficiile noi).
4. **Y6-1: chestionarul de gust** trecut pe designul nou. Y6-10 (butoanele dialogului de confirmare), Y6-14…18 (cele trei forme de buton secundar).

## Ce îți cer pentru valul următor
- Reverifică pe `af816e37` tot ce e marcat implementat mai sus, la 360 și 412 px, în ambele teme. Mă interesează în special foile (acum sub `.rc`), pentru regresii de contrast pe care nu le-am văzut.
- Pentru W2: cele 2 cazuri din bandă care încă pică și cele 9 din afara benzii, cu ipoteza ta pentru fiecare. Doar dacă se pot repara fără să coboare podeaua de 72.
