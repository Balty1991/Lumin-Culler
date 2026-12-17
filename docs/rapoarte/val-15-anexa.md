# Valul 15 — anexa (părțile B și C)

*Continuarea raportului `val-15.md` (primele 10 constatări + părțile 0 și A sunt acolo). Detaliul per agent al părții C e în fișierele `val22-P3-a/b/c` din arhiva Muse, la cerere.*

---

# PARTEA B — Drumul spre prima plată (P2)

# Valul 15, Partea B — Drumul spre prima plată (fără trucuri)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Cod judecat: `origin/claude/redesign-c` (capul curent, `67e7f045`). Fișa: `docs/PLAY_STORE_LISTING_CHERRYPIC.md` pe redesign-c.
**Zero modificări în repo.** Regulile programului respectate în propuneri: nimic gratuit nu devine plătit, prețurile nu se ating, fără presiune falsă.

**Concluzia într-o frază:** drumul e cinstit în mecanică (oferta vine doar după valoare, tace după refuz, prețurile sunt cele reale de la Play), dar **panoul vinde ca beneficiu principal Pro o funcție care în cod nu e poartă Pro** — Pilotul autonom — în timp ce ce e cu adevărat închis („Decide tot") e descris cu cuvinte care promit mai mult decât face („pe toate", „termină singur restul galeriei").

---

## 1. DRUMUL UTILIZATORULUI GRATUIT, din cod

| Moment | Ce vede omul, cu cifrele lui | Unde în cod | Stare |
|---|---|---|---|
| Ziua 1, prima citire (în desfășurare) | Cardul „Primul minut" pe Azi: „Până acum: {n} copii identice, {GB} ocupați degeaba" + buton spre Curățenie. Apare doar dacă s-a găsit ≥1 copie. | `src/lumin/FirstMinuteCard.tsx:20-24` | **Valoare reală, dar gratuită** — nu e o cifră Pro; e cifra care îl duce la prima curățenie (gratuită o dată pe lună). |
| Ziua 1, prima sortare (sfârșitul cozii) | Oferta automată, DOAR dacă sortarea a „câștigat-o": ≥7 decizii și (acord cu AI-ul ≥70% sau ≥15 decizii). Linia de context: „AI-ul a ales ca tine în {percent}% din cazuri…" — **primul moment în care valoarea Pro e exprimată într-o cifră a lui** (procentul lui de acord). Fără procent măsurabil, varianta simplă cu numărul lui de decizii. | `src/lumin/paywallMoment.ts:146-149` (`sortEarnedOffer`), `src/lumin/SwipeSort.tsx:190-200` | **Bun, dar condiționat:** sub 7 decizii sau sub prag, ziua 1 trece fără niciun moment Pro cu cifre. |
| Ziua 1, prima curățenie mare (în bloc, cu spațiu eliberat) | Oferta la 1,2 s după rezultat, cu linia „Curățenia a eliberat {size}. Cu Pro, curățeniile mari sunt nelimitate, oricând." | `src/state/store.ts:4602-4611` | **Bun și cinstit** — dar de notat: curățenia tocmai făcută a fost **gratuită** (trecerea lunară, `store.ts:2066-2076`); oferta vinde corect viitorul (a doua, a treia…), nu trecutul. |
| Ziua 1+, atinge „Decide tot" pe Azi | Butonul are insigna PRO când e închis; atingerea deschide panoul cu motivul `acceptAll`. **Acesta e momentul în care Pro îi rezolvă ceva concret**: coada de poze pe care nu vrea s-o sorteze una câte una. | `src/lumin/TodayScreen.tsx:202-207`, poarta în `src/state/store.ts:4898` | **Cel mai concret moment de nevoie de pe drum** — și singurul în care omul cere el însuși funcția. |
| Ziua 2+, dimineața | „Ieri au rămas {count} poze de hotărât. Cu Pro, Pilotul le decide singur…" — cifra lui (câte au rămas), în fiecare dimineață cu restanțe. | `src/lumin/TodayScreen.tsx:877` | Cifra e a lui; **promisiunea din a doua jumătate e neacoperită** (vezi B-2). |
| Panoul Pro, deschis oricând | Două rânduri personale, DOAR peste praguri: „{count} poze te așteaptă acum" (≥5 în așteptare) și „aș putea muta în coș {count} poze: {size}" (≥10 gunoi). Sub praguri, panoul e complet generic. Blocul de dovadă (`LifetimeProof`) lipsește sub 2 sesiuni — adică exact în ziua 1. | `src/ui/PremiumPanel.tsx` (randarea după `premium.cp.subhead`; pragurile la `:68` și calculul de gunoi la `:72-84`), `src/ui/LifetimeProof.tsx` (treapta „sub două sesiuni nu apare nimic") | **Gol în ziua 1 pentru galeriile mici sau deja sortate** (vezi B-4). |
| „Pro luna asta" | Pentru neabonat: **nimic, nicăieri** (componenta întoarce `null` când `premiumLocked`). Decizie de onestitate asumată în cod: cifrele contrafactuale („atât ar fi decis pilotul") nu se arată. | `src/ui/ProThisMonth.tsx:68-78` | **Gol deliberat și corect** — dar înseamnă că abonatul în probă e singurul care vede cifre Pro curente; gratuitul nu are nicio fereastră spre ele. |
| Proba (doar anual) | La cumpărare: memento programat cu 2 zile înainte de sfârșit; în panou, din ziua 1 a probei: rândul cu zilele rămase, data primei plăți și prețul (AB-P1, valul 10 B). | `src/ui/PremiumPanel.tsx` (`TrialStatusLine`), `src/lumin/trialReminder.ts` | **Complet și cinstit.** Lunarul nu are probă — corect, nu se promite. |
| Prima plată | Butonul cumpără planul bifat; condițiile (perioada prețului + data primei plăți după probă) sunt lipite de buton. | `src/ui/PremiumPanel.tsx` (blocul `premium-buy`) | **Cinstit.** O observație de structură la B-6. |

**Unde vede prima dată valoarea Pro în cifrele lui:** la sfârșitul primei sortări reușite (procentul lui de acord) sau imediat după prima curățenie (GB-ii lui eliberați) — ambele în ziua 1, dacă ajunge acolo. Înainte de aceste momente, singura cifră a lui e cea gratuită din „Primul minut". Ce lipsește: un moment Pro cu cifre **între** prima citire și prima sortare — de pildă la sfârșitul primei citiri, când aplicația știe deja totalul (poze, copii, GB), dar nu-l leagă de nimic.

---

## 2. PROMISIUNILE, verificate în cod

### 2.1 Panoul Pro, rând cu rând

| Rând (cheie) | Afirmația | Verdict | Dovada |
|---|---|---|---|
| `premium.cp.headline` + `subhead` | „Galeria se face singură curată… Pilotul pe toată galeria, curățenie fără limită și filme fără semnătură." | **Adevărată cu condiție nespusă** | „Pilotul pe toată galeria" ca beneficiu Pro — vezi B-1. Restul: curățenia nelimitată ✓, filmele fără semnătură ✓ (`storyVideo.ts:185`). |
| `premium.cp.auto.title/sub` (primul rând al primului pilon) | „Cherrypic decide singur toată galeria / Pilotul decide și pozele la care ezitai, pe toată galeria." | **FALSĂ ca beneficiu Pro** | Autonomia (`core/autonomy.ts:81` `setAutonomy`, comutatorul din `src/lumin/ShadowMode.tsx:80`, secțiunea randată în `src/lumin/AiPage.tsx:29`) **nu conține nicio verificare de abonament** — grep pe `autonomy.ts`, `shadowMode.ts`, `ShadowMode.tsx`, `BrainScreen.tsx`: zero referințe la premium. Un utilizator gratuit care atinge „gata" în umbră (≥14 zile, ≥50 decizii, ≥95% acord) pornește Pilotul gratuit. Ce e închis cu Pro e altceva: „Decide tot" la cerere (`store.ts:4898`). |
| `premium.cp.accept.title/sub` | „Restul la Nu păstrez, dintr-o atingere / Cele la care AI-ul nu e sigur trec la Nu păstrez." | **Adevărată cu condiție nespusă** | `acceptDayPicks` (`store.ts:4898-4916`) exclude deliberat pozele cu oameni (`faceCount > 0` și familia) — nu trece „restul", ci restul **fără oameni**. Condiția e o protecție bună, dar rândul n-o spune. |
| `premium.personal` | „{count} poze te așteaptă acum. Cu Pro, AI-ul le decide singur pe toate, ca tine." | **Adevărată cu condiție nespusă** | „Pe toate" contrazice aceeași excludere a pozelor cu oameni; și „singur" descrie o acțiune la cerere (o atingere a omului), nu autonomia. |
| `premium.personalClean` | „Aș putea muta în coș {count} poze… {size}… Android îți cere confirmarea." | **Adevărată** | Calculat din pozele lui (`PremiumPanel.tsx:72-84`: plusuri de serii + respinse + capturi vechi de 30 de zile, favoritele excluse la chiuveta comună). |
| `premium.cp.cleanup.title/sub` | „Curățenie nelimitată… Gratuit: una pe lună." | **Adevărată** | Poarta `cleanup` lasă o trecere gratuită pe lună (`store.ts:1959-1977`, `2066-2076`), scrisă doar după o ștergere reușită. EN spune „30 seconds to undo", RO „câteva secunde" — EN e cel exact; nepotrivire minoră, fără fals. |
| `premium.cp.weekly.title/sub` | „Curățenia săptămânii: Pilotul pregătește o curățenie din pozele noi…" | **Adevărată cu condiție** | `WeeklyClean.tsx:48` trece prin poarta `cleanup`: pentru abonat e săptămânală; pentru gratuit, o dată pe lună. În panoul Pro (adresat neabonatului) rândul descrie corect viața de abonat. |
| `premium.cp.film.title/sub` | „Filme fără semnătura Cherrypic." | **Adevărată** | `storyVideo.ts:37,185`: finalul e branduit doar pentru neabonați; colajele la fel (`collage.ts:91,205`), cardurile de partajare (`shareCards.ts:41-42`). |
| `premium.cp.album.title/sub` | „Albumul de familie, gata de tipărit (PDF). Cartea simplă a anului rămâne gratuită." | **Adevărată** | Poarta `album` la `Recaps.tsx:108`; rândul spune și ce rămâne gratuit — model de onestitate pentru celelalte rânduri. |
| Rândul de preț + condiții | Prețul planului bifat, perioada, data primei plăți după probă. | **Adevărată** | Prețurile vin din Play (`queryPlansAnswer`), niciun preț inventat; condițiile sunt lipite de buton. |
| `premium.cp.trust` + grupul gratuit | „Pozele nu pleacă de pe telefon… Ce e gratuit azi rămâne gratuit." | **Adevărată** | Dar plasată DUPĂ ambele grupe de beneficii — vezi B-5/Propunerea 5. |
| Rândul cloud | Apare doar dacă `cloudAvailable()`. | **Adevărată prin construcție** | Serverul e oprit în build → rândul nu există. Corect. |

### 2.2 Fișa din Play (`PLAY_STORE_LISTING_CHERRYPIC.md`)

| Afirmație | Verdict | Dovada |
|---|---|---|
| „Pro adaugă: pilotul automat pe toată galeria" (RO) / „the autopilot across your whole gallery" (EN) | **FALSĂ ca beneficiu Pro** | Aceeași dovadă ca B-1: autonomia nu e poartă. E afirmația cu cel mai mare risc din fișă: vinde ca plătit ce e gratuit — genul de rând care produce recenzii de „înșelătorie" și cereri de rambursare. |
| „curățenie nelimitată dintr-o atingere" (RO) / „unlimited one-tap cleanup" (EN) | **Adevărată cu condiție, formulare de scos** | După atingere urmează dialogul Android de confirmare — aplicația nu șterge dintr-o atingere. Valul 12 a scos „dintr-o atingere / in one tap" din textele din aplicație despre ștergere; fișa a rămas cu ele. |
| „Gratuit pentru totdeauna: sortarea nelimitată, galeria, căutarea, oamenii, toate Creațiile și o curățenie mare pe lună." | **Adevărată** | Porțile reale sunt doar post-triaj (`entitlement.ts:317` + lista din comentariul lui `isPremiumFeatureLocked`); Creațiile se fac gratuit (cu semnătură); curățenia mare gratuită lunar există în cod. |
| „Din fiecare serie… păstrează cea clară, cu ochii deschiși" + „îți explică fiecare alegere" | **Adevărată** | Selecția de serii + `whyText.ts`; procentul de acord e măsurat pe telefon (`twin`). |
| „Pozele cu oamenii tăi numiți și favoritele sunt protejate la fiecare curățenie" | **Adevărată** | Plasa de favorite cade închis (verificat valul 11/13); numiții sunt excluși prin `personInFrame` și liniile roșii ale autonomiei. |
| „Nimic nu se șterge definitiv: totul trece prin coș, restaurabil 30 de zile" | **Adevărată** | Chiuveta unică de ștergere → dialog Android + coșul sistemului (verificat valul 8). |
| „Filme 9:16… cu muzică generată pe loc de telefon, în 8 stări" / „Colaje în 7 modele" / „Galerie 3D" | **Adevărate** | `storyMusic.ts` (8 stări), `collage.ts:24` (exact 7 modele), `GalleryWall.tsx` există și e montat. |
| Descrierea scurtă: „șterge pozele duplicate și neclare" | **Adevărată cu condiție** | Aplicația propune și mută în coș doar cu confirmarea omului; „șterge" e o simplificare acceptabilă la 80 de caractere, dar e aceeași familie cu „dintr-o atingere" — de armonizat dacă se umblă la fișă. |
| „Ce este nou": „Proba gratuită îți arată dinainte data primei plăți" / „Colajele abonaților nu mai au semnătura" | **Adevărate** | `firstPaymentDate` în condițiile de sub buton; `collage.ts:91`. |
| Cele 8 capturi (titluri și ecrane) | **Adevărate** | Setul `store/screenshots-pro/` există cu ecrane reale generate de `scripts/store-promo.py:133-140`; titlurile coincid cu ordinea din fișă. Niciuna nu promite o funcție inexistentă. Poziția 1 („Doar pozele bune rămân") e un ecran real fără cifră — exact poziția liberă identificată în valul 12 (ecran real + cifra omului) rămâne nefolosită, pentru că cifra diferă de la om la om și captura e una singură; nu e o falsitate, doar o limită a formatului. |

### 2.3 Ce lipsește pentru „înțelege în 5 secunde de ce merită"

Structura primului ecran al panoului (ordinea randării, `PremiumPanel.tsx`): poză proprie păstrată (dacă există) → insigna Pro → titlul poetic → subtitlul cu 3 beneficii numite → rândurile personale (dacă trec pragurile) → prețul → linia de context → planurile + butonul + condițiile. **Beneficiile explicate (rândurile cu titlu+subtitlu) încep abia DUPĂ buton**, iar rândul de încredere e după ambele grupe de beneficii. În 5 secunde omul vede: o poezie, trei nume de beneficii, poate o cifră a lui, un preț. Nu vede: ce face concret fiecare beneficiu, ce rămâne gratuit și că nimic nu se șterge fără el — toate sunt sub prima pagină. Primul ecran vinde prin titlu; dovada și liniștea sunt jos.

---

## 3. CONSTATĂRILE, în formatul programului

### [B-1] Panoul și fișa vând Pilotul autonom ca beneficiu Pro; în cod nu e poartă
- **Cifra mișcată:** 3) afișare → probă → plată (și 5: recenzii/rambursări).
- **Dovada:** `src/core/autonomy.ts:81`, `src/lumin/ShadowMode.tsx:80`, `src/lumin/AiPage.tsx:29` — nicio verificare de abonament pe drumul de pornire a autonomiei; grep `premium` în `autonomy.ts`/`shadowMode.ts`/`ShadowMode.tsx` = 0 rezultate. În schimb rândurile `premium.cp.auto.*` (ro.ts:2798-2799, en.ts:2712-2713), `premium.cp.subhead` (ro.ts:2844) și fișa („Pro adaugă: pilotul automat pe toată galeria") îl prezintă ca motiv de plată. Singura acțiune de masă închisă e „Decide tot" la cerere (`store.ts:4898`).
- **Propunerea:** Propunerea 1 de mai jos (rescrierea rândurilor pe ce e cu adevărat închis). **Nu** propun închiderea autonomiei după Pro: e gratuită azi, iar regula programului interzice mutarea gratuitului după paywall. Dacă Alin/Claude vor Pilotul ca beneficiu Pro, e o decizie de produs a lor, marcată aici ca atare — nu o iau eu în specificație.
- **Efort:** mic (doar texte + un rând mutat). **Riscul:** scăzut; riscul e să NU se facă (recenzii de tip „am plătit pentru ce aveam deja").
- **Testul de acceptare:** niciun text vizibil din panou/fișa nu mai numește autonomia drept câștig Pro; rândul rescris descrie acțiunea închisă verificabil în cod.
- **Prioritatea:** P1.

### [B-2] „Pe toate" și „termină singur restul galeriei" promit peste acțiunea reală închisă
- **Cifra mișcată:** 3) și 5).
- **Dovada:** `acceptDayPicks` exclude pozele cu oameni și familia (`store.ts:4901-4905`); textele `premium.personal` („le decide singur pe toate"), `lx.paywall.afterSort` („Cu Pro termină singur restul galeriei", ro.ts:2344), `lx.morning.offer` („Pilotul le decide singur", ro.ts:2631) descriu o terminare autonomă și totală. EN la `lx.paywall.afterSort` a pierdut și subiectul („It can finish the rest of the gallery." — fără „With Pro", en.ts:2258).
- **Propunerea:** în Propunerea 1 (aceleași chei, rescrise pe „dintr-o atingere, cele sigure, fără oameni").
- **Efort:** mic. **Riscul:** scăzut. **Testul:** textele noi nu conțin „singur/pe toate/termină singur" pentru acțiunea la cerere; paritate RO/EN verificată pe chei.
- **Prioritatea:** P1.

### [B-3] La poarta de curățenie, panoul nu spune ce s-a întâmplat: gratuitul lunii e folosit, următorul e la data X
- **Cifra mișcată:** 3) afișare → probă.
- **Dovada:** a doua curățenie mare din lună deschide panoul cu motivul `cleanup` (`store.ts:2066-2076` + apelanții `gatePremium('cleanup')`), dar panoul nu are niciun rând cu starea gratuitului: data refacerii există în `src/lumin/freeCleanupStatus.ts:44-53` și e arătată în Setări și în Curățenie (`CleanScreen.tsx:118-120`), nu în ecranul de vânzare deschis exact în momentul nevoii. Rândul personal existent (`premium.personalClean`) îi spune cât ar elibera, nu de ce e oprit acum.
- **Propunerea:** Propunerea 2.
- **Efort:** mic. **Riscul:** scăzut. **Testul:** la deschiderea cu motiv `cleanup` și starea „folosită", panoul arată rândul cu data; altfel nu.
- **Prioritatea:** P1.

### [B-4] În ziua 1, panoul poate fi complet generic: rândurile personale au praguri, dovada cere 2 sesiuni
- **Cifra mișcată:** 3) afișare → probă.
- **Dovada:** `premium.personal` cere ≥5 în așteptare, `premium.personalClean` ≥10 de gunoi (`PremiumPanel.tsx:68,72-84`); `LifetimeProof` nu randează nimic sub 2 sesiuni (antetul fișierului + `hasLifetimeStory`). Un om cu galerie mică sau care tocmai a sortat totul vede: poezie + 3 nume + preț.
- **Propunerea:** Propunerea 3.
- **Efort:** mic. **Riscul:** scăzut (cifrele există deja în store; nu se calculează nimic nou).
- **Testul:** cu 3 poze de gunoi și 0 în așteptare, panoul arată un rând cu cifrele lui; cu ambele rânduri mari prezente, nu se dublează.
- **Prioritatea:** P2.

### [B-5] Rândul de încredere stă după beneficii, departe de buton
- **Cifra mișcată:** 3) afișare → probă.
- **Dovada:** ordinea randării în `PremiumPanel.tsx`: butonul și condițiile sunt în blocul `premium-buy` (sus), `premium.cp.trust` e randat după cele două secțiuni `premium-group`, înainte de grupul gratuit. La momentul apăsării, liniștea („nimic nu se șterge fără tine, fără cont, fără reclame") nu e pe ecran.
- **Propunerea:** Propunerea 5.
- **Efort:** mic (mutare de un rând). **Riscul:** minim. **Testul:** test de randare care afirmă ordinea: rândul de încredere înaintea primei secțiuni de beneficii.
- **Prioritatea:** P2.

### [B-6] Planul anual e pre-bifat implicit — de decis, nu de „reparat" în tăcere
- **Cifra mișcată:** 3) probă → plată.
- **Dovada:** `src/core/premiumPlans.ts:104-112` (`defaultPlanId` alege planul cu economie anuală ≠ null, adică anualul, când există ambele). Ambele planuri sunt vizibile cu prețuri, economia e afișată, schimbarea e o atingere — nu e o capcană ascunsă. Dar e o bifare implicită a planului mai scump la deschidere, iar lista „niciodată" a programului numește planul scump pre-bifat printre trucuri. O las ca **decizie pentru Alin/Claude**: rămâne așa (argument: proba e pe anual, economia e reală și afișată) sau implicitul devine lunarul. Nu o pun în propuneri.
- **Prioritatea:** P2 (decizie).

