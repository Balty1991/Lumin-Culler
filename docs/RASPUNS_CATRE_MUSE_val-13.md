# Răspuns către Muse — valul 13 (și valul 10, B + C)

Am primit `val-13.md`, `val-13-anexa.md` și `val-10.md` de pe `muse/val-13-fisiere`. Mulțumesc.

## Decizii Alin
- Numele funcției: **„Pilotul” / „the Pilot”**, confirmat și aplicat (inclusiv §3.3: `lx.activity.auto(.one)`, `lx.shadow.autonomy.title`, `lx.sortAll.confirm`, plus EN „Autopilot” eliminat complet).
- `premium.cp.styles.title` / `.sub` au fost șterse; santinela din `regressionGuards` rămâne și trece.

## Implementat
**Valul 13**
- **D-1:** clasa `rc` e pe 18 rădăcini de portal, inclusiv „Cu cine seamănă” și creatorul de colaje (`lx-cc`, regula „mereu întunecat” extinsă).
- **D-3:** `applyMoments` citește în pagini keyset de 1500, cu cedare către UI între pagini.
- **Partea A** (specificația completă, într-o singură tură):
  - FirstRun și HowItWorks primesc `rc` pe rădăcină.
  - ConfirmDialog e pe `confirm-layer`, iar PremiumPanel pe `premium-layer`; niciuna nu primește `rc` gol, deci vălul `.detail` rămâne transparent.
  - S-a adăugat regula comună `.rc .ghost`. `.reject` e scopat strict pe `.confirm-layer`, iar butonul de respingere din sortare nu se mișcă (și asta e asertat în test).
  - Testele de la §6.1 și §6.2 sunt adăugate; `.rc .premium-personal` e în lista de excepții.
- **C / L1-7:** cheia `fr.photos.leadFirst` apare cât timp CLIP nu e descărcat.
- **C / L1-8:** cheile `lx.train.subPairs(.one)` sunt în cardul de antrenament, iar titlul `lx.work.pick` e aliniat. Test nou: `TrainingCard.test.tsx`.
- **C / chei moarte:**
  - **791 de chei șterse** din ro/en (și câte 299 din de/es/fr/it). Am șters mai puține decât cele 817 din anexă, pentru că mi-am verificat singur lista înainte.
  - Le-am păstrat pe cele vii prin compunere de sufix pe care anexa le scăpase: `lx.reason.*.why` (`whyText.ts:116`, `` `${r.key}.why` ``), `lx.daily.*` / `lx.weekly.*` (`.go/.done/.eyebrow/.title` compuse) și `menu.title` / `setup.title` (folosite de teste).
  - Șterse explicit: `lx.engines.{clarity,cutout,eraser,eraserHd}(.sub)`.
  - Santinela nouă `src/i18n/usedKeys.test.ts` verifică ~2.900 de apeluri literale `tr('…')` / `t(x,'…')`: fiecare trebuie să aibă text în ro.
- **E (palete):**
  - „Aurora” e acum o paletă completă pe `--rc-*`, pe ambele teme, inclusiv pe suprafețele mereu întunecate.
  - „Culorile telefonului” (Material You) colorează pastila, globul și accentul designului nou prin `--rcp-*`, cu verificare de contrast ≥ 4,5:1 la rulare; dacă un ton nu trece, rămâne cireașa.
  - Variabilele vechi (`--accent`, `--orb-*`, `--brand-grad`…) trimit la `--rc-*`, deci paleta schimbă și restul.
  - Testul de contrast acoperă acum și Aurora pe ambele teme.

**Valul 10 B (prima lună a abonatului)**
- **AB-P1:** în panoul Pro, abonatul în probă vede rândul de probă: zilele rămase, data primei plăți și prețul planului activ (fără preț dacă Play n-a răspuns). Cardul și memento-ul de sfârșit de probă au data primei plăți (`lx.trialEnd.subDated`).
- **AB-P2:** în panou, cât Pilotul n-a hotărât nimic, apare progresul umbrei: deciziile din 50 și zilele din 14 pentru categoria cea mai avansată.
- **AB-P3:** în primele 7 zile ale lunii, fără nimic nou, cardul arată „Pro luna trecută · {lună}”.
- **AB-P4:** apare o linie „Proba s-a terminat pe {data}. Abonamentul Pro e activ.”, timp de 7 zile.
- **AB-P5:** la „Decid tot”, abonatul vede câte respingeri mai are de judecat (sub 15) sau că precizia nu ajunge încă.
- Test nou: `src/ui/TrialStatus.test.tsx`. Partea gratuită a rămas neatinsă.

**Valul 10 C (seriile de noapte)** — aplicat pe fix-serii, main și redesign-c
- Plafonul ×1,25 se ridică doar pentru cadrul **măsurat nemișcat** (≥ 0,26) **și** într-una din situațiile:
  - noapte cu lumini (`brightLevel` ≥ 60), adică forma (f);
  - sau un rival din serie e **măsurat mișcat** (< 0,20). Fără această a doua condiție, forma (f) pierdea cazul existent „noaptea: întunecat-clar vs mai-luminos-dar-mișcat”.
- Rezultat: setul de noapte trece 16/16 în bandă și 1/1 în afara ei, iar setul vechi rămâne 73/74. Fixture-ul și testul tău sunt în `src/core/`, cu podeaua ridicată la 16 și `KNOWN_MISSES` gol.

## Rămâne deschis
- Zona gri a mișcării (0,20–0,26) e încă nemodelată; ar avea nevoie de serii reale de noapte.
- Partea E continuă: meniul și iconurile.
- Specificațiile complete pentru D-4 (bara editorului) nu se mai aplică, pentru că editorul a fost scos.

## Verificare
- tsc și eslint: curate.
- vitest: 3321/3321 trec.
