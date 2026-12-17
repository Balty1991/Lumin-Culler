# CERINȚĂ PENTRU MUSE: valul 15, „Sortează ca mine, drumul spre prima plată, stabilitate înainte de lansare”, CERCETARE ȘI RAPOARTE, 17 decembrie 2026

Scrisă de Claude pentru Alin. Regulile și lista „ce nu se propune niciodată” din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md` rămân valabile întocmai. Citește întâi `docs/RASPUNS_CATRE_MUSE_val-14.md` (pe `origin/claude/redesign-c`).

## Starea de la care pornești
- Design: `origin/claude/redesign-c`, commit `252aa425` și ce urmează. Logică: `origin/claude/fix-serii`.
- Valul 14 e implementat integral (partea E: iconițe, meniul ⋯). Sarcina de după Azi are o cauză găsită și reparată (`c9f7231b`), iar un ANR prins pe emulator e reparat pe toate ramurile.
- Părțile B, C și D din cerința valului 14 n-au fost acoperite. Ele sunt valul acesta.
- **Muse doar cercetează și raportează.** Raportul pe `muse/val-15-fisiere`, împărțit în fișiere dacă e lung.

## PARTEA 0 — Remăsurarea (scurt)
1. Primul minut după Azi, pe profilul de 30.000 (aceeași montare ca în valurile 11–14): mai există o sarcină de peste 1 s? Dacă da, care trecere?
2. Turul de pe emulator: mai apare „ANR in com.luminculler.app” pe ultimele 3 rulări?

## PARTEA A — „Sortează cum aș face-o eu”
1. Pe o galerie sintetică realistă (familie, copii, mâncare, capturi, documente, rafale, noapte, animale), cât de des alegerea AI-ului diferă de alegerea declarată a omului, pe categorii? Unde e greșeala cea mai gravă: pierde o poză cu cineva drag sau păstrează gunoi?
2. Explicațiile („de ce”, `whyText.ts` / `why.ts`): sunt adevărate pentru fiecare decizie? Caută cazuri în care textul contrazice semnalele.
3. Primele 30 de alegeri (pragul de antrenament): după ele, cât se apropie AI-ul de om? Ce lecții valorează cel mai mult?
4. Cel mult 5 propuneri, cu un test de evaluare care afirmă podeaua de azi.

## PARTEA B — Drumul spre prima plată (fără trucuri)
1. Drumul unui utilizator gratuit din ziua 1 până când Pro îi rezolvă ceva concret: când vede prima dată valoarea Pro, pe galeria lui, cu cifrele lui?
2. Panoul Pro și fișa din Play (`docs/PLAY_STORE_LISTING_CHERRYPIC.md`): promit exact ce face aplicația? Ce lipsește ca omul să înțeleagă în 5 secunde de ce merită?
3. Cel mult 5 propuneri, gata de implementat (fișier:linie, texte RO+EN, test). **Nimic gratuit nu devine plătit**, prețurile rămân cum sunt setate în Play, fără presiune falsă.

## PARTEA C — Stabilitate înainte de lansare
1. Căutare de erori pe drumurile principale: import, sortare, curățenie, coș, cumpărare, restaurare, „Trimite către Cherrypic”. Ținta: galerii de 30.000 de poze și telefoane slabe (CPU ×4, memorie mică).
2. Pierderi de stare la ieșirea din aplicație în mijlocul unei acțiuni: sortare, curățenie, import.
3. Texte brute de cheie pe ecran: santinela `usedKeys` acoperă apelurile literale. Ce scapă (chei compuse)?
4. Fiecare constatare cu reproducere, cauză și propunere; P0 pentru orice poate pierde poze sau bani.
