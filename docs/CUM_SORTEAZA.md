# Cum sortează Cherrypic pozele

Documentul spune, pe înțelesul oricui, ce se întâmplă cu o poză din clipa în care intră în aplicație
până când e păstrată, lăsată de decis sau ștearsă. La final e o anexă tehnică, cu fișierele și pragurile.

Scris după QA-ul fluxului de sortare (decembrie 2026). Unde regula a fost reparată atunci, scrie
„(reparat la QA)”.

---

## Pe scurt

1. **Aplicația citește poza** (din galerie sau aleasă de mână) și îi face o „amprentă” mică.
2. **O analizează**: cât e de clară, cât e de luminată, dacă are oameni, ochi deschiși, animale, text.
3. **Îi dă o notă** de la 0 la 100 („scorul AI”), care învață din alegerile tale.
4. **Hotărăște** una din patru:
   - **Păstrate** — poza e bună și aplicația e sigură;
   - **De decis** — nu e sigură; te întreabă pe tine;
   - **Nu păstrez** — are un cusur clar și nu pierzi nimic dacă pleacă;
   - **Deoparte** — capturi de ecran și documente (bonuri, foi); nu sunt „poze de ales”.
5. **Seriile** (rafale, poze aproape identice): rămâne un singur cadru, cel mai bun.
6. **Tu ai ultimul cuvânt**: ce hotărăști tu nu mai e schimbat de nicio trecere automată.
7. **Nimic nu se șterge singur.** Curățenia îți propune, tu confirmi, iar Android mută pozele în coș
   (30 de zile de recuperare).

### Plasa de siguranță (regulile care nu se negociază)

- O poză **cu oameni sau cu animale** nu ajunge niciodată singură la „Nu păstrez” pentru scor,
  gust, oră sau cusur. Cel mult ajunge „De decis”.
- Singura excepție: într-o **serie**, un cadru e scos doar dacă e **chiar o dublură** a celui păstrat
  (amprentă aproape identică) **și** pe cel păstrat sunt **aceiași oameni** (cel puțin la fel de mulți,
  aceleași persoane numite). Altfel: „De decis”.
- O poză **fără oameni** e scoasă pentru „mișcată” sau „întunecată” doar dacă și **al doilea judecător**
  (modelul CLIP) vede același cusur. Pozele fără vector CLIP (vechi, sau pe web) sunt judecate ca înainte.
- **Ce ai hotărât tu** (Păstrez, Nu păstrez, Mai târziu, alegerea dintr-o serie) nu se rescrie.

---

## Pas cu pas

### 1. Importul

**Ce intră:** fișierele alese (sau pozele noi din galerie, citite automat).

**Ce se întâmplă:**
- Formatele nesuportate (video, HEIC pe telefoane fără decodor) sunt sărite și spuse pe nume.
- Ce e **deja în bibliotecă** (aceeași adresă din galerie, sau același nume + mărime) nu se mai importă:
  un re-import nu dublează nimic (verificat la QA: 20 de poze importate de două ori → tot 20).
- Fiecare poză primește o **miniatură**, o **amprentă** (dHash, 64 de biți) și **data**: din EXIF;
  fără EXIF (capturi, poze primite), din **numele fișierului** (`Screenshot_20261125-…`), abia apoi
  data fișierului (reparat la QA: capturile apăreau la ziua importului).

**Două trepte:**
- **Treapta ușoară** (fiecare poză): claritate și lumină măsurate pe miniatură. Pozele fără „vecini”
  (nicio poză aproape identică) primesc imediat o decizie, ca să apară repede pe ecran.
- **Treapta completă** (fețe, ochi, zâmbet, obiecte, text, CLIP): pentru membrii unei serii și pentru
  orice poză pe care treapta ușoară ar fi scos-o. Treapta ușoară **nu mai scoate singură** nimic: o poză
  „ratată” pe miniatură rămâne „De decis” până o vede analiza completă (reparat la QA: un portret singur,
  întunecat, ajungea la „Nu păstrez” fără să se fi căutat vreo față).

**Ce vezi:** bara de progres („Analizez…”, apoi „Grupez seriile”), pozele apar pe măsură ce sunt gata.

### 2. Nota (scorul AI)

Un model pentru fiecare fel de poză (portret, grup, peisaj…), care pornește din reguli de fotografie
(claritate, lumină, compoziție, ochi deschiși, zâmbet) și se mută după alegerile tale. Claritatea e
judecată „ca un om”: întunericul nu e neclaritate, fundalul estompat nu e neclaritate, noaptea cu lumini
nu e subexpunere, aparatul mișcat e altceva decât neclar.