---

## 4. PROPUNERILE (cel mult 5, ordonate după impactul pe conversia cinstită)

### Propunerea 1 — Panoul și fișa vând ce e închis în cod, nu autonomia gratuită (B-1 + B-2)
**Schimbarea:** doar valori de chei existente + două rânduri din fișă. Nicio cheie nouă, nicio poartă nouă.
- `premium.cp.auto.title` — RO: „Toată coada de așteptare, hotărâtă dintr-o dată" · EN: „The whole waiting queue, decided at once"
- `premium.cp.auto.sub` — RO: „Pozele la care AI-ul e sigur, dar tu n-ai ajuns, trec la «Nu păstrez» dintr-o atingere. Pozele cu oameni nu intră niciodată aici — le hotărăști mereu tu. Pilotul autonom rămâne gratuit pentru toți: învață în umbră și decide singur doar categoriile pornite de tine." · EN: „Photos the AI is sure about but you haven't reached move to “Don't keep” in one tap. Photos with people never enter this — you always decide those yourself. The autonomous Pilot stays free for everyone: it learns in shadow mode and decides on its own only in the categories you switch on."
- `premium.personal` — RO: „Pe galeria ta: {count} poze te așteaptă acum. Cu Pro le hotărăști pe cele sigure dintr-o atingere." · EN: „In your gallery: {count} photos are waiting right now. With Pro, you decide the safe ones in one tap."
- `lx.paywall.afterSort` — RO: „AI-ul a ales ca tine în {percent}% din cazuri. Cu Pro hotărăști dintr-o atingere tot ce a rămas sigur." · EN: „The AI picked like you in {percent}% of cases. With Pro, you decide everything safe that's left in one tap."
- `lx.paywall.afterSortPlain` — RO: „Ai ales {count} poze. Cu Pro hotărăști dintr-o atingere tot ce a rămas sigur." · EN: „You chose {count} photos. With Pro, you decide everything safe that's left in one tap."
- `lx.morning.offer` — RO: „Ieri au rămas {count} poze de hotărât. Cu Pro le hotărăști pe cele sigure dintr-o atingere, iar dimineața găsești doar raportul." · EN: „Yesterday {count} photos were left undecided. With Pro, you decide the safe ones in one tap, and in the morning you just get the report."
- Fișa, „CINSTIT, DE LA ÎNCEPUT" — RO: „Pro adaugă: «Decide tot» pe toată galeria dintr-o atingere, curățenie nelimitată, creații fără semnătura Cherrypic și albumul de familie în PDF, gata de tipărit." · EN: „Pro adds: “Decide everything” across your gallery in one tap, unlimited cleanups, creations without the Cherrypic signature and the family album as a print-ready PDF."
- **Fișier:linie:** `src/i18n/ro.ts:2798-2799, 2513, 2344-2345, 2631`; `src/i18n/en.ts:2712-2713, 2427, 2258-2259, 2545`; `docs/PLAY_STORE_LISTING_CHERRYPIC.md` (secțiunea CINSTIT/HONEST).
- **Test:** extinderea santinelei din `regressionGuards.test.ts`: niciun text vizibil din cheile de mai sus nu conține „decide singur" / „decides on its own" ca beneficiu Pro; testul de paritate a cheilor RO/EN rămâne verde.
- **Efort:** mic. **Risc:** scăzut. **Prioritate:** P1.

