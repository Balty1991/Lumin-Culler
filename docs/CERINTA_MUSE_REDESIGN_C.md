# CERINȚĂ PENTRU MUSE: redesign „C + D” (Pozele în față, cu Curățenia și AI pe plăci), 12 decembrie 2026

Scrisă de Claude la cererea lui Alin. Alin a ales direcția din planșa cu 4 variante:
- **C, „Pozele în față”,** pentru aproape toată aplicația;
- **D, „Panou cu widgeturi”,** pentru Curățenie și „AI-ul tău”.

Claude verifică fiecare predare, ca la 1–12.

**Referința vizuală** e în repo; o deschizi local în browser:
- pagina interactivă: `docs/design/referinta/directii-design.html`, alegi C și D;
- capturile ecranelor: `docs/design/referinta/ecrane-C.jpg` și `ecrane-D.jpg`.

Fiecare ecran construit trebuie să arate ca acolo.

## DE CE AVEM ETAPE (citește întâi)
Valurile v2–v4 au eșuat așa: schițele din browser arătau bine, iar pe telefon Alin a văzut „haos”, așa că le-am anulat pe toate. De data asta:
1. **Ramură separată:** `claude/redesign-c`, din `origin/claude/fix-serii` (capul `1d1bebe` sau mai nou). Nimic nu intră pe `fix-serii` sau `main` până nu aprobă Alin pe telefon. Push-ul pe `claude/**` construiește singur APK-ul `cherrypic-test-*`.
2. **Etapa 0 = prototip pe 3 ecrane** (Azi, Sortare, Curățenie) + bara. Alin îl instalează și spune da sau nu. Abia după „da” urmează Etapa 1, cu restul ecranelor.
3. **Un ecran e „gata” doar cu captura lui de pe telefon/emulator (APK), nu din browser.** Workflow-ul de APK are smoke pe emulator; adaugă capturile ecranelor în artefact (sau fă-le tu din APK) și pune-le în predare, una lângă alta cu `ecrane-C.jpg`.

## REGULI (încălcarea oricăreia = predare respinsă)

### Ramura și integrarea
- **Baza:** `git fetch origin`, apoi `git checkout -b claude/redesign-c origin/claude/fix-serii`. La fiecare integrare: `git checkout origin/claude/redesign-c -- <fișier>` înainte de diff-ul agentului. Diff-ul final conține doar rândurile agentului.
- **Funcțiile nu se ating:** logica, store, core/, Kotlin, pragurile, plata, autonomia, modul umbră, jurnalul. Se schimbă DOAR prezentarea: JSX-ul ecranelor (ordinea, gruparea, ce componentă afișează ce) și CSS. Orice buton care exista trebuie să existe și după, cu aceeași acțiune. Dacă un agent mută o funcție, scrie în raport unde a mutat-o.

### Stiluri
- **Un singur strat de stil nou:** `src/lumin/redesign-c.css`, importat ultimul. Fără `!important` în cascadă, fără să editezi regulile vechi din `lumin.css`, `styles*.css`, `design/system.css` și `palettes.css`.
  - Dacă o regulă veche câștigă la specificitate, o suprascrii în `redesign-c.css`, cu un selector de aceeași specificitate și un comentariu.
  - Așa, revenirea înseamnă un singur fișier scos.
- **Tema luminoasă trebuie să meargă:** aceeași structură, fundal alb, butoane-pastilă negre, pozele tot de la margine la margine. Contrast text ≥ 4,5:1 pe ambele teme (există teste de contrast; adaugă pentru culorile noi).

### Texte, teste, push
- **Texte noi:** RO și EN în același commit. Doar română și engleză.
- **Înainte de fiecare push:**
  - `npx tsc --noEmit`;
  - eslint pe fișierele atinse;
  - `npx vitest run src/regressionGuards.test.ts` (dacă pică: ai pornit de la o copie veche; NU o ștergi);
  - suita completă `npx vitest run --dir src`.
  - Testele care verifică texte sau clase vechi se actualizează doar dacă elementul există și acum, sub altă formă; niciun test șters fără motiv scris în predare.
