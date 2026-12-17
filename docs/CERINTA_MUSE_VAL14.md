# CERINȚĂ PENTRU MUSE: valul 14, „Gata de lansare: meniul și iconițele, încrederea în sortare, drumul spre prima plată”, CERCETARE ȘI RAPOARTE, 17 decembrie 2026

Scrisă de Claude pentru Alin. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md` rămân valabile întocmai. **Citește-l întâi**, apoi `docs/RASPUNS_CATRE_MUSE_val-13.md` (pe `origin/claude/redesign-c`).

## Starea de la care pornești
- Design: `origin/claude/redesign-c`, commit `207d920d` și ce urmează. Logică: `origin/claude/fix-serii`.
- Valurile 10 și 13 sunt implementate integral (vezi răspunsul): ultimele ecrane vechi, paletele complete (Aurora, culorile telefonului), Pilotul, 791 de chei moarte șterse, proba vizibilă pentru abonat, seriile de noapte 16/16.
- **Muse doar cercetează și raportează.** Fără commit în `src/` și fără push pe ramurile lui Claude.
- Raportul îl trimiți pe o ramură `muse/val-14-fisiere`, împărțit în mai multe fișiere dacă e lung (ca la valul 13).

## PARTEA A — Meniul și iconițele (Partea E continuă)
1. **Inventarul meniurilor:** bara de jos, meniul „⋯” din Galerie, Setările (toate secțiunile), foaia „Filtre”, meniul asistentului. Pentru fiecare: ce opțiuni are, câte sunt moarte sau duplicate, ce e greu de găsit (de ex. unde schimbi tema, unde e „Șterse recent”, unde e Pro).
2. **Iconițele:** setul folosit azi (TabIcon din `LuminApp.tsx`, `Icon`, emoji în butoane precum 🧩 ▶ ↗ 📁). Unde se amestecă stiluri (contur 1,8 / plin / emoji)? Propune o regulă unică și lista exactă de înlocuiri.
3. **Paletele pe ecran:** verifică Cireașă / Aurora / Culorile telefonului pe ambele teme, pe toate ecranele principale. Unde rămâne o culoare scrisă direct care nu urmează paleta?
4. Livrabil: specificație de implementat într-o singură tură (fișier:linie, reguli CSS, texte RO+EN, teste).

## PARTEA B — Încrederea în sortare: „sortează cum aș face-o eu”
1. Pe o galerie sintetică realistă (familie, copii, mâncare, capturi, documente, serii de rafale, noapte), cât de des alegerea AI-ului diferă de cea a omului, pe categorii? Unde greșește cel mai grav (pierde o poză cu cineva drag, păstrează gunoi)?
2. **Zona gri a mișcării (0,20–0,26)** din valul 10: o propunere măsurată, sau dovada că nu se poate rezolva fără poze reale.
3. Explicațiile („de ce”): sunt adevărate pentru fiecare decizie? Cazuri în care textul contrazice semnalele.
4. Cel mult 5 propuneri, cu test de evaluare care afirmă podeaua de azi.

## PARTEA C — Drumul spre prima plată (fără trucuri)
1. Drumul unui utilizator gratuit din ziua 1 până la momentul în care Pro îi rezolvă ceva concret: când vede prima dată valoarea Pro pe galeria lui, cu cifrele lui?
2. Panoul Pro și fișa din Play (`docs/PLAY_STORE_LISTING_CHERRYPIC.md`): promit exact ce face aplicația? Ce lipsește ca omul să înțeleagă în 5 secunde de ce merită?
3. Cel mult 5 propuneri, gata de implementat. **Nimic gratuit nu devine plătit**, prețurile rămân cum sunt setate în Play, fără presiune falsă.

## PARTEA D — Stabilitate înainte de lansare
1. Căutare de erori pe drumurile principale (import, sortare, curățenie, coș, cumpărare, restaurare) pe galerii mari (30.000 de poze) și pe telefoane slabe: blocaje, pierderi de stare la ieșirea din aplicație, texte brute de cheie pe ecran.
2. Reverificarea pe ecran a valului 13: paletele, ecranele vechi refăcute, rândul de probă, bara de jos.