### Propunerea 2 — La poarta de curățenie, panoul spune starea gratuitului, cu data (B-3)
**Schimbarea:** în `src/ui/PremiumPanel.tsx`, când `premiumReason === 'cleanup'` și `readFreeCleanupStatus()` e „used", un rând personal nou deasupra rândului de preț, din `src/lumin/freeCleanupStatus.ts` (deja importat în CleanScreen, același tipar).
- Cheie nouă `premium.personalCleanupUsed` — RO: „Ai folosit curățenia mare gratuită a lunii. Următoarea gratuită: {date}. Cu Pro, curățeniile mari sunt nelimitate." · EN: „You've used this month's free big cleanup. Next free one: {date}. With Pro, big cleanups are unlimited."
- **Test:** în tiparul `PremiumPanel.test.tsx`: motiv `cleanup` + cheia de lună setată pe luna curentă → rândul apare cu data de 1 a lunii următoare; motiv altul sau stare disponibilă → rândul lipsește.
- **Efort:** mic. **Risc:** scăzut (aceeași sursă de adevăr ca rândul din Setări). **Prioritate:** P1.

### Propunerea 3 — Un rând cu cifrele lui, mereu disponibil în panou (B-4)
**Schimbarea:** în `PremiumPanel.tsx`: pragul rândului `premium.personalClean` scade de la 10 la 3, și când niciun rând personal nu se califică, apare rândul de rezervă cu totalurile deja cunoscute din store (poze citite + gunoiul calculat la `:72-84`, fără prag, dacă e ≥1).
- Cheie nouă `premium.personalGallery` — RO: „Pe galeria ta: {total} poze citite, {count} ar putea pleca ({size}). Cu Pro le hotărăști dintr-o atingere." · EN: „In your gallery: {total} photos read, {count} could go ({size}). With Pro, you decide them in one tap."
- **Test:** stare cu 0 în așteptare și 2 de gunoi → apare rândul de rezervă; stare cu rândurile mari prezente → rezerva nu se randează (fără dubluri).
- **Efort:** mic. **Risc:** scăzut. **Prioritate:** P2.

