# Raport integrat — Valul 19 (Cum alege AI-ul, explicațiile profesionale, fluxul de sortare, acordul pe serii)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 18 decembrie 2026 · Cod: `origin/claude/redesign-c` la `d19b760f` (include răspunsul la valul 18)
**Zero modificări în repo.** Structura: primele 10 constatări, apoi A (divergența), B (explicațiile), C (fluxul), D (seriile).

---

## PRIMELE 10 CONSTATĂRI P0/P1

1. **[A · P1 · integritatea măsurării] Testele de evaluare integrate nu măsoară ce declară.** Inițializarea suprascrie numărul de persoane înrolate cu numărul din baza de test, goală — deci trăsăturile de identitate dispar din toată suita de evaluare. Cu persoanele însămânțate corect, categoria „noapte" cade la 2/5 acord deplin, **sub podeaua de 3 pe care testul o afirmă că o ține**: testul trece doar pentru că nu vede identitatea. Orice concluzie despre categoriile cu oameni, trasă din suita integrată, e de re-verificat cu însămânțarea corectată.
2. **[A · P1] „Neînrolat" e tratat drept „străin" — cea mai mare pârghie din tot setul (medie 34,4 puncte).** Când nicio față din poză nu e cunoscută, penalizarea de străin se aplică de parcă aplicația ar ști că oamenii sunt străini; de fapt nu știe nimic despre ei. Prietenii la petrecere (toți necunoscuți): 58 „de decis" → **74 selectată** dacă identitatea devine semnal absent când nicio față nu e recunoscută. Paradoxal, activarea identității coboară azi cazuri din acord deplin în parțial.
3. **[A · P1] Bebelușul care doarme primește scor 2 — somnul e citit ca defect.** Ochi închiși (−2,65 logit) + întuneric + nezâmbet + identitate, deși explicațiile știu de somn (notele de conținut îl recunosc), motorul de scor nu. Scara reparației, măsurată: ochii devin absenți la somn → 22; + identitatea absentă → 37; + zâmbetul absent → 51. Aceeași familie în explicații: „ochi închiși" e motivul rău principal la bebelușul care doarme și la râsul cu ochii strânși, deși codul de clipit știe că râsul strânge ochii.
4. **[A · P1] Umpluturile de 0,5 pedepsesc constant pozele fără măsurare de compoziție.** Două trăsături de compoziție (corp tăiat la margine, raport de grup stingher) primesc la absență valoarea 0,5, deși mediile reale însămânțate sunt 0,1/0,15 — deci fiecare poză fără măsurarea de postură plătește −0,75 logit din oficiu. Corecția: umplutura = media trăsăturii (prietenii la petrecere 58 → 75; cazul copilului 37 → 56 brut).
5. **[D · verdict] Seriile sunt aproape de om: acord în bandă 89/90 (98,9%), iar semnalul care urcă acordul cel mai mult e ZÂMBETUL.** Coeficientul lui în calitatea feței, 0,5 → 1,0 (o singură constantă, semnal deja măsurat): **90/90 în bandă, +2 în afara ei, zero regresii pe toate cele 113 cazuri**. Singurul dezacord în bandă e copilul care râde: claritatea bate râsul (zâmbet 0,2 ales contra 0,6). Semnalul care ȚINE acordul e ochii deschiși (scoși, acordul cade la 64/90). Iar „nimeni tăiat la margine" e măsurat în producție, dar niciun constructor de candidați nu-l pasează spre alegerea din serie — singurul semnal măsurat-și-nefolosit; câștigul lui e necunoscut până când seturile primesc cazuri cu câmpul.
6. **[C · P1] Corecția oprește pachetul complet — cel mai mare cost per poză din flux.** La fiecare dezacord cu AI-ul, poza rămâne pe ecran și omul TREBUIE să aleagă un motiv din 6–7 butoane ca pachetul să continue. La acordul de ~70% pe care aplicația însăși îl țintește, ~3 din cele 10 poze ale minutului opresc fluxul. Propus: poza zboară normal, întrebarea despre motiv devine o bandă neblocantă pe cardul următor (schița în partea C).
7. **[C · P1] Panoul Pro se deschide la 0,9 secunde după terminarea pachetului, PESTE ecranul de final**, înainte ca omul să apese butonul de coș. Oferta se declanșează pe cronometru, nu pe acțiunea omului; propus: la „Gata" sau după coș.
8. **[B · P1] Vocabularul explicațiilor are găuri măsurabile și zgomot măsurabil.** Găuri: orizontul înclinat măsurat (6°) nu e spus nicăieri — motivul există doar pe drumul de rezervă, consultat numai când nu există alt motiv, deci poza e lăudată de trei ori fără cusurul ei principal; „nu se distinge nimic" nu există ca motiv pentru câmpul aproape negru (rezerva actuală contrazice cusurul în aceeași frază); cascada cu expunere lungă primește încă fraza „fără subiect clar și fără moment". **14 chei noi** propuse în partea B, fiecare cu condiția măsurabilă din constantele codului. Zgomot: „e un moment frumos, cu oameni care se bucură" apare în 9/48 de rulări, inclusiv la portrete simple; „lumina e echilibrată" în 11/48, inclusiv la un meme și un ambalaj respinse de om. 6 zgomote de scos, listate.
9. **[A · P2] Lumina e judecată fără nivelul de lumină.** Echilibrul de expunere ignoră luminozitatea măsurată și greșește în ambele sensuri: orașul noaptea, luminos, 54 → 66 selectată cu expunerea judecată pe nivelul ei; câmpul aproape negru 55 → 37 respinsă. Orizontul, numit cinstit: costă puțin în scor (−0,1 logit) și nici corecția minimă nu răstoarnă singură cazul — e motiv de explicație (partea B), nu pârghie de scor.
10. **[C · P2] Găuri de drum în sortare:** ieșirea cu ✕ la jumătate pierde pasul de coș (respinsele hotărâte rămân în limbo până la Curățenie; aceeași gaură înghite cadrele sărite din banda de serie); confirmarea dublă la coș pentru loturi peste 10 (foaia aplicației + dialogul Android, pe poze judecate una câte una cu secunde în urmă); zborul de 220 ms înghite atingerile din timpul lui (~22 de secunde de animație la un lot de 100); restaurarea declanșează recitirea întregii galerii fără să spună. Partea bună, măsurată: selectorul de serie e cel mai eficient drum din aplicație (2 atingeri pe serie întreagă).

---

---

# PARTEA A — Cum alege AI-ul față de un om atent (W1)

# Valul 19, Partea A — Cum alege AI-ul față de un om atent: harta divergențelor pe motorul real

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Cod măsurat: `origin/claude/redesign-c` la `d19b760f` (după `e11728f0`). **Zero modificări în repo** (harnașuri temporare, șterse; `git status` curat).
Seturi: cele 42 de cazuri `aiAgreement.eval.fixture.json` + cele 6 cazuri copii `kidsFullFrame.eval.fixture.json` (C6 e caz de nivel de funcție, nu de lanț — tratat separat) + 4 cazuri reconstruite declarate pentru raportările lui Alin fără semnale în fixture.

---

## 0. Metoda și două descoperiri despre măsurare însăși

Lanțul real, exact ca în aplicație: `ContextEngine.predict` (motor virgin, 2 persoane înrolate) → `asideOf` → `decidePhotoStatus` (praguri 65/35) → `pickBestInGroup` la serii. Ablații pe motorul real: câte un semnal modificat/anulat, restul identic; la serii, ablația aplicată tuturor membrilor și câștigătorul recalculat. Pentru contrafactualele care nu se pot exprima prin semnale (trăsătură *absentă* din vector), am replicat matematica `predict` pe motor virgin (ancore + statistici însămânțate) și am validat-o pe toate cele 42 de cazuri: **diferență maximă 0 puncte** față de `predict` — deci cifrele calculate cu replica sunt exacte, nu estimări.

