# Valul 19 — anexa (părțile C și D)

*Continuarea raportului `val-19.md` (primele 10 constatări + părțile A și B sunt acolo).*

---

# PARTEA C — Fluxul de sortare (W3)

# Valul 19, Partea C — Fluxul de sortare, cap-coadă: unde pierde omul timp, unde nu înțelege, unde atinge prea mult

**Baza:** `origin/claude/redesign-c` la `d19b760f` (include valul 18 aplicat + explicațiile noi din serii).
**Metoda:** citirea codului pe drumul complet, cu numărători de atingeri și timpi din constantele reale. Ce nu se poate măsura de aici (rate reale de acord om–AI pe telefonul lui Alin) e declarat ca estimare, cu pragul folosit.

---

## Drumul, numărat (starea de azi)

**Intrarea.** Cardul „Un minut azi" (primele 3 poze din lot + „Începe (10)"): **1 atingere** → pachetul de 10. Cardul stă pe Azi și când ziua are treabă nouă (reparat în valul 18, C4 — verificat, `TodayScreen.tsx:474-478`). Dacă un lot anterior a fost întrerupt, înainte de pachet apare un ecran întreg de alegere („Continui / Lot nou"): **+1 atingere și o citire**, la fiecare reluare.

**Decizia obișnuită în pachet:** 1 glisare sau 1 atingere pe buton + **220 ms zborul cardului** (`FLY_MS`, `SwipeSort.tsx:41`), timp în care intrarea e **blocată** (`decide()` și `onDown` întorc imediat dacă `flying`). La lotul de 10: ~2,2 s doar animație. La un lot mare de zi (50–100 de poze nehotărâte după o zi de import), animația singură e 11–22 s, iar utilizatorul rapid pierde atingeri în zidul de 220 ms.

**Corecția (omul nu e de acord cu AI-ul): pachetul se OPREȘTE.** Poza rămâne pe ecran și apar întrebarea „De ce?" cu **6 butoane-motiv** (la păstrare) sau **7** (la respingere) (`reasons.ts:11-13`), plus „Treci mai departe". Fără alegere, pachetul nu merge mai departe — așteaptă nelimitat (comportament cerut în trecut, dar costul lui e acesta). Cost: **+1 atingere obligatorie + citirea a 6–7 motive**, la fiecare dezacord. Frecvența: aplicația însăși consideră „bine ghicit" de la 70% acord (pragul ofertei de după sortare, `SwipeSort.tsx:222-224`) — la 70%, **~3 din cele 10 poze ale minutului opresc pachetul**.

**„Revin mâine":** 1 atingere, poza pleacă în sus; nu revine în aceeași zi (verificat în `minuteBatch.ts`).

**Seriile.** Banda de cadre e pe card, cu toate cadrele. Pentru 2 cadre: butonul de comparație → **1 atingere pe poză** (sau pe „✓ Asta") = 2 atingeri pentru 2 poze hotărâte. Pentru 3+: „Alege din serie (N)" → selectorul cu cadrul AI preselectat → **„Păstrez asta"** = 2 atingeri pentru toată seria. Acesta e cel mai eficient drum din flux. Două scăpări: (a) nota de pe card spune „am una mai bună" (`lx.sort.seriesOther`) dar **banda de cadre nu marchează care e aceea** — steaua există doar în comparație și în selector, nu în bandă; (b) atingerea unui cadru din bandă **sare indexul** în coadă (`showFrame` → `setIndex(at)`): cadrele nehotărâte dintre poziția veche și cea nouă rămân în spate, neajunse de „înainte" — la finalul pachetului ele nu sunt nici hotărâte, nici numărate, și nu apar nicăieri ca rămase.

**Finalul pachetului.** Ecranul de final: recapitularea (la ritual), cifrele, butonul de coș, apoi „Gata". Dar la **0,9 s după ce pachetul se termină**, dacă ai ≥7 decizii și ești utilizator gratuit, **panoul Pro se deschide peste ecranul de final** (`SwipeSort.tsx:216-231`) — înainte să apuci să apeși butonul de coș, adică exact acțiunea pentru care ai sortat.

**Coșul.** Butonul „Mută în coș cele N poze scoase acum" → pentru loturi de **până la 10**: direct dialogul Android (1 atingere în aplicație + 1 în dialogul de sistem). Pentru **peste 10**: întâi foaia de verificare a aplicației (`TrashPreview`, prag `MIN_PREVIEW = 10`) — care arată doar **12 exemple** din lot, cu pastile de păstrare — apoi dialogul Android: **două confirmări ale aceluiași act**, 3 atingeri în total. După mutare: bara „Anulează" stă 30 s (`SHOW_MS = 30_000`).

**Dacă ieși cu ✕ la jumătatea lotului:** deciziile se salvează, dar **ecranul de final nu apare niciodată** — pozele respinse rămân „Nu păstrez" pe termen nelimitat, fără niciun îndemn de coș; le mai întâlnești doar din Curățenie. Același limbo dacă termini pachetul și apeși „Gata" fără coș (acolo măcar ai văzut butonul).

**Restaurarea.** În 30 s: 1 atingere pe „Anulează". După: Curățenie → cardul „Șterse recent" (primele 8, restul la „mai multe") → 1 atingere pe poză sau „Pune-le pe toate înapoi" → cererea nativă → **recitirea întregii galerii** (`readWholeGallery(true)` în `RecentlyTrashed.tsx:60`), care la galerii mari ține aplicația ocupată minute bune după o restaurare de o secundă.

---

## Cele 8 schimbări, ordonate după efect

### C-1 · Corecția nu mai oprește pachetul: „De ce?" devine neblocant
- **Etapa:** pachetul, la dezacordul cu AI-ul.
- **Problema (dovada mai sus):** fiecare dezacord costă o oprire completă + 1 atingere obligatorie printre 6–7 motive; la acordul de ~70% pe care aplicația îl țintește, ~3 opriri pe minut. E cel mai mare cost per poză din tot fluxul și lovește exact utilizatorul nou, la care dezacordurile sunt cele mai dese.
- **Schimbarea:** poza zboară normal după decizie; întrebarea „De ce?" rămâne ca o bandă subțire, demisibilă, deasupra butoanelor, pe cardul URMĂTOR (cu poza mică a celei corectate în ea). Răspunsul e opțional și nu blochează nimic; fără răspuns în 2 carduri, banda dispare. Învățarea din motiv rămâne identică pentru cine răspunde.
- **Efectul așteptat:** minutul curge fără opriri; motivele se dau din mers, nu din staționare. Timp economisit: ~2–4 s × ~3 opriri pe lot de 10 (estimare din frecvența dezacordului, declarată).
- **Efort:** mediu (starea `ask`/`pending` se decuplează de avansare; banda există deja ca randare, se mută).
- **Schița (cardul următor, cu banda de motiv):**
```
┌─────────────────────────────┐
│ ✕  Sortare        4 / 10  ↩ │
│ ▓▓▓▓░░░░░░                  │
│        [ POZA 4 ]           │
│   AI: nu sunt sigur         │
│   „lumină slabă în spate”   │
│ ┌─────────────────────────┐ │
│ │ [mini poza 3] De ce ai  │ │
│ │ păstrat-o? ○ e cineva   │ │
│ │ drag ○ un moment  ✕     │ │
│ └─────────────────────────┘ │
│  ( ✕ Nu păstrez ) ( ⏰ ) ( ♥ )│
└─────────────────────────────┘
```

### C-2 · Oferta Pro nu mai acoperă ecranul de final: întâi coșul, apoi oferta
- **Etapa:** finalul pachetului.
- **Problema:** panoul Pro se deschide la 0,9 s după terminarea pachetului, peste ecranul de final, înainte ca omul să apese butonul de coș (`SwipeSort.tsx:216-231`). Acțiunea care eliberează spațiu — motivul pentru care a sortat — e acoperită de o cerere de plată. Regula programului spune „oferta după valoare"; aici valoarea încă nu s-a încheiat când oferta apare.
- **Schimbarea:** oferta de după sortare se declanșează la apăsarea „Gata" (sau după mutarea în coș), nu la un cronometru de 0,9 s de la golirea cozii. Condițiile ei (≥7 decizii, ghicit des, tăcerea după refuz) rămân neschimbate.
- **Efectul așteptat:** drumul sortare → coș se termină neîntrerupt; oferta sosește pe un om care și-a încheiat treaba, nu pe unul întrerupt.
- **Efort:** mic (mutați declanșatorul din efectul de golire a cozii pe acțiunea de închidere).
- **Schița (finalul, fără întrerupere):**
```
┌─────────────────────────────┐
│        Gata cu lotul        │
│   7 păstrate · 3 nu păstrez │
│  Ziua ta în 3 poze [▦ ▦ ▦]  │
│ ┌─────────────────────────┐ │
│ │ Mută în coș cele 3 poze →│ │
│ └─────────────────────────┘ │
│   Le găsești în coșul       │
│   galeriei 30 de zile.      │
│        [    Gata    ]       │
│  (oferta Pro vine la „Gata”,│
│   nu peste acest ecran)     │
└─────────────────────────────┘
```

### C-3 · Zborul cardului nu mai înghite atingerile
- **Etapa:** pachetul, fiecare decizie.
- **Problema:** în cei 220 ms ai zborului, `decide()` și gesturile întorc imediat — utilizatorul rapid pierde atingeri fără niciun semn, iar la loturi mari animația e 11–22 s de timp mort cumulat.
- **Schimbarea:** o atingere/glisare începută în timpul zborului se ține minte și se aplică pe cardul următor imediat ce aterizează (coadă de o singură intenție); alternativ, zborul se scurtează la ~120 ms pentru loturile pornite din sortarea obișnuită. Fără schimbare de gesturi sau de praguri.
- **Efectul așteptat:** ritmul îl dă omul, nu animația; nicio atingere pierdută în tăcere.
- **Efort:** mic–mediu (tampon de intenție în handler-ele existente).
- **Schița:** fără schimbare vizuală — schița e de comportament: `atingere în timpul zborului → se aplică la aterizare, cu aceeași ștampilă de intenție vizibilă`.

### C-4 · Ieșirea la jumătate nu mai pierde pasul de coș (și nici cadrele sărite)
- **Etapa:** închiderea pachetului (✕) și finalul cu poze nehotărâte rămase.
- **Problema:** ✕ la jumătatea lotului închide fără rezumat: respinsele hotărâte nu primesc niciodată îndemnul de coș din acest drum. Aceeași gaură înghite cadrele sărite prin banda de serie (b, mai sus): pachetul se „termină" cu poze nehotărâte în el, nenumărate nicăieri.
- **Schimbarea:** la închiderea cu decizii luate, un rezumat compact de o foaie: câte păstrate, câte „Nu păstrez", butonul de coș pentru cele văzute (același ca la final), și, dacă au rămas nehotărâte în lot, rândul „mai sunt N nehotărâte — continuă" care redeschide pachetul la ele. „Gata" rămâne o atingere pentru cine nu vrea nimic.
- **Efectul așteptat:** niciun drum nu se mai termină în limbo; spațiul se eliberează și din sesiunile întrerupte, care sunt cele mai multe.
- **Efort:** mediu (foaia rezumat refolosește `RitualDone` în formă compactă; numărătoarea nehotărâtelor există în starea sesiunii).
- **Schița (foaia de ieșire):**
```
┌─────────────────────────────┐
│   Închizi sortarea?         │
│   6 păstrate · 2 nu păstrez │
│   Mai sunt 2 nehotărâte     │
│ ┌─────────────────────────┐ │
│ │ Mută în coș cele 2 poze →│ │
│ └─────────────────────────┘ │
│ [ Continuă sortarea ]       │
│ [ Gata, fără coș ]          │
└─────────────────────────────┘
```

### C-5 · Din ecranul de final, coșul cere o singură confirmare, nu două
- **Etapa:** coșul, loturi de peste 10 respinse.
- **Problema:** foaia de verificare a aplicației (12 exemple din lot) + dialogul Android = două confirmări pentru același act — pe poze pe care omul tocmai le-a judecat una câte una, cu câteva secunde în urmă. Verificarea își are rostul pe drumurile din Curățenie, unde pozele n-au fost văzute acum; pe drumul ritualului e o repetare.
- **Schimbarea:** din ecranul de final al sortării, butonul de coș merge direct la dialogul de sistem (pragul de previzualizare nu se aplică lotului tocmai văzut); foaia de verificare rămâne neschimbată pentru Curățenie și pentru „restul de poze" nevăzute. Textul butonului spune deja că dialogul sistemului urmează — verificat: `ritual.trashHint` o spune doar pe jumătate; rândul de sub buton devine „Urmează confirmarea telefonului."
- **Efectul așteptat:** −1 atingere și −o foaie de citit la fiecare lot mare; protecția rămâne unde e nevoie de ea.
- **Efort:** mic (un steag de drum pe apelul existent de ștergere).
- **Schița:** fără ecran nou — drumul devine: `[Mută în coș cele N poze →] → (dialogul telefonului) → „N poze au ajuns în coș · Anulează"`.

### C-6 · Cadrul cel mai bun e marcat și în banda de pe card
- **Etapa:** seriile, în pachet.
- **Problema:** nota „am una mai bună" nu spune care; în bandă, cadrul ales de AI nu se deosebește de celelalte (steaua există doar în comparație/selector). Omul atinge cadre la rând ca să-l găsească — atingeri de căutare, nu de decizie.
- **Schimbarea:** o stea mică pe cadrul `seriesBest` și în banda de pe card (calculul există; e doar randare).
- **Efectul așteptat:** comparația pornește de la cadrul bun, nu de la o căutare.
- **Efort:** mic.
- **Schița (banda de cadre):**
```
[ ▦ ] [ ▦★ ] [ ▦ ] [ ▦ ]   ★ = „cea mai bună, cred eu”
  Din 4 poze aproape la fel: am una mai bună
```

### C-7 · Reluarea unui lot nu mai costă un ecran întreg
- **Etapa:** intrarea în sortare, la lot întrerupt.
- **Problema:** ecranul „Continui / Lot nou" blochează fiecare reluare cu o citire și o alegere, deși răspunsul e aproape mereu „continui" (de aceea există sesiunea salvată).
- **Schimbarea:** pachetul se deschide direct la pozele rămase; alegerea „Lot nou" devine un rând mic în bara de sus a primului card („Lotul de ieri · mai ai N · Începe de la capăt"), demisibil și valabil doar pe primul card.
- **Efectul așteptat:** −1 ecran și −1 atingere la fiecare reluare; alegerea rămâne la un gest distanță.
- **Efort:** mic–mediu (oferta de reluare se mută din ecran separat în rând de antet).
- **Schița (primul card la reluare):**
```
┌─────────────────────────────┐
│ ✕  Sortare        1 / 7   ↩ │
│ Lotul de ieri · mai ai 7    │
│        [ Începe de la capăt ]│
│        [ POZA ]             │
│   AI: aș păstra-o …         │
└─────────────────────────────┘
```

### C-8 · Restaurarea nu mai recitește toată galeria
- **Etapa:** „Șterse recent", după punerea înapoi.
- **Problema:** o restaurare de o secundă declanșează `readWholeGallery(true)` — recitirea întregii galerii; la 20–30k de poze, aplicația rămâne ocupată mult după ce omul și-a primit pozele înapoi, fără ca ecranul să spună de ce (măsurătorile de citire din valurile 16–17 dau ordinul de mărime).
- **Schimbarea (flux):** pozele restaurate revin în listă imediat, din jurnalul de ștergeri (miniatura și datele lor există acolo), iar recitirea de fond, dacă rămâne necesară tehnic, se anunță cu un rând de stare în card („le-am pus înapoi; verific galeria în fundal") în loc să ocupe aplicația în tăcere.
- **Efectul așteptat:** restaurarea se simte instantanee; ocuparea de fundal e spusă, nu descoperită.
- **Efort:** mediu.
- **Schița (cardul după restaurare):**
```
┌─────────────────────────────┐
│ Șterse recent               │
│ ✓ 3 poze puse înapoi        │
│   Verific galeria în fundal │
│   — poți continua liniștit. │
└─────────────────────────────┘
```

---

## Verificat și în regulă (nu se schimbă)

- **Selectorul de serie e cel mai eficient drum din aplicație:** 2 atingeri pentru o serie întreagă, cu cadrul AI preselectat și motivul respingerii numit la cadrul pierdut (ultimul commit).
- **„Revin mâine" nu revine azi** și numele îi spune efectul; butonul e egal cu celelalte (valurile 16–17, reverificate în cod).
- **Motivul AI pe un rând, deschizibil la atingere**, verdictul ca pastilă, contorul și bara de progres — toate pe card, fără să se miște cu poza.
- **Cronometrul minutului se vede pe ambele teme** (repararea valului 17 e în cod); recapitularea spune timpul și adevărul numărătorii.
- **Anularea coșului ține 30 de secunde**, iar „Șterse recent" arată doar ce a mutat aplicația, cu restaurare pe selecție sau pe tot lotul.
- **Rămâne deschis din valul 17 (C-7 de atunci), nemodificat în codul curent:** mesajul „Minutul a trecut" se pierde dacă o lecție e pe ecran în fereastra 60–66 s (condiția `!lesson` + fereastra de 6 s, `SwipeSort.tsx` în randarea benzii de feedback). Nu l-am numărat între cele 8 — recapitularea de final arată oricum timpul — dar e numit aici ca să nu se piardă.

## Limite declarate

- Frecvența dezacordurilor (~30%) e pragul pe care aplicația însăși îl folosește pentru ofertă, nu o măsurătoare de pe telefonul lui Alin; timpii de citire ai motivelor sunt estimări de utilizare, nu cronometrări.
- Dialogul Android de ștergere/restaurare e al sistemului: numărul de atingeri din el e cel standard (o confirmare), dar aspectul lui nu e al aplicației.

---

# PARTEA D — Seriile: acordul și semnalul câștigător (W4)

# Valul 19, Partea D — Acordul pe serii, măsurat pe seturi (W4)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 18 decembrie 2026 · Codul măsurat: `origin/claude/redesign-c` la `d19b760f` (`src/core/groupSelection.ts`, cu corecțiile C1 și regula de noapte în vigoare)
**Zero modificări în repo.** Harnașul (copie fidelă a motorului + variante cu câte o constantă schimbată) e în `~/workspace/cherrypic-audit/val29-harness/`; descompunerea scorului a fost validată contra `fixedScore` real (eroare maximă 1,1e-16 pe toți candidații).

**Seturile:** fixture-ul de zi din valul 7 (93 de serii, 74 în bandă + 19 în afara benzii + 3 sonde) și familia de noapte din valul 10 (17 serii, 16 în bandă + 1). Convenția seturilor, neschimbată: „în bandă" = diferențele sunt în banda în care regula umană (H1–H8 / HN1–HN5, declarate înainte de rulare) e fermă; în afara benzii și oamenii se împart, deci se raportează separat și nu intră în prag. Candidații n-au `aiScore` și n-au `protectedPerson` — calea utilizatorului nou, `learnedWeight = 0`, aceeași convenție ca testele de evaluare din repo. Seturile sunt la nivel de semnale (fără poze reale): măsoară regula de alegere, nu acuratețea detectorilor.

---

## 1. RATA DE ACORD — MOTORUL CURENT

| Set | În bandă | În afara benzii | Sonde |
|---|---|---|---|
| Zi (93) | **73/74 (98,6%)** | 10/19 | 3/3 |
| Noapte (17) | **16/16 (100%)** | 1/1 | — |
| **Total** | **89/90 (98,9%)** | 11/20 | 3/3 |

Pe categorii (în bandă):

| Categorie | Acord |
|---|---|
| Cu oameni (zi 73 + noapte 16) | **88/89 (98,9%)** |
| Fără oameni | 1/1 — **n=1, neconcludent**: seturile sunt construite aproape numai din serii cu oameni (92/93 ziua, 17/17 noaptea); pentru seriile fără oameni nu există material de judecată, nici pro, nici contra |

Pe familii (zi, în bandă): F1 20/20 · F2 6/6 · F3 4/4 · F4 5/5 · F5 3/3 · F6 3/3 · F7 9/9 · F8 4/4 · F9 3/3 · F10 3/3 · F11 6/6 · **F12 7/8**.

### Singurul dezacord în bandă

**F12-s3 (copil care râde, regula H4).** Omul alege cadrul `b` (claritate 66, zâmbet 0,6); AI-ul alege `a` (claritate 78, zâmbet 0,2). Descompunerea diferenței (AI − om): **claritate +0,042**, termenul de față (zâmbet/ochi/stângaci) **−0,030** — claritatea cumpără cadrul mai ascuțit dar fără râs, la o diferență de 0,012 puncte. E reziduul cunoscut din valul 6 (W2-7), lăsat deschis atunci exact pe această formă: zâmbet contra claritate, la diferență mică.

### Dezacordurile din afara benzii (9) — toate au aceeași formă

În fiecare, AI-ul plătește un plus de claritate (+0,070…+0,122) peste un semnal de față sau de prezență pe care omul îl pune primul:

| Seria | Omul alege pentru | AI-ul alege pentru | Semnalul învins (diferență) |
|---|---|---|---|
| F2a-d30, F2a-d40, F2b-d25, F2b-d40 (H1b) | ochii principalilor deschiși | claritate 90–105 contra 65 | clipit −0,060 + față −0,019, contra claritate +0,088…+0,122 |
| F4-f4-d30 (H3) | nimeni cu gura la mijlocul vorbirii | claritate 92 contra 62 | stângaci −0,056, contra claritate +0,105 |
| F5-d20, F5-d30 (H4) | zâmbet 0,9 | claritate 84–94 contra 64, zâmbet 0,2 | față −0,052, contra claritate +0,070…+0,105 |
| F9-d20, F9-d30 (H7) | toți 4 oamenii în cadru | claritate, cu un om în minus | prezență −0,060, contra claritate +0,070…+0,105 |

Citirea corectă: în afara benzii regula umană însăși e mai puțin fermă (seriile au fost construite la limita la care oamenii se împart), deci acestea nu sunt „greșeli" în același sens — dar direcția e sistematică, nu zgomot: **la diferențe mari de claritate (20–40 de puncte), claritatea înghite orice semnal de față**.

---

## 2. ABLAȚIA — PE MOTORUL REAL, CÂTE UN SEMNAL O DATĂ

### 2a. Semnalul scos (neutralizat) — cât valorează azi fiecare

Total în bandă, baza = **89/90**. Delta negativă = acordul pe care semnalul îl ține azi.

| Semnal scos | Zi | Noapte | Total în bandă | Δ |
|---|---|---|---|---|
| **Ochii deschiși** (toți candidații „deschiși") | 49/74 | 15/16 | **64/90** | **−25** |
| Mișcarea (`motionRatio` șters) | 73/74 | 10/16 | 83/90 | −6 |
| Expunerea (egalată în serie) | 73/74 | 11/16 | 84/90 | −5 |
| Zâmbetul (egalat în serie) | 69/74 | 16/16 | 85/90 | −4 |
| Subiectul în focus (`subjectInFocus` șters) | 69/74 | 16/16 | 85/90 | −4 |
| Nivelul de lumină (`brightLevel` șters) | 72/74 | 13/16 | 85/90 | −4 |
| Stângaciul (`groupAwkwardRatio` șters) | 69/74 | 16/16 | 85/90 | −4 |
| Prezența (bonusul pus la 0) | 69/74 | 16/16 | 85/90 | −4 |
| Zonele arse (`highlightClipping` șters) | 73/74 | 16/16 | 89/90 | **0** |

Ochii deschiși sunt, de departe, semnalul care ține acordul: fără ei, acordul în bandă cade de la 98,9% la 71,1%. Zonele arse, deși variază în set (0–0,25), nu decid nicio serie la ponderea de azi (0,07) — semnal prezent, dar fără efect măsurabil pe set.

### 2b. Semnalul întărit — cât acord se mai poate câștiga

| Întărire (o singură constantă) | În bandă | În afara benzii | Regresii (din 113 cazuri) |
|---|---|---|---|
| **Zâmbetul ×2** (coeficientul din calitatea feței 0,5 → 1,0) | **90/90 (+1)** | +2 (F5-d20, F5-d30) | **0** |
| Zâmbetul ×1,5 (0,5 → 0,75) | 89/90 (+0) | +1 | 0 |
| Clipitul ×2 (penalizarea 0,24 → 0,48) | 89/90 (+0) | +4 (toate F2) | 0 |
| Zâmbet ×2 + clipit ×2 (context, nu „un semnal") | 90/90 (+1) | +6 | 0 |
| Ochii în calitatea feței ×2 (0,5 → 1,0) | 89/90 (+0) | +0 | 0 |
| Subiectul neclar scontat mai tare (0,55 → 0,35) | 89/90 (+0) | +0 | 0 |
| Privirea ×2 (ponderea 0,07 → 0,14) | 89/90 (+0) | +0 | 0 — prin construcție, vezi §3 |
| Claritatea ×2 (0,35 → 0,70) | 76/90 (**−13**) | — | multe |
| Claritatea la jumătate (0,35 → 0,175) | 90/90 (+1) | +9 (toate ratările) | 0 pe seturi — dar vezi rezerva din §4 |

Claritatea e deja la sau peste ponderea ei utilă: dublată, distruge 13 serii în bandă; înjumătățită, mătură seturile (113/113) — ambele spun același lucru despre formă, dar înjumătățirea e o recalibrare globală a semnalului dominant, nu întărirea unui semnal candidat, și e tratată separat în verdict.

---

## 3. SEMNALE CARE NU SE POT MĂSURA PE SETURI (numite, cu faptele din cod)

- **Privirea spre aparat (`avgEyeContact`)**: lipsește din ambele fixture-uri (neutru 0,5 pentru toți candidații), deci orice pondere dă aceiași câștigători — ablația lui e 0 prin construcție, nu prin merit. În producție semnalul **există și ajunge în alegere**: e măsurat la analiza nativă (`src/core/nativeAnalysis.ts:418`, media contactului vizual al fețelor cu plasă) și e pasat candidaților pe toate căile (`src/core/importPipeline.ts:804`, `src/state/store.ts:4116`, `src/workers/hashCompare.worker.ts:712`). Seturile nu-l pot judeca; ar trebui cazuri de fixture care îl poartă.
- **Compoziția (`compositionScore`)**: aceeași situație — absent din fixture-uri, prezent în candidații reali.
- **„Nimeni tăiat la margine"**: **nu există ca câmp în `GroupCandidate`** — alegerea câștigătorului nu-l vede deloc. Dar măsurarea există în producție: `bodyCroppedAtEdge` e calculat la analiza nativă din modelul de postură (`src/core/nativeAnalysis.ts:791-796`, doar la poze cu fețe și nu pe dispozitive cu memorie puțină), e stocat pe înregistrare și e folosit de motorul învățat la păstrez/resping (pondere −0,3) și de motivele de decizie — însă **niciun constructor de candidați nu-l pasează spre `pickBestInGroup`** (verificat în `src/state/store.ts:4096-4123` și `src/workers/hashCompare.worker.ts:695-718`). E singurul semnal candidat „măsurat deja, dar nefolosit în alegerea din serie". Pe seturi nu poate fi ablat (fixture-urile nu poartă câmpul), deci câștigul lui e nemăsurabil azi — nu mic, ci necunoscut.

---

## 4. VERDICTUL

**Semnalul care urcă acordul cel mai mult, dintre semnalele candidate: ZÂMBETUL.**

Forma măsurată: coeficientul termenului de zâmbet din calitatea feței (`fixedScore`, `src/core/groupSelection.ts` — termenul `0.5 * (groupSmileRatio ?? bestSmile)`) de la **0,5 la 1,0**, totul altceva neschimbat.

Cifrele lui, pe seturile reale, motorul real:
- în bandă: **89/90 → 90/90 (98,9% → 100%)** — închide singurul dezacord rămas în bandă, F12-s3 (copilul care râde);
- în afara benzii: +2 serii (F5-d20, F5-d30 — aceeași formă, zâmbet contra claritate);
- **zero regresii** pe toate cele 113 cazuri (110 serii + 3 sonde);
- forma mai slabă, ×1,5, nu ajunge: rămâne la 89/90 — pragul util e la dublare;
- familia F12 din testul de evaluare ar urca de la 7/8 la 8/8 (podeaua din `groupSelection.eval.test.ts` se ridică în același commit).

**Forma minimă de implementare:** o constantă, într-un singur loc. Zâmbetul e deja măsurat și deja pasat candidaților pe toate căile (`bestSmile` / `groupSmileRatio` din statisticile de plasă) — nu trebuie nicio măsurare nouă, nimic nativ, nimic în constructori. Singura notă de formă: cu coeficientul 1,0, calitatea feței poate depăși 1,0 (zâmbet 1,0 + ochi 0,5); termenul e plafonat doar jos (la 0) și în măsurare așa a rulat — dacă se vrea calitatea feței mărginită la 1, plafonarea sus e o schimbare separată, de remăsurat, nu de presupus echivalentă.

**Contextul cinstit, ca decizia să fie informată:**
- Penalizarea de clipit dublată (0,24 → 0,48) câștigă mai mult în afara benzii (+4, toate cazurile de ochi F2), dar **zero în bandă** — nu închide niciun dezacord ferm. Ca pas următor, după zâmbet, e măsurată la 110/113 combinat, fără regresii; rămâne o decizie separată.
- Înjumătățirea clarității (0,35 → 0,175) ia tot setul (113/113) — dar seturile au fost construite exact în jurul compromisurilor față-contra-claritate și nu conțin niciun caz care s-o pedepsească; în afara lor, claritatea e pavăza contra cadrelor cu adevărat moi (regula H1), iar câștigul ei de +9 vine integral din afara benzii, unde regula umană e declarată nefermă. Nu o recomand ca mișcare unică pe această dovadă: e o recalibrare globală care cere un set de contrapondere înainte.
- Ochii deschiși nu au nevoie de întărire (întărirea lor nu mișcă nimic în bandă) — au nevoie să nu fie slăbiți: sunt semnalul care ține 25 din cele 90 de acorduri în bandă.
- Pentru „nimeni tăiat la margine", mișcarea minimă e cablarea măsurării existente (`bodyCroppedAtEdge`) în `GroupCandidate` și în cei doi constructori, ca termen de penalizare — dar câștigul ei nu poate fi promis numeric până când fixture-urile nu primesc cazuri care poartă câmpul. Recomandarea: întâi cazurile în set (din serii reale ale lui Alin, unde cadrul tăiat a pierdut), apoi ponderea se măsoară ca aici.

---

## Limite declarate

Seturile sunt sintetice, la nivel de semnale: verdictul măsoară regula de alegere pe semnalele declarate, nu dacă detectoarele produc acele semnale pe poze reale. Categoria „fără oameni" are n=1 în bandă — nicio concluzie nu se sprijină pe ea. Calea măsurată e cea a utilizatorului nou (fără scor învățat); la un utilizator antrenat, amestecul cu `aiScore` poate mișca alegerile în ambele sensuri și nu e acoperit de seturi.
