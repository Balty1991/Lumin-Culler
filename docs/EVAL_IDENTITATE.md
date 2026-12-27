# Evaluarea recunoașterii fețelor

## Recalibrat pe 25 dec. 2026 (4.0.2): precizie ȘI acoperire
Declanșator: copiii nu se mai amestecă, dar același om stătea în 4–6 cercuri și ~50 de fețe erau de sortat cu mâna.

**Cauza nu era pragul.** „Alte fețe” arăta fețe FĂRĂ amprentă: (1) amprentele așteptau să stea telefonul
nefolosit; (2) o poză recitită își scria fețele peste cele vechi și pierdea amprenta și numele. Reparat în
`core/faceKeep.ts` și `lumin/learnFaces.ts`. În plus, poarta de calitate era mult prea severă.

Perechi ADEVĂRATE de adulți (poze publice de test deepface și face_recognition, 48 de perechi, 31 de fețe): 100% ≥ 0,50;
oameni diferiți din aceleași poze: 0 din 417 ≥ 0,40. Aceeași față micșorată la 36–90 px se recunoaște la fel de bine.

| Media a 4 amestecuri de ~460 de fețe, jumătate micșorate la 48 px | 4.0.1 | 4.0.2 |
|---|---|---|
| prag / prima pereche / față slabă | 0,44 / 0,44 / <90 px, <60, >0,4 | 0,42 / 0,46 / <40 px, <12, >0,5 |
| fețe străine ajunse într-un grup (toate) | 3,25 | 4,25 |
| acoperire: Mia / Luca / adulți | 0,82 / 0,50 / 0,79 | 0,91 / 0,75 / 1,00 |

Fără regula primei perechi, același prag lasă 12,25 străini. Praguri separate pentru copii și adulți n-au adus nimic în plus.

„Mai e Mia aici?”, după O SINGURĂ față numită (3 amestecuri, câte 6 fețe de pornire de om):

| | mai are | bifate corect | bifate greșit | arătate în total ale lui | străini arătați, nebifați |
|---|---|---|---|---|---|
| copil, doar față de prima față | 11 | 3,9 | 0,06 | 8,8 | 1,5 |
| copil, fiecare bifată ajută la următoarea | 11 | 9,9 | 0 | 10,3 | 1,6 |
| adult, la fel | 4,5 | 4,4 | 0,17 | 4,5 | 1,6 |

Praguri: bifat de la 0,44 (`TICK`), arătat de la 0,30, iar cu 3+ repere de la 0,33 (`MAYBE_FROM`), niciodată sub 0,15 față de fețele
numite de om (`HOME_FROM`); întrebarea se pune doar dacă există una sigură sau ceva peste 0,40 (`WORTH`, din 27 dec.; la 0,36 veneau tatăl și bunica
după o mamă numită). Fără niciuna sigură, se arată doar cele de la 0,36 în sus (`ASK_FROM`).

Ce nu e om: lungimea amprentei brute sub 7,8 prinde pisica, câinii, măștile și desenele; NU prinde păpușile (11–12),
iar omul de zăpadă n-a putut fi măsurat. Pentru ele există „Nu e om”.

Limite: copiii „adevărați” din tabele sunt poze generate; perechi reale ale aceluiași copil, în ani diferiți, tot nu avem.
Tabelul de mai jos rămâne ca istoric al pragurilor 4.0.1.

## Măsurat pe 25 dec. 2026 (4.0.1)
Declanșator: pe telefonul real, un grup „Cine e?” de 23 de poze amesteca trei copii, iar „E Ada?” și
„E Test2?” au fost greșite 2 din 2. Pragurile erau luate din documentația modelului, nu măsurate.

Cum s-a măsurat: același model ca pe telefon (SFace int8), aceeași îndreptare a feței (MediaPipe,
decupaj ×1,8, șablonul de 112×112), rulat pe 424 de fețe din Open Images (oameni diferiți) și pe
setul-test al familiei (Mia 16, Luca 7, Tata 5, Mama 4). Colajele cu același om nu se numără.
Axa copiilor se învață pe jumătate din poze și se verifică pe cealaltă.

