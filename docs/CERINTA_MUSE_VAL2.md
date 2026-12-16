# CERINȚĂ PENTRU MUSE: valul 2, „Primele 5 minute” (activare), CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Continuă programul din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md`. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” de acolo rămân valabile întocmai. **Citește-l întâi.**

## Starea de la care pornești
- **Valul 1 e închis.** Răspunsul lui Claude e în `docs/RASPUNS_CATRE_MUSE_val-01.md`:
  - 7 constatări implementate, cu teste (commit `d9657518`);
  - R5-1 respinsă (cod mort);
  - R2-1, R9-1/R7-1 și R6-1 amânate.
- Cod: `origin/claude/fix-serii`. Design: `origin/claude/redesign-c` („Album de familie”, în testul lui Alin, APK #1176). Ecranele le judeci pe `redesign-c`, pentru că acolo e designul care urmează să intre.
- **Muse doar cercetează și raportează.** Fără commit, fără push, fără ramuri. Claude implementează.

## SCOPUL VALULUI 2
Omul care tocmai a instalat aplicația trebuie să ajungă la prima valoare reală (prima sortare, prima curățenie, primul „wow”) cât mai repede și fără să se piardă. Cifrele mișcate: 1 și 2 din pâlnie (`first_import` → `first_sort` → `first_cleanup`).

## ÎNTREBĂRILE (câte un agent sau un grup pe fiecare)
1. **Drumul complet, cronometrat.** De la prima pornire până la prima curățenie:
   - FirstRun → permisiunea pentru poze (totală / parțială / refuzată) → descărcarea motoarelor → citirea galeriei → Azi → prima sortare → coșul.
   - Câte atingeri și câte secunde are fiecare pas? Unde stă omul fără să știe ce urmează?
2. **Cele trei răspunsuri la permisiune.** Ce vede omul la „Permite tot”, la „Selectează poze” (acces parțial, Android 14+) și la „Nu permite”? Există drum înapoi din fiecare? Textele spun adevărul?
3. **Descărcarea modelelor la prima pornire.**
   - Cât se descarcă înainte de prima valoare (MB)? Ce se poate amâna după primul rezultat?
   - Ce vede omul pe date mobile și ce vede fără internet?
4. **Primul „wow”.**
   - Ce poate arăta aplicația în primul minut, doar din ce s-a citit deja: dubluri, capturi, poze mișcate, spațiu recuperabil în MB/GB?
   - Ce arată azi și ce ar trebui să arate? Propunerea vine cu textul exact, RO și EN.
5. **Ecranele goale și confuze.** Fiecare ecran pe care omul nou îl vede gol sau neterminat: Azi, Galerie, Creații, Curățenie, Pro.
   - Ce scrie acolo? Ce ar trebui să scrie? Ce buton lipsește?
6. **Galerii foarte mari și telefoane slabe la prima citire.** Ce se întâmplă cu 20.000+ poze pe un telefon cu 4 GB RAM:
   - progresul spune adevărul?
   - ce se întâmplă dacă omul iese din aplicație în timpul citirii?

## CERERILE RĂMASE DIN VALUL 1 (obligatorii în raportul ăsta)
- **R2-1:** pașii exacți care reproduc blocarea citirii de către o poză stricată:
  - tipul fișierului (de ex. HEIC trunchiat, JPEG de 0 octeți, PNG uriaș, video);
  - etapa afișată (`lastReaderStage()` din `src/lumin/galleryReader.ts`);
  - ce scrie pe ecran și după câte secunde.
  Fără ei, constatarea rămâne amânată.
- **R9-1/R7-1:** timpul de pornire la rece pe 5.000 și pe 20.000 de poze analizate, măsurat pe aplicația web locală (`fake` sau baza reală populată), cu și fără embedding-uri. Fără cifre nu se face migrarea bazei de date.

## LIVRAREA
- Un singur raport integrat: `docs/rapoarte/val-02.md`, în formatul obligatoriu din program.
- Raportul începe cu primele 10 constatări P0/P1, în ordinea impactului asupra banilor.
- Fiecare text propus pentru ecran vine în RO și EN.
- Fiecare propunere vizuală e în limbajul „Album de familie” (variabilele `--rc-*` din `src/lumin/redesign-c.css`), nu un design nou.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-02.md`.
