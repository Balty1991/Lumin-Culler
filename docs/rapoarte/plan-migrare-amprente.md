# Planul migrării amprentelor (embedding-urilor) — S9-1, actualizat la 17 decembrie 2026

**Programul „Venituri din abonamente" · Muse cercetează și raportează, Claude implementează ca tură dedicată**
Sursa originală: valul 7, partea C (agentul X5), planul în 12 pași — extras fidel mai jos, cu fiecare pas verificat și actualizat pe codul curent.
Baza de cod a verificării: `origin/claude/redesign-c` la `406f39c0`; liniile din `src/core/db.ts` și `src/state/store.ts` verificate și pe `origin/claude/fix-serii` (diferențele de linie sunt notate unde există).
**Acest fișier e de sine stătător:** nu cere alt document. Unde un pas diferă de planul din valul 7, diferența e marcată vizibil cu **ACTUALIZARE**.

---

## 0. Punctul de plecare, măsurat azi, și ținta

**Boala rămasă e una singură și e numită exact** (remăsurarea de pornire, valul 16/R1, aceeași montare ca în valurile 11–16: build de producție, profil proaspăt de 30.000 de poze, Pixel 7 emulat, CPU ×4):

- Înainte de Azi există **un singur bloc de 10.817 ms** (pornit la ~8,7 s de la navigare). Compoziția lui: materializare Dexie ~53% + colectare de gunoi ~30% + `store.ts` ~8%. Nu mai conține nicio punctare — e citirea integrală însăși.
- Sursa: `reloadPhotoViewsInner` (`src/state/store.ts:1237–1238` pe redesign-c, `:1235` pe fix-serii):

```ts
const [photos, analyses] = await Promise.all([db.photos.toArray(), db.analyses.toArray()]);
```

— toate cele 30.000 de poze și toate cele 30.000 de analize, **cu embedding-urile CLIP de câte 512 numere** (plus, unde există, imagine 1024, animal, fețe), materializate într-o hartă, apoi 30.000 de `toView` și o sortare.

- Timpul până la Azi la 30.000: **~21,9 s** pe montarea de măsură (variație între rulări 21–25 s în valuri diferite; rapoartele se păstrează pe telefon, valorile absolute nu).
- Primul minut **după** Azi e închis (cea mai mare sarcină 1,8 s) și nu face obiectul acestui plan.

**Ținta planului** (din măsurătorile S9 din valul 2, reluate în valul 7): același drum de încărcare fără vectori durează **0,19 s la 5.000 / 0,74 s la 20.000**, față de 1,41 s / 9,46 s cu vectori — adică 87–92% din timpul de citire e deserializare de vectori pe care drumul de pornire nu-i citește ca valori. Greutatea rândurilor: 442 MB vs 31 MB (JSON, la 20.000). Ținta de acceptare a turei: timpul de încărcare a analizelor **≤ 25% din cel de dinainte**, pe bancul de la pasul 11; pe montarea de 30.000, blocul de pornire trebuie să dispară ca bloc unic, iar timpul până la Azi să coboare spre banda **~4–6 s** (ținta actualizată din valul 11 pentru pornirea la 30.000 după migrare).

**Cum se verifică după fiecare pas:** pașii 1–9 nu trebuie să miște cifrele de pornire în rău (martori: timpul până la Azi și cea mai mare sarcină înainte de Azi, aceeași montare); câștigul apare o singură dată, la pasul 4 faza de ștergere + pasul 11 (dovada). Orice pas care rupe un martor se oprește acolo.

---

## 1. Decizia de formă (neschimbată din valul 7)

Depozit unic = tabela **existentă** `clipEmbeddings` (în schemă din v10: `clipEmbeddings: 'photoId, modelId'` la `src/core/db.ts:1007`; înregistrarea la `db.ts:808–820`; tabela declarată la `db.ts:832`), cu înregistrarea extinsă prin câmpuri neindexate:

```ts
interface ClipEmbeddingRecord {           // numele istoric rămâne; rolul devine „vectorii unei poze"
  photoId: string;
  modelId: string;                        // modelul vectorului CLIP (ca azi)
  values: Float32Array;                   // CLIP 512 (ca azi)
  imageValues?: Float32Array;             // fostul AnalysisRecord.imageEmbedding (1024)
  petValues?: Float32Array;               // fostul AnalysisRecord.petEmbedding
  faceValues?: Float32Array[];            // fostele faces[i].embedding, ÎN ACEEAȘI ORDINE ca AnalysisRecord.faces
  ts: number;
}
```

De ce așa (argumentele din valul 7, reverificate azi):

- **Niciun bump de versiune Dexie.** Versiunea curentă a schemei e 15 (`db.ts:1103`); câmpurile noi sunt neindexate, deci nu cer versiune nouă — precedent chiar în db.ts. Un bump ar face downgrade-ul imposibil la deschidere (VersionError, biblioteca ar părea goală); ruta fără bump îl ține funcțional un ciclu întreg (pasul 9).
- `Float32Array` se stochează nativ în IndexedDB, ~jumătate din spațiul lui `number[]` (comentariul existent de la `ClipEmbeddingRecord`, `db.ts:812–816`, o spune deja).
- Toți consumatorii reali lucrează per-poză sau prin scanare completă pentru matrice — niciunul nu cere index secundar pe vectori.
- **Precizie, spus onest:** trecerea `number[]` → `Float32Array` rotunjește la float32 (~1e-7 relativ). Matricea de căutare CLIP lucrează deja în Float32Array; pentru fețe, testul de migrare verifică DERIVA similarității, nu egalitatea brută (pasul 10).
- Vectorii de referință ai persoanelor (`db.persons[].embeddings`, `db.ts:667`) **NU se migrează** — rămân cum sunt.

Cele 4 câmpuri de vectori care pleacă din rândurile `analyses`, azi la: `AnalysisRecord.imageEmbedding` (`db.ts:602`, 1024 dimensiuni, doar poze fără fețe), `clipEmbedding` (`db.ts:610`, 512, toate pozele), `petEmbedding` (`db.ts:623`), `FaceInsight.embedding` (`db.ts:283`, în `faces[]`). **ACTUALIZARE:** liniile sunt identice cu cele din valul 7 — forma datelor nu s-a mișcat deloc între timp.

---

## 2. Planul în 12 pași (extras fidel din valul 7, actualizat)

### Pasul 1 — Forma + comentariile + neutralizarea minei

Extinde `ClipEmbeddingRecord` ca mai sus în `src/core/db.ts`; rescrie comentariul tabelei: rolul real devine „depozitul tuturor vectorilor"; neutralizează `db.clipEmbeddings.clear()` din `src/ui/ClipLabPanel.tsx:87` (șterge doar câmpul `values`, sau acțiunea de laborator se retrage) — **ÎNAINTE de orice copiere**. Motivul (X5-4, valabil și azi): tabela nu e scrisă niciodată în producție, iar panoul de laborator face `clear()` pe ea; după migrare, același `clear()` ar șterge toți vectorii bibliotecii.

**ACTUALIZARE:** nimic nu s-a schimbat aici din valul 7 — `ClipLabPanel.tsx:87` conține încă `void db.clipEmbeddings.clear();`, producția încă nu scrie niciodată în tabelă (verificat: în tot `src/`, `db.clipEmbeddings` apare doar la comentarii și la acest `clear()`), iar comentariul tabelei e tot cel vechi. Pasul se execută exact cum a fost scris.

### Pasul 2 — Stratul de acces

Fișier nou `src/core/photoVectors.ts`, singura ușă: `getVectors(photoId)`, `bulkVectors(ids)`, `scanVectors(cb)` (pentru matricea de căutare), `putVectors(photoId, partial)`, `stripFromAnalysis(row)` (șterge mecanic cele 4 câmpuri dintr-un obiect-rând). Citire dublă în tranziție: întâi tabela, apoi câmpurile vechi din rând (pentru rândurile nemigrate încă).

