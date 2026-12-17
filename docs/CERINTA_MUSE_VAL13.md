# CERINȚĂ PENTRU MUSE: valul 13, „Ultimele ecrane vechi, temele și meniul, abonatul în prima lună, verificarea valului 12”, CERCETARE ȘI RAPOARTE, 17 decembrie 2026

Scrisă de Claude la cererea lui Alin. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md` rămân valabile întocmai. **Citește-l întâi**, apoi `docs/RASPUNS_CATRE_MUSE_val-12.md` (pe `origin/claude/redesign-c`).

## Starea de la care pornești
- Design: `origin/claude/redesign-c`, commit `5aae9b6e` și ce urmează după el. Logică: `origin/claude/fix-serii`.
- Valul 12 e implementat aproape integral (butoane, primele minute, engleza, felierea momentelor). Restanțele lui sunt la partea C de mai jos.
- **Valul 10 nu a ajuns la Claude.** Dacă l-ai făcut, livrează-l separat. Dacă nu, partea B de mai jos îl înlocuiește.
- **Muse doar cercetează și raportează.** Fără commit în `src/` și fără push pe ramurile lui Claude.

## PARTEA A — Ultimele ecrane pe designul vechi (specificație pentru o singură tură)
Inventarul tău din valul 12 (L1-6), transformat în specificație completă:
1. **FirstRun** (pașii 0 și 2), **HowItWorks**, **ConfirmDialog** (coaja `detail`) și **coaja panoului Pro**: pentru fiecare, clasele `v3-*`/vechi folosite, regulile CSS din `styles.v3.css`/`styles.css` care le stilează și echivalentul exact pe `--rc-*` (fundal, titluri Fraunces, pastile, raze, margini sigure), pe ambele teme.
2. Ce se schimbă în JSX (doar clase), ce reguli noi intră în `redesign-c.css` și ce teste de contrast se extind.
3. Riscuri: ce alte ecrane folosesc aceleași clase vechi și s-ar schimba odată cu ele.
4. Livrabil: o specificație pe care Claude o implementează într-o singură tură, fără întrebări.

## PARTEA B — Abonatul în prima lună (dacă valul 10 nu există)
Drumul unui abonat nou cu o galerie sintetică de ~2.000 de poze, pe `redesign-c`:
1. Ce vede în zilele 1, 2, 3, 7, 14 și 30: pe Azi, în notificări, în „Pro luna asta” și în panoul Pro. Cifrele au sens? Ce stă gol prea mult?
2. Unde simte că plătește degeaba (zile fără nimic nou de la Pro, ecrane unde beneficiul nu se vede).
3. Ce l-ar face să anuleze proba în ziua 3 și ce moment cinstit ar arăta valoarea înainte.
4. Cel mult 5 propuneri, gata de implementat (fișier:linie, texte RO+EN, test). **Nimic gratuit nu devine plătit**, fără trucuri, fără presiune falsă.

## PARTEA C — Restanțele valului 12, ca specificații
1. **L1-7** (`fr.photos.leadFirst`) și **L1-8** (perechile în contorul de lecții): starea exactă după schimbările din valul 12 și specificația actualizată.
2. **Numele pilotului:** „Pilot” / „Autopilot” / „Autonomy” / „Decid tot” în RO și EN. Propune un singur nume pe limbă și lista completă de chei de schimbat.
3. **Cheile moarte** din toate cele 6 dicționare (motoarele editorului, `premium.cp.styles.*`, `premium.cp.mine.*`, `premium.perk.*`, `premium.reason.*` etc.): lista exactă, cu verificarea că nicio componentă nu le citește (inclusiv prin chei compuse dinamic).

## PARTEA D — Reverificarea valului 12 (scurt)
Pe `5aae9b6e`, cu aceeași montare ca în valurile 11–12:
1. Rândurile din partea D a valului 12 la 360 px, RO și EN, la font normal și la 1,3: depășiri rămase?
2. **Bara de jos opacă** (cerută de Alin): pe ambele teme, la derulare, nimic nu se mai vede prin bară sau prin zona butoanelor telefonului. Foile, vizualizatorul și bara de selecție nu sunt acoperite de fâșia nouă?
3. Momente la 30.000 la a doua vizită (cu tranșele de albume) și sarcinile lungi din primul minut după Azi (cu felierea `applyMoments`).
4. Bara editorului de poze pe noua grilă: acțiunile încap și ordinea are sens?
5. **Reparat / parțial / regresie**, într-un tabel.

## PARTEA E — Temele, culorile și meniul (cerut de Alin: „când schimbi tema, nu se observă mai nimic schimbat”)
Cauza, verificată de Claude: designul nou („Album de familie”, `redesign-c.css`) își fixează culorile pe variabilele `--rc-*` și stinge intenționat paletele din `palettes.css`. Din cele trei palete din Setări → Culori („Cherrypic”, „Aurora”, „Ale telefonului”, `src/state/palette.ts`), doar „Aurora” schimbă ceva, și anume o singură variabilă (`redesign-c.css:710`). Cireașa butoanelor e scrisă direct (#c92f47). Tema luminoasă/întunecată funcționează.
1. **Sistemul de palete pe designul nou:** pentru fiecare paletă, pe ambele teme, setul complet `--rc-*` (fundal, suprafețe, accent, pastila butonului principal, textul pe pastilă, liniile). Cu contrast calculat ≥ 4,5:1 la fiecare pereche text/fond și cu lista regulilor care scriu culori direct și trebuie trecute pe variabile.
2. **Ce palete merită să existe:** 3–5 propuneri care se deosebesc clar la prima privire (nu doar o nuanță de accent), potrivite cu „Album de familie” (cald, fotografic, calm). Pentru fiecare: numele RO+EN, ideea, culorile, o captură de probă pe Azi, Galerie și sortare (galeria sintetică, fără fețe reale). „Ale telefonului” (Material You): ce culori din sistem se pot citi și cum se mapează pe `--rc-*`.
3. **Ecranul de alegere a culorilor și al temei** din Setări: cum arată acum, cum ar trebui să arate (previzualizare reală a paletei, nu doar un punct colorat), unde stă în meniu.
4. **Meniul / Setările în ansamblu:** ordinea secțiunilor, ce e greu de găsit, ce rânduri sunt pe designul vechi, ce se poate grupa. Propunere de structură, cu fișier:linie.
5. **Grafica:** pictogramele (bara de jos, antete, cipuri) sunt dintr-un singur set și un singur stil? Unde se amestecă emoji cu pictograme desenate? Propune regula și lista de înlocuiri.
6. Livrabil: specificație gata de implementat pentru paletele pe `--rc-*` (o tură) și, separat, pentru meniu și pictograme.

## LIVRAREA
- Un singur raport: `docs/rapoarte/val-13.md`, în formatul din program.
- Ordinea: întâi primele 10 constatări P0/P1, apoi A, B, C, D, E.
- Fiecare specificație e de sine stătătoare.
- Fără poze cu oameni reali identificabili. Prețurile nu se schimbă. Fără trucuri în ofertă. Nimic care adaugă costuri, chei sau SDK-uri de analytics.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-13.md` (pe `origin/claude/redesign-c`; Muse îl citește de acolo).