**Descoperirea M-1 (testele de evaluare nu măsoară ce declară).** Testele integrate `aiAgreement.eval.test.ts` și `kidsFullFrame.eval.test.ts` apelează `setEnrolledPersonCount(2)`, dar primul `predict` declanșează `init()`, care suprascrie numărul cu `db.persons.count()` (`src/core/learning/ContextEngine.ts:910`) — într-un test cu baza goală, 0. Cu 0 persoane înrolate, `extractFeatures` **nu emite deloc** trăsăturile de identitate (`ContextEngine.ts:769-772`), deci întreaga suită de evaluare rulează fără firul identității, deși contextul declarat al fixture-ului e „2 persoane înrolate". Pe telefon comportamentul e corect (numără persoanele reale); în teste, podelele nu acoperă identitatea. Dovada că contează: cu 2 persoane însămânțate în bază (metoda acestui raport), baza setului e **29 deplin / 12 parțial / 1 dezacord**, iar categoria **noapte cade la 2/5 deplin — sub podeaua de 3 pe care testul integrat o afirmă**. Testul trece azi doar pentru că nu vede identitatea. Corecția cea mai mică: în testele de evaluare, 2 rânduri în `db.persons` înainte de primul `predict` (sau `setEnrolledPersonCount` după `init()`).

**Descoperirea M-2 (cazurile de copii reproduc exact valul 16).** Cu persoanele însămânțate și regula producătorului C-1 aplicată semnalelor (focusul nu se judecă sub 2% arie a feței), cele 5 cazuri de lanț din fixture-ul copiilor ies **53 / 97 / 72 / 28 / 99 — punct cu punct valorile așteptate din valul 16**. Lanțul de azi e coerent cu diagnosticul de atunci; divergențele rămase sunt în altă parte.

**Baza măsurată (contextul declarat, identitate activă):**

| Set | Deplin | Parțial | Dezacord |
|---|---|---|---|
| 42 (familie 5/3/0, mâncare 3/1/0, capturi 4/0/0, documente 4/0/0, serii 4/0/0, noapte 2/3/0, animale 2/1/1, peisaje 2/3/0, selfie 3/1/0) | 29 | 12 | 1 (A3, acceptat) |
| Copii (C1, C2, C5 deplin; C3, C4 parțial prin plafon) | 3 | 2 | 0 |
| Reconstruite (Moș Crăciun, restaurant, ușă, trăsură) | 4 | 0 | 0 |

Din cele 15 cazuri ne-depline: **5 sunt plafoane de proiectare, nu divergențe de semnal** — F8, SF3, KC3, KC4 (oameni) și A2 (animal) au verdict uman „respinge", iar plasa de încredere nu respinge niciodată automat oameni sau animale (`photoVerdict.ts`, ramurile de respingere cer `faceCount === 0` și niciun om/animal văzut): „de decis" e maximul posibil, indiferent de semnale. **1 e dezacordul acceptat** (A3, câinele vecinului — aplicația nu poate ști al cui e animalul). Rămân **9 divergențe reale de semnal**: F5, F6, M2, N1, N4, N5, L2, L3, L4. Pe ele se concentrează harta de mai jos.

**Avertisment de citire a cifrelor absolute:** majoritatea înregistrărilor din cele 42 n-au câmpuri EXIF, deci `noCameraMetadata` = 1 aproape peste tot: o taxă uniformă de **−0,87 logit** pe aproape fiecare caz. Pe telefon, pozele din aparat au EXIF (trăsătură 0 → +0,29), deci scorurile reale stau cu ~1,16 logit mai sus decât cele din fixture. Comparațiile între fire și răsturnările de statut nu se schimbă ca direcție, dar cazurile de graniță din fixture (54–63) ar sta mai sus pe telefon.

---

## 1. Harta divergențelor, ordonată după efectul măsurat pe set

### D-1 · OAMENI — „Necunoscut de aplicație" e tratat drept „străin", deși omul nu gândește așa

**Efect măsurat: cel mai mare din tot setul.** Ablația identitate→cunoscut mișcă scorul în medie cu **34,4 puncte** pe cele 14 cazuri cu străini (11/14 peste 5 puncte, 4 schimbări de statut). Oscilația totală cunoscut↔străin e ~3,4 logit (`knownFaceRatio` ancora 0,6 la `ContextEngine.ts:218`, `strangerPenalty` −0,5; statistici însămânțate: medie 0,15/0,7).

Cazul pur: **N4 — prieteni noaptea, la petrecere** (3 fețe, toți necunoscuți, zâmbete 0,65–0,75, eticheta `party`): omul păstrează; AI-ul dă **58, „de decis"**. Contribuția identității, exact: −0,30 − 0,43 = **−0,73 logit**. Cu trăsăturile de identitate *absente* (nu inversate — replica exactă): **58 → 74, selectată**. Cu ei cunoscuți (borna superioară): 98. Aceeași poză, aceeași petrecere: singura diferență e dacă aplicația i-a înrolat pe prieteni. Paradoxul măsurat pe set: în modul fără identitate (cel al testelor integrate), N4 era **deplin**; activarea identității îl coboară la parțial. Semnalul construit să personalizeze pedepsește pozele cu oameni neînrolați — adică, în practică, toți prietenii și rudele îndepărtate, pentru că înrolarea acoperă de obicei familia apropiată.

Aici intră și **copiii cu Moș Crăciun** (caz raportat de Alin, fără semnale în fixture → reconstruit declarat, R-MOS: 2 copii cunoscuți + un Moș cu fața detectată, neasociat): iese **100, selectată** — plasa momentului (`christmas`/`costume` în `MOMENT_TAG`) și copiii cunoscuți satură scorul, deci cazul reconstruit nu reproduce o problemă. Ce nu poate vedea setul: dacă Moșul ar fi *singurul* om din cadru sau copiii n-ar fi înrolați, aceeași scenă cade pe calea N4. Riscul de fals-pozitiv pe Moșul decorativ rămâne cel din valul 18 (nu e măsurabil aici, fără detecții reale).

**Ce lipsește / e cântărit greșit:** distincția dintre „persoană neînrolată" și „străin". Semnalele există (`knownFaceCount`, `strangerCount`), dar absența unei asocieri e citită ca dovadă negativă. Un om atent nu scade o poză pentru că nu știe cum îi cheamă pe prietenii de la petrecere.
**Corecția cea mai mică:** trăsăturile `knownFaceRatio`/`strangerPenalty` devin **absente** (nu zero, nu inversate) când *nicio* față din poză nu e cunoscută — exact tiparul deja folosit pentru `FACE_ONLY_FEATURES` și pentru cazul „nimeni înrolat" (`ContextEngine.ts:769-772`): necunoscutul total e „nu știu", nu „străin". Identitatea rămâne activă exact acolo unde spune ceva: cadrele amestecate și cele cu cunoscuți. Efect măsurat pe set: N4 58→74 selectată; KC1 (copilul de lângă brad, necunoscut) își păstrează selectarea prin marje (53, neschimbat ca statut); niciun caz deplin nu cade (verificat prin replică pe toate cazurile cu străini: identitatea absentă e între baza de azi și borna „cunoscut", deci nu poate coborî nimic sub baza actuală decât cazurile care azi sunt *ajutate* de... niciunul: la necunoscuți totali contribuția e mereu ≤ 0 în set).

### D-2 · COMPOZIȚIE (umpluturi) — Două umpluturi de 0,5 nu sunt neutre: taxă fixă de ~0,75 logit pe pozele fără semnalul nativ

`extractFeatures` trimite `bodyCroppedAtEdge ?? 0.5` și `groupAwkwardRatio ?? 0.5` (`ContextEngine.ts:780, 791`), dar statisticile însămânțate ale acestor trăsături au mediile **0,1** și **0,15** — deci „nu știu" (0,5) se normalizează la z ≈ +1,3 / +1,2 pe trăsături cu ponderi negative (−0,3 fiecare): **−0,40 și −0,35 logit, constant**, pe orice poză la care semnalul lipsește. Pe telefon, `bodyCroppedAtEdge` vine doar din analiza nativă Android; lipsește pe web/PWA și pe înregistrări vechi. `groupAwkwardRatio` lipsește unde workerul nu-l produce.
Efect măsurat (replică exactă, trăsăturile scoase): **N4: 58 → 75** (fiecare umplutură singură: ~68/67) — a doua cale independentă prin care N4 ajunge la selectare; **KC1 brut: 37 → 56**; pe varianta produsă a lui KC1, doar `bodyCroppedAtEdge` pus pe `false` dă 53 → 65 (ablație pe motor). F5 abia se mișcă (2 → 3): acolo umpluturile nu sunt povestea.
**Corecția cea mai mică:** umplutura = media însămânțată a trăsăturii (0,1 / 0,15), nu 0,5 — sau trăsătura absentă când nu e măsurată, ca la restul câmpurilor opționale. Zero semnale noi.

