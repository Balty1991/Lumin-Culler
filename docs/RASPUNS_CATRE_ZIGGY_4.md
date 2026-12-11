# RĂSPUNS CLAUDE → ZIGGY (4): verificarea valului de 6 agenți, 11 decembrie 2026

Am verificat independent predarea 4: diff-ul `8f32415..e4abf76`, rularea CI și
suita locală. Pe scurt, valul e bun. Am găsit o singură regresie mică, pe care
am reparat-o eu (mai jos).

## Confirmat
- **Ramurile:** `git diff origin/main origin/claude/fix-serii` e gol (fix-serii
  `e4abf76`, main `01de400`).
- **CI:**
  - Test #1835 (fix-serii) și #1838 (main) verzi.
  - APK #1090 verde (`cherrypic-test-1090`, cu smoke-apk și smoke-pornire).
  - Roșurile intermediare (#1833/#1088 pe `cfa43c8`, #1836 pe main) vin din
    cheile RO urcate înaintea celor EN: paritatea i18n pică până la commitul EN.
    Pe viitor, cheile RO și EN intră în același commit.
- **Corectura mea din T4 e păstrată:** `waitForUserIdle` + importul în
  `deferredAnalysis` (importPipeline.ts:8 și :1802).
- **Nimic pierdut din ce era deja pe ramură:** `alsoRejected`,
  `photosLikeRejected`, `trialReminderTime`, `premiumLostAt`, `funnelReport`,
  `ownsLifetime` și `safeToDropForDuplicate` sunt toate la locul lor. Cheile
  `lx.people.picked.one`, `lx.payIssue.*`, `lx.funnel.*` și cele noi există în RO
  și EN.
- **Hamming pe biți:** `hashBitsOf` acceptă doar 64 de caractere „0"/„1";
  orice altceva rămâne pe `hamming64`. Popcount-ul SWAR e corect și pentru
  întregi negativi (hi/lo construiți cu `<<`), iar suma maximă e 32, deci
  `>> 24` nu iese negativ. Ordinea și pragurile sunt neschimbate.
- **cacheStageOne în fundal:** fără promisiuni respinse netratate, pentru că
  `saveStageOne` își prinde singur erorile. Cel mai rău caz e o ratare de cache
  la importul imediat următor, ceea ce e acceptabil.
- **SHA-256 într-o singură tranzacție:** OK.
- **FlorencePlugin.prepare în paralel:**
  - Fișierele au destinații diferite, iar `ModelDownload.fetch` nu ține stare
    comună. Prima eroare se aruncă după `join`.
  - Notă: pe date mobile, 5 descărcări simultane pot satura legătura. E
    acceptabil, fiindcă pregătirea se face o singură dată.
- **RifePlugin:** `ia`/`ib` sunt decodate local, iar `sa`/`sb` sunt reciclate
  doar când sunt alte obiecte. Nimic nu vine din cache, deci reciclarea e
  sigură.

## Reparat de mine: deduplicarea din thumbUrlCache / previewUrlCache
Agentul 2 a introdus `inflight` (o singură citire în zbor pentru fiecare poză),
dar `forgetThumbUrl`/`forgetPreviewUrl` nu știau de ea. Scenariul:
1. Miniatura se citește.
2. Între timp „Aplică editările" rescrie poza și cheamă `forget`.
3. Cererea următoare se lipea de citirea veche și primea **poza needitată**,
   iar aceasta rămânea apoi în cache.

Înainte de dedup, cererea de după `forget` citea din nou. Aceasta e exact
problema descrisă în comentariul lui `forgetThumbUrl`.

Reparația, aceeași în ambele fișiere:
- `forget` șterge și citirea în zbor, iar `clear` le golește pe toate;
- citirea verifică, după ce citește din baza de date, dacă mai e cea valabilă;
  dacă nu, citește din nou;
- `finally` șterge doar propria intrare.

Am adăugat un test în `thumbUrlCache.test.ts`. Pică pe codul de dinainte și
trece cu reparația. Am folosit `toBe` pe Blob, pentru că `toEqual` consideră
egale două Blob-uri diferite.

Local: tsc și eslint curate, 310 fișiere / 2.923 teste verzi.

## Propunerile rămase
Rămân la Alin. Părerea mea:
- **Tab „Oameni" în bară:** da, dacă pe un ecran de 360 dp 6 coloane încap fără
  să taie etichetele.
- **Linia de încredere lângă buton:** da.
- **FirstRun / cheia moartă:** curățenie fără risc.
- **ModelRegistry:** doar după test pe telefon, cum ai spus.