### 3. Decizia pentru o poză

| Situația | Rezultat |
|---|---|
| Captură de ecran / document (hârtie, mult text, fără oameni) | **Deoparte** (stă „De decis”, dar nu în triaj) |
| Fără oameni/animale, scor mic **și** cusur confirmat (sau „nimic recunoscut”, ex. o captură de joc) | **Nu păstrez** |
| Moment (tort, joacă, râs) cu scor aproape de prag, ochi deschiși, subiect clar | **Păstrate** |
| Oameni, fețe clare, ochi deschiși, fără cusur, scor decent | **Păstrate** |
| Scor peste pragul de păstrare, cu un subiect recunoscut | **Păstrate** |
| Orice altceva (inclusiv orice poză cu oameni care nu e sigur bună) | **De decis** |

Pragurile: păstrare **65**, scoatere **35**, mutate cel mult puțin când biblioteca e foarte
întunecată/foarte reușită; „Strict”/„Îngăduitor” le mută cu 8 puncte.

### 4. Seriile

Pozele aproape identice (amprentă apropiată; sau puțin diferite dar la câteva secunde; sau același
subiect la câteva minute) formează o **serie**. Oameni diferiți în aceeași scenă sunt despărțiți după
fețe. Din serie:
- rămâne **cadrul cu scorul cel mai mare** (la egalitate: ochii deschiși, zâmbetul, gustul tău);
  un cadru cu cusur (ochii închiși, mișcat) nu câștigă în fața unuia curat cu scor apropiat;
- celelalte merg la **Nu păstrez** doar dacă sunt dubluri cu aceiași oameni; altfel **De decis**;
- dacă nici cel mai bun nu e destul de bun, fiecare cadru își păstrează verdictul lui.

Gruparea folosește acum datele analizei complete (reparat la QA: în aplicație rula pe analiza ușoară,
fără fețe, și doi oameni diferiți în aceeași scenă ieșeau „dubluri”, unul scos).

**Verificat la QA:** o rafală de 5 cadre cu un portret (unul mișcat) → 1 păstrat, 4 „Nu păstrez”,
inclusiv cel mișcat; doi oameni diferiți pe același fundal → nu sunt serie, niciunul scos.

### 5. Momentele (după import)

Pozele făcute la cel mult 3 minute una de alta sunt un **moment**. Din momentele de 3+ poze rămân
1–3 păstrate (după severitate); din restul pozelor **fără oameni și fără animale** trec la „Nu păstrez” doar cele
care arată la fel cu una păstrată. Peisajul, mâncarea și clădirea din aceleași trei minute rămân cum erau (înainte rămânea
una singură). O poză slabă iese dacă e aceeași scenă; una pe care AI-ul o ținea, doar dacă e aproape copie. Primele
30 de alegeri, severitatea „strict”, modul vânzător și obiceiul învățat din momentele tale („din zece păstrez două”) scot și cadre
bune din aceeași scenă. Până vede CLIP pozele, asemănarea se judecă după amprentă și etichete.
Pozele cu oameni sau animale nu sunt scoase niciodată după oră (reparat la QA: o poză cu ochii închiși
putea fi scoasă doar pentru că altcineva, în același moment, avea ochii deschiși; animalele nu erau ocrotite).

### 6. Capturi și documente („Deoparte”)

Recunoscute după nume/dimensiuni (capturi), după „hârtie” (luminoasă, pală, cu muchii) sau după text.
Apar în Galerie la „Capturi și documente”, nu în „De ales”. Nicio trecere automată nu le dă
„Nu păstrez” (reparat la QA: severitatea și re-scorarea le dădeau, deci intrau la ștergere).

### 7. Gustul tău

- **Scorul** învață din fiecare Păstrez / Nu păstrez.
- **Gustul personal** (din amprentele CLIP ale pozelor hotărâte de tine): când ghicește bine ≥70% din
  alegerile nevăzute, poate păstra o poză nehotărâtă fără cusur sau poate coborî un pas o poză fără
  oameni și fără animale (reparat la QA: animalele nu erau ocrotite).
- **„Ce păstrezi de obicei?”** (core/likes.ts): câteva bife, de sărit și de schimbat oricând din „AI-ul tău”. Felurile
  bifate urcă nota, celelalte o coboară, cu atât mai puțin cu cât ai ales deja mai multe poze de felul lor; o alegere pe dos
  stinge bifa repede. Bifele nu scot nicio poză: ce ar pleca doar din cauza lor rămâne „De decis”, iar pozele de felul
  bifat nu ies din momentul lor.
- **Toleranța la „mișcat”**: dacă salvezi des poze scoase ca mișcate, pragul devine cu până la 25% mai blând.