### D-3 · OAMENI + LUMINĂ + MOMENT — Bebelușul care doarme: trei „defecte" pentru cea mai păstrată categorie

**F5 — bebeluș care doarme, lumină slabă: omul păstrează; AI-ul dă scor 2, „de decis".** Descompunerea exactă a celor −3,91 logit: ochii închiși ai somnului **−2,65** (`allEyesOpen` −1,40 + `groupEyesOpenRatio` −1,25 — somnul e citit ca cel mai grav defect de expresie), zâmbetul absent −0,58, identitatea (bebeluș neînrolat) −0,73, umpluturile −0,75, expunerea −0,50. În plus, `hasNamedDefect` numește DOUĂ defecte: ochii (raport 0 < 0,8, `photoVerdict.ts` DEFECT_EYES_OPEN_RATIO) și întunericul (`exposureDefect` = 'dark': expunere 27, `brightLevel` 30 — `lowKeyWithLights` din `qualityJudge.ts:158` nu-l salvează). Scara măsurată a reparațiilor (replică exactă): ochi absenți → **22**; + identitate absentă → **37**; + zâmbet absent → **51**. Chiar și atunci, marja de om bun cere 53 și e blocată de defectul de întuneric; marja de moment cere 43 dar `isMoment` nu recunoaște somnul (`MOMENT_TAG`, `momentKind.ts:9` — fără `baby`/`sleeping`) și e și ea blocată de defect.
Contrastul intern al codului: explicațiile ȘTIU de somn — `contentNotes.ts` suprimă „nu zâmbește"/„nu privește" la bebeluși și la somn (`BABY_TAG`, `sleepingNow`) — dar motorul de scor nu are niciun concept de somn: `extractFeatures` nu primește `isBlinking`/etichetele de somn ca excepție.
**Corecția cea mai mică (trei piese mici, toate cu semnale existente):** (i) când fața principală e `isBlinking` sau poza are eticheta de bebeluș/somn, trăsăturile de ochi și de zâmbet devin absente și ramura de ochi din `hasNamedDefect` nu se aplică — același tratament pe care `contentNotes` îl dă deja; (ii) D-1 acoperă identitatea; (iii) `baby`/`sleeping` intră în `MOMENT_TAG` *doar împreună cu* (i), altfel defectul de întuneric tot blochează marja. Efectul combinat măsurat până la (ii): 51, la 2 puncte de marja de om bun; cu (iii) și defectul de ochi scos, marja de moment (43) selectează. Defectul de întuneric rămâne numit — cinstit, poza chiar e întunecată — dar nu mai trebuie să blocheze singur o poză de somn fără alte defecte; asta e o decizie de poartă, o numesc ca atare, nu o ascund în „semnal".

### D-4 · OAMENI — Poarta de focus rămâne pârghia cu cel mai mare efect distructiv (fețe ≥ 2%)

Nu e o divergență activă pe set — după C-1 (valul 16), toate cazurile depline trec. Dar ablația arată fragilitatea: `subjectInFocus = false` pus artificial **scoate din deplin 15 din 25 de cazuri cu oameni** (F1, F2, F3, F7, D3, N2, SF1, SF2, SF4, KC1, KC2, KC5 + cele 3 reconstruite) — mai multe decât orice alt semnal unic. Contribuția de scor e −0,91 și, separat, poarta tare din `decidePhotoStatus` interzice selectarea la orice scor. C-1 a acoperit fețele sub 2% din cadru; fețele peste 2% cu fundal bogat (bradul cu luminițe la plan mediu, de exemplu) rămân expuse aceleiași comparații față-contra-fundal din producător. Garda pozitivă ține: KC3 (plan apropiat, focus fals real) rămâne „de decis" cu defect numit — poarta își face treaba unde măsurătoarea e validă.
**Corecția cea mai mică:** niciuna nouă pe setul ăsta — dar pragul de judecată de 2% merită verificat pe poze reale de plan mediu (2–6% arie), pentru că acolo o singură măsurătoare falsă costă mai mult decât toate celelalte semnale la un loc. O numesc risc măsurat, nu defect dovedit.

### D-5 · LUMINĂ — Trăsătura de expunere nu se uită la `brightLevel`: greșește în ambele sensuri

Scorul folosește `exposureBalance = 1 − |exposure − 50|/50` (`ContextEngine.ts:681`) — distanța brută față de mijloc. Câmpul `brightLevel` (cât de luminos e de fapt cadrul) există în înregistrare și e folosit de judecata de defecte (`qualityJudge.ts:158-177`), dar **nu intră în nicio trăsătură de scor**. Cele două cazuri de noapte o arată în oglindă:
- **N1 — oraș noaptea, cu lumini** (omul păstrează): `exposure` 34, dar `brightLevel` 85 — cadrul e luminos, doar distribuit ca noaptea. AI: **54, de decis**. Cu expunerea adusă la 50 (ablație): **66, selectată**. Trăsătura pedepsește o noapte bine expusă pentru că media ei nu e la mijloc.
- **N5 — câmp întunecat, fără lumini** (omul respinge): `exposure` 22, `brightLevel` 8 — aproape negru, dar trăsătura vede doar −0,78. AI: **55, de decis** (defectul de întuneric e numit, dar respingerea cere scor < 50). Cu expunerea la nivelul întunericului real (8, proxy pentru o trăsătură judecată după `brightLevel`): **37, respinsă** — acord deplin.
Sensibilitatea generală la expunere e mare (ablația `dark25`: 10 schimbări de statut pe set, 6 din deplin) — deci trăsătura contează; doar că măsoară proxy-ul greșit la noapte.
**Ce lipsește:** lumina *pe față* ca semnal separat nu există deloc (doar global + `groupSkinToneNaturalRatio`/`groupCatchlightRatio` ca aproximații slabe). Pe setul ăsta lipsa nu costă niciun caz (R-REST, portretul la restaurant reconstruit, iese 100 prin saturația trăsăturilor de persoană cunoscută) — o declar **nemăsurată aici**, nu divergență dovedită.
**Corecția cea mai mică:** `exposureBalance` calculat pe o expunere *judecată* care ține cont de `brightLevel`, în același loc unde `judgedSharpness` face deja asta pentru claritate (`qualityJudge.ts:120`) — un singur punct de judecată, folosit și de scor și de defecte. Efect măsurat: N1 și N5 ajung ambele la acord deplin.

### D-6 · OAMENI — Omul e în cadru, dar detectorul n-a găsit fața: marjele pentru oameni devin inaccesibile

**F6 — copil cu fular, fără față detectată** (etichete `child`, `winter`): omul păstrează; AI: **57, de decis**. Aplicația *știe* că e un om acolo — `peopleInFrame` (etichete/CLIP, `contentNotes.ts`) îl protejează de respingerea ca gunoi — dar ambele căi pozitive cer fețe: marja de om bun cere `faceCount > 0` (`photoVerdict.ts`), `isMoment` cere `faceCount > 0` (`momentKind.ts:12`). Scor 57 ≥ 53 (marja) și niciun defect numit: poza e la un fir de păr de selectare, blocată doar de condiția de formă. Contrafactualul măsurat: aceeași poză cu fața găsită (completare sintetică declarată — o față plauzibilă, copil necunoscut): **59, selectată** prin marja de om bun. Deci divergența nu e în scor, ci în poartă: cunoștința „e un om" e folosită doar defensiv (nu respinge), niciodată pozitiv (nu selectează cu marjă).
Legătura cu valul 18: recăutarea pe bucăți (3×3) repară o parte din aceste cazuri la sursă, pe telefon. Dar unde fața chiar nu există în cadru (spate, fular peste față), niciun detector n-o va găsi — poarta rămâne.
**Corecția cea mai mică:** condiția marjei de om bun devine `faceCount > 0 || peopleInFrame(analysis)` — aceeași funcție pe care ramura de respingere o folosește deja. Efect pe set: F6 57 → selectată (calculat pe funcția pură: scor 57 ≥ 65−12, fără defect, fără subiect fabricat — toate celelalte condiții sunt deja îndeplinite azi).

