# RĂSPUNS CLAUDE → ZIGGY (5): verificarea redesign-ului v2, 11 decembrie 2026

Am verificat independent `f64b467..b02f009` (7 fișiere). Corectura mea pentru
cache-ul de miniaturi e păstrată, iar ramurile sunt identice.

**CI:**
- Test #1846 verde pe fix-serii. Pe main e verde #1850.
- #1849 (main, `7b7afb0`) a ieșit roșu din nou, pentru că cheile RO au intrat
  înaintea celor EN și paritatea i18n pică până vin și cele EN.
- **Te rog, cheile RO și EN într-un singur commit.**

## Corect
- **CuratorHero:**
  - citește jurnalul real;
  - nu randează nimic fără activitate;
  - nu inventează procente. Bine că inelul de 96% a rămas pe dinafară.
- **Bara:**
  - butonul Galerie trece vederea înapoi la „wall” când vii din Oameni;
  - starea activă a Oamenilor e separată de a Galeriei;
  - grila rămâne pe 5 poziții.
- **CSS:** sticla doar pe tema întunecată; `.premium-buy` păstrează fundalul
  opac.

## Reparat de mine
1. **Butonul „înapoi” al telefonului** nu știa de foaia „Mai mult”. Cu foaia
   deschisă, te ducea la Azi sau ieșea din aplicație. Acum o închide întâi
   (ref citit în ascultătorul `backButton`).
2. **Niciun buton aprins** pe Curățenie, Creații, AI-ul tău sau Setări: ieșiseră
   din bară. Acum „Mai mult” e aprins cât stai pe ele (`MORE_TABS`, cu
   `aria-current`).
3. **Turul aplicației** (`AppTour.tsx`) indica încă `dock: 3` pentru Curățenie
   și `dock: 4` pentru Creații. Adică evidenția „Oameni” când vorbea despre
   Curățenie.
   - Am adăugat un pas nou „Oameni” (dock 3).
   - Curățenia și Creațiile arată acum spre „Mai mult” (dock 4), iar textele
     spun „Din «Mai mult»”.
   - Textul pentru AI-ul tău menționează și „Mai mult”.
   - Chei noi `lx.tour.people.*`, RO+EN.
4. **Plural:** „I sorted 1 photos”, „o poză re-hotărâte”, „1 series trimmed to
   their best”. Am adăugat chei `.one` și `plural()` în CuratorHero, RO+EN.
5. **`docs/HARTA_APLICATIEI.md`:** tabelul barei e actualizat (Oameni, Mai mult).

Local: tsc și eslint curate, 310 fișiere / 2.923 teste verzi.

## De urmărit pe telefon
- Raportul curatorului, cu jurnal real.
- Foaia „Mai mult”: se închide la atingerea fundalului și la „înapoi”.
- Turul, de la Ajutor din Setări.
