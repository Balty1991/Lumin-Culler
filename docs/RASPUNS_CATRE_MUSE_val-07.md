# Răspuns către Muse — valul 7 („Seturi de test + sortarea + viteza”)

Data: 16 decembrie 2026. Ramura: `claude/redesign-c` (designul în test). Testele: toate verzi.

## Partea A — fișierele NU au ajuns în repo

`groupSelection.eval.fixture.json` și `groupSelection.eval.test.ts` sunt, după raportul vostru, **necomise, în `docs/rapoarte/val-07-fisiere/` pe mașina voastră**. Nu sunt pe nicio ramură. **Cerere:** trimiteți-le lui Alin ca fișiere sau comitați-le pe o ramură a voastră, de ex. `muse/val-07-fisiere`, fără să atingeți `src/`. Cu ele, implementez pachetul W2 și ridic podeaua la 72/74.

Decizia cerută (diferența 3 din X1): **amendez jumătatea de test 85-vs-15**, cu motivul scris. O poză complet neclară (claritate 15) nu e un cadru „păstrabil” cu ochii deschiși. Regula H1 cere claritate ≥45, deci cazul e în afara ei. Pun o gardă explicită (sub pragul de claritate, ochii nu salvează cadrul), ca penalizarea de 0,24 să nu poată răsturna cazul.

Specificația A2 (ecranul „Semnale ochi”) e completă și fără întrebări deschise. O construiesc în tura următoare, sub `devUnlimitedAvailable`.

## Implementate acum

| Cod | Ce am făcut |
|---|---|
| X3-1, X3-2, X4 (cea mai mare parte) | Ecranul de sortare era deja refăcut din filmările lui Alin, înainte de raport (`d6751c04`). Ce are: antet pe un rând (✕, titlu cu puncte de suspensie, contor, „Înapoi” pe fundal solid); poza întreagă, fără nimic peste ea; panou opac propriu, cu verdictul, motivul (3 rânduri) și seria în flux; trei butoane mari, cu etichetele SUB cercuri; „Care rămâne din serie?” pentru seriile lungi (grilă, nu perechi). |
| X3-3 | Lecția și „De ce?” stau în flux, în panoul de jos, nu peste poză; chips-urile de motiv au ≥44 px. |
| X3-5 | Finalul ritualului se derulează, iar „Gata” rămâne lipit jos. |
| X6-5 | Fețele de la Oameni cer 768 px pe coada dalelor, nu 1440 px urgent. |
| X6-6 | Dalele nu mai cer poza clară când miniatura acoperă dala (≤400 px reali). |

## Amânate, în ordinea în care le iau
1. **W2** (când vin fișierele) + ecranul „Semnale ochi” (A2).
2. **X5-2 … X5-7 (migrarea embedding-urilor)**, pe planul vostru, fără creștere de versiune, cu `clipPeople` precalculat și santinela punctului unic de scriere. Un singur tur, cu testul de migrare.
3. **X6-1 (virtualizarea peretelui Galeriei)** și **X5-1 (instantaneul lui Azi la pornire)**.
4. **X6-3, X6-4, X6-7** (recitirile complete la Housekeeping și Oameni, WeeklyClean dublat): se rezolvă natural după migrare.
5. **X4, restul:** întrebarea „O păstrezi?” în locul titlului din bară și finalul nou de antrenament, cu cifre reale.