### 8. Cât hotărăște singur (autonomia)

- **Doar sugerează**: aduce pozele noi, tu pornești sortarea.
- **Sigur (implicit)**: aduce și sortează singur pozele noi de azi; te întreabă doar de cele nesigure.
- **Decide tot (Pro)**: și pozele nesigure fără oameni/animale trec la „Nu păstrez” (nimic nu se șterge);
  frâna: doar cât precizia lui pe alegerile tale rămâne sigură.

### 9. Alegerile tale

- **Sortează acum** (cardurile): dreapta = Păstrez, stânga = Nu păstrez, sus = Mai târziu.
  „Înapoi” desface exact ultimul card (reparat la QA: anula ultimul eveniment din istoric, uneori al
  altei poze, iar după o comparare lăsa câștigătorul).
- Orice alegere a ta e marcată „a omului”: severitatea, re-scorarea, momentele, gustul nu o mai ating.
  „Păstrează doar asta” într-o serie și acțiunea pe o selecție sunt și ele alegeri ale tale (reparat la QA).
- **Anulează** pune la loc statusul **și** cine îl pusese (reparat la QA: după anulare, o propunere a
  motorului rămânea „hotărâtă de tine”).

### 10. Curățenia și ștergerea

- **Curățenia săptămânii**: ce ai la „Nu păstrez” din ultimele 7 zile și cadrele în plus din serii —
  doar dublurile cu aceiași oameni (reparat la QA: propunea și cadrele lăsate „De decis” pentru că aveau alt om).
- **Seriile, dintr-o atingere** (BurstTidy): vezi fiecare serie, alegi cadrul; celelalte trec la „Nu păstrez”.
- **Șterge respinsele**: în bloc, ocolește familia (persoanele numite) pe care a scos-o motorul și
  documentele; ce ai scos tu pleacă.
- **Deoparte → Șterge capturile**: capturile alese chiar pleacă (reparat la QA: erau ocolite).
- Ștergerea trece prin **confirmarea Android** și **coșul galeriei**; **favoritele** din galerie nu se
  șterg, revin la „Păstrate”. Dacă închizi fereastra Android, pozele se întorc exact unde erau
  (reparat la QA: rămâneau la „Nu păstrez” și plecau la următoarea ștergere).

### 11. Cifrele de pe ecrane

Azi, Galerie (Toate / Păstrate / De ales / Nu păstrez), Zile și ziua deschisă numără aceleași poze
(verificat la QA pe 20 de poze în 4 zile: 17 poze + 3 „Deoparte”; pe zile 7 / 7 / 3 + capturile).
„N poze de văzut” din mai multe zile nu mai poartă data unei singure zile (reparat la QA).

---

## Anexă tehnică

### Fluxul, cu fișierele

| Pas | Intră | Iese | Unde |
|---|---|---|---|
| Filtrare, deja importate | `File[]`, `mediaUris` | `images` noi | `importFiles` (core/importPipeline.ts), core/alreadyImported.ts |
| Treapta 1 | fișier | miniatură, preview, `dHash`, claritate/expunere ușoare, `paperScore` | `stageOnePrepare`, core/stageOneNative.ts |
| Serie sau singură | `dHash`, ora din nume/fișier | `heavy` | `isSeriesCandidate` (core/twoStagePlan.ts) |
| Decizia rapidă | analiza ușoară | `status` (niciodată `rejected`: `needsCheck`) | `processOne(heavy=false)`, `statusFromScore`, `asideOf` |
| Analiza completă | bitmap | `AnalysisRecord` complet | `upgradeIndex` → `analysisPool.analyze` (workers/faceAnalysis.worker.ts sau core/nativeAnalysis.ts) |
| Scor | `AnalysisRecord` | `aiScore`, factori, incertitudine | `contextEngine.predict` (core/learning/ContextEngine.ts) |
| Decizia | scor + analiză + praguri | `PhotoStatus` | `decidePhotoStatus`, `hasNamedDefect`, `defectConfirmed` (CLIP), core/qualityJudge.ts |
| Grupare | `HashInput[]` (lot + negrupate ±2 zile) | grupuri + `bestId` | workers/hashCompare.worker.ts, core/groupSelection.ts |
| Verdictul seriei | membri + praguri | schimbări de status | core/seriesVerdict.ts + core/trustGuard.ts |
| După import | toată biblioteca | momente, serii, Deoparte | `applyMoments` (state/store.ts), core/moments.ts |
| Ochi/persoane/animale | după primul rezultat | `allEyesOpen`, persoane, animal numit | `schedulePost` → core/backgroundIdentity.ts |
| Fundal | CLIP, claritate pe față, gust | scor, etichete, `promote/demote/softenAutoPicks` | lumin/clipBackfill.ts, lumin/faceFocus.ts, lumin/tasteApply.ts, lumin/trainingGate.ts |
| Autonomie | pozele de azi | import + `acceptDayPicks` | lumin/autoSort.ts, lumin/twin.ts |
| Severitate / re-scorare | biblioteca | statusuri noi (fără ce e al omului) | `setCullingStrictness`, `rescorePhotos` → core/redecide.ts |
| Alegerea omului | id, status | `aiDecided: false`, istoric cu `previousAiDecided` | `setStatus`, `keepOnlyInGroup`, `bulkSetStatusForSelection`, `restoreDecisions`, `undo` |
| Ștergere | id-uri | coșul Android, rânduri șterse, favorite înapoi | `trashPhotos`, `deleteRejectedPhotos` (state/store.ts), state/batchOps.ts `autopilotKeeps` |

