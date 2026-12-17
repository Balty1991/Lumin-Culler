# Valul 13 — anexa (părțile C și D)

*Continuarea raportului `val-13.md` (primele 10 constatări + părțile A și B sunt acolo).*

---

# PARTEA C — Restanțele valului 12 ca specificații: L1-7, L1-8, numele pilotului, cheile moarte (M2)

# Valul 13 — Partea C (agent M2): restanțele valului 12 ca specificații + numele Pilotului + cheile moarte

Cercetare și raportare doar — zero modificări în repo. Judecat pe `claude/redesign-c` la capul `2403a385` (baza `5aae9b6e` + cerința valului 13). Dicționarele verificate pe ambele ramuri: pe `claude/fix-serii` (checkout `~/workspace/cherrypic-repo`, cap `a7434cd2`) dicționarele RO/EN au 4.245 de chei — un SUBSET al celor de pe redesign-c (4.309; redesign-c are în plus 64 de chei din valurile 9–12, dintre care una singură e moartă: `lx.rc.tileFreed`); de/es/fr/it sunt identice ca set de chei pe ambele ramuri. Cifrele de mai jos sunt pentru redesign-c; pentru fix-serii totalurile sunt date separat la §3.6.

Cele 6 dicționare, toate în `src/i18n/`: `ro.ts` (4.309 chei — sursa de tip `TranslationKey`), `en.ts` (4.309 chei, tipat `Record<TranslationKey, string>` — o cheie RO fără pereche EN e eroare de compilare), `de.ts` / `es.ts` / `fr.ts` / `it.ts` (câte 1.718 chei, `Record<string, string>` parțiale — doar textele interfeței Cherrypic; ce lipsește cade pe engleză conform `src/i18n/index.ts`; `OFFERED_LOCALES = ['ro', 'en']`, deci cele 4 nu sunt oferite utilizatorului azi).

---

## 1. SPEC L1-7 (actualizată) — `fr.photos.leadFirst`: prima promisiune de pe ecranul de poze

Cifra mișcată: 1 (instalare → primul import) și 2. Prioritate: P2 (amânată explicit în valul 12). Efort: mic. Risc: mic.

### 1.1 Starea exactă de acum (după valul 12)