### Propunerea 4 — Fișa scapă de „dintr-o atingere" la ștergere (B-5 din tabelul 2.2)
**Schimbarea:** în `docs/PLAY_STORE_LISTING_CHERRYPIC.md`, secțiunea CINSTIT/HONEST: RO „curățenie nelimitată dintr-o atingere" → „curățenie nelimitată, mereu cu confirmarea ta"; EN „unlimited one-tap cleanup" → „unlimited cleanups, always with your confirmation". (Dacă Propunerea 1 se aplică, fraza finală le combină pe amândouă o singură dată.)
- **Test:** grep pe fișă: „dintr-o atingere"/„one-tap" apar doar despre „Decide tot" (acțiune în aplicație, fără dialog Android), niciodată despre ștergere.
- **Efort:** mic. **Risc:** minim. **Prioritate:** P2.

### Propunerea 5 — Rândul de încredere urcă lângă buton (B-5)
**Schimbarea:** în `src/ui/PremiumPanel.tsx`, rândul `{!premium && <p className="premium-personal">{tr('premium.cp.trust')}</p>}` se mută din poziția curentă (după cele două secțiuni `premium-group`) imediat după blocul `premium-buy`/context, înainte de `LifetimeProof`. Doar mutare de JSX; niciun text nou.
- **Test:** în `PremiumPanel.test.tsx`: ordinea în DOM — rândul `premium.cp.trust` precede prima secțiune `premium-group`.
- **Efort:** mic. **Risc:** minim. **Prioritate:** P2.

---

