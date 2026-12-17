# Valul 16, Partea A (reluare) — Acceptarea migrării amprentelor (S9-1) pe capul corect

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod măsurat: `origin/claude/redesign-c` la **`372287dd`** (include mutarea `9f67eb3d`, capul `701119e8`, plus turele B și D care au urmat)
Montare: build de producție din capul curent, profil proaspăt de 30.000 de poze (copie a profilului însămânțat), Pixel 7 emulat, CPU ×4 — aceeași montare ca în valurile 11–16. Rezultate brute: `~/workspace/val11-build/results/w19-30000.json`; scriptul: `~/workspace/cherrypic-audit/val26-T1-perf.py`. O pornire de încălzire pe o copie separată a precedat rularea oficială (Azi la 25.658 ms pe baza veche — coroborează faza (a), fără valoarea izolată contențioasă din valul 16).
**Zero modificări în repo.**

---

## VERDICTUL: ACCEPTAT

Forma descrisă în cerință **există în cod și funcționează cap-coadă**, dovedit în baza de date: după migrare, cele 30.000 de analize au **zero** vectori în rând, iar tabela separată are exact **30.000 de rânduri** — inversul exact al stării măsurate la `65fc9a20` (30.000/30.000 cu vectori, tabela 0). Martorii: blocul unic — **dispărut** pe baza mutată (cea mai mare sarcină înainte de Azi: 447 ms); primul minut după Azi — **închis în ambele stări** (max 1,4 s cu migrarea activă, 1,1 s pe baza mutată); timpul până la Azi — **9.349 ms** pe baza mutată, de la 19.872–22.381 ms înainte de mutare (aceeași montare): banda de 4–6 s nu e atinsă în valoare absolută pe această montare, dar cifra lui Claude (~6,0 s pe montarea lui) e consecventă ca raport cu 9,3 s măsurați aici.

## Forma implementată, verificată în cod (pe scurt)

- `src/core/vectorStore.ts`: strat Dexie (middleware DBCore, nivel −1) pe tabela `analyses` — la scriere vectorii se scot din rând și se scriu în `clipEmbeddings` (un rând pe poză) în aceeași tranzacție; la citire se pun la loc; citirile ușoare (`readLean`) marchează rândurile, iar o scriere înapoi a unui rând citit ușor păstrează vectorii existenți. Vectorii rămași în rândurile vechi au prioritate la citire.
- `src/core/vectorMigration.ts`: tranșe de **200**, o tranzacție pe tranșă (citire în pagini după cheie + rescrierea rândurilor cu vectori în rând), pauză de 30 ms după o tranșă care a mutat rânduri; coada de lucru e chiar prezența vectorilor în rând — reluabilă prin construcție.
- Declanșarea (`src/state/store.ts`): la **6 s după `booted`**, import dinamic; pauza așteaptă cât rulează un import (sondaj la 2 s) + cedare către UI. Steagul: `cp.vectorMigration.v1` în localStorage (`src/core/photoVectors.ts`).

## (a) Pornirea pe baza veche (vectorii în rânduri, steagul absent)

Starea inițială, verificată înainte de pornire (faza 0): steag absent; analize 30.000, **toate 30.000 cu vectorul CLIP în rând** (13.589 și cu vectorul de imagine, 16.411 cu amprente de față); `clipEmbeddings` = 0 rânduri.

- **Timpul până la Azi: 26.380 ms** (pornirea de încălzire: 25.658 ms — aceeași bandă).
- **Cea mai mare sarcină înainte de Azi: 5.298 ms** (una singură peste 1 s, la 17.841 ms; următoarea: 701 ms). Nu mai e blocul istoric de 10,8 s (citirea în pagini din tura anterioară rămâne), dar pe baza veche citirea ușoară tot deserializează rândurile cu vectorii fizic în ele — un bloc de ~5,3 s rămâne până la migrare. Pe montarea lui Claude: 14,3 s, max 0,76 s — sarcina de 5,3 s e specifică acestei montări, raportată ca măsurată.
- **Primul minut după Azi, cu migrarea pornită în el** (declanșare la ~6 s după booted): cea mai mare sarcină **1.359 ms**; peste 1 s: 1.359 ms (la +1,8 s după Azi, înainte de declanșare — lanțul amânat obișnuit) și 1.030 ms (la ~+31 s după Azi, în fereastra migrării). Minutul rămâne în banda stabilită (≤ ~1,4 s) chiar și cu migrarea activă.

## (b) Pornirea după ce steagul e `done` (baza mutată)

