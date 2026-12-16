# CERINȚĂ PENTRU MUSE: valul 8, „Valoarea Pro + încrederea + fiecare ecran”, CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Continuă programul din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md`. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” de acolo rămân valabile întocmai. **Citește-l întâi.**

## ÎNTÂI: fișierele din valul 7
`groupSelection.eval.fixture.json` și `groupSelection.eval.test.ts` au rămas necomise pe mașina ta (`docs/rapoarte/val-07-fisiere/`). **Comite-le pe o ramură separată, `muse/val-07-fisiere`, fără să atingi `src/`**, sau dă-i-le lui Alin ca fișiere. Răspunsul lui Claude la valul 7 e în `docs/RASPUNS_CATRE_MUSE_val-07.md` pe `origin/claude/redesign-c`.

## Starea de la care pornești
- Cod: `origin/claude/fix-serii`. Design: `origin/claude/redesign-c` („Album de familie”), cel instalat la Alin. **Totul se judecă pe `redesign-c`.** Ecranele refăcute azi după filmările lui Alin:
  - sortarea și antrenamentul (antet pe un rând, poza întreagă, panou propriu, trei butoane mari, „Care rămâne din serie?”);
  - Oameni (foaia „Cine e?”, secțiuni, pagina persoanei cu „Unelte”);
  - Curățenia (organizată, „Pe dosare” strâns);
  - Capturi (dale înalte);
  - bara de jos.
- **Muse doar cercetează și raportează.** Fără commit în `src/`, fără push pe ramurile lui Claude. Claude implementează.

## PARTEA A — Valoarea Pro (V3 din program)
1. **Fiecare beneficiu Pro, folosit cap-coadă**, pe `redesign-c`:
   - pilotul „Decid tot”;
   - „Acceptă tot”;
   - curățenia nelimitată și pe dosare;
   - creațiile fără semnătură;
   - albumul de familie PDF;
   - curățenia săptămânii.
   Pentru fiecare: merge? Cât durează? Se înțelege din ecran ce primești? Rezultatul arată „de plătit”?
2. **Ce lipsește ca previzualizare gratuită:** omul vede rezultatul Pro înainte să plătească (o pagină din album, un film fără semnătură, câte ar face pilotul pe galeria lui)? Propune exact ce se arată și unde.
3. **Un beneficiu Pro nou**, doar dacă e pe telefon, fără cost și fără chei, și cere puțin cod pe ce există deja. Maximum 3 propuneri, fiecare cu dovada că oamenii îl cer (recenziile categoriei) și cu efortul.
4. **„Pro luna asta” (amânat din valul 5, V5-1):** macheta finală pe `redesign-c` (unde stă, ce cifre, texte RO+EN), ca s-o fac într-o tură.

## PARTEA B — Încrederea (V6 din program)
1. **Fiecare drum prin care o poză poate pleca din galerie:** coșul, curățeniile, dosarele, video, vizualizatorul, pilotul. Pentru fiecare:
   - ce confirmare vede omul;
   - ce spune textul;
   - se poate anula și de unde;
   - ce se întâmplă cu favoritele, albumele și oamenii numiți.
   Un tabel complet.
2. **Unde lipsește „de ce” sau „anulează”:** fiecare decizie a AI-ului pe care omul o vede fără motiv sau fără drum înapoi.
3. **Ce l-ar speria pe un om la prima folosire:** permisiunile, ștergerea, „AI-ul a hotărât 80%”, notificările. Ce text îl liniștește, fără promisiuni false?

## PARTEA C — Fiecare ecran, verificat ca de un designer exigent
Alin găsește singur, pe telefon, probleme de așezare ecran cu ecran (text tăiat, butoane care se suprapun, liste haotice, poze tăiate, file care ies din ecran). Vreau să le găsești tu înaintea lui.
1. **Toate ecranele și foile** de pe `redesign-c`, la **360 px și 412 px** lățime, în **ambele teme**, cu galerie mică (50 de poze) și mare (2.000+, sintetic):
   - Azi;
   - Galerie (Poze, Zile, Oameni, Momente, Capturi, Hartă);
   - pagina unei persoane;
   - Curățenie, cu fiecare foaie a ei;
   - Creații, cu fiecare unealtă;
   - Asistent;
   - Setări;
   - panoul Pro;
   - sortarea și antrenamentul;
   - vizualizatorul;
   - toate foile și dialogurile.
2. **Pentru fiecare problemă:**
   - captura (sau descrierea exactă a zonei);
   - ce e greșit: suprapunere, tăiere, contrast sub 4,5:1, țintă sub 44 px, text pe două rânduri unde nu trebuie, listă fără ierarhie;
   - regula CSS sau componenta vinovată (fișier:linie);
   - propunerea în limbajul „Album de familie”.
3. **Coerența:** aceleași componente arată la fel peste tot (butoane, carduri, foi, titluri de secțiune, pastile)? Unde se abat?

## LIVRAREA
- Un singur raport integrat: `docs/rapoarte/val-08.md`, în formatul obligatoriu din program.
- Ordinea în raport:
  - primele 10 constatări P0/P1 din A și B;
  - apoi tabelul C, sortat pe ecran și pe gravitate.
- Textele propuse vin în RO și EN. Propunerile vizuale sunt în limbajul „Album de familie” (`--rc-*`).
- Fără poze cu oameni reali identificabili în capturi (galeria de probă fără fețe sau sintetică). Fără trucuri în ofertă. Prețurile nu se schimbă.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-08.md`.