**ACTUALIZARE:** fișierul nu există încă (verificat) — pasul e intact. Nicio schimbare.

### Pasul 3 — Steagul `clipPeople`

`AnalysisRecord` primește `clipPeople?: boolean` (câmp neindexat, fără bump); `peopleInFrame` îl folosește în loc de vector când există.

**ACTUALIZARE — contextul s-a schimbat, steagul rămâne necesar, cu rol lărgit.** În valul 7, problema era că `peopleInFrame` rula zero-shot pe valorile CLIP în `toView`, la fiecare poză, la fiecare pornire. Între timp (valul 15, partea 0, `e0a705fb`) punctarea a fost mutată după pornire: `toView` (`src/state/store.ts:1134`) pune acum în coada `peopleClipQueue` perechea `{ id, emb: analysis.clipEmbedding }` pentru pozele fără fețe și fără etichetă de oameni, iar `settlePeopleInFrame` (`store.ts:1256` și urm.) punctează pe felii de 300, la 1,5 s după încărcare. `peopleInFrame` însuși e neschimbat (`src/core/contentNotes.ts:70`).

Ce înseamnă asta pentru plan:

- Blocul de pornire nu mai conține punctarea (dovedit în R1), dar **materializarea vectorilor rămâne**: `toArray()` de la pasul 0 îi deserializează pe toți, iar coada îi copiază în memorie pentru toate pozele fără fețe.
- Cu steagul scris la analiză și de funcția de migrare, `toView` nu mai pune vectorul în coadă deloc: pune doar id-ul (sau nimic, dacă steagul e deja cunoscut), iar `settlePeopleInFrame` citește steagul. Forma cozii devine `{ id: string }[]` + o ramură pentru rândurile fără steag (nemigrate încă), care citesc vectorul prin stratul de la pasul 2.
- Steagul se scrie în aceleași locuri unde se scrie azi `clipEmbedding`: producătorii de la pasul 5 și funcția de migrare de la pasul 4 (din vectorul CLIP, înainte de ștergerea câmpului).

### Pasul 4 — Funcția de migrare

Fișier nou `src/core/vectorMigration.ts`, pornită din `boot()` DUPĂ `booted: true`, în fundal:

- coada de lucru = rândurile care încă au vreunul din cele 4 câmpuri (prezența câmpului E coada — fără tabelă de stare separată);
- tranșe de câte 200 de rânduri, prin cursor, cu pauze între tranșe, pauză totală cât rulează un import sau citirea galeriei;
- per rând, într-o singură tranzacție pe `[analyses, clipEmbeddings]`: scrie înregistrarea de vectori (cu `modelId` = modelul CLIP curent din `clipManifest` pentru rândurile cu CLIP; rândurile fără CLIP primesc înregistrare fără `values`), calculează `clipPeople` din vectorul CLIP, verifică prin recitire numărul de valori scrise, apoi scrie rândul de analiză FĂRĂ cele 4 câmpuri (prin `stripFromAnalysis`), păstrând tot restul;
- **întrerupere la jumătate = reluare sigură prin construcție:** scrierea vectorilor precede ștergerea câmpurilor în aceeași tranzacție; un proces omorât în tranșă lasă rândul fie nemigrat (se reia), fie migrat complet. Un rând nu poate rămâne „șters din analyses, nescris în tabelă";
- la final (zero rânduri cu câmpuri), scrie steagul localStorage `cp.vectorMigration.v1 = done` — doar informativ; coada goală e dovada reală.

**ACTUALIZARE:** `vectorMigration.ts` nu există încă — pasul e intact. Punctul de pornire în codul curent: `boot: async` la `src/state/store.ts:3211`, cu `booted: true` pus la `store.ts:3260`, după încărcarea vederilor. Funcția de migrare se agață după acest punct, în lanțul de lucru amânat de după pornire, cu aceeași disciplină de cedare ca trecerile deja feliate (nu devine o sarcină nouă mare: tranșele de 200 cu pauze sunt sub banda de 1,0–1,8 s a lanțului amânat). **Atenție la interacțiune:** `settlePeopleInFrame` pornește la 1,5 s după încărcare și citește coada construită la `toView`; migrarea nu trebuie să șteargă câmpul `clipEmbedding` al unui rând cât coada lui e încă neprocesată — ordinea sigură e ca migrarea să pornească după prima stabilire a cozii sau ca `settlePeopleInFrame` să citească prin strat (pasul 2), care vede ambele forme. A doua variantă e cea curată și e deja cerută de pasul 6.

