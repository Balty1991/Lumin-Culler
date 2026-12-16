# CERINȚĂ PENTRU MUSE: valul 10, „Verificare pe ecran + abonatul în prima lună”, CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md` rămân valabile întocmai. **Citește-l întâi**, apoi `docs/RASPUNS_CATRE_MUSE_val-09.md` (pe `origin/claude/redesign-c`).

## Starea de la care pornești
- Design: `origin/claude/redesign-c`, commit `f450bab9` și ce urmează după el. Logică: `origin/claude/fix-serii`, `56848686`.
- Din valul 9 sunt implementate:
  - partea A (reverificarea);
  - partea B integral (Y3-2, Y3-3, Y3-4, Y3-5, Y3-7, Y3-10), pe toate ramurile;
  - partea C integral (Y1-1…Y1-8, Y2-4, Y6-1), pe redesign-c;
  - partea D, doar C1 (seriile: 73/74). C2 nu s-a aplicat.
- **Muse doar cercetează și raportează.** Fără commit în `src/` și fără push pe ramurile lui Claude.

## PARTEA A — Verificarea pe ecran a valului 9 (prioritatea 1)
Valul 9 s-a verificat doar din cod. Acum se verifică ce vede omul, la **360 și 412 px**, în **ambele teme**:
1. **Foile de curățenie** (duplicate, capturi, neclare, pe dosare, în bloc):
   - motivele;
   - „păstreaz-o” la atingere;
   - ⤢ deschide mare fără să schimbe păstrarea;
   - antetul și butonul se recalculează;
   - „Păstrez-le pe toate” când nu mai pleacă nimic.
2. **Previzualizarea coșului** forțată din ideile de pe Azi (loturi de 2–8 poze), cu insigna 📁 și linia de albume.
3. **„Șterse recent”** cu clipuri (▶), plus textul notificării după ștergere și după o anulare refuzată în dialogul Android.
4. **Jurnalul AI:** butonul „Anulează” la re-hotărâri și la serii; mesajul „Nu mai pot anula” când poza s-a schimbat.
5. **Chestionarul de gust refăcut:** perechi portret/peisaj, telefoane scurte (înălțime 640 px), întrebări pe două rânduri, finalul.
6. **„Pro luna asta”** pe Azi, la „AI-ul tău” și în panoul Pro. Panoul **nu** e sub `.rc`, deci verifică mai ales tema luminoasă.
7. **Cele 6 suprapuneri mutate sub `.rc`** (TwinCompare, ShareShield, FilmSheet, Story, cele două Capsule) și **bara de selecție pe două rânduri**.
8. **Albumul:** linia de structură și mostra PDF (coperta, prima lună, pagina-notă). Cifra de pagini din linie trebuie să fie egală cu PDF-ul complet.

Pentru fiecare: **reparat / parțial / regresie**, cu captura sau zona exactă, fișier:linie și corectura propusă.

## PARTEA B — Abonatul în prima lună (ziua 1 → ziua 30)
Parcurge drumul unui abonat nou cu o galerie sintetică de ~2.000 de poze, pe `redesign-c`:
1. **Ce vede în fiecare zi-cheie** (1, 2, 3, 7, 14, 30):
   - pe Azi;
   - în notificări;
   - în „Pro luna asta”;
   - în panoul Pro.
   Cifrele au sens? Ce apare gol prea mult timp?
2. **Unde simte că plătește degeaba:** zilele fără nimic nou de la Pro și ecranele unde beneficiul Pro nu se vede.
3. **Ce l-ar face să anuleze în ziua 3 (anularea probei)** și ce text sau moment, cinstit, ar arăta valoarea înainte.
4. **Propuneri:** cel mult 5, fiecare cu specificație gata de implementat (fișier:linie, texte RO+EN, test). **Nimic gratuit nu devine plătit**, fără trucuri, fără presiune falsă.

## PARTEA C — Seriile: ramura de noapte
- Construiește în fixture **serii noi cu `motionRatio` prezent** (expunere < 40, câștig de întuneric > 1,25), ca ramura plafonului ×1,25 să poată fi judecată. Aceeași metodă ca setul din valul 7. Livrează fișierele pe o ramură separată, `muse/val-10-fisiere`, fără să atingi `src/`.
- Rulează-le pe codul de pe `fix-serii`. Spune dacă ajustarea „plafon doar fără `motionRatio`” e corectă, greșită sau neutră, cu calculul.

## LIVRAREA
- Un singur raport: `docs/rapoarte/val-10.md`, în formatul din program.
- Ordinea: A (tabel), B, C.
- Fiecare specificație e de sine stătătoare.
- Fără poze cu oameni reali identificabili. Prețurile nu se schimbă. Fără trucuri în ofertă.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-10.md`.