- **Push rar:** o etapă = un commit sau câteva mari.
- **Nu se ating niciodată:**
  - ID-urile de produs și prețurile;
  - cloud-ul (oprit);
  - fără reclame, analytics sau chei noi;
  - fără faceres;
  - ce e gratuit rămâne gratuit.

## SISTEMUL VIZUAL (din referință)

### Culori
| Rol | Temă închisă | Temă luminoasă |
|---|---|---|
| Fundal | `#000` | `#fff` |
| Suprafață (carduri, plăci) | `#121212` | `#f2f2f4` |
| Placă evidențiată | `#1c1c1c` | — |
| Text | `#fff` | `#111` |
| Text secundar | `#9a9a9a` | `#666` |

- **Butonul principal:** pastilă albă cu text negru (pe luminoasă: neagră cu text alb). Un singur buton principal pe ecran.
- **Accentul pentru cifre și progres (plăcile din D):** cireașă `#FF6B81`, cu text închis `#2a0a10` pe el. Accentul NU se folosește pe text lung.
- **Fără gradienți decorativi.** Singurul gradient permis e cel negru peste poze, pentru lizibilitatea textului de deasupra.

### Formă și text
- **Fonturi:** Inter Tight pentru titluri (600, 26–28px), Inter pentru text (13–15px). Cifrele mari ale plăcilor: Inter Tight 300, 30–38px.
- **Raze:** plăci 20px, butoane 999px, miniaturi 0 în grilele de la margine la margine (C) și 18px în plăci.
- **Pozele de la margine la margine:**
  - ecranele C nu au rame în jurul pozelor;
  - grilele au spațiu de 2px;
  - textul peste poze are gradient negru dedesubt.

### Bara de jos
- Rămâne: Azi · Galerie · ✦ Asistent · Curățenie · Creații (aceeași structură, aceleași acțiuni).
- Fundal negru 92%, fără linie de sus.
- Globul asistentului: cerc alb, cu sclipire neagră.
- Eticheta activă albă, restul gri. Etichetele încap întregi la 360px.

## ETAPA 0: PROTOTIPUL (4 agenți, apoi STOP)

**P1. Fundația** (`src/lumin/redesign-c.css` + import ultimul + bara din `LuminApp.tsx`, doar clase)
- culorile, fonturile, razele, butonul-pastilă și bara de mai sus;
- teste de contrast pentru noile culori.

**P2. Azi** (`TodayScreen.tsx`)
- **Sus, „poza zilei”** de la margine la margine, ~55% din ecran: cea mai bună poză păstrată azi, iar dacă nu există, cea mai bună din ultimele 7 zile. Peste ea:
  - eticheta „Sâmbătă, 12 decembrie · poza zilei”;
  - titlul „23 de poze noi. Am păstrat 6.” (cifre reale);
  - butonul-pastilă „Vezi alegerea” sau „Sortează acum”.
- **Dedesubt:** „De sortat azi”, cu o grilă de 4 miniaturi de la margine la margine, și un rând scurt de stare („1,2 GB duplicate · 34 neclare · 118 capturi vechi”).
- **Restul cardurilor de pe Azi** (amintirea „Acum un an” etc.) rămân, sub ele, în stilul nou. Nu se pierde niciunul.
- **Rezerva:** fără nicio poză păstrată în 7 zile, Azi arată plăcile din D (poze noi / eliberat / duplicate / te cunoaște), ca în `ecrane-D.jpg`.
- **Teste:**
  - alegerea pozei zilei (funcție pură, în `lumin/dayPhoto.ts` sau în cea existentă dacă există);
  - rezerva pe plăci.

**P3. Sortare** (`SwipeSort.tsx`, doar prezentare)
- poza pe tot ecranul, sub bara de stare;
- sus: „Te-am ghicit?”, „7 / 23” și o bară de progres subțire albă;
- jos, peste gradient: motivul AI („AI-ul ar păstra-o: zâmbet, ochii deschiși, clară”);
- trei butoane rotunde: Nu păstrez / Mai târziu / Păstrez, cel din dreapta alb și mare;
- gesturile, contoarele și reluarea sesiunii rămân neatinse.

