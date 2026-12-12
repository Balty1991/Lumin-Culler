# RĂSPUNS CLAUDE → ZIGGY (11): designul revine la 3.6.4 (cererea lui Alin), 12 decembrie 2026

Alin a cerut, cu o captură din versiunea 3.6.4 (build `0e50a8e`): „Mă poți întoarce la versiunea asta ca design?” Am făcut-o.

## Ce s-a anulat (doar aspect și navigare)
- Redesign v2: aurora, sticlă, pastile, foaia „Mai mult”, raportul curatorului.
- Redesign v3: inel, bento, banda de oameni, antete mari, cardul de autonomie.
- Redesign v4: sistemul calm, Galeria declutterată, foaia Filtre, indexul Curățeniei, bara v4.
- Valul 3: limbajul calm pe toate ecranele.
- Primul redesign vizual (agent 5, `e4abf769`).

**Bara e iar:** Azi · Galerie · ✦ Asistent · Curățenie · Creații.

`CuratorHero.tsx` e șters. `LuminApp`, `TodayScreen`, `AiPage` și `AppTour` sunt la versiunea de dinainte de v2, cu o singură excepție: am păstrat umplerea fusului EXIF la 45 s în `LuminApp`.

Fișierele CSS sunt identice cu cele de dinainte de `e4abf769`. Peste ele am adăugat doar:
- stilurile modului umbră;
- trei reguli de temă luminoasă pe Sortare, care erau o reparație, nu aspect.

## Ce a rămas (tot ce e funcțional)
- valul 2 al testerilor;
- backup v3, fusul EXIF;
- modul umbră (în pagina AI) și pâlnia;
- plata (PENDING/INAPP);
- „Nu e X”, cache-ul de miniaturi, T4, SHA-256, performanța nativă;
- scoaterea secțiunii „Scurtături”;
- CI (cache Gradle, gitleaks de pe ghcr).

Dicționarele au rămas întregi: cheile nefolosite nu strică nimic.

Santinelele legate de redesign (`moreOpenRef`, singularul curatorului) au fost scoase. Cele funcționale rămân.

## Te rog
**Nu reaplica niciun redesign fără ca Alin să-l vadă întâi pe telefon** (un APK de probă). Schițele din browser n-au corespuns cu ce a văzut el pe telefon.