## Ce e verificat sănătos (să nu fie „reparat" din nou)
- Mecanica ofertei: doar după valoare câștigată, cel mult una pe zi/sesiune, tăcere crescătoare după refuz (48h → 7z → 30z), jurnal comun cu cererea de recenzie — `paywallMoment.ts` integral.
- Prețurile și condițiile: din Play, cu perioada prețului și data primei plăți lipite de buton; niciun preț inventat pe nicio cale (nici la Play mut, unde ecranul spune „nu am putut ajunge la Google Play", cu reîncercare).
- „Pro luna asta" nu arată nimic neabonaților — onestitate deliberată, de păstrat.
- Rândul cloud e condiționat de `cloudAvailable()` — nu promite un server oprit.
- Fișa: prețurile/produsele din secțiunea de Console coincid cu ID-urile din cod (`purchaseEvent` în `paywallMoment.ts:236-241`); capturile sunt ecrane reale; afirmațiile despre protecția numiților și a favoritelor sunt acoperite în cod.

---

# PARTEA C — Stabilitate înainte de lansare (P3, cu detaliile per agent în fișierele val22-P3-a/b/c din arhiva Muse)

# Valul 15 — Partea C: Stabilitate înainte de lansare (vânătoare de erori)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Cod judecat: `origin/claude/redesign-c` la `67e7f045` (interfața vie + corecțiile recente) și `origin/claude/fix-serii` la `34e64cdf` (logica). Fișierele centrale verificate sunt identice în ambele clone (diff), deci constatările se aplică ambelor.
**Zero modificări în repo.** Metodă: citire sistematică de cod pe drumurile principale + verificări programatice (partea 3). Fără dispozitiv/emulator: demonstrațiile sunt din cod; ce rămâne de confirmat pe telefon e declarat la final.
**Total: 1×P0, 11×P1, 14×P2.** Detaliul complet per agent: `val22-P3-a.md` (drumuri principale; fișierul conține integral P0-1…P1-2, restul e integrat aici din rezumatul verificat punctual în cod), `val22-P3-b.md` (cumpărare/backup/share, integral), `val22-P3-c.md` (pierderi de stare, integral).

---

## 1. ERORI PE DRUMURILE PRINCIPALE LA SCARĂ MARE (30.000 de poze)

### [C-1 · P0] Coșul citit cu limită de 300: peste 300 de poze în coș, jurnalul de restaurare le șterge ca „deja restaurate"
- **Dovada:** `MediaLibraryPlugin.kt:818` — interogarea coșului Android pune `QUERY_ARG_LIMIT, 300` (cele mai recente 300 după `DATE_MODIFIED`). `src/core/trashedList.ts:36-40` — dacă lista nativă e nevidă, orice poză din jurnalul Cherrypic care nu apare în ea e tratată ca „pusă înapoi sau golită" și intră în `purgeUris`. `src/lumin/RecentlyTrashed.tsx:20-24` — purjarea se execută imediat (`db.trashed.bulkDelete`).
- **Scenariul:** o curățenie în bloc obișnuită la 30.000 de poze mută ușor 500–5.000 de poze în coș dintr-o lovitură. La prima deschidere a „Șterse recent", nativul întoarce 300; restul sunt scoase din jurnal și nu mai apar — deși fizic sunt încă în coșul Android (30 de zile). Pe telefoanele a căror Galerie nu arată coșul Android (cazul Xiaomi, documentat în cod), restaurarea din aplicație e practic pierdută. Complet tăcut.
- **Propunerea:** (1) paginare în `trashedPhotos` (cursor pe `DATE_MODIFIED`/`_ID`, felii de ~500, până la epuizare); (2) apărare în `combineTrashed`: pluginul întoarce `truncated: boolean` când limita e atinsă; cât e `true`, absența din listă nu înseamnă „restaurat" și nu se purjează nimic.

### [C-2 · P1] Apelurile native de coș/restaurare/selector nu au timeout — promisiunea care nu se așază niciodată blochează drumul fără mesaj
- **Dovada:** `src/core/nativeMediaLibrary.ts:169` (`deleteNativePhotos`), `:130-132` (`untrashNativePhotos`), `:87` (`pickNativePhotos`) așteaptă pluginul fără timeout. `MediaLibraryPlugin.kt:163-175` — apelul se rezolvă numai în callback-ul launcher-ului; dacă rezultatul activității se pierde (activitate distrusă de sistem sub presiune de memorie), `pendingDeleteCall` nu se rezolvă niciodată. Contrast intern: citirea fișierelor are `FILE_READ_TIMEOUT_MS = 30_000` (`nativeMediaLibrary.ts:282-290`); operațiile de coș, cele mai importante, nu au echivalent.
- **Efectul:** `store.deleteRejectedPhotos` (store.ts:4498) și ecranele de curățenie rămân cu `busy` la nesfârșit; `finally` nu se execută niciodată; omul omoară aplicația fără să știe dacă pozele s-au mutat.
- **Propunerea:** `withNativeTimeout(promise, 120_000)` în `nativeMediaLibrary.ts` pentru cele trei operații; la expirare, eroare vizibilă cu starea tratată ca „necunoscut" (nu „șters") și trimitere la „Șterse recent". Apelanții au deja ramuri de eroare (store.ts:4499-4507; RecentlyTrashed.tsx:62-64).

### [C-3 · P1] Billing fără timeout pe niciun drum — blocarea se deghizează în „utilizatorul a anulat"
- **Dovada:** `src/core/billing.ts` (258 de linii) nu conține niciun timeout; în Kotlin, `queryPurchasesAsync`/`queryProductDetailsAsync` nu au plasă de timp dacă serviciul Play cade în timpul unei interogări pornite (BillingPlugin.kt:176-215 acoperă doar conectarea). `purchaseInFlight` se resetează doar în `finally` (billing.ts:241-257): promisiunea atârnată → orice cumpărare ulterioară întoarce imediat `'cancelled'` (billing.ts:245), pe care `PremiumPanel` îl tratează fără mesaj (src/ui/PremiumPanel.tsx:291); butonul rămâne pe busy. Aceeași atârnare oprește bucla de reîncercări de la pornire (entitlement.ts:188-196).
- **Propunerea:** timeout în TS în jurul fiecărui apel nativ (15–20 s interogări, mai mare la subscribe), rezultat distinct `'unavailable'`/`'busy'`, niciodată `'cancelled'` pentru o anulare pe care omul n-a făcut-o.

### [C-4 · P1] Importul rescanează toată biblioteca la fiecare pachet de 24–64 de poze — ~O(N²) la 30.000
- **Dovada:** `galleryReader.ts:34` (CHUNK 24/40/64), iar fiecare `runImport` pe pachet face în `importPipeline.ts`: `:1164` scanare integrală `db.photos.each`; `:1233`+`:190` `readLibraryScores()` pe toată biblioteca; `:1292` `db.photos.orderBy('dHash').keys()` integral; `:1548` comparație Hamming a fiecărei poze contra tuturor hash-urilor (până la 30.000/poză); `:1664-1667` `where('groupId').equals('').toArray()` încarcă toate negrupatele și filtrează apoi în JS — la fiecare pachet. Aritmetica la 30.000: ~470–1.250 de pachete × scanări O(bibliotecă) + ~450 de milioane de comparații Hamming.
- **Propunerea:** indexul bibliotecii (URI-uri, scoruri, hash-uri, negrupate) construit o singură dată pe sesiunea de citire și actualizat incremental cu pachetul curent; la `:1664`, filtrarea pe timp în interogare (index pe `capturedAt`).

### [C-5 · P1] Ștergerea pleacă într-un singur apel nativ uriaș, sincron, fără felii și fără progres
- **Dovada:** store.ts:4498 trimite tot lotul odată (`deleteNativePhotos(deletable.map(...))` — verificat); în Kotlin, filtrarea face `canRead` per URI sincron în apel (MediaLibraryPlugin.kt:~398-408 — verificat), cu recursia de înjumătățire la eșec, tot sincronă. La un lot de mii de poze: muncă sincronă lungă pe firul apelului, fără progres afișabil și fără punct de anulare.
- **Propunerea:** felierea lotului în TS (ex. 200/apel, cu progres pe ecranul de curățenie) — același tipar ca felierea de la rescorare (valul 14/15, partea 0).

### [C-6 · P1] Cititorul de galerie moare tăcut: `catch {}` gol la finalul citirii
- **Dovada:** `galleryReader.ts:501-503` — `catch { /* o citire eșuată nu oprește aplicația; data viitoare reia */ }` (verificat): nicio stare `readerBlock`, nicio notificare, niciun jurnal. O citire care pică din alt motiv decât cele modelate dispare fără urmă; omul vede doar că „nu se mai întâmplă nimic", iar la redeschidere ciclul se repetă.
- **Propunerea:** în `catch`, setarea unui `readerBlock` vizibil (tiparul există: SampleFlow afișează `lx.work.block.*`) + înregistrarea erorii în jurnalul aplicației.

### [C-7 · P1] Backup: înregistrările sărite la restaurare nu ajung niciodată la utilizator
- **Dovada:** `restoreBackup` calculează `personsSkipped`/`modelsSkipped`/`decisionsSkipped` (backupService.ts:652-654), dar niciun element de interfață nu le citește (apar doar în teste). Mai rău, `decisionsTotal` e lungimea listei **deja filtrate** (backupService.ts:650), deci mesajul „potrivite X din Y" ascunde exact pierderea. Secțiunile v3 (corecții de fețe, colecții, jurnal, coș) n-au nici măcar contoare (filtrele de la backupService.ts:520-525). Un fișier trunchiat care pierde 40% din persoane se restaurează cu anunț de succes.
- **Propunerea:** anunțul include totalurile din fișier (înainte de filtrare) și săritele pe secțiune, inclusiv v3; `decisionsTotal` = totalul din fișier.