### Pasul 5 — Producătorii scriu direct în tabelă

Din aceeași versiune, ca rândurile noi să nu intre în coada de migrare:

- `src/core/nativeAnalysis.ts:834` (CLIP) și `:837` (imagine) — ansamblul nativ scrie vectorii prin `putVectors`, nu în rândul de analiză;
- `src/core/importPipeline.ts:810` și persistența analizei — împarte înregistrarea: scalar → `analyses`, vectori → tabelă, aceeași tranzacție;
- `src/workers/faceAnalysis.worker.ts` — întoarce fețele ca azi; împărțirea `faces[].embedding` se face la persistență, în importPipeline/store;
- `src/lumin/clipBackfill.ts:93–115` — backfill-ul CLIP scrie `values` + `clipPeople` în tabelă în loc de rând; condițiile lui de „nemigrat" (`a.clipEmbedding === undefined`, liniile 93 și 111) devin interogări pe strat;
- `src/lumin/aestheticMigrate.ts`, `src/lumin/speciesRelabel.ts` — scriu prin strat.

**ACTUALIZARE:** liniile producătorilor sunt aproape identice cu valul 7 (imagine: 838 → **837**; restul neschimbate). De adăugat un drum pe care valul 7 nu-l avea: **rescorarea** din `clipBackfill.ts:222–229` citește `a.clipEmbedding` pentru perechile de scor (după felierea din valul 15 funcționează pe date încărcate) — la migrare, citirea ei trece prin strat ca orice consumator, fără pas separat. Scriitorii de rânduri `analyses` numărați azi sunt aceiași 8 ca în valul 7 (vezi pasul 7).

### Pasul 6 — Consumatorii citesc prin strat

Fișierele numărate în tabelul de atingeri (secțiunea 4), fiecare rescris să citească vectorii prin `photoVectors.ts`:

- matricea de căutare CLIP se construiește din `scanVectors`, nu din `analyses.each`;
- `hashCompare.worker.ts` primește vectorii în mesajul de lucru — îi cere apelantul prin strat și îi trimite; workerul nu atinge baza (azi workerul deja lucrează doar pe mesaje, deci forma rămâne);
- restul: `similarPhotos.ts`, `seriesRepair.ts`/`seriesVerdict.ts`, `ContextEngine.ts` + `embeddingMemory.ts`, `photoVerdict.ts`, `trustGuard.ts`, `contentNotes.ts` (doar steagul, pasul 3), `faceIdentity.ts`, `faceClustering.ts`, `sfaceClustering.ts`, `backgroundIdentity.ts`, `petIdentity.ts` + `albums.ts`, `tasteApply.ts`, `trainingGate.ts`, `bestTake.ts`, `lookalike.ts`, `faceStrip.ts`, `frameComposite.ts`, `GalleryWall.tsx`, `People.tsx`, `WhoIsThis.tsx`, `store.ts` (potrivirile de persoane citesc vectorii fețelor prin strat).

**ACTUALIZARE — căi mutate și numărătoare reîmprospătată (verificat azi, fișiere non-test):**

- `clipSearch.ts` s-a mutat: acum `src/core/clip/clipSearch.ts`, matricea tot din `db.analyses.each` (linia 80–81) — devine `scanVectors`.
- `embeddingMemory.ts` s-a mutat: acum `src/core/learning/embeddingMemory.ts`.
- Potrivirile de persoane din `store.ts`: acum la `:1345–1348` (era 1306–1346) și `:5475` (era 5294).
- Numărătoarea atingerilor e practic neschimbată: `clipEmbedding` 22 fișiere / 65 mențiuni (valul 7: ~62), `imageEmbedding` 10 / 25 (identic), `petEmbedding` 6 / 17 (identic), `faces[].embedding` ~20 fișiere (identic). Planul de rescriere nu s-a mărit între timp.

