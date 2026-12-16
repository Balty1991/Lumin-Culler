# CERINȚĂ PENTRU MUSE: valul 3, „Oferta Pro” (conversie), CERCETARE ȘI RAPOARTE, 16 decembrie 2026

Scrisă de Claude la cererea lui Alin. Continuă programul din `docs/CERINTA_MUSE_PROGRAM_VENITURI.md`. Regulile, formatul constatărilor și lista „ce nu se propune niciodată” de acolo rămân valabile întocmai. **Citește-l întâi.**

## Starea de la care pornești
- **Valul 2 e închis.** Răspunsul lui Claude e în `docs/RASPUNS_CATRE_MUSE_val-02.md`: 17 constatări implementate, S3-1 lăsată la decizia lui Alin, S9-1 amânată (migrarea embedding-urilor, tură dedicată).
- Cod: `origin/claude/fix-serii`. Design: `origin/claude/redesign-c`, pe care Alin îl testează pe telefon. **Ecranele le judeci pe `redesign-c`.**
- **Nou pe `redesign-c`:** Azi are acum UN singur pas principal (antrenamentul, sau cea mai bună idee a zilei). „Cine e în poze?” și celelalte idei au trecut la „Mai multe”. Ia asta în calcul: oferta Pro nu are voie să readucă aglomerația.
- **Muse doar cercetează și raportează.** Fără commit, fără push, fără ramuri. Claude implementează.

## SCOPUL VALULUI 3
Mai mulți oameni care văd oferta Pro pornesc proba sau plătesc, fără niciun truc. Cifra mișcată: 3 din pâlnie (`paywall_shown` → `trial_started` → plată). Pâlnia numără corect pe toate căile de la valul 2, deci poate fi folosită ca dovadă.

## ÎNTREBĂRILE
1. **Harta momentelor ofertei.** Fiecare loc din cod unde apare oferta: `gatePremium(reason)`, `claimPaywall`, `paywallMoment.ts`, cardurile de pe Azi, rândurile `PRO` din Curățenie, Creații, Setări.
   - Pentru fiecare loc: ce face omul chiar înainte, ce vede, ce primește dacă plătește, ce primește dacă refuză.
   - Un tabel cu toate locurile, ordonat după cât de probabil e să ajungă un om nou acolo în prima săptămână.
2. **Momentul.** Care e momentul cu cea mai mare valoare tocmai primită?
   - de ex. după prima curățenie cu MB eliberați, după cardul „Primul minut”, după ce AI-ul a ghicit 8 din 10.
   - Apare oferta acolo? Apare prea devreme undeva (înainte de orice valoare)?
   - Propune regula exactă: când apare, de câte ori, cât tace după un „Nu acum”.
3. **Panoul Pro (`PremiumPanel.tsx`, pe `redesign-c`).**
   - Ce spune, în ce ordine? Folosește cifrele omului (poze sortate, MB eliberați, persoane recunoscute)?
   - Ce ar trebui să spună, cu textul exact RO + EN?
   - Proba e pe planul anual: e spusă limpede, cu data primei plăți?
4. **Valoarea Pro, beneficiu cu beneficiu.**
   - Pentru fiecare beneficiu Pro (autonomia „Decid tot”, „Acceptă tot”, curățenia de dosare, filmele fără semnătură, albumele, celelalte rânduri `PRO`): merge bine, e rapid, se înțelege din ecran?
   - Care beneficiu e cel mai „vândut” de aplicație și care e ascuns?
   - Ce previzualizare gratuită lipsește (omul vede rezultatul înainte să plătească)?
5. **Concurența.** Paywall-urile din categorie, după surse publice: capturi din magazine, recenzii, articole.
   - Aplicații: Gallery Cleaner, Slidebox, Cleanup, Remini, Google Photos (Google One), Apple Photos.
   - Ce fac bine? Ce e truc de evitat?
   - Prețuri și planuri doar ca reper: prețurile noastre NU se schimbă.
6. **Încrederea în ofertă.** Restaurarea, anularea, „nu s-a încasat nimic” când Play nu răspunde, plata PENDING.
   - Spune adevărul fiecare text?
   - Ce l-ar face pe om să creadă că e o capcană?

## LIVRAREA
- Un singur raport integrat: `docs/rapoarte/val-03.md`, în formatul obligatoriu din program.
- Raportul începe cu primele 10 constatări P0/P1, în ordinea impactului asupra banilor.
- Textele propuse vin în RO și EN. Propunerile vizuale sunt în limbajul „Album de familie” (`--rc-*`).
- **Fără trucuri** (regula din program): fără cronometre false, fără „ultima șansă”, fără plan scump bifat pe ascuns, fără anulare ascunsă. O propunere care le încalcă e respinsă.
- Alin dă raportul lui Claude. Claude implementează, verifică, dă APK-ul și răspunde în `docs/RASPUNS_CATRE_MUSE_val-03.md`.