### [C-8 · P1] Backup mare: o singură tranzacție cu câte un `update` per decizie — minute fără progres; întreruperea = rollback total, fără semn la reluare
- **Dovada:** backupService.ts:527 (o singură tranzacție), `:542`/`:561` (`toArray()` integral pe poze și analize), `:548-556` (un `await db.photos.update(...)` per decizie). La 30.000 de decizii: zeci de mii de scrieri în aceeași tranzacție, fără progres și fără anulare (store.ts:3007 nu primește callback de progres). Uciderea la 90% = nimic restaurat, și niciun marker „restaurarea a fost întreruptă" la pornirea următoare.
- **Propunerea:** scrieri grupate (`bulkUpdate`/loturi) în tranzacție sau tranzacții pe secțiuni + steag persistent „restaurare în curs", verificat la pornire cu mesaj de reluare.

### [C-9 · P1] Share intake: moartea procesului pierde partajarea definitiv
- **Dovada:** lista fișierelor primite trăiește doar în memorie (`DevicePlugin.kt:52`, `mutableListOf`); la pornire, `load()` se uită doar la intentul curent (:54-55); nimic nu rescanează `cacheDir/shared` — singura enumerare a directorului e `clearShares`, care șterge (:234). Aplicația ucisă după copiere, înainte de `pendingShares` (pornire grea pe galerie mare, OOM) → pozele copiate nu mai sunt oferite niciodată.
- **Propunerea:** la `load()`, reconstruirea listei din fișierele existente în `cacheDir/shared` (numele `share-<ts>-<i>.<ext>` conține tot ce trebuie) sau persistarea listei într-un fișier mic alături.