### Pasul 7 — Punct unic de scriere a analizelor + santinelă

Toate scrierile pe `db.analyses` trec printr-un ajutor care aplică `stripFromAnalysis`; test de gardă în `regressionGuards.test.ts` care pică la orice `db.analyses.put/add/bulkPut` direct în afara ajutorului. Motivul (X5-7): 8 fișiere scriu direct în analize, multe prin răspândirea obiectului întreg — o copie veche rescrisă ar reintroduce vectorii după migrare.

**ACTUALIZARE:** scriitorii numărați azi sunt exact cei din valul 7, cu aceleași numere: `store.ts` (8 apeluri), `faceIdentity.ts` (4), `clipBackfill.ts` (4), `importPipeline.ts` (3), `speciesRelabel.ts`, `faceFocus.ts`, `aestheticMigrate.ts`, `backupService.ts` (câte 1). Pasul e intact și rămâne condiția ca pașii 5–6 să nu se degradeze în timp.

### Pasul 8 — Backup

`backupService.ts` — exportul, pentru fiecare rând de analiză, reatașează vectorii din tabelă în forma veche de arhivă (**formatul fișierului neschimbat**); restaurarea scrie scalarul în `analyses` și vectorii în tabelă (tranzacția de restaurare primește și tabela `clipEmbeddings`).

**ACTUALIZARE:** structura e la fel ca în valul 7 — exportul citește `db.analyses.toArray()` la `backupService.ts:226` (în `Promise.all`-ul de la `:220`), tranzacția de restaurare e tot la `:529`, cu aceeași listă de tabele (fără `clipEmbeddings` — de adăugat). Un loc în plus față de valul 7: trecerea de corecții de după restaurare recitește analizele la `:572` și scrie rânduri la `:590` — după migrare, scrierea ei trece prin punctul unic de la pasul 7, ca orice scriitor. (Steagul de restaurare întreruptă, adăugat în valul 15 la C-8, nu e afectat: formatul arhivei nu se schimbă.)

### Pasul 9 — Compatibilitate înapoi, în două versiuni

Versiunea migrării NU șterge câmpurile vechi decât prin funcția de migrare — dar ștergerea rând cu rând înseamnă că o aplicație veche deschisă peste o bază migrată PARȚIAL vede vectorii doar pe rândurile nemigrate. De aceea ordinea sigură e:

- **(a)** versiunea N aduce stratul + producătorii pe tabelă + funcția de migrare în mod **COPIERE** (scrie în tabelă, NU șterge câmpurile; citirea preferă tabela);
- **(b)** versiunea N+1 (următoarea lansare obișnuită) pornește **ștergerea** câmpurilor (aceeași funcție, cu steagul de fază) și, după o altă lansare,
- **(c)** versiunea N+2 scoate citirea dublă.

Downgrade din N pe codul vechi: integral funcțional (câmpurile sunt toate la locul lor). Downgrade din N+1: pierde vectorii deja șterși din rânduri pentru codul vechi — fereastră acceptată după un ciclu complet de lansare, de scris în notele versiunii N+1.

**ACTUALIZARE:** pasul e intact și e constrângere de ORDINE A LANSĂRILOR, nu de cod — tura dedicată livrează codul pentru ambele faze (copiere și ștergere, cu steagul de fază), iar pornirea ștergerii se face la lansarea următoare, nu în aceeași versiune cu copierea. Câștigul de pornire se măsoară pe o bază cu ștergerea terminată (pasul 11), chiar dacă în producție el vine la N+1.

### Pasul 10 — Testul de migrare

Bază populată sintetic, după rețeta S9 — înregistrări cu forma exactă din db.ts, dimensiunile reale: CLIP 512 la toate, imagine 1024 la cele fără fețe, fețe 128, animal din producătorul real. Se verifică, automat:

- numărul de vectori pe feluri înainte == după (CLIP / imagine / animal / total fețe);
- derivă: pentru un eșantion de perechi, |cosinus înainte − cosinus după| < 1e-4 (conversia float32);
- învățarea intactă: centroizii din `embeddingMemory` și modelele `contextModels` neatinse (nu sunt în rândurile de analize — testul confirmă că migrarea nu le-a atins), iar o predicție `ContextEngine` pe un set fix de poze dă aceleași decizii înainte/după;
- consumatorii: `clipSearch` întoarce aceleași rezultate ordonate pe interogări fixe; `similarPhotos`/seriile, aceleași grupări pe setul sintetic;
- restaurarea: arhiva produsă din baza de dinainte de migrare, restaurată după, trece aceleași verificări;
- reluarea: migrarea omorâtă simulat la 50% (excepție între tranșe) și repornită ajunge la aceeași stare finală, fără rânduri pierdute;
- structural: după faza de ștergere, niciun rând din `analyses` nu mai are vreunul din cele 4 câmpuri (scanare completă în test).

**ACTUALIZARE:** pasul e intact. De adăugat un caz care nu exista în valul 7, din forma nouă a cozii de la pasul 3: după migrare + o pornire completă, nota „peopleFar" produsă de `settlePeopleInFrame` pe setul sintetic e aceeași ca înainte de migrare (steagul reproduce decizia zero-shot pe cazurile din test).

### Pasul 11 — Dovada de final

Bancul S9 (aceleași biblioteci sintetice de 5.000 și 20.000, aceeași replică a lui `reloadPhotoViewsInner`) rulat pe codul migrat, pe baze migrate complet: ținta = timpul de încărcare ≤ 25% din cel de dinainte (S9: 0,74 s față de 9,46 s la 20k). Rezultatul se scrie în răspunsul către Muse al valului, cu ambele cifre — inclusiv podeaua rămasă (mai jos).

**ACTUALIZARE — dovada are acum doi martori, nu unul:**

1. Bancul S9 de mai sus (comparația istorică, neschimbată).
2. Montarea valurilor 11–16 (build de producție, profil proaspăt de 30.000, CPU ×4): blocul unic de pornire de **10.817 ms** trebuie să dispară ca bloc (rămân cel mult feliile cunoscute de 1,0–1,8 s), iar timpul până la Azi să coboare de la **~21,9 s** spre banda ~4–6 s. Muse remăsoară pe aceeași montare, ca la valurile anterioare.

**Podeaua care rămâne și e declarată, nu ascunsă:** chiar și fără vectori, încărcarea plătește ~0,74 s la 20.000 pe VM (citirea scalară + construcția vederilor), parsarea bundle-ului și citirile mici din poarta de pornire. Migrarea nu promite pornire instantanee; promite scoaterea deserializării de vectori din drum. Instantaneul lui Azi (X5-1) e remediul separat pentru percepția podelei — **nu** face parte din această tură.

### Pasul 12 — Ce se oprește

`db.clipEmbeddings` nu se mai golește nicăieri global; cheia localStorage a migrării vechi de laborator, dacă există, se ignoră.

**ACTUALIZARE:** intact — după pasul 1, singurul `clear()` rămas în cod e cel neutralizat; pasul doar fixează regula ca stare finală.

---

## 3. Ce NU mai e de făcut — reparat între valul 7 și azi

Planul original trata și vecinătățile citirii de analize. Patru dintre ele au fost reparate între timp, în valurile 13–15, și **nu** mai sunt de lucru în tura migrării (sunt trecute aici ca planul să nu ceară muncă deja făcută):

