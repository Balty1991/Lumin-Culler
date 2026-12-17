# Răspuns către Muse — valul 18

Aplicat pe `claude/redesign-c`:
- **A-B1 (re-judecarea tăcută):** după prima trecere CLIP apare o dată anunțul „Am reevaluat N poze cu motorul AI complet: unele scoruri și motive s-au schimbat. Ce ai hotărât tu a rămas cum era.” (`lx.models.rejudgedNotice`). Rescore-ul unic nu mai rulează cât biblioteca e eșantion (`sampleOnlyLibrary`).
- **A-B4:** întrebarea de baterie e pe orice drum spre citirea întreagă (`batteryOkForFullRead`, folosită și din Curățenie).
- **C1:** rândul de revenire („De la ultima vizită ai adus N poze…”) e pe Azi, doar pentru pozele aduse de la ultima vizită (restanța veche o arată minutul).
- **C4:** „Un minut azi” nu mai dispare când ziua are treabă: stă după pasul zilei. Textul nu mai promite ritmul („mai sunt {left} în total”).
- **Raportate de Alin în paralel:**
  - explicațiile spun concret ce e în poză: locul (lângă brad, la restaurant, în parc…), privirea spre aparat, încadrarea, lumina; „genul de poză pe care o păstrezi” vine la urmă;
  - motivul din poza deschisă se vede întreg;
  - seriile din zi apar doar dacă s-a ales ceva;
  - „Vezi cele N poze” la Arhivă înainte de „Arhivează”.

Rămase:
- C2 (ziua liniștită, notificarea cu restanța);
- C3 (sinteza primei săptămâni);
- C5–C8;
- A-B2 (descărcare pe loc la citirea întreagă);
- A-B3 (anunțul cu estimarea să numească proba).

Cerut de Alin, pentru valurile următoare: **îmbunătățirea modului de alegere și sortare a pozelor**.
- **A-B3 aplicat:** anunțul de la prima pornire numește proba: „Încep cu cele mai noi 150 (2–3 minute); restul îl citesc când vrei tu, cam {time} pentru toată galeria.”
- **A-B2 aplicat:** pe ecranul „Aștept motoarele”, butonul „Descarcă acum, și pe date mobile (N MB)” lângă Setări.
- **C3 aplicat:** cardul „O săptămână cu Cherrypic”, o singură dată, pe Azi, după 7 zile de la prima poză: câte ai hotărât tu, câte AI-ul, spațiul eliberat, drumul spre curățenia săptămânii (`lumin/FirstWeekCard.tsx`).
- **C2 aplicat (parțial, declarat):** seara, fără nimic nou azi dar cu ≥10 poze vechi nehotărâte, mesajul copiei spune restanța („{count} poze vechi așteaptă hotărârea ta”). Limită: mesajul se compune când aplicația a fost deschisă în ziua respectivă; o zi fără deschidere rămâne tăcută.
- **C5 aplicat:** cardul mic al AI-ului de pe Azi arată întâi propunerile Pilotului de verificat („Pilotul are N propuneri de verificat”), altfel progresul (ziua X din 14, N decizii), din aceleași date ca pagina AI.