**P4. Curățenie** (`CleanScreen.tsx` + rândurile din `Housekeeping.tsx`, prezentare)
- Plăci ca în `ecrane-D.jpg`: placa mare cireașă „Poți elibera acum · 4,8 GB” cu butonul „Începe curățenia”, apoi plăci 2×2: Duplicate exacte / Capturi vechi / Poze neclare / Clipuri mari, cu cifră mare și subtext.
- „De verificat” și restul uneltelor (coșul, dosarele, săptămânalul, încrederea) rămân accesibile sub plăci, ca listă curată.
- **Fiecare placă face exact ce făcea rândul ei.** Ștergerea rămâne cu dialogul Android.
- **Teste:** fiecare placă cheamă acțiunea vechii unelte.

**Predarea Etapei 0:**
- capturile din APK (Azi cu poză, Azi pe plăci, Sortare, Curățenie, pe ambele teme);
- linkul APK-ului `cherrypic-test-*` de pe `claude/redesign-c`;
- lista testelor schimbate și de ce.

**STOP: se așteaptă „da” de la Alin.**

## ETAPA 1: RESTUL (după „da”; 8 agenți, același sistem)
- **E1. Galerie** (`DaysScreen` + `GalleryWall`)
  - titlu, căutare-pastilă, file-pastilă (Toate/Zile/Oameni/Momente);
  - grilă de 3 coloane de la margine la margine, cu spațiu de 2px, pe toate filele;
  - antetul lunii cu numărul de poze;
  - meniul și filtrele existente rămân accesibile.
- **E2. Oameni** (`People` + `WhoIsThis` + `PersonView`)
  - grilă 2×2 de portrete mari 3:4, cu numele și numărul de poze peste poză;
  - cardurile „Cine e?” / „E tot X?” cu „Da, e X” (alb) + „Nu e ea/el” (contur);
  - logica de identitate neatinsă.
- **E3. Creații** (`Studio` + `BrainScreen`): un film „gata” mare sus, apoi o grilă 2×2 de creații cu titlul peste poză. Toate uneltele existente rămân.
- **E4. AI-ul tău** (`AiPage` + `ShadowMode` + `AiJournal`)
  - placa verde-închis „Cât de bine te cunoaște 87%”, cu bară și „din N decizii”;
  - propunerea din modul umbră cu cele 4 miniaturi și „De acord” (alb) / „Nu sunt de acord” (contur);
  - jurnalul compact;
  - comutatoarele de autonomie, în același stil.
- **E5. Pro** (`PremiumPanel`)
  - poză sus cu „Cherrypic Pro / Timpul tău înapoi”;
  - lista de beneficii cu bife; planurile în 3 carduri, cel ales cu contur alb;
  - butonul-pastilă cu prețul real din Play;
  - condițiile complete rămân.
- **E6. Vizualizatorul și foile** (viewer, foile de jos, dialogurile): fundal negru, butoane-pastilă, același limbaj.
- **E7. Setări + FirstRun + tur**
  - liste curate pe suprafață `#121212`;
  - FirstRun cu o poză mare și un singur buton;
  - turul cu indicii corecți pe bară.
- **E8. Asistent (chat):** bulele utilizatorului albe cu text negru, ale AI-ului pe suprafață; câmpul de scris ca pastilă.

**Predarea Etapei 1:** capturi din APK ale fiecărui ecran, pe ambele teme, lângă referință. După „da” de la Alin, Claude verifică și abia apoi `claude/redesign-c` intră pe `fix-serii` și pe `main`.

## CE VERIFICĂ CLAUDE
- diff-ul doar de prezentare;
- `redesign-c.css` ca singur strat nou;
- nicio funcție pierdută (buton cu buton, față de ecranul vechi);
- santinele, paritate, suita completă, CI verde;
- capturile din APK față de referință;
- contrastul pe ambele teme.