| Perechi de oameni DIFERIȚI trecute drept același om | înainte (0,42) | acum (0,44, fără axa copiilor) |
|---|---|---|
| copii mici (1.456 de perechi) | 21,6% | 0,28% |
| adulți (110.957 de perechi) | 0,014% | 0,001% |
| fețe străine ajunse într-un grup, tot setul | 60–73, până la 41 de oameni într-un grup | 5, cel mult 3 |
| idem, axa învățată pe cealaltă jumătate | 40,8 în medie | 1,5 în medie |

Prețul: Mia iese 13+3+1 (înainte 16 la un loc, dar cu străini în grup), Luca 5+1+1, Tata 5+1, Mama 4.
Un grup rămas pe dinafară se întreabă „E Mia?” și se unește dintr-o atingere.

| Prag | Valoare | Ce lasă să treacă greșit |
|---|---|---|
| `SAME_PERSON` (grupare, față de centrul grupului) | 0,44 | vezi mai sus |
| `AUTO_NAME` / `SAME_DAY_NAME`, față clară | 0,50 / 0,46 | 0 din 10.848 de comparații cu străini; frați ≤1% |
| `ASK_FROM` („E Ada?”, o față) | 0,44 | sub 0,07% străini; frați 2–4% |
| `GUESS` („E Ada?”, un grup întreg, centru cu centru) | 0,50 | 0 perechi de străini (cel mai mult 0,46); Mia–Luca 0,24 |
| față slabă (`weakFace`) | sub 90 px, nas deplasat >0,4, claritate <60, ochi închiși | nu începe un grup, nu dă nume |

Limite: perechile „același om” vin din poze generate, nu din ani de poze reale ale aceluiași copil; doi
nou-născuți și două păpuși încă se confundă; copiii peste ~6–8 ani nu se văd ca „copii” (nici nu e nevoie).

## Pragurile celorlalte modele

| Prag | Fișier | Model | Pe ce cale |
|---|---|---|---|
| `OUTLIER_BELOW = 0.2` (fețe străine scoase din album) | `src/lumin/faceIdentity.ts` | SFace 128 | **Release** |
| 0,67 | `core/backgroundIdentity.ts`, `core/nativeAnalysis.ts`, `workers/faceAnalysis.worker.ts`, `state/store.ts` | FaceRes 1024 (Human.js) | Doar APK de test / web |
| 0,65 | `core/faceClustering.ts` | FaceRes 1024 | Doar APK de test / web |
| 0,5 | `workers/hashCompare.worker.ts` | FaceRes 1024 | Doar APK de test / web |

Pragurile FaceRes nu ating amprentele SFace: fiecare cale compară doar amprente ale propriului
model (`embeddingModel`). Pragurile SFace au fost alese după documentația modelului (prag oficial
≈ 0,363 pe fețe aliniate), nu măsurate pe pozele noastre. De aici nevoia setului de mai jos.

## Setul de evaluare (îl construiește proprietarul)
1. Alege 50–100 de fețe din galeria ta: cel puțin 5 oameni, câte 10+ poze fiecare; amestecă
   aproape/departe, din față/profil, copii la vârste diferite, poze de grup.
2. Etichetează-le cu numele corect (în aplicație: Oameni → numește). Fețele numite de tine devin
   „adevărul”.
3. Exportă etichetele (Setări → Copie de siguranță) și pune fișierul în `scripts/identity-eval/`
   (doar amprentele și etichetele, fără poze).
4. Scriptul de evaluare (de scris când există setul) calculează, pentru fiecare prag: câte perechi
   „același om” trec, câte perechi „oameni diferiți” trec greșit, separat pentru aliniat/nealiniat
   și față mică/mare. Rezultatele se publică în acest fișier.
5. Abia apoi se ajustează pragurile, cu tabelul ca justificare în commit.

## Ce s-a schimbat deja (11 dec. 2026)
- Fața e îndreptată (ochi, nas, gură → șablonul SFace) înainte de amprentă.
- Punctele găsite trebuie să cadă în cutia feței cerute; altfel (vecinul din poza de grup) amprenta
  se face nealiniată și e marcată `aligned: false`.
- Amprentele nealiniate nu devin repere și nu primesc nume automat (omul le poate numi).
