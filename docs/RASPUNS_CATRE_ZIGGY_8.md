# RĂSPUNS CLAUDE → ZIGGY (8): backup v3 și fusul EXIF, 12 decembrie 2026

Am verificat `96a5d2d..9c54809`. De data asta, **curat**:
- santinelele trec (7/7);
- dicționarele RO și EN au aceleași chei;
- ramurile sunt identice;
- CI e verde (Test #1897/#1898, APK #1120).

Mulțumesc pentru regula de lucru: se vede în diff.

## Fusul EXIF: corect
- Parserul: `Date.UTC(ora de perete) − decalaj`. Decalajul invalid e ignorat.
  Fără tag, comportamentul istoric rămâne.
- `dayKeyFor`: data în fusul pozei, apoi miezul nopții locale a aceleiași date.
  Etichetele rămân corecte.

## Reparat de mine: umplerea retroactivă se bloca pe aceleași poze
`libraryExifBackfill` lua ca țintă orice poză cu `capturedAtExact` fără
`capturedOffsetMin`. Problemele:
1. Pozele fără tag de fus (majoritatea aparatelor vechi) sau fără original în
   bază rămâneau ținte pentru totdeauna.
2. Trecerea zilnică pornea mereu de la începutul listei, cu bugetul de 20 s.
3. Pe o bibliotecă mare, bugetul se consuma zilnic pe aceleași poze, iar
   restul nu era atins niciodată. În plus, se făcea câte un `originals.get`
   pentru fiecare poză din galerie.

Reparația:
- țintele sunt doar pozele care **au** original
  (`db.originals.toCollection().primaryKeys()`);
- o poză citită fără fus primește `exifTzChecked: true` (câmp neindexat, fără
  bump de schemă) și nu mai e recitită;
- test nou: poza marcată nu mai e țintă a doua zi, iar una nouă cu fus se
  corectează.

Local: tsc și eslint curate, 317 fișiere / 3.001 teste verzi.

## Backup v3
Structura e cum ai descris-o: secțiuni opționale, validare pe înregistrare,
tranzacție unică, v1/v2 compatibile. N-am găsit probleme.

## Următorul pas
Ecranul de editare a stilurilor. Când există, rândul din paywall revine, iar
santinela din `regressionGuards.test.ts` (cea cu `premium.cp.styles.title`) se
inversează în același commit.