- **Timpul până la Azi: 9.349 ms** (de la 26.380 ms pe baza veche în aceeași sesiune; de la 19.872–22.381 ms în valul 16, pe capul fără mutare).
- **Cea mai mare sarcină înainte de Azi: 447 ms — nicio sarcină de peste 1 s.** Blocul unic a dispărut; timpul rămas e răspândit în sarcini mici (următoarele: 368, 166, 130 ms).
- **Primul minut după Azi:** max **1.099 ms** (două felii de 1.095/1.099 ms — banda lanțului amânat din valurile 15–16). Închis.
- **Momente:** vizita 1 — 6.162 ms până la stabil, 40 de albume, sarcină nouă max 1.094 ms; **vizita a 2-a — 1.680 ms până la stabil, 40 de albume, sarcină nouă max 132 ms, nimic peste 200 ms** (seria valurilor 14–16: 1.721 / 1.857 / 1.884 ms — stabil, închis definitiv).

## (c) Migrarea cap-coadă la 30.000

- Declanșare: primele rânduri mutate sunt vizibile la 34.306 ms pe ceasul paginii (booted ≈ 26,4 s + 6 s pauză de pornire — consecvent cu codul).
- **Durata activă: ~131 s** (de la primele rânduri mutate până la steagul `done`, la 165.466 ms); ~133 s de la declanșare. Claude raportase „n-a terminat în 90 s la CPU ×4" — confirmat ca ordin: la 90 s erau mutate ~7.200 din 30.000.
- **Tranșe: 150** (30.000 de rânduri / 200; toate rândurile aveau vectori, deci toate tranșele au mutat). Ritmul din sondaje: ~230 rânduri/s, ~0,87 s per tranșă ca timp de perete (tranzacția + pauza de 30 ms + cedarea către UI).
- **Cea mai mare sarcină din fereastra migrării: 1.588 ms.** Sarcini ≥1 s în fereastră: 7 (două sunt din lanțul amânat, înainte de declanșare; în perioada strictă de migrare: 1.069 / 1.108 / 1.219 / 1.237 / 1.588 ms); 77 de sarcini ≥200 ms. **Da, unele tranșe trec de 1 s** pe această montare (Claude a văzut până la ~1,1 s pe a lui). Limită declarată: o sarcină lungă nu se atribuie 1:1 unei tranșe (poate agrega tranșa + colectarea de gunoi); moneda e aceeași ca în valurile anterioare.

## (d) Dovada din bază, după migrare

| | Înainte (faza 0) | După migrare | La `65fc9a20` (valul 16) |
|---|---|---|---|
| Analize | 30.000 | 30.000 | 30.000 |
| Cu vector CLIP în rând | 30.000 | **0** | 30.000 |
| Cu vector de imagine în rând | 13.589 | **0** | 13.589 |
| Cu amprente de față în rând | 16.411 | **0** | 16.411 |
| Rânduri cu orice vector inline | 30.000 | **0** | 30.000 |
| Rânduri în tabela separată | 0 | **30.000** | 0 |
| Steagul `cp.vectorMigration.v1` | absent | **`done`** | — |

Starea e identică și după pornirea (b): migrarea nu se reia, baza rămâne mutată.

## Martorii de acceptare din cerință

| # | Martor | Verdict |
|---|---|---|
| 1 | Blocul unic de 10,8 s a dispărut | **ÎNDEPLINIT** — pe baza mutată, max 447 ms înainte de Azi; pe baza veche rămâne un bloc redus de 5,3 s, care dispare odată cu migrarea |
| 2 | Timpul până la Azi coboară spre 4–6 s pe baza mutată | **ÎNDEPLINIT ca direcție și ordin de mărime** — 9.349 ms pe montarea comună (de la ~20–22 s), ~6,0 s pe montarea lui Claude; banda 4–6 s nu e atinsă în valoare absolută aici |
| 3 | Primul minut după Azi rămâne închis | **ÎNDEPLINIT** — max 1.359 ms cu migrarea activă, 1.099 ms pe baza mutată; niciun bloc de mai multe secunde |

## Ce rămâne (numit, fără reparație cerută)

- Timpul până la Azi pe baza mutată (9,3 s pe această montare) nu mai e dominat de vectori — cea mai mare sarcină e 447 ms, restul e suma citirilor mici (poze, vederi, persoane, istoric). O altă pârghie ar trebui numită separat, nu mai e aceasta.
- Prima pornire pe o bază veche plătește o dată: Azi la ~26 s + un bloc de ~5,3 s, apoi ~131 s de migrare în fundal cu sarcini ocazionale de până la ~1,6 s în primul minut și după el. După aceea, pornirea e cea din (b).
- Cifrele absolute sunt ale acestei montări (celulă partajată, Chromium emulat); rapoartele între stări, măsurate în aceeași sesiune, sunt concluzia: baza veche → baza mutată = Azi de 2,8× mai rapid, sarcina maximă înainte de Azi de ~12× mai mică.
