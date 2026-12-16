# CERINȚĂ PENTRU MUSE: valul 12, „Primele 5 minute, magazinul și textele care ies din butoane”, CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md` rămân valabile întocmai. **Citește-l întâi**, apoi `docs/RASPUNS_CATRE_MUSE_val-11.md` (pe `origin/claude/redesign-c`).

## Legătura cu valurile 10 și 11
- Valul 10 (verificarea pe ecran a valului 9 + abonatul în prima lună + seriile de noapte) poate fi încă în lucru. **Nu repeta nimic din el.**
- Valul 11 e implementat (stabilitate integral; viteză fără migrarea embedding-urilor, fără virtualizare și fără instantaneul lui Azi; accesibilitate aproape integral). Partea E de mai jos e reverificarea lui, scurtă.

## Starea de la care pornești
- Design: `origin/claude/redesign-c`, commit `baa0fc90` și ce urmează după el. Logică: `origin/claude/fix-serii`.
- **Muse doar cercetează și raportează.** Fără commit în `src/` și fără push pe ramurile lui Claude.

## PARTEA A — Primele 5 minute pe „Album de familie”
Parcurge drumul unui om nou, pe `redesign-c`, la **360 px**, în ambele teme, cu galeria sintetică (fără fețe reale):
1. **Fiecare ecran, de la instalare la prima curățenie:** prima pornire, permisiunile, prima citire, primul „wow”, prima sortare, prima curățenie, prima ofertă Pro. Ce vede, cât stă, ce trebuie să citească.
2. **Unde se oprește sau nu înțelege:** fiecare loc cu fișier:linie și propunerea.
3. **Ecranele rămase pe designul vechi** (clase `v3-*`, paleta veche, butoane vechi) pe acest drum.
4. **Timpul până la prima valoare** (prima poză bună arătată, primul spațiu eliberat). Ținta: sub 60 de secunde. Ce îl împinge peste?
5. **Cel mult 5 propuneri**, fiecare cu specificație gata de implementat (fișier:linie, texte RO+EN, test).

## PARTEA B — Fișa din Play pe designul nou (pregătire)
Capturile se fac abia după ce Alin aprobă designul. Acum doar planul:
1. **Primele 3 capturi ale concurenților** din categorie (curățare/organizare de poze cu AI): ce arată, ce promit, cum arată textul de pe ele.
2. **Cele 8 capturi Cherrypic**, ecran cu ecran: ce ecran din `redesign-c`, ce stare (galerie sintetică), ce titlu deasupra (RO + EN, sub 30 de caractere), în ce ordine. Fără fețe reale.
3. **Descrierea scurtă (80 de caractere) și primele 3 rânduri ale descrierii lungi**, RO + EN, plus 2 variante de fiecare pentru experimentele de fișă din Play Console (gratuite).
4. **Ce nu avem voie să promitem** (verificat în cod): fiecare afirmație din fișă trebuie să existe în aplicație.

## PARTEA C — Engleza și recenziile
1. **Textele EN din `src/i18n/en.ts`** citite ca de un vorbitor nativ, pe drumurile principale (prima pornire, sortarea, curățenia, panoul Pro, notificările): unde sună a traducere, a robot sau a presiune. Cheia, textul de acum și propunerea.
2. **Răspunsuri-șablon la recenziile negative** tipice categoriei (frica de ștergere, plata, viteza, „AI-ul greșește”, permisiunile), RO + EN, scurte, cinstite, fără promisiuni false. Pentru fiecare: ce trebuie să existe în aplicație ca răspunsul să fie adevărat.

## PARTEA D — Textele care ies din butoane (căutare sistematică)
Alin a găsit singur, cu capturi, trei cazuri în aceeași zi (pagina persoanei, Momente, „Cu cine seamănă…”). Caută-le pe toate înaintea lui:
1. **Toate rândurile de butoane și pastile** de pe `redesign-c`: cu nume lungi de persoane („Alexandra-Maria”), cu textele EN (mai lungi), la 360 px și cu textul de sistem la 1,3 (atributul `data-sysfont-large`).
2. Pentru fiecare: captura sau zona exactă, fișier:linie, regula CSS vinovată și corectura în tiparul deja folosit (grilă pe două coloane, text pe două rânduri în buton, ultimul pe tot rândul).
3. **Regula generală:** propune o regulă CSS comună pentru rândurile de acțiuni, ca problema să nu mai apară la ecrane noi.

## PARTEA E — Reverificarea valului 11 (scurt)
Pe `baa0fc90`, cu aceeași montare ca în valul 11:
1. Momente la a doua vizită, deschiderea foii de curățenie la 1.000 de poze, cruțarea la 1.000, sarcinile lungi din primul minut după Azi.
2. Capcana de focus și ascunderea fundalului (`useLayerA11y`) pe sortare, vizualizator și foi: verificare în arborele de accesibilitate.
3. **Reparat / parțial / regresie**, într-un tabel.

## LIVRAREA
- Un singur raport: `docs/rapoarte/val-12.md`, în formatul din program.
- Ordinea: întâi primele 10 constatări P0/P1, apoi A, B, C, D, E.
- Fiecare specificație e de sine stătătoare.
- Fără poze cu oameni reali identificabili. Prețurile nu se schimbă. Fără trucuri în ofertă. Nimic care adaugă costuri, chei sau SDK-uri de analytics.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-12.md`.