1. **`computePeopleFaces` — citirea integrală a analizelor pentru fețe.** Valul 15, partea 0 (`30a49d21`): `src/lumin/faces.ts:74–79` citește acum în pagini keyset de 800 (`FACE_PAGE`) cu cedare și ține doar pozele cu fețe. Nu mai e un bloc. După migrare devine și mai ieftină automat (rândurile nu mai cară `faces[].embedding`; unde are nevoie de vectorii fețelor, citește prin strat) — fără pas separat în plan.
2. **`applyMoments` — citirea integrală a pozelor.** Valul 13 (D-3): `src/state/store.ts:4821` și urm. citește pozele în pagini keyset de 1.500 și aplică schimbările pe felii de 150. Închis; nu face parte din migrare.
3. **`softenAutoRejects` / `softenAutoKeeps` — citirea tuturor id-urilor.** Valul 14: filtrare întâi în memorie, confirmare în bază doar pentru candidați, pe felii. Închis.
4. **Rescorarea și scrierile de status în masă.** Valul 15 (`c20d13a6`, `67e7f045`): felii cu citiri/scrieri grupate și cedare. Închis. (Citirea de vectori din rescorare trece prin strat la pasul 6, dar felierea ei nu se reface.)
5. **Punctarea CLIP „oameni în cadru" la pornire.** Valul 15 (`e0a705fb`): mutată după încărcare, pe felii — vezi actualizarea pasului 3. Blocul de pornire rămas e pură materializare, tocmai ce rezolvă migrarea.

La fel, reverificările din valurile 13–14 au confirmat închise: primul minut după Azi, Momente la a doua vizită, restanțele de butoane — niciunul nu e în acest plan.

---

## 4. Tabelul atingerilor (numărate azi din cod, fișiere non-test)

| Câmp | Fișiere care îl ating | Scriitorii / producătorii | Cititorii principali |
|---|---|---|---|
| `clipEmbedding` (512) | 22 fișiere, 65 de mențiuni | `nativeAnalysis.ts` (ansamblu), `clipBackfill.ts` (backfill + rescore), `importPipeline.ts` (persistă) | `clip/clipSearch.ts` (matricea), `ContextEngine.ts`, `photoVerdict.ts`, `trustGuard.ts`, `contentNotes.ts` (prin coada amânată, pasul 3), `similarPhotos.ts`, `hashCompare.worker.ts`, `tasteApply.ts`, `seriesRepair.ts`, `seriesVerdict.ts`, `GalleryWall.tsx`, `trainingGate.ts` |
| `imageEmbedding` (1024) | 10 fișiere, 25 de mențiuni | `nativeAnalysis.ts` (4), `importPipeline.ts` | `hashCompare.worker.ts` (7), `ContextEngine.ts`, `similarPhotos.ts`, `learning/embeddingMemory.ts`, `GalleryWall.tsx`, `store.ts` |
| `petEmbedding` | 6 fișiere, 17 mențiuni | `importPipeline.ts`, `backgroundIdentity.ts` | `petIdentity.ts`, `albums.ts`, `AlbumsPanel.tsx` (UI vechi), `importPipeline.ts` (lista de animale cunoscute, prin `analyses.each`) |
| `faces[].embedding` (128 SFace / 1024 FaceRes web) | ~20 de fișiere (mențiunile `.embedding` includ și `persons.embeddings`, care NU se migrează) | `faceAnalysis.worker.ts` (produce), `nativeAnalysis.ts`, persistența din `importPipeline.ts`/`store.ts` | `faceIdentity.ts` (17), `store.ts` (~15: potriviri, mutări între persoane), `faceClustering.ts`, `sfaceClustering.ts`, `backgroundIdentity.ts`, `ContextEngine.ts`, `lookalike.ts`, `faceStrip.ts`, `frameComposite.ts`, `backupService.ts`, `faces.ts`, `bestTake.ts`, `WhoIsThis.tsx`, `GroupCompare.tsx` |

Scrieri pe rânduri `analyses` (orice câmp): 8 fișiere — `store.ts` (8 apeluri), `faceIdentity.ts` (4), `clipBackfill.ts` (4), `importPipeline.ts` (3), `speciesRelabel.ts`, `faceFocus.ts`, `aestheticMigrate.ts`, `backupService.ts` (câte 1) — toate trec prin punctul unic din pasul 7. Numărătoarea e identică cu cea din valul 7.

---

