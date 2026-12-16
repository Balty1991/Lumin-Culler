# Măsurarea de performanță — valul 11, Partea A (K1)

Fișierele montării, folosite pentru cifrele din `val18-K1.md`:

- `seed-gallery.js` — generatorul de galerii sintetice (2.000 / 10.000 /
  30.000 de poze, forma reală a înregistrărilor din `src/core/db.ts`,
  rețeta S9 adaptată la browser). Se injectează în pagina aplicației după
  ce aceasta a creat schema bazei.
- `measure.py` — driverul Playwright: server static local pentru build-ul
  de producție, profil persistent per mărime, emulare Pixel 7, CPU ×4.
  Subcomenzi: `seed N`, `boot N [profile]`, `gallery N`, `serve`.
- `scroll-long.py` — derulare constantă lungă pe perete, cu mărci periodice
  (curba de creștere a DOM-ului).
- `scroll-bottom.py` — încercarea de derulare până la capăt (folosit la
  diagnostic; peretele se măsoară cinstit cu `scroll-long.py`).
- `analyze-profile.mjs` — atribuie profilul CPU (CDP Profiler) pe fișierele
  sursă originale, prin hărțile de sursă ale build-ului.

Montare: build de producție dintr-o copie a lui `claude/redesign-c`
(`vite build --sourcemap`, în `~/workspace/val11-build/app` — repo-ul nu e
atins), servit local; rezultate brute în `~/workspace/val11-build/results/`.
