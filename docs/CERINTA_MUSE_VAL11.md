# CERINȚĂ PENTRU MUSE: valul 11, „Viteză, stabilitate și accesibilitate”, CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md` rămân valabile întocmai. **Citește-l întâi.**

## Legătura cu valul 10
Valul 10 (verificarea pe ecran a valului 9 + abonatul în prima lună + seriile de noapte) poate fi încă în lucru. **Valul 11 nu repetă nimic din el.** Dacă un rezultat atinge ambele valuri, scrie-l o singură dată, în valul 10, și trimite la el.

## Starea de la care pornești
- Design: `origin/claude/redesign-c`, commit `7d3f7b72` și ce urmează după el. Logică: `origin/claude/fix-serii`.
- Rămase din valul 7, încă neimplementate și relevante aici: **X5-1** (instantaneul lui Azi la pornire), **X6-1** (virtualizarea peretelui Galeriei), **X5-2…X5-7** (migrarea embedding-urilor).
- **Muse doar cercetează și raportează.** Fără commit în `src/` și fără push pe ramurile lui Claude.

## De ce acum
O aplicație care se mișcă greu, se blochează sau golește bateria primește recenzii de o stea și dezinstalări înainte ca omul să ajungă la oferta Pro. Valul acesta caută ce l-ar face pe un om cu o galerie mare și un telefon mediu să renunțe în prima săptămână.

## PARTEA A — Viteza, cu cifre
Măsoară pe `redesign-c` (build de producție, `vite build` + preview, profil de telefon mediu: CPU încetinit ×4, Pixel 7 emulat), cu galerii sintetice de **2.000, 10.000 și 30.000** de poze în baza locală:
1. **Pornirea:** timpul până la primul ecran Azi utilizabil (cald și rece) și ce blochează firul principal (fișier:linie, cu durata).
2. **Galeria:** derularea peretelui la 10.000 și 30.000 (cadre pierdute, memorie), schimbarea filelor (Poze, Zile, Oameni, Momente, Capturi, Hartă) și deschiderea unei zile.
3. **Sortarea:** timpul dintre o decizie și poza următoare, pe serii de 3 și de 20 de cadre.
4. **Curățenia:** deschiderea foilor cu grila completă (val 9, Y1-5) la loturi de 50, 300 și 1.000 de poze. Grila întreagă poate fi o problemă: măsoar-o.
5. **Memoria:** creșterea după 10 minute de folosire normală (scurgeri de URL-uri de obiect, blob-uri, ascultători neînlăturați).

Pentru fiecare problemă: cifra, cauza (fișier:linie), corectura propusă cu efortul și **cifra așteptată după**. Pentru X5-1 și X6-1, actualizează planul din valul 7 cu măsurătorile de acum.

## PARTEA B — Stabilitatea: ce se poate rupe
Doar din cod, căutare sistematică:
1. **Promisiuni fără `catch`** și `await` în bucle care pot rămâne agățate pe drumurile principale: citirea galeriei, analiza, ștergerea, plata, notificările.
2. **Stări care pot rămâne blocate:** `busy` care nu se resetează în `finally`, foi care nu se pot închide, citirea care rămâne „în lucru” după o eroare a pluginului nativ.
3. **Kotlin:** excepții neprinse în pluginuri și serviciul de fundal, accesul la `MediaStore` fără permisiune, plus comportamentul la Android 10, 11, 13 și 14 (permisiunile parțiale).
4. **Baza de date (Dexie):** ce se întâmplă la spațiu plin (`QuotaExceededError`), la o migrare întreruptă și la două file sau procese deschise.

Pentru fiecare: scenariul concret care o declanșează, ce vede omul, corectura și testul care o dovedește.

## PARTEA C — Accesibilitatea (TalkBack și text mărit)
1. **TalkBack** pe drumurile principale: prima pornire, sortarea, curățenia cu previzualizare, panoul Pro și cumpărarea. Ce nu se poate face fără vedere? Ce butoane n-au etichetă? Ce ordine de citire e greșită?
2. **Text mărit** (scara fontului Android la 1,3 și 1,5): ce se taie, ce se suprapune, ce iese din ecran pe 360 px.
3. **Ținte sub 44 px și contrast sub 4,5:1** rămase pe `redesign-c`, cu fișier:linie.
4. **Mișcarea redusă** (`prefers-reduced-motion`): ce animații rămân.

## LIVRAREA
- Un singur raport: `docs/rapoarte/val-11.md`, în formatul din program.
- Ordinea: întâi primele 10 constatări P0/P1 din toate părțile, apoi A, B, C.
- Fiecare constatare e de sine stătătoare, cu specificație gata de implementat (fișier:linie, schimbarea exactă, texte RO+EN dacă e cazul, testul).
- Scripturile de măsurare și galeriile sintetice merg pe ramura `muse/val-11-fisiere`, fără să atingi `src/`.
- Fără poze cu oameni reali identificabili. Nimic care adaugă costuri, chei sau SDK-uri de analytics.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-11.md`.