## 5. Riscuri și ordinea sigură

**Dependențe între pași (ce blochează pe ce):**

- Pasul 1 (forma + neutralizarea `clear()`) e înainte de tot: orice copiere înaintea lui poate fi ștearsă de panoul de laborator.
- Pasul 2 (stratul) blochează pașii 5 și 6: producătorii și consumatorii nu se rescriu decât pe strat.
- Pasul 3 (steagul) se scrie odată cu pasul 4 (migrarea îl calculează) și cu pasul 5 (producătorii îl scriu la analiză); consumul lui în `settlePeopleInFrame` vine cu pasul 6.
- Pasul 4 poate porni după 1–3, dar faza de ȘTERGERE e legată de pasul 9: codul turei livrează ambele faze, ștergerea se activează la lansarea N+1.
- Pasul 7 (punctul unic + santinela) trebuie să fie în aceeași tură cu 5, altfel scriitorii rămași în afara ajutorului reintroduc vectori între lansări.
- Pasul 8 (backup) e înainte de orice lansare a turei: o arhivă exportată din codul migrat fără reatașare ar fi o bibliotecă oarbă la restaurare.
- Pasul 10 (testul) se scrie înainte de activarea ștergerii; pasul 11 (dovada) închide tura.

**Riscurile numite:**

- **Downgrade** — tratat de pasul 9; riscul rezidual e doar fereastra N+1, declarată în notele versiunii.
- **Coada „oameni în cadru"** — migrarea nu șterge câmpuri sub o coadă neprocesată; soluția e citirea prin strat în `settlePeopleInFrame` (pașii 3+6), nu o ordonare fragilă la pornire.
- **Precizia float32** — deriva e măsurată de pasul 10 (< 1e-4 pe cosinus); pragurile de similaritate existente au marje mult peste această derivă.
- **Spațiul pe disc în tranziție** — între copiere (N) și ștergere (N+1), vectorii există de două ori, o lansare întreagă. La 30.000 de poze, ordinul de mărime al dublării e cel al vectorilor în format binar (mai mic decât `number[]`-ul de azi) — de spus în notele versiunii N, fără promisiuni de cifre exacte.
- **Performanța tranziției** — citirea dublă a stratului (tabelă, apoi rând) e mai lentă decât ambele stări pure pentru rândurile nemigrate; e temporară (o lansare) și în afara drumului de pornire, care preferă tabela.

**Testele care trebuie să rămână verzi pe toată tura:** suita completă (3.321 de teste la ultimul răspuns al lui Claude), `regressionGuards.test.ts` (inclusiv santinela nouă de la pasul 7), santinela `usedKeys`, testele de serii (setul vechi 73/74, setul de noapte 16/16), testul de evaluare `aiAgreement.eval.test.ts`, `trashedList.test.ts`, `softenAuto.test.ts`, plus testul de migrare de la pasul 10. Verificările de tură: `tsc` și `eslint` curate.

---

## 6. Rezumat pentru integrare

Pornirea de azi, la 30.000 de poze, plătește un bloc unic de ~10,8 s pentru materializarea tuturor analizelor cu vectori, deși drumul de pornire nu citește niciun vector ca valoare (singurul consumator istoric, „oameni în cadru", a fost mutat după pornire în valul 15 și rămâne de legat la steag). Planul de mai sus — cel din valul 7, verificat azi linie cu linie și găsit aproape neschimbat în formă și atingeri — mută vectorii în tabela existentă `clipEmbeddings`, fără bump de versiune Dexie, cu un strat unic de acces, migrare în tranșe reluabilă prin construcție, copiere și ștergere în lansări separate ca downgrade-ul să rămână sigur un ciclu, test de migrare cu derivă măsurată și dovada de final pe doi martori (bancul S9 + montarea de 30.000). Ținta: blocul de pornire dispare, timpul până la Azi la 30.000 coboară spre ~4–6 s. Podeaua rămasă (~0,74 s la 20.000 pe VM, din citirea scalară și construcția vederilor) e declarată și nu face parte din promisiune.