### Cine are voie să schimbe un status

`PhotoRecord.aiDecided`: `true` = motorul; `false` = omul; absent = date vechi (tratate ca ale omului,
vezi core/aiDecision.ts `lockedFromAutoDecision`). Toate trecerile automate citesc rândul **din bază**
înainte să scrie și ocolesc ce e al omului; documentele/capturile (`aside`) nu primesc alt status decât
`review` de la motor.

### Pragurile

| Ce | Valoare | Unde |
|---|---|---|
| Păstrare / scoatere | 65 / 35 (banda adaptivă 55–78), strict/lax ±8 | core/scoreThresholds.ts |
| Neclar | claritatea judecată < 45 (×(1−toleranță), toleranța ≤ 0,25) | core/qualityJudge.ts, core/defectTolerance.ts |
| Expunere | ±15 față de 50; noaptea cu lumini nu e defect | core/qualityJudge.ts |
| CLIP confirmă | `sharp` < 0,4, `exposure` < 0,5 | `CLIP_SHARP_CONFIRM`, `CLIP_DARK_CONFIRM` |
| Oameni buni păstrați | scor ≥ prag − 12 | `GOOD_PEOPLE_MARGIN` |
| Moment | scor ≥ prag − 22 | core/momentKind.ts |
| Serie | ≤ 14 biți; ≤ 24 biți la ≤ 45 s; ≤ 26 biți la ≤ 8 min cu același subiect | workers/hashCompare.worker.ts |
| Dublură (plasa) | ≤ 18 biți, aceiași oameni | core/trustGuard.ts |
| Cadru cu cusur vs. curat | marja 12; zgomot 3 | core/seriesVerdict.ts |
| Moment (oră) | 3 min, ≥ 3 poze; păstrate 1–3; iese doar ce arată la fel (CLIP ≥ 0,78; una bună, doar aproape copie: ≤ 10 biți și CLIP ≥ 0,93) | core/moments.ts |
| Gust | ≥ 0,85 păstrează, ≤ 0,15 coboară (fără oameni/animale) | lumin/tasteApply.ts |

### Cum s-a testat

- Seturi generate cu Pillow din docs/real-photo-samples (rafală de 5 cu un cadru estompat, doi oameni
  diferiți lipiți pe același fundal, peisaje, întuneric, noapte, capturi PNG, un bon, mâncare, portrete
  singure estompate/întunecate), cu date EXIF pe trei zile; importate în aplicație (Vite + Chromium,
  393×820, ro-RO); starea fiecărei poze citită din IndexedDB și din store, înainte și după analiza din fundal.
- Teste vitest: src/core/importSafety.test.ts, src/core/redecide.test.ts, src/state/sortingFlow.test.ts,
  src/core/moments.test.ts, src/lumin/tasteApply.pairs.test.ts.

### Riscuri rămase

- Pe web nu există CLIP; respingerile pentru „întunecat/mișcat” fără oameni se fac după regula veche.
- Așteptarea analizei complete înainte de grupare lungește faza „Grupez seriile” (în schimb, verdictul
  seriei e corect). La prima pornire, încărcarea modelelor intră în această fază.
- Previzualizarea severității (core/strictnessPreview.ts) nu simulează regula seriilor: poate număra
  câteva poze „păstrate” în plus față de ce face apăsarea.
- Anularea nu „dezvață” modelul: o alegere anulată a apucat să antreneze scorul.
- Persoanele nenumite din serii se deosebesc după fețe doar dacă detectorul le-a găsit; o față
  nedetectată (mișcată, din profil) contează ca „fără oameni” la plasa de siguranță.