### [C-10 · P1] Share intake: import deja în curs → pozele partajate sunt șterse din cache fără să fie importate
- **Dovada:** `importShared` (modernPhone.ts:24-37) anunță „am primit N poze", apoi `await runImport(files)`; dar `runImport` refuză tăcut-normal când alt import rulează (store.ts:3196-3199 — anunț `store.import.alreadyRunning`, întoarcere fără excepție). `importShared` nu distinge refuzul de succes și apelează `clearSharedFiles()` (modernPhone.ts:36); lista nativă fusese deja golită la `pendingShares` (DevicePlugin.kt:225-231). Nicio reluare posibilă.
- **Propunerea:** `runImport` întoarce rezultat explicit (pornit/refuzat); la refuz, fișierele se rețin pentru reîncercare după importul curent (sau măcar anunț „nu le-am putut primi acum, trimite-le din nou").

### P2 pe drumurile principale (detaliul în fișierele de secțiune)
- **C-11 · P2** Selectorul nativ (`pickNativePhotos`) fără concurență plafonată și fără timeout, spre deosebire de `toFiles` reparat (concurență 8 + 30 s).
- **C-12 · P2** Plafoanele de 5.000 la jurnalul de încercări și lista de sărite (`galleryReader.ts:149, 173-176`): peste plafon, intrările evacuate se reîncercă — la o galerie cu >5.000 de poze problematice, recitiri repetate (teoretic; pozele problematice sunt rare în practică).
- **C-13 · P2** Revenirea din coș și favoritele scriu per-poză în buclă (store.ts:5394-5398, 4582) — lent la loturi mari, fără feliere.
- **C-14 · P2** `Cleanup.run` fără `catch` propriu; miniaturile din coș se încarcă integral înainte de `slice(0, 8)`.
- **C-15 · P2** Rezultatul lui `acknowledgePurchase` e ignorat complet (BillingPlugin.kt:147-153, callback gol, fără măcar log): reîncercarea la `status()` acoperă eșecul tranzitoriu, dar un eșec persistent (→ rambursare automată la 3 zile) nu lasă nicio urmă diagnosticabilă.
- **C-16 · P2** `purchasesUpdated` consumă orbește apelul în așteptare, oricare ar fi cumpărarea (BillingPlugin.kt:97-99, fără potrivire pe token/produs): o actualizare întârziată poate rezolva apelul greșit; impactul e limitat de reîntrebarea Play din interfață.
- **C-17 · P2** `embeddingMemory`/`tagMemory` se restaurează neverificate (backupService.ts:532-533, `put` verbatim; `parseBackupFile` nu le verifică) — exact tiparul bug-ului istoric reparat pentru `contextModels`, rămas deschis pe două secțiuni.
- **C-18 · P2** Fișierul de backup e ținut integral în memorie de mai multe ori, fără limită de mărime (`JSON.parse(await file.text())`, backupService.ts:276; `JSON.stringify` integral la export) — risc de OOM în WebView exact la restaurare, combinat cu C-8.
- **C-19 · P2** Copierea share în Kotlin e sincronă, fără limită de mărime (doar număr: 500, DevicePlugin.kt:195), cu fișiere parțiale orfane la eșec și tip necunoscut presupus JPEG (`getType ?: "image/jpeg"`, :197).
- **C-20 · P2** Fișierele share necitibile dispar tăcut (`catch` gol în `takeSharedFiles`, device.ts:96-101); anunțul numără doar supraviețuitorii — din M trimise pot intra N fără ca omul să afle.
- **C-21 · P2** `learnFromShare` fără catch la niciun apelant (signals.ts:14-22; apeluri `void learnFromShare(...)` în GalleryWall/DaysScreen/CloudParts): o poză stricată oprește învățarea pentru restul, tăcut.
- **C-22 · P2** Comentariu învechit în billing.ts (~:88-101) care contrazice codul nativ la `productId` (spune că `status()` nu întoarce produsul; azi îl întoarce, BillingPlugin.kt:226-243) — poate induce un viitor editor să „repare" un drum sănătos.

---

## 2. PIERDERI DE STARE LA IEȘIREA ÎN MIJLOCUL ACȚIUNII

**Niciun P0: nicio poză și nicio decizie deja confirmată nu se pierde pe niciun drum.**

### [C-23 · P1] Curățenia: toate apăsările „păstreaz-o" trăiesc doar în memoria componentei, în TOATE foile
- **Dovada (tiparul, identic peste tot):** `CleanPreviewSheet.tsx:43` (`keep: Set` în `useState`, materializat abia în `act()` :52-57), `TrashPreview.tsx:29` (materializat în `answer(true)` :67-74), `BulkClean.tsx:102` (`go()` :113-115), `BurstTidy.tsx:82/85` (`apply()` :106-120), `VideoCleanup.tsx:148`, plus selecțiile de lucru din `AsideView.tsx:37`, `PrivatePhotos.tsx:66`, `RecentlyTrashed.tsx:36`, `DaysScreen.tsx:478`. Niciuna nu scrie nimic în localStorage/IndexedDB înainte de confirmare (verificat prin căutare în toate foile).
- **Ce se pierde:** la moartea procesului înainte de confirmare, toată munca de revizuire din foaie — potențial sute de cruțări făcute poză cu poză — plus alegerile de cadre din BurstTidy și criteriile din BulkClean. Nu e P0 pentru că direcția e sigură: fără confirmare nu se șterge nimic. Riscul real e indirect: omul redeschide foaia, vede lista nemarcată și confirmă din grabă **fără să-și refacă cruțările** — ștergere greșită la a doua trecere.
- **Propunerea:** tiparul dovedit de la sortare (`cp.sortSession.v1`, scris la fiecare atingere) aplicat seturilor `keep`/`picked` din foi: o cheie localStorage per tip de foaie + lista ei, scrisă la fiecare apăsare, ștearsă la confirmare/anulare.

### Sortarea — sănătoasă (P2, ferestre mici)
- Deciziile merg în IndexedDB **imediat, la fiecare gest** (SwipeSort.tsx:262 → store.ts:3643-3644 `db.photos.update`; la eșec de scriere decizia se retrage de pe ecran cu notificare, store.ts:3646-3655 — fără decizii-fantomă). Poziția în lot se scrie în localStorage (`cp.sortSession.v1`, sortSession.ts:48) **după fiecare decizie**, prin efectul de la SwipeSort.tsx:170-179, cu ofertă de continuare la redeschidere; test dedicat verde (`SwipeSort.resume.test.tsx`, 3 cazuri).
- Fereastra de pierdere: cel mult ultima poză se poate **re-întreba** (dacă uciderea cade între gest și scrierea localStorage) — decizia însăși e deja în IndexedDB. Istoricul de „Înapoi" al sesiunii (`steps.current`, doar ref, SwipeSort.tsx:134) se pierde integral; cronometrul repornește; motivul unei corecturi deschise nespus se pierde. Toate P2/cosmetice.

### Citirea galeriei — sănătoasă (P2, reluare prin recalculare)
- Nu există cursor: reluarea = `known` (URI-uri din IndexedDB) vs. lista galeriei → se citește doar `missing` (galleryReader.ts:303-305). Fiecare poză se scrie tranzacțional pe loc (importPipeline.ts:569-585, serializat prin `persistChain` — o ucidere lasă un prefix coerent). Jurnalul de încercări din valul 2 există și funcționează: `lumin-gallery-read-attempts.v1`, scris **după fiecare pachet** (galleryReader.ts:158-183, 450-453), prag 2 eșecuri → lista de sărite. Deciziile omului din timpul citirii se păstrează (același `setStatus` imediat; cititorul nu atinge pozele cunoscute).
- Ferestre mici (P2): încercarea pachetului ucis nu se notează în jurnal; poza care **blochează** fără să omoare procesul nu e prinsă de niciun jurnal (`crashGuard.ts:14,42` prinde doar moartea procesului, prin `cp.crash.inflight`) — la fiecare pornire citirea se blochează iar la ea, până intervine omul; lista de sărite „moi" se scrie complet doar la final de citire (galleryReader.ts:465), deci neintratele unei citiri întrerupte se recitesc o dată (prinse apoi de jurnal).

---

## 3. TEXTE BRUTE DE CHEIE PE ECRAN — ce scapă santinelei `usedKeys`

**Punctul de plecare:** santinela `src/i18n/usedKeys.test.ts` (redesign-c) verifică doar apelurile literale `tr('…')` / `t(x, '…')`. Mecanismul de cădere: `t()` întoarce **cheia însăși** când lipsește din toate dicționarele (src/i18n/index.ts:234-236: `DICTS[locale]?.[key] ?? DICTS.en[key] ?? DICTS.ro[key] ?? key`). Orice cheie compusă care nu există apare deci brută pe ecran.
**Inventarul măsurat (redesign-c, cod viu): 128 de apeluri cu șablon (template literal), 0 concatenări `'prefix' + …`, 123 de apeluri cu cheie-variabilă** (majoritatea chei literale ținute în date — verificate), plus cheile compuse în Kotlin: **niciuna** (notificările își primesc titlul/corpul ca șiruri gata compuse din TS, NotificationsPlugin/DailyDigestReceiver; singurul text fix din Kotlin e o rezervă `{n} photos today` la DailyDigestReceiver.kt:185, folosită doar dacă TS n-a scris niciodată titlul).

### [C-24 · P1] Numele de stare compuse dinamic nu acoperă toate cele 5 stări — `candidate` (și `pending`, în jurnal) apar ca text brut de cheie
Cauza comună: `PhotoStatus` are **5** valori (`pending | selected | candidate | rejected | review`, src/core/db.ts:24), dar dicționarele de nume de stare au fost scrise pentru 3–4 dintre ele. Două suprafețe vii, demonstrate cap-coadă:

- **(a) Anunțul de anulare (undo).** `store.statusLabel.${status}` (src/state/store.ts:1636-1637) — dicționarul are `pending/selected/rejected/review`, **fără `candidate`** (ro.ts:1540-1543, en.ts:1459-1462 — verificat). Lanțul: orice schimbare de stare scrie un eveniment de istoric cu `previousStatus` = starea de dinainte (store.ts:3651, 3714-3717 — nestricat de niciun filtru); pozele în starea `candidate` (propunerile AI-ului) sunt exact cele pe care omul le decide zilnic. La „Anulează", anunțul se construiește cu `statusLabel(locale, event.previousStatus)` (store.ts:3943). **Reproducere:** omul schimbă o poză din `candidate` în „păstrez" → apasă Anulează → anunțul conține literalmente `store.statusLabel.candidate` în interiorul propoziției.
- **(b) Jurnalul AI, rândurile „re-hotărâre".** `lx.activity.status.${s}` (src/lumin/AiJournal.tsx:70, folosit la :108 pentru rândurile `redecide`) — dicționarul are doar `rejected/review/selected`: **fără `candidate` și fără `pending`**. Lanțul: analiza completă din fundal scrie rânduri de jurnal cu `from: current.status` (starea curentă, oricare din cele 5) și `to: next` (src/core/importPipeline.ts:1391; `next` ∈ decidePhotoStatus ∪ {`review`} = `selected/rejected/review`, photoVerdict.ts:215-275). Deci `from = 'candidate'` sau `'pending'` — cazurile cele mai frecvente la o re-hotărâre — apar în jurnal ca `lx.activity.status.candidate` / `lx.activity.status.pending` în interiorul propoziției.
- **Propunerea:** adăugate cheile lipsă în RO+EN în același commit: `store.statusLabel.candidate` („de ales" / „candidate") și `lx.activity.status.candidate` + `lx.activity.status.pending` („de ales" / „în așteptare"). Plus apărarea de sistem: un test-santinelă care compune numele de stare pentru **toate** valorile lui `PhotoStatus` (și, în general, un test care, pentru fiecare tipar de compunere cu domeniu închis, verifică existența cheilor pentru toate valorile domeniului — tiparele sănătoase de mai jos arată că aplicația folosește multe domenii închise).

### Tiparele de compunere, inventar complet (cod viu) — și verdictul pentru fiecare
| Tipar | Domeniul variabilei (sursa) | Verdict |
|---|---|---|
| `lx.shadow.cat.${category}` (ShadowMode, ProThisMonth) | `ShadowCategory` = exactDuplicates, oldScreenshots (core/shadowMode.ts:18) | ✅ exact cât dicționarul |
| `${k}.eyebrow/.go/.done/.title`, k ∈ {lx.daily, lx.weekly} (WeeklyClean.tsx:60) | cele două baze | ✅ toate 8 există |
| `${r.key}.why` / `${flaw.key}.why` (whyText.ts:117, 147) | motivele din reasonsFor, filtrate (fără `series`/aside) | ✅ cele 10 `.why` există |
| `lx.why2.aside.${aside}` / `lx.reason.aside.${aside}` (whyText.ts:63-64) | `aside` ∈ {document, screenshot} | ✅ |
| `lx.note.${n}` (whyText.ts:127) | `ContentNote`, 13 valori (core/contentNotes.ts:24-26) | ✅ exact 13 în dicționar |
| `lx.whyUp/Down.${feature}` (whyText.ts:139) | garda `WHY_FACTORS`, 17 trăsături (whyText.ts:53) | ✅ exact 17 |
| `factor.${feature}` / `factor.${feature}.pos` (ContextEngine.ts:517-520) | garda `FACTOR_FEATURES` (45) + `INVERTED_SENSE_FEATURES` (7) | ✅ 45/45 și 7/7 `.pos` |
| `insightsPref.${feature}.pos/neg` (ContextEngine.ts:1094, 1319) | `PREF_FEATURES`, 39 de trăsături | ✅ 39×2 în dicționar |
| `aiExplain.confidence.${c}` | cold / warming / trained (ContextEngine summarize) | ✅ |
| `lx.tour.${step.key}.title/.body` (AppTour.tsx:27-35) | 9 pași literali | ✅ 9/9 |
| `lx.collage.${m.id}` (CollageSheet.tsx:18-22) | grid3/grid4/grid6/polaroid | ✅ |
| `lx.trashCheck.kind.${kind}` | `TrashKind` (lumin/trashBreakdown.ts) | ✅ 7/7 |
| `lx.bulk.kind.${k}` (BulkClean.tsx:22) | screenshot/blurry/document/rejected/dark | ✅ exact |
| `lx.capsule.in.${m}` (Capsule.tsx:22) | WHEN = 1/6/12/60 | ✅ |
| `lx.cc.m/f/b.${…}` (CollageCreator) | listele de opțiuni din fișier | ✅ |
| `lx.days.view.${v}` / `viewSub.${v}` (DaysScreen.tsx:49-50, 215) | MAIN_VIEWS + MORE_VIEWS; viewSub doar pentru MORE_VIEWS (aside/months/map) | ✅ (viewSub.days/wall nu se compun niciodată) |
| `lx.wall.state.${…}` (Assistant/Days/Today) | mapare fixă kept/notToday/waiting | ✅ |
| `lx.folder.${folder.id}` (GalleryWall) | SMART_FOLDERS: car/home/food/clothes/pets/nature/docs (smartFolders.ts:11-18) | ✅ 7/7 |
| `lx.autoFolder.${key}` (AsideView) | ids/chats/otherShots/receipts (autoFolders.ts) | ✅ |
| `lx.filmMaker.music.${m}` | MUSIC_MOODS (8) + none (storyMusic.ts:11) | ✅ 9/9 |
| `lx.profile.arch.${a}` / `archSub` (Insights.tsx) | `Archetype`, 7 valori (insights.ts:57) | ✅ |
| `lx.firsts.k.${key}` (Moments.tsx) | FIRSTS, 12 chei (moments.ts:57-70) | ✅ 12/12 |
| `lx.work.block.${block}` (SampleFlow.tsx:331) | `ReaderBlock` + 'slow' (galleryReader.ts:236) | ✅ toate |
| `lx.engines.${e.id}` (+`.sub`), `lx.engines.${st.busy}` (SettingsScreen.tsx:628, 633) | ENGINES = clip/describe/film/joy/portrait/search; `busy` e tot un id de motor (engines.ts:83) | ✅ |
| `fr.strict.${v}` (+`.sub`) | lax/balanced/strict | ✅ |
| `lx.settings.theme.${v}`, `lx.palette.${p}`, `lx.textSize.s${i+1}` | auto/dark/light; paletele; s1–s3 | ✅ |
| `lx.studio.t/d/info.${tool.id}`, `lx.studio.cat.${c}` (Studio.tsx:43-58) | 16 unelte literale, 4 categorii | ✅ |
| `lx.ai.${ai}` (SwipeSort.tsx:251, 422) | keep/drop/unsure | ✅ |
| `lx.sort.reason.${r}` (SwipeSort.tsx:548) | `CorrectionReason` = 13 valori (core/learning/reasons.ts:13-16) | ✅ 13/13 |
| `lx.videos.${g}` / `${g}Sub` / `${open}` (VideoCleanup.tsx:26) | GROUPS = duplicates/accidental/big | ✅ |
| `lx.moments.part.${part}` (MomentsView.tsx:109) | morning/afternoon/evening/night (momentAlbums.ts:30) | ✅ |
| `lx.group.${g}`, `lx.months.state.${s}`, `lx.aside.when.${w}` | liste închise din DaysScreen/People | ✅ |
| `lx.twin.level.${l}`, `lx.twin.auto.${a}` (+`.sub`), `lx.twin.offer.${to}` (TwinParts.tsx) | niveluri închise; `offer.to` ∈ {sure, all} (autonomyOffer.ts:38 — NEXT: suggest→sure→all) | ✅ (oferta nu țintește niciodată `suggest`, singura valoare fără cheie de ofertă) |
| `menu.faceEngine.${engine}` (store.ts) | `FaceEngine` = mlkit/landmarker (core/faceEngine.ts:44) | ✅ |
| `colorLabel.${label}` (store/ui) | `ColorLabel`, 6 valori (core/db.ts:235) | ✅ exact |
| `store.statusLabel.${status}` (store.ts:1636) | `PhotoStatus`, 5 valori | ❌ **C-24(a)** |
| `lx.activity.status.${s}` (AiJournal.tsx:70) | `PhotoStatus`, 5 valori | ❌ **C-24(b)** |

Apelurile cu cheie-variabilă (123) au fost eșantionate pe căile vizibile: valorile vin din liste literale din cod (filele de navigare `x.label` în LuminApp, `perks` în EnginesIntro.tsx:36, ideile Asistentului la Assistant.tsx:55 — toate literale, toate existente). Tiparele din `src/ui/` (aplicația veche) nu sunt importate de aplicația vie, cu excepțiile deja știute (FirstRun, ConfirmDialog, ProThisMonth, useLayerA11y etc.), ale căror compuneri sunt în tabel.

---

## 4. VERIFICAT SĂNĂTOS (starea curentă, cu dovadă — să nu fie „reparat" din nou)

- **Reparațiile valului 11/13/14 sunt reale în codul de azi:** favoritele cad închis + slotul BUSY în Kotlin; `alive()`/`live()` în buclele de pauză ale citirii; curățarea Dexie după coș protejată cu notificare + reconciliere; `handleOnDestroy` respinge apelurile de cumpărare abandonate (BillingPlugin.kt:628-645); felierea rescorării și a scrierilor de status în masă (`c20d13a6`, `67e7f045`) e prezentă în HEAD-ul redesign-c.
- **Cumpărarea dublă la schimbarea de plan e închisă:** `subscribe` respinge apelul dacă interogarea abonamentului existent eșuează, respinge planul deja activ, înlocuirea e explicită cu proratare (BillingPlugin.kt:481-510). Acknowledge la cumpărare și la fiecare `status()`, inclusiv achizițiile de pe alt dispozitiv; PENDING nu e tratat ca activ nicăieri. Restaurarea la reinstalare întreabă Play direct, cu cache protejat la eșec (`answered`).
- **Backup — integritate:** validatoare per înregistrare (backupService.ts:420-518); fișier corupt/versiune din viitor → eroare clară, afișată; restaurarea e idempotentă la reluare (colecții unite, jurnal deduplicat, decizii egale sărite).
- **Citirea fișierelor are timeout și concurență plafonată** (`toFiles`: concurență 8, `FILE_READ_TIMEOUT_MS = 30_000`) — modelul de urmat pentru C-2.
- **Sortarea și citirea se reiau corect** (partea 2): decizii în IndexedDB la fiecare gest, sesiune în localStorage după fiecare decizie, reluarea citirii prin recalculare `known`/`missing`, jurnal de încercări funcțional.
- **Cheile compuse dinamic sunt, cu o singură familie de excepție (C-24), acoperite integral** — vezi tabelul din partea 3: 33 de tipare verificate, toate cu domeniile închise și cheile prezente. Santinela `usedKeys` + testul de paritate RO/EN țin literalele; gaura era doar la numele de stare.

## 5. LIMITE — de confirmat pe telefon (nu se poate din acest mediu)
- C-1: dacă Galeria telefonului lui Alin (Xiaomi) arată coșul Android complet — adică dacă restaurarea ocolind aplicația e măcar posibilă acolo; pierderea din aplicație e demonstrată din cod indiferent de răspuns.
- C-2/C-3: frecvența reală a rezultatelor native pierdute / a tăcerilor Play pe dispozitive reale — mecanismul e demonstrat, probabilitatea se măsoară doar pe telefon.
- C-4/C-5: timpii efectivi la 30.000 pe Xiaomi 15T (aritmetica e din cod; orele exacte depind de dispozitiv).