### D-7 · MOMENT/subiect — Gunoiul tehnic bun scapă de respingere prin banda de scor

**M2 — ambalaj cu text** (omul respinge): `textCoverage` 0,3 (dominant), subiect fabricat, fără oameni. AI: scor **67**, „de decis" — și nu există nicio cale spre „respinsă": ramurile de respingere pentru fără-oameni cer scor ≤ 35, sau < 65 cu subiect fabricat (67 e peste), sau < 50 cu defect numit (nu are niciunul — ambalajul e clar și bine expus). Un gunoi *bine fotografiat* e structural deasupra tuturor pragurilor de respingere. Scanarea fixture-ului: profilul „fabricat + text dominant, fără fețe" apare la 8 cazuri, dar 7 sunt capturi/documente judecate prin `asideOf`; **doar M2** e poză non-aside cu acest profil — corecția de mai jos nu mișcă niciun alt caz din set.
**Corecția cea mai mică:** în ramura de gunoi, subiectul fabricat cu text dominant (`textCoverage ≥ TEXT_DOMINANT_THRESHOLD`, pragul deja folosit pentru „fără subiect recognoscibil") se respinge indiferent de scor — scorul măsoară execuția, iar la un ambalaj execuția bună nu e un argument de păstrare. Efect: M2 → respinsă, acord deplin; restul setului nemișcat.

### D-8 · COMPOZIȚIE — Orizontul strâmb: semnalul există, dar e calibrat aproape plat exact în banda care contează

**L3 — munte, orizont strâmb 6°** (omul respinge *pentru* înclinare): `horizonLevel = 1 − 6/15 = 0,6` → contribuție **−0,1 logit**. AI: **63, de decis**. Ablația de semnal: la 12° (dublu) scorul cade doar la **53** — tot „de decis", pentru că respingerea cere și scor < 50, și un defect numit, iar înclinarea nu e defect numit la niciun unghi (`hasNamedDefect` n-are ramură de orizont). Un om respinge la 6°; motorul abia înregistrează 12°.
**Corecția cea mai mică și limita ei, spusă cinstit:** scala /15 → /8 și defect numit la ≥5° aduc L3 la ~55 (calculat prin replică: contribuția devine −0,45) — mai aproape, cu motivul corect numit, dar **nu** la acord deplin. Răsturnarea completă ar cere și o pondere mai mare, adică recalibrare, nu corecție minimă. O las ca divergență parțial reparabilă, cu cifrele pe masă.

### D-9 · MOMENT — „Banal" și „intenționat" nu au semnale: strada banală și cascada cu expunere lungă

- **L2 — stradă banală, din mașină** (omul respinge): scor **62**, fără defect, fără subiect, fără moment. Nicio ablație de semnal existent nu-l coboară (lumina ideală și compoziția bună îl *urcă*). Ce l-ar despărți de un peisaj păstrat e interesul scenei — iar semnalul candidat există în cod (`aesthetic` CLIP-IQA, ancora 0,6; `clipQuality` 0,4), dar fixture-ul n-are embeddinguri, deci **pe acest set e nemăsurabil**. Îl declar lipsă de semnal măsurabil-aici, cu candidatul numit pentru telefon.
- **L4 — cascadă, expunere lungă** (omul păstrează): claritate 35 → AI **36, de decis**. Apa mătăsoasă e *intenția*, dar intenția nu e citită de niciun semnal: `hasDeliberateSettings` (`ContextEngine.ts:651`) verifică doar compensarea de expunere și balansul manual, **nu** timpul lung de expunere, deși `exposureTime` e în EXIF pe telefon; `shutterSpeedRaw` are ancora 0 (doar învățat). În fixture cazul n-are deloc câmpuri EXIF, deci efectul e nemăsurabil aici; pe telefon, semnalul există în fișier și nu-l citește nimeni. Corecția cea mai mică: `exposureTime ≥ ~1/15 s` la un peisaj intră în `deliberateSettings` (sau scutește claritatea judecată, ca `darkGain`) — de măsurat pe poze reale cu EXIF, nu pe fixture.

### D-10 · MOMENT — Marja de moment e veto-ată de orice defect numit și ține doar 1 caz din 16

Pe set: 16 cazuri sunt „moment" (`isMoment` adevărat). Ablația fără-moment schimbă statutul la **unul singur** (SF4: 66 selectată → 49 de decis — marja e singurul lucru care-l ține). Invers, adăugarea unui moment (ablația `momentOn`, 9 cazuri) nu răstoarnă **niciun** caz. Și veto-ul e absolut: N4 (petrecere, scor 58 ≥ 43 pragul marjei) e blocat de un defect de claritate ușor (claritate 45 + `motionRatio` 0,12, noaptea) — un om iartă o ușoară mișcare la o petrecere; poarta nu iartă nimic. Marja e deci îngustă ca efect și fragilă ca mecanism. Nu propun lărgirea ei (ar mișca tot setul); constat doar că, din cele trei marje, cea de moment e cea mai slabă măsurat — și că D-1/D-2 repară N4 fără s-o ating.

### D-11 · OAMENI (minor) — Privirea spre aparat aproape că nu cântărește nimic

Ablația fără-contact-vizual (17 cazuri cu `eyeContact`/`avgEyeContact`): mișcare medie **0,4 puncte**, o singură schimbare de statut. Ancora `avgEyeContact` e 0,08 (decizie declarată în cod: spontanul poate fi cel mai frumos), iar pe calea ML Kit de pe telefon `eyeContact` lipsește oricum (umplutură neutră 0,5). Un fotograf *remarcă* privirea, dar pe setul ăsta greutatea mică nu produce nicio divergență — o înregistrez ca semnal prezent dar aproape inert, nu ca problemă. Explicațiile de la valul 18 o menționează doar când e măsurată, ceea ce e corect.

---

## 2. Ce ține bine (verificat, ca să nu se „repare" ce nu e stricat)

- **Seriile (grupul R): câștigătorul e cel al omului, 4/4 deplin**, inclusiv un pierzător cu scor 100 (R2) scos corect ca dublură — alegerea de serie nu e scorul maxim, ci `pickBestInGroup`.
- **Expresia conduce scorul la oameni, ca la un om:** `smile0` mișcă în medie 21,6 puncte, `eyesClosed` 18,2 — cele mai mari pârghii după identitate. Direcția e cea umană; problemele sunt excepțiile (somnul, D-3), nu regula.
- **Cazurile raportate de Alin, reconstruite:** Moș Crăciun (100), restaurant (100), băiatul la ușă (99, prin C-1 + marje), trăsura din parc (93) — toate selectate. Trăsura e păstrată însă *ca peisaj reușit*, nu ca moment: fără fețe, `isMoment` e imposibil, deci dacă aceeași trăsură ar fi fost un cadru mediocru, n-ar fi avut nicio cale de marjă — categoria „moment fără oameni văzuți" nu există în motor. O declar limită de reprezentare, fără cost măsurat pe set.
- **Plafoanele de încredere** (oameni/animale niciodată respinse automat) produc 5 „parțiale" care sunt de fapt comportamentul cerut — nu le număr ca divergențe și nu propun slăbirea lor.

## 3. Sinteza corecțiilor minime, în ordinea efectului

| # | Corecția | Unde | Efect măsurat pe set |
|---|---|---|---|
| 1 | Identitatea absentă când nicio față nu e cunoscută | `ContextEngine.ts:769-772` | N4 58→74 selectată; niciun caz nu cade |
| 2 | Umpluturile = media însămânțată, nu 0,5 | `ContextEngine.ts:780, 791` | N4 58→75; KC1 brut 37→56 |
| 3 | Excepția de somn (ochi+zâmbet absente, defectul de ochi scos) + `baby`/`sleeping` în momente | `extractFeatures`, `photoVerdict.ts`, `momentKind.ts:9` | F5: 2 → 51 (cu #1); restul drumului e poarta de întuneric, numită separat |
| 4 | Expunere judecată cu `brightLevel`, un singur loc | `qualityJudge.ts` + `ContextEngine.ts:681` | N1 54→66 selectată; N5 55→37 respinsă |
| 5 | Marja de om bun și pe `peopleInFrame`, nu doar pe fețe | `photoVerdict.ts` | F6 57→selectată |
| 6 | Fabricat + text dominant: respins indiferent de scor | `photoVerdict.ts`, ramura de gunoi | M2 67→respinsă; niciun alt caz mișcat |
| 7 | Testele de evaluare: persoane însămânțate în bază | `aiAgreement.eval.test.ts`, `kidsFullFrame.eval.test.ts` | Podeaua de noapte (3) pică azi sub contextul declarat: 2/5 — devine vizibilă |
| 8 | Orizont: scală /8 + defect numit la ≥5° | `ContextEngine.ts` (horizonLevel), `photoVerdict.ts` | L3 63→~55 cu motivul corect; **nu** răstoarnă singură — declarat |
| — | Nemăsurabile pe fixture, numite pentru telefon | — | interesul scenei fără oameni (L2: candidat `aesthetic` CLIP, deja în cod); expunerea lungă intenționată (L4: `exposureTime` necitit); lumina pe față (fără semnal; fără cost pe set) |

**Limitele măsurării:** motor virgin peste tot (modelul învățat de pe telefonul lui Alin nu e măsurabil aici; valul 16 a arătat că învățarea dezechilibrată poate amplifica exact firele de identitate și focus); fără embeddinguri CLIP în fixture (tot ce ține de `aesthetic`/`clipQuality`/`joy` din CLIP e în afara setului); cele 4 cazuri reconstruite sunt declarații ale mele despre scenele raportate, nu semnale recuperate — concluziile trase din ele sunt despre comportamentul lanțului pe acele semnale, nu despre pozele reale ale lui Alin.

---

# PARTEA B — Explicațiile, la nivel profesional (W2)

# Valul 19, Partea B — Vocabular de explicații la nivel profesional

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Cod verificat: `origin/claude/redesign-c` (capul curent, cu extinderile de explicații de după valul 18: loc/prilej din etichete, privire, încadrare și lumină doar măsurate).
**Zero modificări în repo** (harnaș temporar de măsurare, șters după rulare; `git status` curat).

## Metoda

Cele 48 de cazuri (42 din `aiAgreement.eval.fixture.json` + 6 din `copii-cadru-intreg.fixture.json`) au fost trecute prin lanțul real, identic cu testele de evaluare din repo (`aiAgreement.eval.test.ts`, `kidsFullFrame.eval.test.ts`): `ContextEngine.predict` (motor virgin, 2 persoane înrolate) → `asideOf` → `decidePhotoStatus` (65/35) → `pickBestInGroup` la serii → `personalWhyFull` → `explainWhy`, cu `tr` = dicționarul RO real, `loved` = Ami (0,9) și Bunica (0,95), `keptSubjects` gol. Pentru cazurile de serie (R, L) am rulat și varianta cu context de grup (`groupId` + hărțile din `useWhyContext`), adică ce vede aplicația reală pe telefon; în tabel e citată varianta cu context, iar unde diferă, cea fără context e numită explicit. Scorurile pot diferi cu câteva puncte de țintele valului 15 (fixture-urile declară singure asta); forma explicațiilor e cea de azi.

Am ales 20 de cazuri care acoperă: oameni, copii, serii, peisaje, documente, neclare, întunecate, compoziții bune și rele. Explicația „de fotograf" e scrisă doar din semnalele cazului — ce ar numi întâi un fotograf atent care vede poza asta, în 1–2 rânduri.

---

## 1. TABELUL DE COMPARAȚIE (20 de cazuri)

| # | Poza (semnalele care contează) | Ce spune aplicația azi | Ce ar spune un fotograf | Diferența |
|---|---|---|---|---|
| F1 | Copil clar, zâmbet 0,9, privire 0,92, claritate 92 (Ami) — scor 99, păstrată | „Am păstrat-o: e Ami — păstrezi 9 din 10 poze cu Ami, privește spre aparat, chipul se vede clar, de aproape și e un moment frumos, cu oameni care se bucură." | „Ami, clară, zâmbet plin și privire în aparat — portret reușit din toate părțile; n-ai ce-i reproșa." | Mică. Singura frază în plus e „un moment frumos, cu oameni care se bucură": e un portret simplu, nu un moment; eticheta de „moment" e trasă doar de zâmbetul ≥ 0,85. |
| F3 | Grup la zi de naștere, 4 fețe, unul clipește (`isBlinking`), restul zâmbesc — scor 76, păstrată | „Am păstrat-o: e Ami — …, e momentul tortului și chipul se vede clar, de aproape, deși cineva are ochii închiși." | „Momentul tortului: trei din patru zâmbesc cu ochii deschiși; unul singur clipește, în spate — nu strică poza de grup." | Fotograful cuantifică și ierarhizează: 3 din 4, iar cel care clipește e minor. Semnalele există (`groupEyesOpenRatio` 0,75, `faceCount` 4), dar vocabularul are doar „cineva are ochii închiși", gol. În plus, „chipul se vede clar, de aproape" sună a prim-plan într-o poză de grup (se judecă pe fața principală). |
| F4 | Copil din spate, la apus, 0 fețe, etichetă `child`, lumină de apus — scor 68, păstrată | „Am păstrat-o: oamenii sunt mici în cadru, fețele nu le pot judeca, are lumina caldă de apus și lumina e echilibrată, fără zone arse." | „Copilul din spate, siluetă în lumina de apus — poza ține prin contur și culoare; fața nu e subiectul aici." | Aplicația deschide cu o limitare a ei („fețele nu le pot judeca") prezentată ca motiv de păstrare. Fotograful spune ce e poza (siluetă, apus), nu ce nu poate el judeca. |
| F5 | Bebeluș care doarme, ochi închiși, expunere 27, etichete `baby`, `sleeping` — scor 4, „de decis", omul o păstrează | „Cred că n-ai păstra-o: cineva are ochii închiși și e prea întunecată." | „Doarme — ochii închiși sunt chiar subiectul, nu un cusur. Lumina e slabă, de seară; poza e întunecată, dar momentul e de păstrat." | Mare. „Ochi închiși" e motivul rău principal la un bebeluș care doarme: etichetele există și notele de conținut suprimă deja „nu privește" la bebeluși, dar motivele (`reasonsFor`) nu suprimă „ochi închiși". Verdictul aplicației contrazice omul tocmai din acest motiv. |
| F7 | Bunica, portret, expunere 36 (ușor subexpusă), restul bun — scor 93, păstrată | „Am păstrat-o: e Bunica — păstrezi 10 din 10 poze cu Bunica, privește spre aparat, chipul se vede clar, de aproape și are ochii deschiși." | „Portret cald, Bunica privește în aparat; lumina e o idee slabă, dar pe față cade bine — nu strică poza." | Cusurul mic nu e spus niciodată la pozele păstrate: expunerea 36 nu atinge pragul de „întunecată" (28), iar slotul „deși" ia doar motive rele cu prag tare. Fotograful numește și iartă explicit cusurul mic; aplicația tace. |
| F8 | Copil neclar rău: claritate judecată 14, zâmbet 0,3, privire 0,6, străin — scor 29, „de decis", omul o respinge | „Cred că ai păstra-o: privește spre aparat, zâmbește și are ochii deschiși, deși e mișcată." | „Prea mișcată ca să se mai citească expresia — la claritatea asta, zâmbetul și privirea nu se mai văd; e de șters." | Mare. Aplicația listează calități ale feței (zâmbet, privire, ochi) la o claritate de 14, unde ele nu mai sunt lizibile, și înclină verdictul pe dos. Vocabularul are un singur grad de „mișcată", indiferent dacă e 39 sau 14. |
| C1 | Copil lângă brad, cadru întreg, fața 1,1% din cadru, zâmbet 0,45, necunoscut — scor 53, păstrată | „Am păstrat-o: e lângă bradul de Crăciun, zâmbește, e un moment frumos, cu oameni care se bucură și are ochii deschiși." | „Copilul în picioare lângă brad, în cadru întreg: se vede toată scena, cu luminițele; zâmbet blând, privirea spre aparat." | Fotograful numește cadrul întreg („se vede tot copilul, cu scena") — aplicația nu poate: nota `wholeFrame` cere `bodyCroppedAtEdge === false`, câmp absent aici, deci cadrul întreg nu se spune chiar când e evident. Restul e fraza standard de „moment" (vezi zgomotul). |
| R1 | Seria R, cadrul bun: claritate 95, zâmbet 0,85 (Ami) — scor 99, păstrată | (cu context de serie) „Am păstrat-o: e Ami — …, e cea mai reușită dintre pozele aproape la fel, privește spre aparat și chipul se vede clar, de aproape." | „Cadrul de păstrat din serie: ochii deschiși, zâmbetul plin și cea mai clară dintre toate." | Mică — aproape de nivel profesional. Fotograful spune DE CE e cea mai bună, prin comparația concretă; aplicația afirmă doar că e cea mai reușită (motivele comparative există la cadrele respinse, nu și la câștigător). |
| R2 | Seria R, aproape identic: claritate 88 (vs 95), zâmbet 0,8 (vs 0,85) — scor 99, respinsă ca dublură | Fără context de serie: „Am pus-o la Nu păstrez: nu văd un cusur anume, doar un scor mai mic decât al celorlalte poze." Cu context: „e aproape la fel cu una mai reușită." | „Aceeași poză ca prima, doar un pic mai puțin clară — o păstrezi pe prima." | Dublă. (1) Fără context, fraza e falsă pe cifre: scorul e 99, EGAL cu al câștigătorului; diferența e claritatea, nu scorul. (2) Cu context, pragul de „mai clară" (`SHARPER_BY` = 10 puncte) înghite diferența reală de 7 puncte, deci nici varianta bună nu poate spune „mai clară" — spune doar „mai reușită", vag. |
| R3 | Seria R, clipește: o singură față, ochi 0,08, `isBlinking` — scor 66, respinsă | Cu context de serie: „e aproape la fel cu una în care are ochii deschiși." Fără context: „cineva are ochii închiși." | „Aici clipește; celălalt cadru o prinde cu ochii deschiși — păstrezi celălalt." | Varianta cu context e la nivel profesional. Fără context, „cineva" e greșit ca formă la O SINGURĂ persoană în cadru (există deja precedentul formei de singular pentru zâmbet, `lx.why2.smileOne`, dar nu și pentru ochi închiși). |
| R4 | Seria R, mișcat: claritate 40, mișcare măsurată — scor 81, respinsă ca dublură | (cu context) „Am pus-o la Nu păstrez: e aproape la fel cu una mai clară și e mișcată." | „Mișcată față de cadrul bun din serie — același moment există clar, deci asta pleacă." | Aproape zero. Rând de control: când comparația e concretă, vocabularul existent ajunge la nivel profesional. |
| L1 | Apus la mare, claritate 78, lumină de apus — scor 85, păstrată (câștigătoarea seriei L) | „Am păstrat-o: e clară, are lumina caldă de apus și lumina e echilibrată, fără zone arse." | „Apus curat: orizont drept, culori calde, cadru simplu — cea de păstrat dintre cele două făcute atunci." | Mică. „Orizont drept" ca laudă nu se poate spune (înclinarea nu e măsurată la cazul ăsta — corect că nu se afirmă). Fotograful ar numi și că e cadrul de păstrat din cele două; cu context de serie, aplicația o spune („cea mai reușită dintre pozele aproape la fel"). |
| L3 | Munte, orizont strâmb MĂSURAT 6°, claritate 62 — scor 63, „de decis", omul o respinge | „Cred că ai păstra-o: e la munte, e clară și lumina e echilibrată, fără zone arse." | „Orizontul cade cu vreo 6° — poza alunecă; se îndreaptă într-o secundă, dar așa cum e, nu ține." | Mare — cea mai clară din tabel. Orizontul e măsurat, dar motivul de orizont există doar pe drumul factorilor, consultat numai când nu există niciun alt motiv; aici există trei laude, deci cusurul principal al pozei nu e spus nicăieri și verdictul înclină greșit. |
| L4 | Cascadă, expunere lungă: claritate 35, vârf de claritate 40, etichetă `waterfall` — scor 36, „de decis", omul o păstrează | „Cred că n-ai păstra-o: nu are un subiect clar și nici un moment anume." | „Cascadă cu expunere lungă: apa curge mătăsos, cum ai vrut; claritatea mică e efectul, nu un cusur — poza e reușită." | Mare. Fraza de rezervă e falsă ca ton de două ori: subiectul e foarte clar (cascada), iar neclaritatea e efectul căutat la apă în mișcare. Semnalele de deosebire există (eticheta `waterfall`, claritate mică fără tremurat de aparat), dar vocabularul nu are niciun motiv pentru apă în mișcare. |
| D1 | Buletin fotografiat: hârtie 0,8, text 50%, claritate 70 — pusă deoparte ca document | „Am pus-o deoparte: e un document, nu o amintire." | „Buletin fotografiat, citeț — e act: de ținut în Acte, nu în fluxul de amintiri." | Mică; aplicația e corectă. Fotograful confirmă criteriul profesional al actelor — lizibilitatea (claritate 70, text 50%) — pe care aplicația nu-l spune niciodată. |
| D2 | Bon vechi: hârtie 0,75, etichetă `receipt` — pusă deoparte ca document, omul o respinge | „Am pus-o deoparte: e un document, nu o amintire." (identic cu D1) | „Un bon vechi — hârtie de ținut doar cât ai nevoie de ea (garanție, retur); după aceea, e de aruncat." | Aplicația tratează la fel un act de păstrat (D1) și un bon de aruncat (D2), deși eticheta `receipt` există în semnale și nu e folosită nicăieri în explicație. |
| N1 | Oraș noaptea, cu lumini: expunere 34, nivel de lumini 85, linii conducătoare măsurate — scor 54, „de decis", omul o păstrează | „Cred că ai păstra-o: e clară." | „Orașul noaptea: luminile sunt subiectul și sunt bine prinse, fără să ardă; liniile străzii duc ochiul în cadru." | Două motive măsurabile, amândouă mute: (1) luminile de noapte ca calitate — există doar garda care împiedică „prea întunecată", niciun motiv bun pentru noapte reușită; (2) liniile conducătoare sunt factor în scor (+0,26 aici), dar factorul nu e în lista celor care se pot spune (`WHY_FACTORS`), deci nu poate apărea niciodată într-o explicație. |
| N2 | Copilul la brad, noaptea: expunere 35, lumini 70 (Ami) — scor 92, păstrată | „Am păstrat-o: e Ami — …, e lângă bradul de Crăciun, privește spre aparat și chipul se vede clar, de aproape." | „Ami lângă brad, cu luminile pe față; e poză de seară, o idee întunecată, dar atmosfera e chiar farmecul ei." | Aceeași tăcere ca la F7: cusurul blând de lumină (expunere 35) nu e spus la o poză păstrată. Fotograful îl numește și îl iartă; aplicația îl ascunde. |
| N5 | Câmp întunecat, fără lumini: expunere 22, nivel de lumini 8, claritate 55 — scor 55, „de decis", omul o respinge | „Cred că ai păstra-o: arată bine, deși e prea întunecată." | „Nu se distinge nimic: un câmp aproape negru, fără niciun punct de lumină — nu e nimic de salvat aici." | Mare. „Arată bine" (fraza de rezervă la păstrare) contrazice direct cusurul din aceeași frază și e fals pe semnale: la nivel de lumini 8, poza e aproape neagră. Vocabularul nu are niciun motiv pentru „nu se vede nimic" — opusul nopții cu lumini (N1). |
| SF4 | Râde cu ochii închiși: zâmbet 0,95, bucurie 0,9, ochi 0,1, NU clipește — scor 80, păstrată | „Am păstrat-o: privește spre aparat, chipul se vede clar, de aproape și e un moment frumos, cu oameni care se bucură, deși cineva are ochii închiși." | „Râde cu ochii strânși — așa arată râsul adevărat; ochii închiși aici nu sunt un cusur, sunt dovada momentului." | „Ochi închiși" e pus ca cusur („deși") la un râs plin: codul de clipit știe deja că râsul strânge ochii (constanta `LAUGH_SMILE` din judecata de clipit), dar motivele nu folosesc asta. Semnalele deosebesc râsul de clipit: zâmbet 0,95 și `isBlinking` fals. |

---

## 2. VOCABULARUL LIPSĂ — chei noi, cu condițiile lor măsurabile

Fiecare motiv de mai jos e spus de fotograf în tabel și nu poate fi produs azi. Condiția e scrisă numai din câmpuri care există deja în semnale (`ReasonInput` / `WhySignals` / note de conținut) — niciun motiv fără măsurare în spate. Numărul de cazuri e din cele 20 ale tabelului; unde setul e subțire pe categorie, o spun.

### 2.1 Motive care ÎNLOCUIESC un motiv greșit de azi

**V1 — `lx.reason.sleeping`** (înlocuiește `lx.reason.eyesClosed`)
- RO: „doarme liniștit — ochii închiși sunt firești aici" · EN: „fast asleep — the closed eyes are the point here"
- Condiție: `sceneTags` conține o etichetă din familia bebeluș/somn (`baby|toddler|newborn|infant|sleep|sleeping` — regexul `BABY_TAG` există deja în `contentNotes.ts`) ȘI `allEyesOpen === false`. În `reasonsFor`, pe această condiție nu se mai emite `eyesClosed`. (Notele de conținut fac deja jumătatea asta de lucru: suprimă „nu privește" și „nu zâmbește" la bebeluși; motivele au rămas în urmă.)
- Folosit: **1/20** (F5). Pe setul întreg de 48: 1 caz — categoria e rară în fixture, dar tiparul (poză de bebeluș dormind respinsă „pentru ochi închiși") e exact genul care rupe încrederea.

**V2 — `lx.reason.laughEyes`** (înlocuiește `lx.reason.eyesClosed`)
- RO: „râde cu ochii strânși de râs" · EN: „laughing with eyes squeezed shut"
- Condiție (doar din câmpurile lui `ReasonInput`): `faceCount === 1` ȘI `allEyesOpen === false` ȘI `bestSmile ≥ 0,85`. Pragul de râs al codului de clipit e `LAUGH_SMILE = 0,6`, dar la nivel de motiv, fără acces la `isBlinking` pe față, pragul sigur e 0,85 (la F3, grupul cu un clipit adevărat are `bestSmile` 0,8 și rămâne corect pe `eyesClosed`). Dacă `faces` ajunge vreodată în `ReasonInput`, condiția mai bună e: fața cu ochii închiși are `isBlinking === false` și zâmbet ≥ 0,6.
- Folosit: **1/20** (SF4).

**V3 — `lx.reason.eyesMinor`** (înlocuiește `lx.reason.eyesClosed` la grupuri aproape bune)
- RO: „unul singur clipește" · EN: „only one person is blinking"
- Condiție: `faceCount ≥ 3` ȘI `groupEyesOpenRatio ∈ [0,7; 1)`. Sub 0,7, „ochi închiși" gol rămâne corect.
- Folosit: **1/20** (F3).

**V4 — `lx.reason.eyesClosed.whyOne`** (forma de singular a motivului existent)
- RO: „are ochii închiși" · EN: „their eyes are closed"
- Condiție: `faceCount === 1`, în locul formei „cineva are ochii închiși" din `lx.reason.eyesClosed.why`. Precedentul există deja în cod: `lx.why2.smileOne` face exact asta pentru zâmbet.
- Folosit: **1/20** (R3, pe drumul fără context de serie; la F5 ar fi fost ea, dacă nu o înlocuia V1).

### 2.2 Cusururi reale care azi nu se spun nicăieri

**V5 — Orizontul strâmb, scos din drumul de rezervă** (cheia există: `lx.whyDown.horizonLevel`; lipsește rutarea)
- Text azi: „orizontul e strâmb". Variantă cu măsură, dacă se vrea: RO „orizontul e strâmb cu {deg}°" · EN „the horizon tilts by {deg}°"
- Condiție: `horizonTiltDeg` prezent ȘI `|tilt| ≥ 3°` (exact pragul pe care filtrul de factori îl folosește deja, dar numai pe drumul de rezervă). Propunerea: cusurul de orizont intră în slotul „deși" la păstrate/„de decis" și ca motiv la respinse ORI DE CÂTE ORI e măsurat peste prag, indiferent câte alte motive există. Azi, la L3, trei laude îl acoperă complet.
- Folosit: **1/20** (L3) — și e singurul caz cu orizont măsurat din toate cele 48; în galerii reale, pozele cu orizont măsurat sunt mult mai dese decât în fixture.

**V6 — `lx.why.mildDark`** (cusur blând de lumină, pentru slotul „deși")
- RO: „lumina e o idee slabă" · EN: „the light is a touch weak"
- Condiție: poză păstrată sau „de decis" spre păstrare ȘI `28 ≤ exposure < 40` ȘI `faceCount > 0`. Banda e exact gaura dintre pragul tare de „întunecată" (28, în `reasonsFor`) și lumina bună: azi, în banda asta nu se spune nimic, nici laudă, nici cusur.
- Folosit: **2/20** (F7 — expunere 36; N2 — expunere 35).

**V7 — `lx.whyDown.blurSevere`** (neclaritate care anulează restul)
- RO: „e prea mișcată — nu i se mai citește expresia" · EN: „it's too blurred — the expression is lost"
- Condiție: `judgedSharpness(p) < 20` (funcția existentă din `qualityJudge`) ȘI `faceCount > 0`. Pe această condiție, motivele bune despre față (zâmbet, ochi deschiși, privire) nu se mai listează: la claritatea asta nu sunt lizibile, iar listarea lor împinge verdictul pe dos (F8 înclină spre păstrare o poză pe care omul o aruncă).
- Folosit: **1/20** (F8, claritate judecată 14). În setul întreg, același tipar apare și la SF3 (claritate 20, la limită).

**V8 — `lx.whyDown.noVisibleContent`** (opusul nopții cu lumini)
- RO: „nu se distinge nimic în cadru" · EN: „nothing can be made out in the frame"
- Condiție: `faceCount === 0` ȘI `exposure < 28` ȘI `brightLevel` măsurat ȘI `brightLevel < 15` ȘI `!lowKeyWithLights(p)`. Toate câmpurile există; `lowKeyWithLights` e funcția existentă care deosebește noaptea reușită (N1) de cadrul negru (N5).
- Folosit: **1/20** (N5, `brightLevel` 8).

### 2.3 Calități reale care azi nu se pot spune

**V9 — `lx.why.nightLights`**
- RO: „luminile de noapte ies bine" · EN: „the night lights come out well"
- Condiție: `lowKeyWithLights(p) === true` ȘI `brightLevel ≥ 60` (constanta `NIGHT_BRIGHT_LEVEL` existentă). Azi, noaptea reușită are doar gărzi (nu i se spune „prea întunecată"), niciun motiv bun al ei.
- Folosit: **1/20** (N1, `brightLevel` 85). La N2 condiția nu se îndeplinește (expunere 35, peste pragul `lowKeyWithLights`) — corect, acolo motivul e altul (V6).

**V10 — `lx.whyUp.leadingLines`** (+ factorul `leadingLines` adăugat în `WHY_FACTORS`)
- RO: „liniile din cadru duc ochiul spre subiect" · EN: „the lines in the frame lead the eye to the subject"
- Condiție: factorul `leadingLines` prezent în `aiFactors` cu contribuție `> 0,03` (pragul existent al drumului de factori). Factorul e calculat și cântărește în scor, dar nu e în lista factorilor care se pot spune, deci nu poate apărea niciodată într-o explicație.
- Folosit: **1/20** (N1, contribuție +0,26).

**V11 — `lx.why.waterMotion`**
- RO: „apa curge mișcată, ca la expunerile lungi — e efectul, nu un cusur" · EN: „the water flows blurred, like a long exposure — that's the effect, not a flaw"
- Condiție: `sceneTags` conține `waterfall` (extensibil la `river`) ȘI `judgedSharpness < 40` ȘI `!cameraShake(p)` (funcțiile existente: tremuratul de aparat ar însemna poză stricată, nu efect). Ton bun; pe această condiție, fraza de rezervă „nu are un subiect clar" nu mai are voie să apară. Formularea numește ce se vede (apa mișcată), nu pretinde că știe intenția omului.
- Folosit: **1/20** (L4).

**V12 — `lx.why2.twin.slightlySharper`** (treapta lipsă dintre „mai clară" și „mai reușită")
- RO: „e aproape la fel cu una un pic mai clară" · EN: „it's almost the same as a slightly sharper one"
- Condiție: există cadrul mai reușit (`betterTwin`) ȘI `0 < twin.sharpness − p.sharpness < 10` (`SHARPER_BY` existent) ȘI nu există avantajul de ochi sau de zâmbet. Azi, diferența reală de 7 puncte de la R2 cade între trepte și explicația rămâne la vagul „mai reușită".
- Folosit: **1/20** (R2).

### 2.4 Documentele: două trepte în loc de una

**V13 — `lx.why2.aside.receipt`**
- RO: „e un bon — îl ții doar cât ai nevoie de el" · EN: „it's a receipt — worth keeping only while you need it"
- Condiție: `aside === 'document'` ȘI `sceneTags` conține `receipt`. Ramura de acte dă azi o singură frază pentru buletin și bon deopotrivă.
- Folosit: **1/20** (D2).

**V14 — `lx.why2.aside.readable`**
- RO: „se citește bine" · EN: „it's clearly legible"
- Condiție: `aside === 'document'` ȘI `sharpness ≥ 60` ȘI `textCoverage ≥ 0,4`. Lizibilitatea e criteriul profesional al unui act fotografiat; ambele câmpuri există.
- Folosit: **1/20** (D1: claritate 70, text 0,5).

---

## 3. ZGOMOTUL — ce spune aplicația și un fotograf n-ar pune primul

**Z1 — „e un moment frumos, cu oameni care se bucură" (`lx.reason.moment.why`) — fraza cea mai standard din tot setul.**
Apare în 9 din cele 48 de rulări (F1, R1, D3, SF1, SF2, SF4, C1, C2, C5), inclusiv la portrete simple unde „momentul" e tras doar de un zâmbet ≥ 0,85. Nu e o afirmație falsă — e exact „fraza standard" de care s-a plâns Alin: aceeași vorbă, lipită pe poze foarte diferite. Un fotograf numește momentul concret (tortul, bradul, râsul) sau nu-l etichetează deloc. Unde există loc/prilej (`lx.why.place.*`) sau un zâmbet numit, ele spun deja concret; fraza generică ar trebui să fie ultima rezervă, nu motiv de prim rând.

**Z2 — „lumina e echilibrată, fără zone arse" (`lx.why.lightBalanced`) — laudă tehnică goală, inclusiv pe poze fără subiect.**
Apare în 11 din cele 48 de rulări. Condiția (expunere 40–68, lumini arse < 0,02) e adevărată aproape oriunde, ziua. Ajunge să fie motiv de păstrare la un meme primit pe WhatsApp (S2: „Cred că ai păstra-o: e clară și lumina e echilibrată, fără zone arse"), la un ambalaj cu text (M2) și la o stradă banală (L2) — toate respinse de om. Un fotograf nu laudă echilibrul expunerii la o poză fără subiect fotografic; iar ca unic motiv bun, fraza împinge verdictul spre păstrare exact unde nu trebuie. Minim: să nu apară niciodată ca unic motiv bun și niciodată la poze puse deoparte sau cu etichete de captură/conținut primit.

**Z3 — „oamenii sunt mici în cadru, fețele nu le pot judeca" (`lx.note.peopleFar`) ca motiv de PĂSTRARE.**
La F4 și F6, o limitare a aplicației deschide lista de motive pentru care poza e păstrată. După valul 18, nota e corect scoasă dintre cusururi — dar prin filtrul din `whyText` ajunge în lista de motive bune la păstrate. Un fotograf nu-și motivează o alegere prin ce nu poate judeca. Nota poate rămâne informativă în alte ecrane; ca motiv de păstrare, trebuie scoasă.

**Z4 — „arată bine" (`lx.why.fallbackKeep`) lângă un cusur care o contrazice.**
La N5: „Cred că ai păstra-o: arată bine, deși e prea întunecată" — la un nivel de lumini de 8, adică aproape negru. Fraza de rezervă nu verifică cusurul găsit în aceeași propoziție. E aceeași familie cu afirmația falsă prinsă în valul 15 la cazul N5, scăpată acum pe drumul de rezervă: rezerva de păstrare nu are voie să stea lângă un cusur de întuneric sever (și, cu V8, cazul primește un motiv adevărat).

**Z5 — „doar un scor mai mic decât al celorlalte poze" (`lx.why.peopleFallbackDrop`) poate fi falsă.**
La R2 (pe drumul fără context de serie), scorul e 99 — egal cu al cadrului câștigător; diferența reală e claritatea (88 vs 95), nu scorul. Fraza afirmă o comparație de scoruri pe care funcția n-o face. În aplicația reală, cu context de serie, R2 primește textul de dublură; dar orice suprafață care arată explicația fără context de grup poate tipări o comparație falsă. Minim: fraza să nu mai vorbească despre scor („nu văd un cusur anume" ajunge).

**Z6 — „chipul se vede clar, de aproape" (`lx.note.closeUp`) la poze de grup.**
Nota se judecă pe fața principală (≥ 6% din cadru), dar la F3 — grup de 4 persoane — sună ca și cum poza întreagă ar fi un prim-plan. Zgomot mic, de formă: la `faceCount ≥ 3`, nota ar trebui să tacă sau să se refere la persoana numită.

---

## 4. Ce funcționează deja (rânduri de control)

Ca să nu se „repare" ce e bun: când comparația e concretă, vocabularul de azi e deja la nivel profesional — R3 cu context („e aproape la fel cu una în care are ochii deschiși"), R4 („e aproape la fel cu una mai clară și e mișcată"), R1, F3 cu „deși cineva are ochii închiși" spus cinstit la o poză păstrată, C1 după corecțiile valului 16 (locul, zâmbetul, ochii — fără afirmații nemăsurate). Tiparul e clar: explicațiile sunt bune exact unde numesc o diferență măsurată între două lucruri concrete, și cad în fraze standard exact unde vocabularul nu are cuvânt pentru ce se vede (somn, râs, orizont, apă în mișcare, noapte fără lumini, cusururi blânde). Cele 14 propuneri de mai sus umplu exact aceste găuri, fiecare cu pragul ei.

## Limite

- Setul e mic (48 de cazuri sintetice, la nivel de semnale): majoritatea cheilor noi au 1–2 cazuri în cele 20. Acolo unde categoria e subreprezentată în fixture (orizont măsurat: 1 caz din 48), numărul mic e o proprietate a setului, nu a galeriilor reale — am spus-o la fiecare cheie.
- `keptSubjects` a fost gol (motor virgin): motivul „genul de poză pe care o păstrezi" nu a fost exercitat în această rulare; zgomotul lui nu e judecat aici.
- Explicațiile „de fotograf" sunt judecata mea pe semnalele cazului, nu măsurători noi; condițiile propuse sunt verificabile pe aceleași semnale, iar pragurile folosesc constante care există deja în cod (`SHARPER_BY`, `NIGHT_BRIGHT_LEVEL`, `BABY_TAG`, pragul de întuneric 28, `judgedSharpness`).

---

*(Continuarea — părțile C și D — e în fișierul pereche `val-19-anexa.md`, același loc; raportul a fost împărțit în două fișiere doar din limita tehnică a trimiterii.)*