- Cheia `fr.photos.leadFirst` **nu există** în niciunul din cele 6 dicționare și nici în cod (grep în tot `src/`: 0 apariții). Din propunerea valului 12 nu s-a implementat nimic — Claude a amânat-o declarat (răspunsul la valul 12: „L1-7 și L1-8 amânate (P2)").
- Ecranul de poze (pasul 2 din FirstRun) arată azi, la `src/ui/FirstRun.tsx:143`: `<p className="fr-lead">{tr(native ? 'fr.photos.lead' : 'fr.photos.leadPick')}</p>`, cu textele:
  - RO (`src/i18n/ro.ts:2318`): „Cherrypic citește galeria începând cu cele mai recente fotografii. Primele rezultate apar în câteva secunde; restul se procesează în fundal, cât folosești aplicația."
  - EN (`src/i18n/en.ts:2232`): „Cherrypic reads your gallery starting with the most recent photos. First results appear within seconds; the rest is processed in the background while you use the app."
  Promisiunea „în câteva secunde" e falsă la prima instalare: între atingerea butonului și prima poză stă fereastra motoarelor, iar pe calea „Descarcă acum" descărcarea de 89 MB a motorului esențial (CLIP, `src/lumin/engines.ts:21`) vine prima.
- Ce a schimbat valul 12 în jurul specificației (de integrat, nu de dublat):
  1. **Dialogul de confirmare a dispărut** (L1-1 adaptat): după permisiune, estimarea apare ca notificare informativă `fr.estimate.note` (`FirstRun.tsx:86-87`, `ro.ts:3658` / `en.ts:3572`) — text cinstit despre cele 2–3 minute pentru cele mai recente. Deci singura supra-promisiune rămasă pe traseu e chiar textul `fr.photos.lead`, arătat ÎNAINTE de atingere.
  2. **L1-2 reparat**: ambele alegeri din fereastra motoarelor emit evenimentul de repornire a citirii — citirea poate porni fără CLIP pe căile „Mai târziu" / „Doar pe Wi-Fi". Textul nou nu trebuie deci să prezinte descărcarea ca obligatorie.
  3. **L1-10 reparat**: explicația permisiunii e acum clasă `fr-lead` (text mare) — noul text intră în același loc și cu aceeași clasă.
- Starea motoarelor E accesibilă din FirstRun: `useEngines()` + `engineReady(e)` + `ESSENTIAL_ENGINES = ['clip']` (`src/lumin/engines.ts:51-55` și `:194`). Precedent în același fișier: `FirstRun.tsx:9` importă deja din `../lumin/galleryReader`; `src/lumin/SampleFlow.tsx:227` folosește `useEngines()` identic. FirstRun nu importă azi nimic din `engines.ts`.

### 1.2 Schimbarea exactă

1. Cheie nouă `fr.photos.leadFirst`, DOAR în `ro.ts` + `en.ts` (în de/es/fr/it NU se adaugă — sunt parțiale și cad pe engleză; adăugarea în ro fără en e eroare de compilare, deci perechea e forțată de tip):
   - RO: „La prima pornire mai e un pas înainte de poze: AI-ul de bază (≈90 MB). Îl descarci acum sau îl amâni — apoi citesc galeria de la cele mai recente poze."
   - EN: „On first launch there's one step before your photos: the base AI (≈90 MB). Download it now or put it off — then I'll read your gallery starting with the newest photos."
   Fără parametri de interpolare (testul de paritate trece trivial). Cifra ≈90 MB e exactă: motorul esențial e CLIP, 89 MB (`engines.ts:21`).
2. `src/ui/FirstRun.tsx`, pasul de poze (linia 143): se importă `useEngines, engineReady, ENGINES, ESSENTIAL_ENGINES` din `../lumin/engines`; se calculează `essentialReady = ENGINES.filter(e => ESSENTIAL_ENGINES.includes(e.id)).every(e => engineReady(e, eng.have))`; randarea devine `tr(native ? (essentialReady ? 'fr.photos.lead' : 'fr.photos.leadFirst') : 'fr.photos.leadPick')`. Pe calea non-nativă (`leadPick`, alegerea manuală de fișiere) textul rămâne neschimbat — acolo nu există descărcare de motor înainte de prima poză.
3. Interacțiunea cu `fr.estimate.note`: nicio schimbare. Nota apare DUPĂ permisiune și vorbește despre durata citirii; `leadFirst` apare ÎNAINTE de atingere și vorbește despre pasul de descărcare. Subiecte și momente diferite — nu se dublează.

### 1.3 Testul propus

Fișier nou `src/ui/FirstRun.leadFirst.test.tsx`: `vi.mock('../lumin/engines')` cu `have = {}` → pasul de poze arată textul `fr.photos.leadFirst`; cu `have` conținând fișierul CLIP → arată `fr.photos.lead`. Plus rularea `src/i18n/parity.test.ts` existent (paritatea parametrilor RO/EN).

---

## 2. SPEC L1-8 (actualizată) — contorul de lecții vede și perechile

Cifra mișcată: 2 (primul sort → învățare). Prioritate: P2 (amânată explicit în valul 12). Efort: mic. Risc: mic.

### 2.1 Starea exactă de acum (după valul 12 — nimic nu s-a schimbat)

- Contorul: `countLessons()` = `db.corrections.count()` (`src/lumin/trainingGate.ts:19-21`); pragul `MIN_LESSONS = 30` (`trainingGate.ts:17`).
- Corecțiile sunt scrise de un singur loc: `ContextEngine.recordCorrection` (`src/core/learning/ContextEngine.ts:1018`; `db.corrections.add` la `:1042`), apelat din deciziile manuale păstrez/nu-păstrez (`src/state/store.ts:1409`, calea `setStatus`) și din răspunsurile la quiz-ul de gust (`learnTastePair`, `store.ts:4230-4237` → `trainPreference` → același `recordCorrection`; antetul `src/ui/TasteQuiz.tsx:29` o spune explicit).
- **Perechile NU scriu corecții niciodată**: `recordPair(winner, loser)` (`src/core/learning/pairs.ts:18-25`) scrie doar în localStorage, cheia `cp.pairs.v1` (max 2.000, o alegere nouă între aceleași două poze o înlocuiește pe cea veche). Scriitorii: ecranul de lucru (`src/lumin/SampleFlow.tsx:448`; jocul cere `PAIRS_WANTED = 3` perechi, `SampleFlow.tsx:403`) și sortarea (`src/lumin/SwipeSort.tsx:312,325` — câștigătorul seriei și „Care e mai bună?"). `readPairs()` e citit doar de motorul de preferințe (Bradley–Terry). Consecința măsurată în valul 12 rămâne: omul alege 3 perechi pe ecranul de lucru, cardul de antrenament de pe Azi arată tot „0 alegeri".
- Unde se vede numărul azi: singurul loc vizibil e cardul de antrenament de pe Azi — `src/lumin/TrainingCard.tsx:26-38` afișează `lx.train.sub` cu `{done, left}` (RO `ro.ts:3756`: „Ai dat {done}. Încă {left} și te imit. Până atunci nu arunc nimic — doar pregătesc pozele." / EN `en.ts:3670`: „You've made {done}. {left} more and I'll have your taste. Until then I won't set anything aside — I'll just get the photos ready."). Restul cititorilor lui `countLessons()` nu arată niciun număr: `TodayScreen.tsx:509` (doar poarta de afișare), `src/lumin/LumiFeed.tsx:94,351` (logica unei idei din flux), `src/lumin/SettingsScreen.tsx:309` (câmpul „lectii" din diagnostic).
- Ecranul de lucru își numește deja alegerile „alegeri" la final (`lx.work.pickDone`, `ro.ts:2759`: „Mulțumesc! Am învățat din {count} alegeri."), dar titlul jocului e neutru: `lx.work.pick` (RO `ro.ts:2758`: „Cât lucrez: care îți place mai mult?" / EN `en.ts:2672`: „While I work: which one do you like more?").

### 2.2 Schimbarea exactă

(a) **Cardul de antrenament arată și perechile** (semnalele rămân separate, legate cu „și" — NU se adună într-un singur număr, pentru că pragul de 30 e calibrat pe corecții):
- `src/lumin/TrainingCard.tsx`: în același efect care citește `countLessons()` se citește și `setPairs(readPairs().length)` (import din `../core/learning/pairs` — citire localStorage, sincronă, ieftină). Când `pairs > 0`, linia secundară folosește noile chei în loc de `lx.train.sub`:
  - `lx.train.subPairs` RO: „Ai dat {done} alegeri și {pairs} perechi alese. Încă {left} și te imit. Până atunci nu arunc nimic — doar pregătesc pozele."
  - `lx.train.subPairs` EN: „You've made {done} choices and picked {pairs} pairs. {left} more and I'll have your taste. Until then I won't set anything aside — I'll just get the photos ready."
  - `lx.train.subPairs.one` RO: „Ai dat {done} alegeri și o pereche aleasă. Încă {left} și te imit. Până atunci nu arunc nimic — doar pregătesc pozele."
  - `lx.train.subPairs.one` EN: „You've made {done} choices and picked one pair. {left} more and I'll have your taste. Until then I won't set anything aside — I'll just get the photos ready."
  Selecția `.one` la `pairs === 1` urmează modelul existent `lx.activity.auto.one` / `premium.month.autoLabelOne`. Parametrii `{done}`, `{pairs}`, `{left}` identici RO/EN (paritatea trece). Cheile noi doar în ro+en (de/es/fr/it cad pe engleză).
- Când `pairs === 0`: randare identică cu azi (zero schimbare vizuală pentru cine n-a ales perechi).

(b) **Alinierea numelui pe ecranul de lucru**: titlul jocului de perechi devine parte din aceeași numărătoare:
- `lx.work.pick` RO: „Cât lucrez: care îți place mai mult?" → „Cât lucrez: primele tale alegeri — care îți place mai mult?"
- `lx.work.pick` EN: „While I work: which one do you like more?" → „While I work: your first choices — which one do you like more?"
Restul cheilor `lx.work.pick*` (pickDone/pickSkipped/pickLeft/pickRight/pickBoth/pickNone) rămân neschimbate.

### 2.3 Testul propus

Fișier nou `src/lumin/TrainingCard.test.tsx` (nu există azi): baza de date falsă cu ≥50 de poze și `countLessons` sub prag; localStorage `cp.pairs.v1` însămânțat cu 3 perechi → cardul arată linia `subPairs` cu 3; cu 1 pereche → linia `.one`; cu 0 perechi → linia veche `lx.train.sub`, neschimbată.

---

## 3. NUMELE PILOTULUI — inventar complet + propunere

### 3.1 Ce numește azi aceeași funcție (autonomia care decide singură; nivelurile din `src/lumin/twin.ts`, alegătorul `AutonomyPicker` în `src/lumin/TwinParts.tsx:63-67`, secțiune în `BrainScreen.tsx:89` și `SettingsScreen.tsx:128`)

**RO — „Pilot / Pilotul"** (dominant în suprafețele de vânzare și rezumat):

| Cheie | Valoare (fragment) | Unde o vede omul |
|---|---|---|
| `premium.cp.pillar.pilot` | „Pilot automat" | Panoul Pro, titlul stâlpului |
| `premium.cp.auto.sub` | „Pilotul decide și pozele la care ezitai…" | Panoul Pro |
| `premium.cp.weekly.sub` | „Pilotul pregătește o curățenie…" | Panoul Pro |
| `premium.cp.subhead` | „…pilotul automat pe toată galeria…" | Panoul Pro, subtitlu |
| `lx.settings.proSub` | „Pilot automat pentru toată galeria…" | Setări, rândul Pro |
| `lx.morning.pro` | „✦ Lasă Pilotul să le termine singur — vezi Pro" | Cardul de dimineață (Azi) |
| `lx.morning.offer` | „Cu Pro, Pilotul le decide singur…" | Cardul de dimineață (Azi) |
| `premium.month.autoLabel` / `.autoLabelOne` | „poze hotărâte de pilot" | „Pro luna asta" |
| `premium.month.empty` | „Pe măsură ce pilotul lucrează pentru tine…" | „Pro luna asta", gol |

**RO — „Autonomie"**:

| Cheie | Valoare (fragment) | Unde |
|---|---|---|
| `lx.activity.autoOff` | „Autonomia s-a oprit singură — acordul a scăzut sub 90%" | Jurnalul AI |
| `lx.sortAll.confirm` | „Autonomia «Decid tot» pune {count} poze nesigure…" | Confirmarea „Decid tot" |
| `lx.autonomy.*` (5 chei: eyebrow/title/progress/learning/redlines) | „AUTONOMIE" / „Autonomie câștigată, nu presupusă." | **Nicăieri — chei moarte** (vezi §4.3) |

**RO — „Decid tot"** = numele NIVELULUI maxim, nu al funcției: `lx.twin.auto.all` (+ `.sub`), refolosit în `lx.sortAll.proLine` („Cu Pro și „Decid tot", …") și ca formă verbală în `lx.trial.cta` („Lasă AI-ul să decidă tot") și `lx.twin.level.twin` („Poți să mă lași să decid tot."). Titlul secțiunii, `lx.twin.autonomy` („Cât îmi dai voie să fac singur"), nu conține niciun nume — e o întrebare.

**RO — fără nume, doar verbul „singur"**: `lx.activity.auto` / `.auto.one` (jurnalul: „A sortat singur {count} poze" — actorul nu e numit), `lx.shadow.autonomy.title` („Decide singur: {cat}"), `premium.cp.auto.title` („Cherrypic decide singur toată galeria").

**EN — "Pilot"**: `lx.morning.pro` („Let the Pilot finish them"), `lx.morning.offer` („the Pilot decides them the way you would"), `premium.cp.weekly.sub` („the Pilot prepares a cleanup"), `premium.month.autoLabel` („photos decided by the pilot"), `premium.month.empty` („As the pilot works for you…"), `lx.activity.autoOff` („The pilot switched itself off…").

**EN — "Autopilot"** (niciodată în RO; pentru aceleași chei, RO spune „Pilot(ul)"): `premium.cp.auto.sub` („Autopilot also decides the photos you hesitated on…"), `premium.cp.pillar.pilot` („Autopilot"), `premium.cp.subhead` („autopilot for your whole gallery"), `lx.settings.proSub` („Autopilot for your whole gallery…").

**EN — "Autonomy" / fără nume**: `lx.autonomy.*` (moarte, ca în RO); `lx.sortAll.confirm` EN pierde numele cu totul („Decide all moves {count} unsure photos…") — aceeași cheie are deci TREI tratamente: RO „Autonomia «Decid tot»", EN fără nume.

**Inconsecvența cea mai vizibilă**: `lx.activity.autoOff` — același rând de jurnal își spune „Autonomia" în română și „the pilot" în engleză.

**Notificări**: nicio notificare nu numește funcția azi (verificat `lx.twin.notify.*` și rezumatul de după ștergere — cheia internă `store.autopilot.summary` are valoarea „{count} fotografii au fost mutate în coșul de gunoi al galeriei", fără nume). Numele din cod (`Autonomy` type, `readAutonomy`, `store.autopilot.*`) nu sunt vizibile utilizatorului. Conceptul vecin „Copia ta" (`lx.twin.*`) e ALTCEVA — modelul învățat al utilizatorului — și nu se amestecă în unificare.

### 3.2 Propunerea (RECOMANDARE — decizia finală e a lui Alin/Claude)

**Un singur nume: RO „Pilotul" / EN „the Pilot".** Argumente:
1. E deja numele dominant exact în suprafețele unde omul plătește și evaluează: panoul Pro (4 din 5 locuri), cardul de dimineață (ambele limbi), rezumatul „Pro luna asta" (ambele limbi).
2. Aceeași rădăcină în ambele limbi — singura variantă care nu cere traducere diferită pe limbă. „Autopilot" există DOAR în engleză (4 chei) și niciodată în română; a-l adopta înseamnă rescrierea tuturor suprafețelor RO care azi spun „Pilotul".
3. „Autonomie/Autonomy" e numele mecanismului (tipul din cod, secțiunea moartă `lx.autonomy.*`), nu un nume pe care omul îl poate folosi („lasă Autonomia să decidă" nu se spune); în texte rămâne doar în 2 chei vii, ambele rescrise mai jos.
4. „Decid tot" rămâne ce e azi: numele nivelului maxim din alegător — un nivel, nu funcția. Regula de consistență se aplică numelui funcției: același în buton (alegător + rândurile lui), panou, jurnal și orice notificare viitoare.

**Alternativa**: „Autopilot" în ambele limbi — cost: rescrierea a 9+ chei RO deja învățate de utilizator din panou și cardul de dimineață, plus un termen asociat în RO cu mașinile. Nu o recomand.

### 3.3 Lista completă de chei de schimbat (doar VALORI; nicio cheie nu se redenumește)

| # | Cheie | RO nou | EN nou |
|---|---|---|---|
| 1 | `lx.activity.autoOff` | „Pilotul s-a oprit singur — acordul cu tine a scăzut sub 90%" | neschimbat („The pilot switched itself off — agreement with you fell below 90%") |
| 2 | `lx.activity.auto` | „Pilotul a sortat singur {count} poze" | „The Pilot sorted {count} photos on its own" |
| 3 | `lx.activity.auto.one` | „Pilotul a sortat singur o poză" | „The Pilot sorted one photo on its own" |
| 4 | `lx.sortAll.confirm` | „Pilotul («Decid tot») pune {count} poze nesigure la Nu păstrez, în toată galeria. Nu se șterge nimic." | „The Pilot (“Decide everything”) moves {count} unsure photos to Don't keep, across the whole gallery. Nothing is deleted." |
| 5 | `lx.shadow.autonomy.title` | „Pilotul decide singur: {cat}" | „The Pilot decides on its own: {cat}" |
| 6 | `premium.cp.auto.sub` | neschimbat („Pilotul decide și pozele…") | „The Pilot also decides the photos you hesitated on, across your whole gallery. It deletes nothing: what it doesn't keep goes to “Don't keep”, for you to review." |
| 7 | `premium.cp.pillar.pilot` | neschimbat („Pilot automat" — forma adjectivală a aceluiași nume) | „Pilot" |
| 8 | `premium.cp.subhead` | neschimbat („…pilotul automat pe toată galeria…") | „What you get on top: the Pilot for your whole gallery, unlimited cleanup and films without the signature. The rest of the app stays free." |
| 9 | `lx.settings.proSub` | neschimbat („Pilot automat pentru toată galeria…") | „The Pilot for your whole gallery, and films without the signature" |

Neschimbate pentru că folosesc deja numele ales: `premium.cp.auto.sub` RO, `premium.cp.weekly.sub` RO+EN, `lx.morning.pro` / `lx.morning.offer` RO+EN, `premium.month.autoLabel` / `.autoLabelOne` / `premium.month.empty` RO+EN, `lx.activity.autoOff` EN. Neschimbate deliberat: etichetele de nivel `lx.twin.auto.*`, titlul-întrebare `lx.twin.autonomy`, familia „Copia ta" (`lx.twin.*`), `lx.shadow.autonomy.rowSub` / `.explains` (descriu comportamentul, fără nume concurent), identificatorii din cod. Parametrii de interpolare nu se schimbă la nicio cheie (paritatea RO/EN rămâne verde). Efort: mic. Test de acceptare: grep în dicționare după `Autopilot` și după „Autonomia" ca subiect în textele utilizatorului → 0 apariții; `parity.test.ts` verde; suita completă verde.

> **DECIZIE DE CONFIRMAT (Alin/Claude)**: numele unic „Pilotul / the Pilot" (§3.2) — recomandarea acestui raport, cu alternativa „Autopilot" și costul ei. Lista de la §3.3 e scrisă pentru varianta recomandată; dacă se alege alternativa, lista se inversează (se rescriu cheile RO cu „Pilotul" + aceleași chei de jurnal/confirmare).

---

## 4. CHEILE MOARTE din cele 6 dicționare

### 4.1 Metoda (ce căutări s-au făcut — reproductibil)

Judecat pe tot `src/` de pe redesign-c (532 de fișiere de cod + 350 de fișiere de test, în afara `src/i18n/`):

1. **Apariție literală**: fiecare dintre cele 4.309 chei RO a fost căutată ca șir literal în fiecare fișier de cod. Negăsită în cod și negăsită în teste → candidată moartă.
2. **Compunere dinamică prin prefix**: toate tiparele `` `prefix.${...}` `` și `'prefix.' + ...` au fost extrase din cod (~90 de prefixe reale, ex. `factor.` — 52 de chei, `lx.why` — 67, `lx.engines.` — 40, `lx.twin.auto.` — 7, `lx.shadow.cat.` — 2). O cheie sub un prefix compus NU e moartă prin simpla absență literală; familiile compuse au fost auditate separat (§4.4).
3. **Compunere prin sufix**: căutare după concatenări de tipul `cheie + '.sufix'` — a prins cazul real `src/core/importPipeline.ts:1765`: `('import.warn.allFailed' | 'import.warn.someFailed') + (topReasons ? '.reason' : '')`.
4. **Re-scanare strictă**: cheile „vii" doar ca subșir al unei chei mai lungi (ex. `lx.sample.title` în `lx.sample.title2`) au fost reverificate una câte una cu căutare pe cheia exactă între ghilimele — 28 de excepții, toate rezolvate manual (§4.5).
5. Bias declarat: o cheie menționată doar într-un COMENTARIU a fost numărată „vie" de scanare (direcția sigură a erorii — mai puține ștergeri propuse); excepțiile găsite manual sunt marcate explicit.

### 4.2 Familiile numite în cerință

**Motoarele editorului anulat** — moarte PRIN COMPUNERE (nu apar literal nicăieri): `lx.engines.clarity`, `lx.engines.clarity.sub`, `lx.engines.cutout`, `lx.engines.cutout.sub`, `lx.engines.eraser`, `lx.engines.eraser.sub`, `lx.engines.eraserHd`, `lx.engines.eraserHd.sub` + `lx.engines.later`, `lx.engines.select` = **10 chei, prezente în toate cele 6 dicționare (10 × 6)**. Dovada: compunerea există (`src/lumin/SettingsScreen.tsx:636-637`: `` tr(`lx.engines.${e.id}`) `` și `` tr(`lx.engines.${e.id}.sub`) ``), dar lista `ENGINES` din `src/lumin/engines.ts` are doar id-urile `clip, describe, film, joy, portrait, search` (+ `translate_<limbă>`) — cheile pentru `clarity/cutout/eraser/eraserHd` nu pot fi construite niciodată; `later`/`select` nu sunt id-uri de motor și nu apar literal. ATENȚIE, vii și de neatins în aceeași familie: `lx.engines.all`, `lx.engines.confirm`, `lx.engines.wifiLater`, `lx.engines.heading`, `lx.engines.summary` (literale în SettingsScreen) și cheile motoarelor existente. Tot editorul vechi din interfața Lumin Culler: familia `edit.*` întreagă — **113 chei** (doar ro/en; în de/es/fr/it nu există) — și `lx.enhance` — **94 de chei în toate cele 6 dicționare** (stratul de „enhance" al editorului; clasa CSS `lx-enhance` supraviețuiește pe alte ecrane, cheile de text nu le citește nimeni).

**`premium.cp.styles.*`** — 2 chei: `premium.cp.styles.sub` moartă complet; `premium.cp.styles.title` e **vie doar printr-un test-santinelă** (`src/regressionGuards.test.ts:62` verifică că panoul NU o randează) + un comentariu în `src/ui/PremiumPanel.tsx:401` care spune că rândul revine dacă editorul revine și cheile „sunt păstrate". Editorul de stiluri a fost ANULAT definitiv de Alin (12 dec.) — ștergerea ambelor chei e sigură pentru aplicație, iar santinela continuă să funcționeze (caută șirul în sursa panoului, nu în dicționar). Dacă Claude vrea să păstreze intenția comentariului, `styles.title` rămâne — **decizie de confirmat**, restul familiei se șterge. (1 cheie în fiecare din cele 6 dicționare pentru `sub`; `title` la fel, dar tratată separat.)

**`premium.cp.mine.*`** — `premium.cp.mine.title` + `premium.cp.mine.sub`: moarte complet (0 apariții în cod și în teste, niciun prefix de compunere `premium.cp.mine.`), **2 chei × 6 dicționare**.

**`premium.perk.*`** — **12 chei moarte × 6 dicționare**: `composite`, `export`, `locations`, `persons`, `pro`, `show` (× `title`/`sub`) — rândurile vechi de beneficii, înlocuite de rândurile `premium.cp.*`. Dovada: 0 apariții literale, niciun prefix de compunere. **VII și de neatins**: `premium.perk.local.title/.sub` și `premium.perk.engine.title/.sub` (`src/ui/PremiumPanel.tsx:416-428`, secțiunea gratuită a panoului).

**`premium.reason.*`** — **7 chei moarte × 6 dicționare**: `cap`, `contactSheet`, `locations`, `persons`, `presentation`, `vault`, `xmp`. Dovada: 0 apariții în tot `src/` în afara dicționarelor; panoul actual nu mai randează niciun text de motiv — motivul alege doar un rând de evidențiat (mapare motiv → id de element, `PremiumPanel.tsx:85-87`), iar liniile de context sunt `premium.personal` / `premium.personalClean`.

### 4.3 Alte familii moarte importante (din lista completă, Anexa A)

| Familie | Chei (ro/en) | În de/es/fr/it | Ce a fost |
|---|---|---|---|
| `lx.enhance.*` | 94 | 94 | Stratul de editare/îmbunătățire al editorului anulat |
| `edit.*` (curves/color/preset/crop/selective/auto/heal/bokeh/…) | 113 | 0 | Editorul vechi Lumin Culler, integral |
| `lx.magic.*` | 25 | parțial | Vechiul ecran „magic" |
| `app.*` (empty/progress/sort/bulkBar/howItWorks/…) | ~60 | parțial | Coaja vechii aplicații (texte nefolosite de noua interfață) |
| `lx.recipe.*` | 14 | parțial | „Rețetele" de editare |
| `lx.curator.*` | 10 | parțial | Cardul vechi de curator, înlocuit de jurnal + „Copia ta" |
| `lx.autonomy.*` | 5 | 0 | Secțiunea veche „Autonomie" (vezi și §3.1) |
| `guide.*` (8 subfamilii) | 37 | parțial | Ghidul vechi din aplicație |
| `menu.*` (genre/section/pro/proMode/…) | ~35 | parțial | Meniurile vechii interfețe |
| `fr.estimate.ask/go/later` | 3 | 3 | Dialogul vechi de estimare, înlocuit în valul 12 de `fr.estimate.note` (viața reală: `fr.estimate.minutes/.hours/.note` rămân) |
| `lx.settings.quick` + `lx.settings.aiPage` + `lx.settings.aiPageSub` | 3 | parțial | Secțiunea „Scurtături" scoasă (decizia lui Alin, 12 dec.) — comentariul din `SettingsScreen.tsx:121-124` spune el însuși: „rămân în dicționare, nefolosite" |
| 24 de chei izolate prinse la re-scanarea strictă (§4.1 pasul 4) | 24 | parțial | ex. `lx.sample.title` (înlocuită de `title2`), `premium.lead` (înlocuită de `premium.lead.active`/`premium.cp.headline`), `premium.subscribe.trial`, `setup.cta`, `setup.lead`, `nav.settings`, `menu.language`, `taste.kicker`, `tiktok.rail.undo` |

### 4.4 Familii VII prin compunere — de NEȘTERS (capcanele)

- `import.warn.allFailed.reason`, `import.warn.someFailed.reason` — construite prin concatenare de sufix (`importPipeline.ts:1765`); în scanare par „doar în teste", dar sunt vii în producție.
- Toate familiile sub prefixele de compunere extrase din cod (~643 de chei): `factor.*`, `insightsPref.*`, `lx.why*`, `lx.sort.reason.*`, `lx.studio.*`, `lx.videos.*`, `lx.wall.*`, `lx.tour.*`, `lx.engines.*` (doar motoarele existente), `lx.twin.auto.*`, `lx.twin.level.*`, `lx.twin.offer.*`, `lx.shadow.cat.*`, `aiExplain.confidence.*`, `aiFeedback.reason.*`, `colorLabel.*`, `detail.*`, `strictness.*`, `taste.question.*`, `tiktok.*`, `why.section.*` etc. Audit punctual făcut pe eșantioanele cu risc: `lx.twin.auto.*` — sufixele posibile sunt exact nivelurile `suggest/sure/all` din `twin.ts`, toate prezente și folosite; `lx.shadow.cat.*` — exact cele 2 categorii din `src/core/shadowMode.ts:18`; `lx.engines.*` — auditat complet (§4.2).
- `store.deleteRejected.notice` — referită doar de un test; producția emite `store.deleteRejected.failed` / `.skippedPart` (`store.ts:4442,4517`). Probabil moartă, dar testul care o referă trebuie citit și actualizat în același commit — o las pe lista de șters CU această condiție.

### 4.5 Totaluri și ordinea sigură

**Total de șters: 817 chei distincte.**

| Dicționar | Total chei | De șters (redesign-c) | De șters (fix-serii) |
|---|---|---|---|
| `ro.ts` | 4.309 | **817** | 816 |
| `en.ts` | 4.309 | **817** | 816 |
| `de.ts` | 1.718 | **317** | 317 |
| `es.ts` | 1.718 | **317** | 317 |
| `fr.ts` | 1.718 | **317** | 317 |
| `it.ts` | 1.718 | **317** | 317 |

(Diferența redesign-c vs fix-serii = `lx.rc.tileFreed`, existentă doar pe redesign-c. `premium.cp.styles.title` NU e inclusă în total — e tratată ca decizie separată la §4.2; cu ea, totalul devine 818.)

**Ordinea sigură de ștergere:**
1. Întâi ro+en, în același commit: `en.ts` e tipat `Record<TranslationKey, string>` după cheile din ro — ștergerea dintr-unul singur e eroare de compilare, deci tipul forțează perechea corectă.
2. de/es/fr/it în același commit: sunt `Record<string, string>` fără verificare de tip — o cheie uitată acolo nu rupe nimic (limbile nu sunt oferite; ce lipsește cade pe engleză), dar curățenia completă cere același tratament.
3. Testul care prinde o cheie ștearsă greșit: **parțial, azi** — (a) compilarea TypeScript prinde asimetria ro/en; (b) `src/i18n/parity.test.ts` prinde parametrii nepotriviți; (c) comportamentul `t()` la cheie lipsă e fallback pe CHEIA ÎNSĂȘI (textul brut apare pe ecran, fără crash) — deci greșeala se vede în APK, nu în teste. **Propunere**: testul-santinelă de referință — scanarea din §4.1 ca test vitest (sau script în `scripts/`) cu listă de permisiuni pentru familiile compuse dinamic; fără el, următoarea curățenie costă la fel. Testele de randare existente NU prind chei lipsă (ar afișa cheia brută fără să pice).
4. Riscul ștergerii: mic pentru familiile cu dovada de la §4.2/§4.3; mediu-doar-teoretic pentru restul listei — nicio cheie din Anexă nu apare în cod, teste sau compuneri, dar o cheie citită printr-un mecanism neinventariat (ex. nume construit în Kotlin — neverificabil aici; Kotlin nu citește dicționarele TS) ar degrada la afișarea cheii brute, reversibil prin re-adăugare. Efort total ștergere: mediu (operație mecanică, asistabilă prin script; ~817 chei × până la 6 fișiere).

---

## Anexa A — Lista completă a cheilor moarte, grupată pe familii (817 chei)

Generată prin scanarea de la §4.1 pe redesign-c `2403a385`. Include cele 783 de chei fără apariție literală + 10 chei `lx.engines.*` moarte prin compunere + 24 de chei prinse la re-scanarea strictă. NU include `premium.cp.styles.title` (decizie separată, §4.2) și NU include cheile vii prin compunere de la §4.4.
- **app.aiBackend** (1): `app.aiBackend.unknown`
- **app.aiDegraded** (3): `app.aiDegraded`, `app.aiDegraded.dismiss`, `app.aiDegraded.title`
- **app.boot** (1): `app.boot.pill.recognition`
- **app.bulkBar** (10): `app.bulkBar.ariaLabel`, `app.bulkBar.caption`, `app.bulkBar.captionPrompt`, `app.bulkBar.count`, `app.bulkBar.exit`, `app.bulkBar.keywords`, `app.bulkBar.keywordsPrompt`, `app.bulkBar.reject`, `app.bulkBar.review`, `app.bulkBar.select`
- **app.clearAllFilters** (1): `app.clearAllFilters`
- **app.cullbar** (2): `app.cullbar.candidate`, `app.cullbar.quickReview`
- **app.dateFrom** (2): `app.dateFrom`, `app.dateFrom.ariaLabel`
- **app.dateTo** (2): `app.dateTo`, `app.dateTo.ariaLabel`
- **app.empty** (15): `app.empty.badge`, `app.empty.cta`, `app.empty.description`, `app.empty.existingSession`, `app.empty.proof.ariaLabel`, `app.empty.proof.control.kicker`, `app.empty.proof.control.text`, `app.empty.proof.fast.kicker`, `app.empty.proof.fast.text`, `app.empty.proof.note`, `app.empty.proof.private.kicker`, `app.empty.proof.private.text`, `app.empty.safety`, `app.empty.supervisorCta`, `app.empty.title`
- **app.export** (1): `app.export`
- **app.exportShort** (1): `app.exportShort`
- **app.filters** (1): `app.filters.ariaLabel`
- **app.filtersAdvanced** (1): `app.filtersAdvanced.ariaLabel`
- **app.howItWorks** (6): `app.howItWorks.add.desc`, `app.howItWorks.add.title`, `app.howItWorks.analyze.desc`, `app.howItWorks.analyze.title`, `app.howItWorks.decide.desc`, `app.howItWorks.decide.title`
- **app.moreFilters** (4): `app.moreFilters.group.details`, `app.moreFilters.group.find`, `app.moreFilters.group.problems`, `app.moreFilters.group.sort`
- **app.personFilter** (2): `app.personFilter.any`, `app.personFilter.ariaLabel`
- **app.progress** (12): `app.progress.analyzing`, `app.progress.analyzingEta`, `app.progress.done`, `app.progress.grouping`, `app.progress.prescan`, `app.progress.reading`, `app.progress.readingUnknown`, `app.progress.step.analyze`, `app.progress.step.import`, `app.progress.step.series`, `app.progress.studioTitle`, `app.progress.studioTitleReading`
- **app.projectName** (3): `app.projectName.empty`, `app.projectName.placeholder`, `app.projectName.title`
- **app.ratingFilter** (2): `app.ratingFilter.any`, `app.ratingFilter.ariaLabel`
- **app.resetFilters** (1): `app.resetFilters`
- **app.search** (2): `app.search.ariaLabel`, `app.search.placeholder`
- **app.selectMode** (3): `app.selectMode.active`, `app.selectMode.short`, `app.selectMode.toggle`
- **app.selectModeBar** (3): `app.selectModeBar.ariaLabel`, `app.selectModeBar.exit`, `app.selectModeBar.hint`
- **app.sort** (12): `app.sort.ariaLabel`, `app.sort.asc`, `app.sort.ascToDesc`, `app.sort.desc`, `app.sort.descToAsc`, `app.sort.key.date`, `app.sort.key.filename`, `app.sort.key.rating`, `app.sort.key.score`, `app.sort.key.sharpness`, `app.sort.reviewOverride`, `app.sort.seriesOverride`
- **app.tagline** (1): `app.tagline`
- **app.tooltip** (2): `app.tooltip.palette`, `app.tooltip.workspace`
- **app.viewAllPhotos** (1): `app.viewAllPhotos`
- **app.workspace** (1): `app.workspace.ariaLabel`
- **detail.why** (1): `detail.why.factorsShort`
- **edit.applyToMoment** (1): `edit.applyToMoment`
- **edit.auto** (8): `edit.auto`, `edit.auto.applied`, `edit.auto.crop`, `edit.auto.levels`, `edit.auto.nothingToApply`, `edit.auto.straighten`, `edit.auto.whiteBalance`, `edit.auto.yourStyle`
- **edit.bake** (5): `edit.bake`, `edit.bake.done`, `edit.bake.failed`, `edit.bake.title`, `edit.bake.working`
- **edit.before** (2): `edit.before`, `edit.before.showing`
- **edit.blacks** (1): `edit.blacks`
- **edit.bokeh** (4): `edit.bokeh`, `edit.bokeh.source.face`, `edit.bokeh.source.mask`, `edit.bokeh.source.none`
- **edit.bw** (1): `edit.bw`
- **edit.clarity** (1): `edit.clarity`
- **edit.color** (12): `edit.color.aqua`, `edit.color.band`, `edit.color.blue`, `edit.color.green`, `edit.color.hue`, `edit.color.luminance`, `edit.color.magenta`, `edit.color.orange`, `edit.color.purple`, `edit.color.red`, `edit.color.saturation`, `edit.color.yellow`
- **edit.contrast** (1): `edit.contrast`
- **edit.crop** (10): `edit.crop`, `edit.crop.apply`, `edit.crop.cancel`, `edit.crop.free`, `edit.crop.hint`, `edit.crop.ratio.16:9`, `edit.crop.ratio.1:1`, `edit.crop.ratio.3:4`, `edit.crop.ratio.4:5`, `edit.crop.reset`
- **edit.curves** (13): `edit.curves.blue`, `edit.curves.canvasLabel`, `edit.curves.channel`, `edit.curves.green`, `edit.curves.hint`, `edit.curves.master`, `edit.curves.preset.cinematic`, `edit.curves.preset.contrast`, `edit.curves.preset.faded`, `edit.curves.preset.liftShadows`, `edit.curves.preset.linear`, `edit.curves.presets`, `edit.curves.red`
- **edit.dehaze** (1): `edit.dehaze`
- **edit.exposure** (1): `edit.exposure`
- **edit.grade** (1): `edit.grade`
- **edit.grain** (1): `edit.grain`
- **edit.group** (4): `edit.group.color`, `edit.group.detail`, `edit.group.effects`, `edit.group.light`
- **edit.heal** (5): `edit.heal.count.one`, `edit.heal.count.other`, `edit.heal.hint`, `edit.heal.size`, `edit.heal.undo`
- **edit.highlights** (1): `edit.highlights`
- **edit.noiseReduction** (1): `edit.noiseReduction`
- **edit.preset** (11): `edit.preset.bw`, `edit.preset.confirmDelete`, `edit.preset.delete`, `edit.preset.indoor`, `edit.preset.landscape`, `edit.preset.namePrompt`, `edit.preset.natural`, `edit.preset.portrait`, `edit.preset.save`, `edit.preset.saved`, `edit.preset.sunset`
- **edit.presets** (1): `edit.presets`
- **edit.reset** (1): `edit.reset`
- **edit.saturation** (1): `edit.saturation`
- **edit.selective** (9): `edit.selective.brightness`, `edit.selective.contrast`, `edit.selective.hint`, `edit.selective.limit`, `edit.selective.point`, `edit.selective.remove`, `edit.selective.saturation`, `edit.selective.size`, `edit.selective.structure`
- **edit.shadows** (1): `edit.shadows`
- **edit.sharpen** (1): `edit.sharpen`
- **edit.style** (2): `edit.style`, `edit.style.title`
- **edit.temperature** (1): `edit.temperature`
- **edit.tint** (1): `edit.tint`
- **edit.title** (1): `edit.title`
- **edit.tool** (6): `edit.tool.basic`, `edit.tool.color`, `edit.tool.crop`, `edit.tool.curves`, `edit.tool.heal`, `edit.tool.selective`
- **edit.tools** (1): `edit.tools`
- **edit.vignette** (1): `edit.vignette`
- **edit.whites** (1): `edit.whites`
- **exactDupes.applyAll** (2): `exactDupes.applyAll.one`, `exactDupes.applyAll.other`
- **exactDupes.empty** (1): `exactDupes.empty`
- **exactDupes.hint** (1): `exactDupes.hint`
- **exactDupes.keep** (1): `exactDupes.keep`
- **exactDupes.safety** (1): `exactDupes.safety`
- **exactDupes.set** (1): `exactDupes.set`
- **exactDupes.summary** (2): `exactDupes.summary.one`, `exactDupes.summary.other`
- **exactDupes.title** (1): `exactDupes.title`
- **exportDest.apps** (2): `exportDest.apps.sub`, `exportDest.apps.title`
- **exportDest.folder** (2): `exportDest.folder.sub`, `exportDest.folder.title`
- **exportDest.xmp** (2): `exportDest.xmp.sub`, `exportDest.xmp.title`
- **fr.estimate** (3): `fr.estimate.ask`, `fr.estimate.go`, `fr.estimate.later`
- **fr.kicker** (1): `fr.kicker`
- **fr.modes** (2): `fr.modes.note`, `fr.modes.optional`
- **fr.promise1** (1): `fr.promise1`
- **fr.promise2** (1): `fr.promise2`
- **fr.promise3** (1): `fr.promise3`
- **fr.titleAccent** (1): `fr.titleAccent`
- **gallerySupervisor.cta** (1): `gallerySupervisor.cta`
- **gallerySupervisor.folders** (1): `gallerySupervisor.folders`
- **gallerySupervisor.importing** (1): `gallerySupervisor.importing`
- **gallerySupervisor.openPanel** (1): `gallerySupervisor.openPanel`
- **gallerySupervisor.title** (1): `gallerySupervisor.title`
- **guide.basics** (4): `guide.basics.p1`, `guide.basics.p2`, `guide.basics.p3`, `guide.basics.title`
- **guide.cleanup** (4): `guide.cleanup.p1`, `guide.cleanup.p2`, `guide.cleanup.p3`, `guide.cleanup.title`
- **guide.decisions** (5): `guide.decisions.p1`, `guide.decisions.p2`, `guide.decisions.p3`, `guide.decisions.p4`, `guide.decisions.title`
- **guide.editing** (5): `guide.editing.p1`, `guide.editing.p2`, `guide.editing.p3`, `guide.editing.p4`, `guide.editing.title`
- **guide.lead** (1): `guide.lead`
- **guide.learning** (5): `guide.learning.p1`, `guide.learning.p2`, `guide.learning.p3`, `guide.learning.p4`, `guide.learning.title`
- **guide.people** (3): `guide.people.p1`, `guide.people.p2`, `guide.people.title`
- **guide.privacy** (3): `guide.privacy.p1`, `guide.privacy.p2`, `guide.privacy.title`
- **guide.series** (4): `guide.series.p1`, `guide.series.p2`, `guide.series.p3`, `guide.series.title`
- **guide.title** (1): `guide.title`
- **guide.verdict** (5): `guide.verdict.p1`, `guide.verdict.p2`, `guide.verdict.p3`, `guide.verdict.p4`, `guide.verdict.title`
- **guide.why** (5): `guide.why.p1`, `guide.why.p2`, `guide.why.p3`, `guide.why.p4`, `guide.why.title`
- **lx.aiRetouch** (9): `lx.aiRetouch.button`, `lx.aiRetouch.err.budget`, `lx.aiRetouch.err.failed`, `lx.aiRetouch.err.monthly`, `lx.aiRetouch.err.unavailable`, `lx.aiRetouch.hint`, `lx.aiRetouch.title`, `lx.aiRetouch.wait`, `lx.aiRetouch.working`
- **lx.auto** (3): `lx.auto.settings`, `lx.auto.settingsRow`, `lx.auto.settingsSub`
- **lx.autonomy** (5): `lx.autonomy.eyebrow`, `lx.autonomy.learning`, `lx.autonomy.progress`, `lx.autonomy.redlines`, `lx.autonomy.title`
- **lx.blurry** (2): `lx.blurry.count`, `lx.blurry.count.one`
- **lx.brain** (4): `lx.brain.agree`, `lx.brain.agreeNone`, `lx.brain.agreeTraining`, `lx.brain.peopleHint`
- **lx.burstFilm** (1): `lx.burstFilm.working`
- **lx.burstTidy** (2): `lx.burstTidy.confirm`, `lx.burstTidy.done`
- **lx.clean** (8): `lx.clean.cert.identical`, `lx.clean.cert.near`, `lx.clean.cert.sameImage`, `lx.clean.chatCopies`, `lx.clean.junk`, `lx.clean.review`, `lx.clean.reviewGo`, `lx.clean.why.rejected`
- **lx.cloud** (1): `lx.cloud.consent`
- **lx.count** (2): `lx.count.series`, `lx.count.series.one`
- **lx.cover** (2): `lx.cover.cardSub`, `lx.cover.cardTitle`
- **lx.curator** (10): `lx.curator.agree`, `lx.curator.eyebrow`, `lx.curator.redecided`, `lx.curator.redecided.one`, `lx.curator.see`, `lx.curator.series`, `lx.curator.series.one`, `lx.curator.sorted`, `lx.curator.sorted.one`, `lx.curator.sub`
- **lx.daily** (4): `lx.daily.done`, `lx.daily.eyebrow`, `lx.daily.go`, `lx.daily.title`
- **lx.day** (2): `lx.day.series`, `lx.day.summary`
- **lx.days** (3): `lx.days.moreViews`, `lx.days.peopleEmpty`, `lx.days.title`
- **lx.duel** (1): `lx.duel.sub`
- **lx.edit** (1): `lx.edit.lowRes`
- **lx.engines** (10): `lx.engines.clarity`, `lx.engines.clarity.sub`, `lx.engines.cutout`, `lx.engines.cutout.sub`, `lx.engines.eraser`, `lx.engines.eraser.sub`, `lx.engines.eraserHd`, `lx.engines.eraserHd.sub`, `lx.engines.later`, `lx.engines.select`
- **lx.enhance** (94): `lx.enhance.adj.blacks`, `lx.enhance.adj.clarity`, `lx.enhance.adj.contrast`, `lx.enhance.adj.dehaze`, `lx.enhance.adj.exposure`, `lx.enhance.adj.grain`, `lx.enhance.adj.highlights`, `lx.enhance.adj.noiseReduction`, `lx.enhance.adj.relight`, `lx.enhance.adj.saturation`, `lx.enhance.adj.shadows`, `lx.enhance.adj.sharpen`, `lx.enhance.adj.sky`, `lx.enhance.adj.temperature`, `lx.enhance.adj.tint`, `lx.enhance.adj.toneMap`, `lx.enhance.adj.vignette`, `lx.enhance.adj.whites`, `lx.enhance.after`, `lx.enhance.aiAuto`, `lx.enhance.aiFrame`, `lx.enhance.aiLimit`, `lx.enhance.aiLocal`, `lx.enhance.aiWorking`, `lx.enhance.all`, `lx.enhance.allMine`, `lx.enhance.allProgress`, `lx.enhance.amount`, `lx.enhance.applyDay`, `lx.enhance.applyDayGo`, `lx.enhance.aspect.orig`, `lx.enhance.before`, `lx.enhance.button`, `lx.enhance.copied`, `lx.enhance.copy`, `lx.enhance.failed`, `lx.enhance.fixed`, `lx.enhance.frameHint`, `lx.enhance.hint`, `lx.enhance.issue.backlit`, `lx.enhance.issue.cast`, `lx.enhance.issue.dullSky`, `lx.enhance.issue.flat`, `lx.enhance.issue.haze`, `lx.enhance.issue.noise`, `lx.enhance.issue.overexposed`, `lx.enhance.issue.redEye`, `lx.enhance.issue.skin`, `lx.enhance.issue.soft`, `lx.enhance.issue.underexposed`, `lx.enhance.learned`, `lx.enhance.learnedShort`, `lx.enhance.mine`, `lx.enhance.mineNote`, `lx.enhance.nothing`, `lx.enhance.panel.color`, `lx.enhance.panel.frame`, `lx.enhance.panel.light`, `lx.enhance.panel.styles`, `lx.enhance.paste`, `lx.enhance.pickedNote`, `lx.enhance.proPreview`, `lx.enhance.pure`, `lx.enhance.pureOn`, `lx.enhance.pureUndo`, `lx.enhance.redo`, `lx.enhance.reset`, `lx.enhance.resetAll`, `lx.enhance.save`, `lx.enhance.savePro`, `lx.enhance.saw`, `lx.enhance.scene.backlit`, `lx.enhance.scene.food`, `lx.enhance.scene.indoor`, `lx.enhance.scene.landscape`, `lx.enhance.scene.night`, `lx.enhance.scene.overcast`, `lx.enhance.scene.portrait`, `lx.enhance.shareBA`, `lx.enhance.straighten`, `lx.enhance.style`, `lx.enhance.style.bw`, `lx.enhance.style.clear`, `lx.enhance.style.drama`, `lx.enhance.style.film`, `lx.enhance.style.natural`, `lx.enhance.style.portrait`, `lx.enhance.style.retouch`, `lx.enhance.style.vivid`, `lx.enhance.style.warm`, `lx.enhance.stylesTitle`, `lx.enhance.tilt`, `lx.enhance.title`, `lx.enhance.working`
- **lx.family** (2): `lx.family.pastSub`, `lx.family.sub`
- **lx.firsts** (2): `lx.firsts.sub`, `lx.firsts.title`
- **lx.growth** (3): `lx.growth.cardSub`, `lx.growth.cardTitle`, `lx.growth.few`
- **lx.hero** (3): `lx.hero.open`, `lx.hero.redecidedTile`, `lx.hero.seriesTile`
- **lx.insta** (6): `lx.insta.button`, `lx.insta.hint`, `lx.insta.post`, `lx.insta.square`, `lx.insta.story`, `lx.insta.title`
- **lx.intro** (1): `lx.intro.perk.edit`
- **lx.joy** (3): `lx.joy.legendPhotos`, `lx.joy.legendSmiles`, `lx.joy.sub`
- **lx.look** (4): `lx.look.compare`, `lx.look.note`, `lx.look.sub`, `lx.look.working`
- **lx.magic** (25): `lx.magic.again`, `lx.magic.brush`, `lx.magic.button`, `lx.magic.clear`, `lx.magic.consent`, `lx.magic.erase`, `lx.magic.eraseGo`, `lx.magic.eraseHint`, `lx.magic.local`, `lx.magic.noSky`, `lx.magic.resultHint`, `lx.magic.save`, `lx.magic.saved`, `lx.magic.sky`, `lx.magic.skyBlue`, `lx.magic.skyHint`, `lx.magic.skySunset`, `lx.magic.tapFailed`, `lx.magic.tapHint`, `lx.magic.tapPreparing`, `lx.magic.title`, `lx.magic.undo`, `lx.magic.working`, `lx.magic.zoomHint`, `lx.magic.zoomReset`
- **lx.mode** (9): `lx.mode.creator`, `lx.mode.creator.sub`, `lx.mode.everyday`, `lx.mode.everyday.sub`, `lx.mode.parent`, `lx.mode.parent.sub`, `lx.mode.seller`, `lx.mode.seller.sub`, `lx.mode.title`
- **lx.nav** (4): `lx.nav.ai`, `lx.nav.more`, `lx.nav.new`, `lx.nav.people`
- **lx.page** (1): `lx.page.days.sub`
- **lx.people** (6): `lx.people.all`, `lx.people.eyebrow`, `lx.people.failed`, `lx.people.headline`, `lx.people.looseHint`, `lx.people.named`
- **lx.portrait** (5): `lx.portrait.high`, `lx.portrait.hint`, `lx.portrait.low`, `lx.portrait.mid`, `lx.portrait.strength`
- **lx.profile** (2): `lx.profile.cardTitle`, `lx.profile.keptOf`
- **lx.rc** (1): `lx.rc.tileFreed`
- **lx.reader** (1): `lx.reader.battery`
- **lx.reason** (10): `lx.reason.blurry.why`, `lx.reason.bright.why`, `lx.reason.dark.why`, `lx.reason.eyesAll.why`, `lx.reason.eyesClosed.why`, `lx.reason.eyesOpen.why`, `lx.reason.goldenHour.why`, `lx.reason.moment.why`, `lx.reason.sharp.why`, `lx.reason.smile.why`
- **lx.recipe** (14): `lx.recipe.document`, `lx.recipe.facebook`, `lx.recipe.food`, `lx.recipe.insta`, `lx.recipe.landscape`, `lx.recipe.mono`, `lx.recipe.night`, `lx.recipe.oneTap`, `lx.recipe.perfect`, `lx.recipe.retro`, `lx.recipe.story`, `lx.recipe.sunset`, `lx.recipe.tiktok`, `lx.recipe.title`
- **lx.sample** (6): `lx.sample.aside`, `lx.sample.edit`, `lx.sample.editSub`, `lx.sample.fullNote`, `lx.sample.partial`, `lx.sample.title`
- **lx.search** (1): `lx.search.people`
- **lx.sell** (1): `lx.sell.button`
- **lx.settings** (3): `lx.settings.aiPage`, `lx.settings.aiPageSub`, `lx.settings.quick`
- **lx.similar** (1): `lx.similar.button`
- **lx.sort** (1): `lx.sort.seriesPick`
- **lx.stat** (4): `lx.stat.aside`, `lx.stat.series`, `lx.stat.series.one`, `lx.stat.total`
- **lx.story** (1): `lx.story.making`
- **lx.studio** (5): `lx.studio.hero.badge`, `lx.studio.hero.cta`, `lx.studio.hero.sub`, `lx.studio.hero.title`, `lx.studio.more`
- **lx.text** (11): `lx.text.bottom`, `lx.text.button`, `lx.text.color`, `lx.text.colorAuto`, `lx.text.loading`, `lx.text.look.bold`, `lx.text.look.classic`, `lx.text.look.hand`, `lx.text.placeholder`, `lx.text.title`, `lx.text.top`
- **lx.today** (3): `lx.today.allInOrder`, `lx.today.keptNone.ask`, `lx.today.keptNone.ask.one`
- **lx.tool** (10): `lx.tool.clarity.button`, `lx.tool.clarity.title`, `lx.tool.cutout.button`, `lx.tool.cutout.title`, `lx.tool.group`, `lx.tool.local`, `lx.tool.portrait.button`, `lx.tool.portrait.title`, `lx.tool.retouch.title`, `lx.tool.working`
- **lx.tunnel** (1): `lx.tunnel.open`
- **lx.viewer** (1): `lx.viewer.enhanceShort`
- **lx.weekly** (3): `lx.weekly.done`, `lx.weekly.eyebrow`, `lx.weekly.go`
- **menu.about** (1): `menu.about`
- **menu.accent** (1): `menu.accent`
- **menu.accessibleMode** (3): `menu.accessibleMode`, `menu.accessibleMode.active`, `menu.accessibleMode.title`
- **menu.aiPreferences** (1): `menu.aiPreferences`
- **menu.albums** (1): `menu.albums`
- **menu.applyEditsInGallery** (3): `menu.applyEditsInGallery`, `menu.applyEditsInGallery.active`, `menu.applyEditsInGallery.title`
- **menu.battery** (4): `menu.battery`, `menu.battery.free`, `menu.battery.limited`, `menu.battery.title`
- **menu.clearEverything** (2): `menu.clearEverything`, `menu.clearEverything.title`
- **menu.close** (1): `menu.close`
- **menu.collapseSection** (1): `menu.collapseSection`
- **menu.contactSheet** (1): `menu.contactSheet`
- **menu.decisionInversions** (1): `menu.decisionInversions`
- **menu.deleteRejected** (2): `menu.deleteRejected`, `menu.deleteRejected.withCount`
- **menu.documentShield** (1): `menu.documentShield`
- **menu.duplicates** (1): `menu.duplicates`
- **menu.economicMode** (3): `menu.economicMode`, `menu.economicMode.active`, `menu.economicMode.title`
- **menu.exactDupes** (1): `menu.exactDupes`
- **menu.expandSection** (1): `menu.expandSection`
- **menu.exportBackup** (2): `menu.exportBackup`, `menu.exportBackup.title`
- **menu.exportClientGallery** (2): `menu.exportClientGallery`, `menu.exportClientGallery.title`
- **menu.exportManifest** (1): `menu.exportManifest`
- **menu.exportSessionReport** (2): `menu.exportSessionReport`, `menu.exportSessionReport.title`
- **menu.exportXmp** (1): `menu.exportXmp`
- **menu.faceEngine** (1): `menu.faceEngine`
- **menu.gallerySupervisor** (1): `menu.gallerySupervisor`
- **menu.genre** (8): `menu.genre`, `menu.genre.all`, `menu.genre.mine`, `menu.genre.mine.none`, `menu.genre.mine.summary`, `menu.genre.mine.why`, `menu.genre.none`, `menu.genre.title`
- **menu.gridDensity** (5): `menu.gridDensity`, `menu.gridDensity.comfortable`, `menu.gridDensity.compact`, `menu.gridDensity.large`, `menu.gridDensity.title`
- **menu.groupByPeople** (2): `menu.groupByPeople`, `menu.groupByPeople.title`
- **menu.importBackup** (3): `menu.importBackup`, `menu.importBackup.processing`, `menu.importBackup.title`
- **menu.importClientFeedback** (2): `menu.importClientFeedback`, `menu.importClientFeedback.title`
- **menu.installApp** (3): `menu.installApp`, `menu.installApp.gotIt`, `menu.installApp.manual`
- **menu.knownPersons** (1): `menu.knownPersons`
- **menu.language** (1): `menu.language`
- **menu.moments** (1): `menu.moments`
- **menu.monthlyRecap** (2): `menu.monthlyRecap`, `menu.monthlyRecap.title`
- **menu.permissions** (1): `menu.permissions.all`
- **menu.presentation** (1): `menu.presentation.title`
- **menu.pro** (7): `menu.pro.action`, `menu.pro.active`, `menu.pro.label`, `menu.pro.label.active`, `menu.pro.label.preview`, `menu.pro.locked`, `menu.pro.preview`
- **menu.proMode** (4): `menu.proMode`, `menu.proMode.off`, `menu.proMode.on`, `menu.proMode.title`
- **menu.quickSearch** (1): `menu.quickSearch`
- **menu.quickSort** (1): `menu.quickSort`
- **menu.rateApp** (1): `menu.rateApp`
- **menu.rescueQueue** (1): `menu.rescueQueue`
- **menu.section** (8): `menu.section.backup`, `menu.section.cleanup`, `menu.section.export`, `menu.section.exportBackup`, `menu.section.help`, `menu.section.library`, `menu.section.settings`, `menu.section.workspace`
- **menu.shortcuts** (1): `menu.shortcuts`
- **menu.smartInbox** (1): `menu.smartInbox`
- **menu.smartNotifications** (3): `menu.smartNotifications`, `menu.smartNotifications.active`, `menu.smartNotifications.title`
- **menu.theme** (3): `menu.theme.auto`, `menu.theme.dark`, `menu.theme.light`
- **menu.tiktokSort** (2): `menu.tiktokSort`, `menu.tiktokSort.title`
- **menu.title** (1): `menu.title`
- **menu.uncertainReview** (2): `menu.uncertainReview`, `menu.uncertainReview.hint`
- **menu.vault** (1): `menu.vault`
- **menu.version** (4): `menu.version`, `menu.version.copied`, `menu.version.copy`, `menu.version.copyFailed`
- **menu.visualSearch** (1): `menu.visualSearch`
- **menu.watermark** (3): `menu.watermark`, `menu.watermark.placeholder`, `menu.watermark.title`
- **menu.zenMode** (2): `menu.zenMode`, `menu.zenMode.title`
- **nav.export** (1): `nav.export`
- **nav.grid** (1): `nav.grid`
- **nav.home** (1): `nav.home`
- **nav.library** (1): `nav.library`
- **nav.me** (1): `nav.me`
- **nav.persons** (1): `nav.persons`
- **nav.review** (1): `nav.review`
- **nav.settings** (1): `nav.settings`
- **persons.confirmClearEverything1** (1): `persons.confirmClearEverything1`
- **persons.confirmClearEverything2** (1): `persons.confirmClearEverything2`
- **persons.protect** (1): `persons.protect.note`
- **photoCard.edited** (1): `photoCard.edited`
- **photoCard.series** (1): `photoCard.series`
- **premium.cp** (3): `premium.cp.mine.sub`, `premium.cp.mine.title`, `premium.cp.styles.sub`
- **premium.lead** (1): `premium.lead`
- **premium.perk** (12): `premium.perk.composite.sub`, `premium.perk.composite.title`, `premium.perk.export.sub`, `premium.perk.export.title`, `premium.perk.locations.sub`, `premium.perk.locations.title`, `premium.perk.persons.sub`, `premium.perk.persons.title`, `premium.perk.pro.sub`, `premium.perk.pro.title`, `premium.perk.show.sub`, `premium.perk.show.title`
- **premium.plan** (1): `premium.plan.selected`
- **premium.reason** (7): `premium.reason.cap`, `premium.reason.contactSheet`, `premium.reason.locations`, `premium.reason.persons`, `premium.reason.presentation`, `premium.reason.vault`, `premium.reason.xmp`
- **premium.renewal** (2): `premium.renewal.trial.one`, `premium.renewal.trial.other`
- **premium.section** (1): `premium.section.unlock`
- **premium.subscribe** (1): `premium.subscribe.trial`
- **reviewDesk.title** (2): `reviewDesk.title.one`, `reviewDesk.title.other`
- **setup.auto** (1): `setup.auto`
- **setup.cta** (1): `setup.cta`
- **setup.kicker** (1): `setup.kicker`
- **setup.lead** (1): `setup.lead`
- **setup.step1** (2): `setup.step1.body`, `setup.step1.title`
- **setup.step2** (2): `setup.step2.body`, `setup.step2.title`
- **setup.step3** (2): `setup.step3.body`, `setup.step3.title`
- **setup.title** (1): `setup.title`
- **setup.titleAccent** (1): `setup.titleAccent`
- **stats.stages** (1): `stats.stages.bridgeValue`
- **taste.kicker** (1): `taste.kicker`
- **taste.step** (1): `taste.step`
- **tiktok.caption** (1): `tiktok.caption.series`
- **tiktok.empty** (2): `tiktok.empty.sub`, `tiktok.empty.title`
- **tiktok.mine** (3): `tiktok.mine.candidate`, `tiktok.mine.rejected`, `tiktok.mine.selected`
- **tiktok.rail** (2): `tiktok.rail.album`, `tiktok.rail.undo`
- **today.clear** (1): `today.clear.sub`
- **today.done** (1): `today.done.title`
- **today.notify** (2): `today.notify.body`, `today.notify.title`
- **today.review** (3): `today.review.cta`, `today.review.sub.one`, `today.review.sub.other`
- **today.waiting** (3): `today.waiting.sub`, `today.waiting.title.one`, `today.waiting.title.other`
- **welcome.back** (1): `welcome.back`
- **welcome.next** (1): `welcome.next`
- **welcome.notifications** (2): `welcome.notifications.body`, `welcome.notifications.title`
- **welcome.skip** (1): `welcome.skip`
- **welcome.start** (1): `welcome.start`
- **welcome.step1** (2): `welcome.step1.body`, `welcome.step1.title`
- **welcome.step2** (2): `welcome.step2.body`, `welcome.step2.title`
- **welcome.step3** (2): `welcome.step3.body`, `welcome.step3.title`
- **welcome.step4** (2): `welcome.step4.body`, `welcome.step4.title`
- **workspace.metric** (6): `workspace.metric.exposure`, `workspace.metric.eyes`, `workspace.metric.faces`, `workspace.metric.score`, `workspace.metric.sharpness`, `workspace.metric.smile`
- **workspace.tooltip** (1): `workspace.tooltip.metrics`
---

# PARTEA D — Reverificarea valului 12 (M3)

# Valul 13, Partea D — Reverificarea valului 12 (M3)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod judecat: `origin/claude/redesign-c` la capul curent (worktree `~/workspace/cherrypic-redesign-c`) · Răspunsul verificat: `docs/RASPUNS_CATRE_MUSE_val-12.md` (commit `5aae9b6e`), commituri de implementare `15d20de4` (D), `f9fdbc74` (A + bara de jos), `02d02f8d` (C), `62acd627` (E).
**Zero modificări în repo.** Raport scris incremental, punct cu punct.

## Tabelul de verdicte (se completează pe parcurs)

| # | Punct | Verdict |
|---|---|---|
| 1 | Rândurile din partea D a valului 12 (L4-1…L4-13), 360 px, RO/EN, font normal și 1,3 | **PARȚIAL** — 9 din 13 reparate complet; L4-5 parțial și L4-11 nereparat din aceeași cauză: trei rădăcini de portal fără clasa `rc` (detalii mai jos) |
| 2 | Bara de jos opacă (ambele teme; foi/vizualizator/bara de selecție neacoperite) | **REPARAT** (din cod: geometrie, culori opace, z-index — fără nicio fereastră rămasă; dovada finală rămâne filmarea pe telefon) |
| 3 | Momente la 30.000 la a doua vizită + sarcinile lungi din primul minut după Azi | **PARȚIAL** — Momente: **reparat măsurat** (a doua vizită stabilă în ~2,0 s, față de 5–19 s; se montează 40 de albume, nu ~700). Sarcina mare: felierea aplicării e reală, dar primul minut are încă o sarcină unică de ~11–15 s — profilul CPU arată că e **citirea** integrală cu care începe aceeași lucrare, nu aplicarea (detalii mai jos) |
| 4 | Bara editorului de poze pe noua grilă | **PARȚIAL — premisa nu mai există în aplicație**: editorul de poze a fost scos la 29 noiembrie, înainte de valul 12; tiparul de grilă descris se verifică însă corect pe barele `.lx-enhance` rămase (detalii mai jos) |

---

## Punctul 1 — Rândurile din partea D a valului 12

**Verdict: PARȚIAL.** Metoda: (a) măsurarea etichetelor reale RO/EN în Chromium headless, cu fontul aplicației (Inter Variable, `canvas.measureText`, greutate 600), la mărimile exacte ale fiecărui rând (13 px bare/segmente, 14 px rânduri de decizie, 15 px butoane wide) și la ×1,3 pentru textul de sistem mărit, cu simulare de înfășurare pe cuvinte (ruperea după cratimă permisă, ca în browser); (c) verificarea din cod a regulilor și a scopului lor (`.rc`) pe fiecare suprafață, inclusiv pe rădăcinile portalurilor. Scriptul de măsurare: `val20-M3-measure.py` (lângă raport).

**Ce s-a confirmat din cod, înainte de măsurători:** regula de rădăcină există exact ca în propunere — `.rc .lx-btn { height: auto; min-height: 50px; padding-top: 6px; padding-bottom: 6px; line-height: 1.25; }` (`redesign-c.css:1214`), cu `small` la `min-height: 44px`; clasa `.lx-actions` există cu comentariul-regulă de echipă (`redesign-c.css:1220-1222`); santinela e în `regressionGuards.test.ts` (citită în diff-ul `15d20de4`; suita n-a fost rulată în acest worktree — nu are `node_modules`). Toate regulile noi au specificitate mai mare decât regulile vechi pe care le suprascriu.

| ID | Verdict | Dovada (măsurat / cod) |
|---|---|---|
| L4-1 Bara de corectare a persoanei | **REPARAT** | Eticheta pe tot rândul (`> span { flex: 1 1 100% }`), butoanele `flex: 1 1 40%` → rânduri de câte 2, coloană 151 px, spațiu de text 131 px. Cel mai greu caz, „Păstrează doar ce seamănă cu poza asta" (249 px măsurați), stă pe 3 rânduri și butonul crește (înălțime automată, minim 44). „Nu e Alexandra-Maria Constantinescu" (237 px): 3 rânduri la font normal; la 1,3 — „Constantinescu" singur = 126 px < 131, „Alexandra-Maria" se rupe după cratimă → niciun cuvânt nu iese din buton; butonul ajunge la ~4 rânduri, înalt dar întreg și apăsabil. Nimic în afara ecranului (înainte: ~733 px de butoane în 312 utili). |
| L4-2 Bara din „Deoparte" | **REPARAT** | Aceeași regulă de înfășurare; ✕ rămâne la 44 px (`flex: 0 0 44px`). „Remove from folder" = 125 px < 131 → un rând la font normal; la 1,3 trece pe 2 rânduri și crește. Bara are acum până la 4 rânduri (✕ / eticheta / două butoane / „Șterge" pe tot rândul) — mai înaltă decât înainte, dar totul vizibil și apăsabil (riscul acceptat în valul 12). |
| L4-3 Segmentele de stare (Filtre) | **REPARAT** | Grilă 2×2 necondiționat sub 480 px (`redesign-c.css:1231-1235`), eticheta fără tăiere (`overflow: visible; white-space: normal`). Măsurat în spațiul cel mai strâmt (~92 px, cu contor): toate etichetele pe un rând la font normal (max. „Nu păstrez" 67,5 px) și la 1,3 (88,4 px). Colțul extrem — RO, 1,3, contor de 4 cifre cu ★ (spațiu ~87 px) — poate împinge „Nu păstrez" pe 2 rânduri în segment; butonul crește peste minimul de 44, fără tăiere. |
| L4-4 Butonul ideii de serii (flux) | **REPARAT** | EN scurtat la „Yes, keep the best one" (143 px, un rând). Plasa generală există: `max-width: 100%; white-space: normal` pe butoanele din flux. **Corecție la constatarea din valul 12:** textul RO real al cheii e „Da, păstrează cea mai bună și mută restul în coș" = 290 px măsurați (nu 203, cât fusese citat) — înainte de reparație ar fi ieșit și el din bulă; acum e ținut în corpul bulei (220 px) pe 2 rânduri la font normal, 3 la 1,3, butonul crește. Nimic nu mai iese din ecran, în nicio limbă. |
| L4-5 Poveste / film / „Cu cine seamănă" | **PARȚIAL** | Grila pe 2 coloane cu principalul pe tot rândul există (`redesign-c.css:1241-1244`) și se aplică pe Poveste (rădăcină cu `rc`, Story.tsx:83) și pe foaia de film (FilmSheet.tsx:45, cu `rc`): „Salvează în galerie" = 128 px încape pe un rând în coloana de ~130 px; la 1,3 trece pe 2 rânduri și crește. **Dar „Cu cine seamănă" rămâne nereparat:** rădăcina stratului e `lx lx-enhance lx-film lx-look` — **fără clasa `rc`** (Lookalike.tsx:213) — deci nici grila, nici regula de rădăcină nu se aplică; rămân regulile vechi (înălțime 48, `nowrap`, tăiere cu „…"). E exact suprafața raportată de Alin. Corecția: o clasă — `rc` adăugat pe rădăcina din Lookalike.tsx:213. |
| L4-6 Sistemic, text de sistem 1,3 | **PARȚIAL** | Regula de rădăcină repară toate ecranele din rădăcina aplicației (`.lx.rc`, LuminApp.tsx:576) și portalurile care poartă `rc`. Portalurile **fără** `rc` își păstrează înălțimea fixă de 50 px la text mărit — inclusiv duelul familiei (FamilyVote.tsx:47, rădăcină `lx lx-enhance lx-vote`), rândul 17 din inventarul valului 12, care fusese dat ca „picat la text mărit" tocmai prin L4-6. La fel: FilmCreator, LivePhoto, GrowthButton, straturile din Moments.tsx, BurstTidy, Connections, EmotionYear, Studio, CollageCreator. Corecția: `rc` pe rădăcinile rămase (tiparul folosit deja la Story/FilmSheet/Capsule în valul 9) sau scoaterea scopului `.rc` din regula butoanelor. |
| L4-7 Cardul curățeniei săptămânii | **REPARAT** | `white-space: normal` prin suprascriere cu specificitate mai mare (`redesign-c.css:1247`) + regula de rădăcină. Măsurat (coloană 141 px, spațiu 117): EN „Move 128 to the bin" = 136 px → 2 rânduri, crește (înainte își vărsa textul ~19 px peste margine); RO „Mută 1.240 în coș" = 118,4 px → 2 rânduri; la 1,3 ambele rămân pe 2 rânduri, conținute. |
| L4-8 „Cele mai bune" din Momente | **REPARAT** | Rândul a primit `lx-album-actions` (MomentsView.tsx:125): grilă 2 coloane, principalul pe tot rândul. Măsurat: toate etichetele pe un rând („↗ Trimite" 63,7 px, „🧩 Colaj" 56 px, EN „Collage" 73 px în spațiu de 118 px; „Le păstrez pe toate" pe rândul întreg). |
| L4-9 „Unelte" — butoane wide cu nume | **REPARAT** | Acoperite de regula de rădăcină (pagina persoanei e în rădăcina aplicației). Măsurat (spațiu 284 px, 15 px): cele trei butoane cu numele lung stau pe 2 rânduri la font normal și 3 la 1,3 (cel mai lung cuvânt 159 px < 284) — butonul crește, nimic tăiat. |
| L4-10 Antetul paginii persoanei | **REPARAT** (din cod) | `html[data-sysfont-large] .rc .lx-head { flex-wrap: wrap }` (`redesign-c.css:1250`): la text mărit, „Corectează" trece sub titlu, pe rând propriu. |
| L4-11 Segmentele de fundal din colaje | **NEREPARAT** (regula nu se aplică) | Regula există (`redesign-c.css:1253`: înălțime automată, minim 44) dar e cu scop `.rc`, iar rădăcina creatorului de colaje e `lx lx-cc`, portalată în `document.body`, **fără `rc`** (CollageCreator.tsx:147) → regula nu se aplică niciodată; segmentele rămân la înălțimea fixă de 34 px din CSS-ul vechi. Măsurat cu fontul real: la font normal cuvintele încap la limită („Întunecat" 62 px în ~65 px spațiu — măsurarea din valul 12, 76,2 px, nu se confirmă cu fontul aplicației); la text de sistem 1,3, cuvântul singur măsoară 80 px în spațiul de ~65 px → depășește cu ~15 px, iar butonul nu poate crește. Ținta de atingere rămâne 34 px, sub 44. Corecția: `rc` pe rădăcina din CollageCreator.tsx:147 (aceeași corecție ca la L4-5/L4-6). |
| L4-12 Dialogul de confirmare | **REPARAT** | `flex-wrap: wrap` + butoane `flex: 1 1 auto; white-space: normal` (`redesign-c.css:1256-1257`); dialogul e randat în rădăcina `.lx` (LuminApp.tsx:661), deci regula se aplică. Măsurat: perechea EN cea mai lungă („Cancel" + „Forget what it learned", cu padding și gol) = 281 px < ~290 utili → un rând la font normal; la 1,3 (333 px) confirmarea trece întreagă pe rândul următor. |
| L4-13 Regula generală `.lx-actions` | **REPARAT ca mecanism; adoptare zero** | Regula de rădăcină + clasa comună + comentariul-regulă + santinela sunt toate la locul lor. Observație: `.lx-actions` nu e folosită încă de nicio componentă — rândurile reparate au primit reguli dedicate sau `lx-album-actions`. Clasa își așteaptă primul ecran nou; prevenirea recurenței depinde de acum de regula de echipă din comentariu, nu de adoptare. |

**Cauza comună a restanțelor (L4-5 parțial, L4-6 parțial, L4-11 nereparat):** regulile noi sunt cu scop `.rc`, iar trei familii de portaluri nu poartă clasa `rc` pe rădăcină. O singură trecere care adaugă `rc` pe rădăcinile din Lookalike.tsx, CollageCreator.tsx, FamilyVote.tsx, FilmCreator.tsx, LivePhoto.tsx, GrowthButton.tsx, Moments.tsx, BurstTidy.tsx, Connections.tsx, EmotionYear.tsx, Studio.tsx închide toate cele trei restanțe deodată. (Verificarea pe APK a celor trei capturi ale lui Alin rămâne, ca în valul 12, dovada finală pe telefon.)

---

## Punctul 2 — Bara de jos opacă

**Verdict: REPARAT** (verificare din cod — geometrie, culori, z-index; metoda (c). Dovada finală, ca la toate schimbările de aspect, e filmarea lui Alin pe telefon la derulare.)

- **Pastila e plină:** `.rc .lx-dock { background: var(--rc-surface) !important; z-index: 60; }` (`redesign-c.css:1275`) înlocuiește fundalul vechi, semitransparent cu blur (`color-mix(... 88%)` + `backdrop-filter`, lumin.css:212-218). `--rc-surface` e culoare hex opacă pe ambele teme: `#1b1714` (întunecată) / `#ffffff` (luminoasă, redesign-c.css:27,49). Blur-ul rămas în regula veche nu mai are efect vizual sub un fundal opac.
- **Fâșia de sub bară e opacă până la marginea ecranului:** `.rc .lx-dock-scrim` are acum `background: var(--rc-bg)` (hex opac pe ambele teme: `#100d0b` / `#f7f2ea`), înălțime `safe-bottom + 66px`, z-index 59, `pointer-events: none` (nu blochează atingeri). Regula nouă e mai târziu în fișier decât vechea `background: none` (redesign-c.css:80) cu aceeași specificitate → câștigă regula nouă. (Vechea regulă de la rândul 80 poate fi ștearsă la o curățenie viitoare; azi e inofensivă.)
- **Acoperirea e completă, fără bandă rămasă:** pastila are înălțime 62 px și marginea de jos la `max(2px, safe-bottom − 6px)` → marginea ei de sus ajunge la cel mult `safe-bottom + 64px` (când zona sigură e 0) și la `safe-bottom + 56px` în rest. Fâșia acoperă `0 → safe-bottom + 66px` pe toată lățimea — deci acoperă întreaga întindere a pastilei plus 2–10 px deasupra ei, inclusiv zona butoanelor telefonului, pe ambele teme. La derulare, conținutul trece sub o fâșie opacă, nu sub sticlă.
- **Nimic de deasupra nu e acoperit de fâșie:**
  - **Foile** (`.lx-sheet-wrap`, z-index 1150) se desenează peste bară și fâșie, cu propriul fundal — fâșia nu le acoperă, ele o acoperă pe ea.
  - **Vizualizatorul**: la deschidere, bara și fâșia devin invizibile (`body.lx-viewer-open .lx-dock/.lx-dock-scrim { visibility: hidden }`, lumin.css:727,211), iar vizualizatorul are oricum z-index 1160.
  - **Bara de selecție** din Galerie: marginea de jos la `96px + safe-bottom` (lumin.css:2262), adică 30 px deasupra marginii fâșiei, z-index 60 — fără suprapunere.
  - La fel, bara de corectare (jos la `92px + safe-bottom`), bara de anulare (132 px) și pastila de lucru (96 px) stau toate deasupra marginii fâșiei.

---

## Punctul 3 — Momente la 30.000 și primul minut după Azi

**Verdict: PARȚIAL** (Momente reparat măsurat; sarcina mare rămâne, dar cauza ei s-a mutat din aplicare în citire). Metoda: (b) montarea din valurile 11–12 refolosită ca atare — build de producție din capul curent, într-o copie separată (repo-ul neatins), profil Chromium însămânțat cu 30.000 de poze (copie proaspătă a profilului din valul 11), emulare Pixel 7, CPU ×4 — plus (c) verificarea structurii în cod și atribuirea sarcinii cu profil CPU (CDP Profiler + eșantioane pe fereastra sarcinii). Rezultatele brute: `~/workspace/val11-build/results/m3-30000.json` și `m3-cpuprofile.json`; scripturile: `val20-M3-perf.py`, `val20-M3-profile.py` (lângă raport). Cifrele absolute sunt ale acestei mașini (aceeași rețetă ca în valurile 11–12); rapoartele între rulări sunt cele care contează.

### E-1 · Momente la a doua vizită — REPARAT (măsurat)

- Tranșele sunt în cod exact cum au fost anunțate: `ALBUM_PAGE = 40`, albumele se randă `albums.slice(0, shownAlbums)`, santinelă cu `IntersectionObserver` (rootMargin 800 px), +40 la fiecare atingere; fără IntersectionObserver se montează toate (rezerva din jsdom) — MomentsView.tsx, commit `62acd627`.
- Măsurat la 30.000: prima vizită se stabilizează în **4,7 s** cu exact **40 de albume montate** (în valul 12 erau ~700 de coperți dintr-o dată); **a doua vizită: 2,0 s până la stabil**, cea mai mare sarcină din vizită 155 ms, niciuna peste 200 ms. În valul 12, a doua vizită se stabiliza în 5–19 s, fără avantaj consecvent față de prima. Cauza măsurată atunci (rezolvarea celor ~700 de coperți la fiecare vizită) a dispărut.
- Rămâne sub aspirația din valul 11 (reveniri sub 0,5 s): 2,0 s nu e 0,5 s, iar prima vizită (4,7 s) încă se simte. Dar defectul numit în constatare e închis și măsurat.

### E-3 · Sarcinile lungi din primul minut după Azi — PARȚIAL

- **Felierea e reală în cod:** `MOMENT_SLICE = 150` (store.ts:1573); ambele aplicări — bonurile/capturile (store.ts:4803) și statusurile (store.ts:4811) — merg pe felii de câte 150, cu `set` după fiecare felie și cedare `setTimeout(0)` între felii, exact cum a fost anunțat. Nicăieri în primul minut nu mai apare aplicarea ca un singur bloc.
- **Dar cifra de suprafață nu s-a mișcat:** în două rulări la 30.000, primul minut după Azi (apărut la 23,9 s, respectiv 21,7 s — în gama 22–27 s din valurile 11–12) conține încă **o singură sarcină de 14,7 s, respectiv 10,7 s, la ~10 s după Azi** — același loc și aceeași mărime ca sarcina de ~11,1 s din valul 12. Restul sarcinilor din minut sunt de cel mult ~1,7 s.
- **Atribuirea (profil CPU pe a doua rulare, fereastra sarcinii de 10,7 s, stabilă la mutări de ±1,5 s):** ~6,2 s timp propriu în gestionarul de succes IndexedDB al lui Dexie (`onsuccess` — materializarea rezultatului unei citiri mari) + ~3,0 s colector de gunoi + aproape zero timp în funcții ale aplicației. Aceeași semnătură ca sarcina de boot (12,6 s). Deci sarcina rămasă **nu e bucla de aplicare** (care acum e feliată și nu mai formează un bloc) **și nu e calculul** `momentChanges` — e **citirea integrală cu care începe lucrarea**: cel mai probabil `db.photos.toArray()` de la store.ts:4714, care citește toate cele 30.000 de înregistrări dintr-o dată, nefeliat, înainte de orice aplicare. (Profilul atribuie timpul gestionarului Dexie, nu apelantului — de aceea „cel mai probabil"; locul în lanț, la ~10 s după Azi, e cel al lui `applyMoments` din valul 12.) Descompunerea din valul 12 (calcul ~0,2 s / aplicare ~10,9 s) fusese măsurată în Node și nu se reproduce în montarea de browser: aici citirea domină totul.
- **Concluzia cinstită:** omul cu 30.000 de poze tot simte o înghețare de ~11–15 s în primul minut după Azi, acum din citire, nu din aplicare. Corecția următoare e pe partea de citire: `applyMoments` să nu mai recitească integral tabela (pozele sunt deja în memorie în store; sau citire pe felii/cursor, sau doar câmpurile necesare lucrării). Până atunci, verdictul E-3 rămâne parțial, deși felierea cerută a fost făcută corect.

---

## Punctul 4 — Bara editorului de poze pe noua grilă

**Verdict: PARȚIAL — bara descrisă nu mai există în aplicație; tiparul de grilă e corect pe barele rămase.** (Verificare din cod + măsurătorile de la punctul 1, cazurile E.)

- **Editorul de poze nu mai e în aplicație.** A fost scos la 29 noiembrie 2026, înainte de valul 12 (commit `f16c1554` „Scoate editorul de poze și motoarele lui": `AiRetouch.tsx` șters, cu tot cu „Mai frumoasă", gumă și decupaj — decizia lui Alin că aplicația nu concurează la editare). Pe capul curent, nicio componentă nu randează o bară cu buton ✦ + „Renunț" + „Salvează": clasa butonului-iconiță (`.lx-share-ba`) nu apare în niciun fișier de componente, doar în CSS, iar cheile editorului (`lx.enhance.save`, `lx.enhance.shareBA`, `lx.enhance.button` etc.) nu sunt citite de niciun cod — sunt resturi în dicționare (lista completă a cheilor moarte e partea C a acestui val; o semnalez aici doar ca legătură). Inclusiv garda nouă din valul 12, `.lx-share-ba { min-width: 52px }` (redesign-c.css:1244), păzește o clasă pe care n-o randează nimeni — CSS mort, inofensiv, de șters odată cu cheile.
- **Ce se poate verifica e tiparul, pe barele `.lx-enhance` care trăiesc** și pe care grila nouă chiar le guvernează (acolo unde rădăcina are `rc`): Povestea are [↻ Din nou] [↗ Trimite] pe primul rând și [Salvează] principal pe tot rândul de dedesubt — exact așezarea descrisă în cerință pentru editor (două butoane secundare sus, salvarea pe tot rândul). Măsurat la 360 px: etichetele încap pe un rând în coloanele de ~130 px („Din nou" 69,7 px, „↗ Trimite" 63,7 px, EN „Share" 55,7 px), iar „Salvează în galerie" (128 px) încape pe un rând la limită sau trece pe 2 rânduri în înălțimea minimă de 48 px — fără tăiere, în RO și EN; țintele sunt de 48 px înălțime, peste minimul de 44. Ordinea are sens: acțiunile secundare (redare, trimitere) sus, salvarea — acțiunea principală — pe tot rândul, ultima.
- **Două observații de așezare, pe aceeași grilă:** (1) foaia de film are doar două butoane, iar principalul („Salvează") sare pe rândul lui întreg, lăsând jumătate din primul rând goală lângă „↗ Trimite" — nu e greșit, dar rândul întâi arată dezechilibrat; (2) la „Cu cine seamănă" aceeași bară rămâne pe așezarea veche, pentru că rădăcina stratului n-are `rc` — vezi L4-5 de la punctul 1 (aceeași corecție de o clasă).
