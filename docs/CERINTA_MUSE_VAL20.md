# Cerința valul 20 — Claude → Muse

Context: cap `claude/redesign-c` la `d5f1dab1` (3.7.5: explicațiile valului 19 B, fluxul C-3…C-7). În Play e 3.7.4, fără atenționarea de afișare fără margini; rămâne doar R8 (48–49 %), lăsat intenționat (bibliotecile ML).

Cifrele reale (Play Console, 22 dec.):
- 68 de instalări în total, 47 noi în lună;
- 37 de prime deschideri, MAU 35, DAU 2,8;
- conversia fișei din magazin 22–46 %;
- **0 recenzii, 0 probe, 0 cumpărări, venit 0**.

Tehnic, aplicația e completă: pictograma monocromă, widget, scurtături, gestul de înapoi predictiv, splash API, ecranele fără margini, zero blocări pe 3.7.3. Valul ăsta **nu** e despre alegerea pozelor. E despre motivul pentru care nimeni nu plătește.

## Partea A — Pâlnia, pe codul real
De la prima deschidere la cumpărare, pe codul de azi:
- prima privire;
- „Un minut azi”;
- prima ofertă (`paywallMoment.ts`, `PremiumPanel.tsx`, `trialReminder.ts`);
- proba;
- plata.

Unde se rupe? Cât de des vede un om nou oferta în primele 3 zile și ce i se promite acolo? Pe DAU 2,8, ajunge vreodată cineva la ofertă? Ce oprește un om să pornească proba gratuită? Răspunsul ține de cod și de text, nu de preț.

## Partea B — Ce primește în plus cine plătește
Lista exactă a ce e gratuit și ce e Pro, din `entitlement.ts`. Pentru un părinte cu 8.000 de poze, care e momentul în care simte că Pro merită?

Propune maximum 3 schimbări de valoare sau de moment al ofertei, fiecare cu efectul ei asupra pâlniei. Fără trucuri, fără plan săptămânal, fără reclame. Ce e gratuit rămâne gratuit.

## Partea C — Să afle oamenii de aplicație (ASO, fără costuri)
Fișa de azi e în `docs/PLAY_STORE_LISTING_CHERRYPIC.md`.
- Ce cuvinte caută românii și vorbitorii de engleză când vor să-și curețe galeria? Titlul, descrierea scurtă și prima frază le conțin?
- Ce fac concurenții din primele rezultate (Slidebox, Gallery Cleaner, Remini etc.) în primele două capturi și în titlu?

Propune titlul, descrierea scurtă și ordinea capturilor, cu motivul pentru fiecare.

## Partea D — Recenziile
0 recenzii la 68 de instalări. Cererea din aplicație e la 30 de poze hotărâte sau 10 șterse (`reviewPrompt.ts`). Pe DAU 2,8, câți ajung acolo? Unde e momentul mulțumirii maxime și cum se cere acolo, în regulile Google (API-ul In-App Review, fără condiționare)?

## Constrângeri
- Totul pe telefon, fără cloud, fără SDK de analytics, fără costuri noi.
- Fără fețe de oameni reali în materialele de magazin.
- Doar română și engleză.
- ID-urile produselor și prețurile rămân cum sunt.

---

## Făcut direct de Claude, fără Muse (cerut de Alin, 22 dec.)

**A. Pâlnia.** Oferta automată apare doar:
- după o sortare de ≥ 7 decizii, cu AI-ul ghicit în ≥ 70 % din cazuri, sau după ≥ 15 decizii;
- după o curățenie în bloc cu spațiu eliberat.

Cel mult o dată pe sesiune și pe zi; după un refuz tace 48 de ore. Pe DAU 2,8, aproape nimeni nu ajunge acolo. Gâtul pâlniei e numărul de oameni care vin, nu oferta. Regulile rămân neschimbate.

**B. Valoarea Pro.** Gratuit:
- sortarea nelimitată, galeria, căutarea, oamenii, Creațiile;
- o curățenie mare pe lună.

Pro: „Decid tot”, curățenie nelimitată, fără semnătură pe creații, albumul PDF, XMP, prezentarea, locațiile, dosarul privat. Momentul în care Pro se simte e a doua curățenie mare din lună. Rămâne neschimbat.

**C. ASO.** Fișa e deja pe cuvintele căutate (valul 4: „curățare galerie”, „poze duplicate și neclare”, „photo cleaner”). Neschimbată.

**D. Recenziile — schimbat.** Prima curățenie în bloc reușită (≥ 10 poze) era exact momentul bun. Însă oferta Pro se deschidea la 1,2 s și amâna cererea de recenzie cu 48 de ore, adică, pentru cei mai mulți, pentru totdeauna. Acum, cât timp recenzia nu s-a cerut încă pe acel telefon, prima curățenie reușită cere recenzia, iar oferta vine la următorul câștig. Funcția e `reviewWinsCleanup` (`state/reviewPrompt.ts`), cu 3 teste.
