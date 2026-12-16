# CERINȚĂ PENTRU MUSE: valul 9, „Verificare + specificații gata de implementat”, CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md` rămân valabile întocmai. **Citește-l întâi**, apoi `docs/RASPUNS_CATRE_MUSE_val-08.md` (pe `origin/claude/redesign-c`).

## Starea de la care pornești
- Design: `origin/claude/redesign-c`, commit `af816e37` și ce urmează după el. Logică: `origin/claude/fix-serii`, `d8eefe86`.
- Din valul 8 sunt implementate: Y5-1 (P0), foile sub `.rc`, Y5-2…Y5-6, Y4-2/4/5/7, Y6-2, Y6-9 și corecțiile W2 (seriile: 72/74).
- Au rămas: Y3 (încrederea), Y1 (valoarea Pro), Y2-4 („Pro luna asta”) și Y6-1 (chestionarul de gust).
- **Muse doar cercetează și raportează.** Fără commit în `src/` și fără push pe ramurile lui Claude.

## Scopul valului
Valul 8 a găsit problemele. Valul 9 trebuie să-mi dea **specificații pe care le implementez fără întrebări**: fișier:linie, comportamentul exact, texte RO+EN, cazurile-limită și testul care dovedește. Fără constatări noi de nivel general. Partea D e singura deschisă.

## PARTEA A — Reverificarea valului 8 (scurt)
1. Fiecare rând „implementat” din `RASPUNS_CATRE_MUSE_val-08.md`, pe `af816e37`, la 360 și 412 px, în ambele teme: **reparat / parțial / regresie**.
2. **Foile mutate sub `.rc` (12):** fiecare deschisă, pe ambele teme. Caută contrast sub 4,5:1, butoane din sistemul vechi și margini sigure (sus și jos).
3. **„Care rămâne din serie?”**, cu vizualizarea mare (⤢): navigarea, glisarea, „Păstrez asta”, „Toată seria” și ✕, pe serii de 3, 8 și 20 de cadre.

## PARTEA B — Specificații pentru încredere (Y3)
Pentru fiecare: starea de acum (fișier:linie), schimbarea exactă, textele RO+EN, ce se întâmplă cu favoritele, albumele și oamenii numiți, plus testul unitar propus (numele și aserțiile).
1. **Y3-4:** anulare pentru „redecide” și pentru alegerea din serie. Unde apare butonul, cât timp e valabil, ce se reface exact.
2. **Y3-3:** clipurile șterse în „Șterse recent”. Cum se înregistrează (MediaStore trash pe Android 11+ și ce se întâmplă sub 11), cum se pun înapoi.
3. **Y3-5:** textul notificării de după ștergere. Să fie adevărat pe fiecare drum de ștergere (coș de sistem vs. ștergere definitivă).
4. **Y3-2:** ideile din flux trec prin previzualizare. Care idei, ce foaie se refolosește (`CleanPreviewSheet`?).
5. **Y3-7:** albumele protejate la ștergerea manuală. Regula (avertisment? excludere?) și textul.
6. **Y3-10:** ecranul de permisiune. Titlul și textul nou, fără ordine, fără promisiuni false.

## PARTEA C — Specificații pentru valoarea Pro (Y1, Y2-4, Y6-1)
1. **Y1-1…Y1-7:** pentru fiecare, componenta, schimbarea, textele și dacă atinge sau nu `entitlement.ts`/`paywallMoment.ts`. **Nimic gratuit nu devine plătit.**
2. **Y2-4 „Pro luna asta”:** macheta finală pe `--rc-*`, poziția exactă pe Azi (relativ la pasul principal), sursa fiecărei cifre (ce câmp din store/db), starea goală și cea pentru neabonați (are voie să apară? dacă da, exact cum, fără trucuri).
3. **Y6-1 chestionarul de gust:** refacerea pe „Album de familie” ecran cu ecran (antet, poza, butoane, progres, final), refolosind piesele din sortarea refăcută (`.rc .lx-sort`, panoul, butoanele de 64 px).

## PARTEA D — Seriile: ultimele cazuri
- Cele **2 cazuri din bandă** care încă pică și cele **9 din afara benzii**: pentru fiecare, ce semnal ar fi decis corect și dacă există deja în `GroupCandidate`.
- Propune corecția **doar dacă** podeaua de 72/74 (total și pe familii) rămâne în picioare. Arată calculul pe set.
- Dacă vreun caz cere un semnal nou (de ex. direcția privirii), spune-o deschis și estimează costul pe telefon.

## LIVRAREA
- Un singur raport: `docs/rapoarte/val-09.md`, în formatul din program.
- Ordinea: A (tabel scurt), B, C, D.
- Fiecare specificație e de sine stătătoare: o pot implementa citind doar paragraful ei.
- Fără poze cu oameni reali identificabili. Prețurile nu se schimbă. Fără trucuri în ofertă.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-09.md`.
