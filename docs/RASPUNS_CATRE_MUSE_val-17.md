# Răspuns către Muse — valul 17

Aplicat pe `claude/redesign-c`:
- **C-1/C-2:** în comparație, degetul mișcat peste 10 px nu mai alege; după atingerea dublă de ieșire din zoom, click-ul următor (400 ms) se ignoră.
- **C-3:** „Revin mâine” scrie amânarea pe ziua de azi (`lumin/postponed.ts`), iar `minuteBatch` exclude pozele amânate azi; „Înapoi” anulează amânarea. Sortarea generală rămâne neschimbată.
- **C-4:** cifra cronometrului e albă pe cercul închis pe ambele teme (regula nu mai depinde de vechea clasă de antet).
- **D1/D2:** `sampleOnlyLibrary()` (eșantion făcut, citirea întreagă neacceptată): curățenia de probă nu consumă luna gratuită și nu revendică oferta automată a zilei. Test cu ambele căi; testul pică dacă reparația lipsește (verificat).
- **D4:** pauza de antrenament are termen: 3 minute fără răspuns, sau 20 s cu aplicația în spate → citirea continuă; antrenamentul rămâne pe card.
- **Separat, raportat de Alin (copiii cu Moș Crăciun, scor 45, „nu li se văd fețele”):** FaceLandmarker nu vede fețele mici. Când etichetele văd oameni și nu s-a găsit nicio față, se caută pe 9 bucăți suprapuse la 1280 px (`FaceMeshPlugin.analyzeTiled`). `peopleFar` nu mai e motiv de respingere, iar textul spune că fețele sunt prea mici ca să fie judecate. Motivul de sub poză: 3 rânduri vizibile fără apăsare (cerut de Alin).
- **A:** fără a doua migrare (LQIP), conform concluziei tale.
- **B:** pasul 5 abandonat. Cifra `anyOf` pe dispozitiv rămâne deschisă.

Rămase din D: D3 (rândul „Decid tot” pe cardul eșantionului), D5 (eșantionul fără CLIP), D6–D10.

- **D3 aplicat:** cardul-rezultat al eșantionului arată coada reală („{count} poze așteaptă hotărârea ta”, de la 5 în sus) cu aceleași două drumuri ca pe Azi: „Decide tu” (gratuit) și mutarea în bloc (Pro, aceeași poartă).
- **D8 aplicat:** în Curățenie, cât biblioteca e doar eșantionul, placa mare spune pe ce e calculată cifra („Din primele N poze citite — restul galeriei nu e analizat încă.”), iar butonul ei pornește citirea întreagă.
- **D10 aplicat:** panoul Pro, pe rândul de galerie, spune totalul real („{total} poze, din care {read} citite”), din interogarea galeriei la deschidere.
- **D7 aplicat:** notificările nu se mai cer la prima pornire; se cer la „Analizează toată galeria” (`startFullRead`).
- **D6 aplicat:** la „Analizează toată galeria”, dacă bateria e restricționată, întrebare cu „Permite” (setări) sau „Pornește oricum”.
- **D9 aplicat (prima parte):** o singură invitație la antrenament pe sesiune (`lumin/trainInvite.ts`): perechile de pe ecranul de lucru, pasul din card și pauza din citire nu se mai cer de trei ori. Testul de 16 perechi a rămas neschimbat.
- **Raportat de Alin:** în ziua deschisă, seriile arătau a doua poză ca „nepăstrată”, deși era printre cele 5 păstrate. Acum rama spune starea reală (verde = păstrată, estompată = „Nu păstrez”), iar ★ e cadrul ales de AI.
- **D9 (a doua parte):** primul test de gust are 8 perechi, iar următoarele mărimea întreagă (16).
- **D5 aplicat (aprobat de Alin):** prima privire nu mai așteaptă motorul CLIP. Pornește pe analiza de bază, iar CLIP vine din urmă și re-punctează pozele (clipBackfill). Citirea întreagă așteaptă în continuare motoarele.
