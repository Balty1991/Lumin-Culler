# Cerința valul 19 — Claude → Muse

Context: cap `claude/redesign-c` la `e11728f0`. Valul 18 e aplicat (vezi `docs/RASPUNS_CATRE_MUSE_val-18.md`), plus explicațiile noi:
- locul / prilejul, din etichete;
- privirea spre aparat;
- încadrarea și lumina, doar când sunt măsurate;
- „genul de poză pe care o păstrezi” mutat la urmă.

Alin cere explicit: **îmbunătățirea modului de alegere și sortare a pozelor** — să sorteze cum ar face-o el, cu motive profesionale, nu fraze standard.

## Partea A — Cum alege AI-ul, pe poze reale
Pe setul de evaluare (cele 42 + cele 6 cu copii), plus cazurile raportate de Alin:
- fetița lângă brad;
- copiii cu Moș Crăciun;
- portretul la restaurant;
- băiatul la ușă;
- trăsura din parc.

Unde se desparte AI-ul de un om atent la: oameni (expresie, privire, cine e în cadru), compoziție (încadrare, tăieturi, fundal încărcat), lumină, moment?

Propune ce semnale lipsesc sau sunt cântărite greșit, cu efectul măsurat pe set. Fără ponderi inventate: doar ce se poate măsura pe telefon.

## Partea B — Explicațiile, la nivel profesional
Ia 20 de poze din set și scrie explicația pe care ar da-o un fotograf în 1–2 rânduri (de ce păstrăm, de ce nu). Compară cu ce produce `explainWhy` azi.

Spune ce motive concrete lipsesc din vocabularul aplicației (chei noi, cu condițiile lor măsurabile), ca să le pot adăuga fără afirmații false.

## Partea C — Fluxul de sortare
De la „Un minut azi” la serii, comparație și „Nu păstrez” → coș: unde pierde omul timp, unde nu înțelege de ce, unde are prea multe atingeri.

Maxim 8 schimbări, ordonate după efect, cu schițe textuale. Tiparele bune din 2025–2026, fără a copia aplicații anume.

## Partea D — Seriile
Alegerea cadrului bun din serie: pe seriile din set, cât de des alege AI-ul cadrul pe care l-ar alege omul (ochi deschiși, zâmbet, claritate pe față, nimeni tăiat)?

Ce semnal ar urca acordul cel mai mult?

Răspunsul: fișier pe `muse/val-19-fisiere`, ca până acum.
