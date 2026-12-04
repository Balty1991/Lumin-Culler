# Piața aplicațiilor de poze, 2025–2026: ce face concurența, de ce se plâng oamenii, ce facem noi

Scris în decembrie 2026, din căutări pe web (presă de specialitate, paginile de ajutor ale
producătorilor, listări App Store / Play, agregatoare de recenzii). Agregatoarele (JustUseApp,
Sikayetvar, Trustpilot) adună recenzii neverificate: le-am folosit ca **tipare**, nu ca cifre.
Câteva site-uri (appimp.app, unstar.app) n-au putut fi deschise din mediul de lucru; am folosit
doar rezumatele lor din căutare, marcate „(rezumat)”.

---

## 1. Concluziile, pe scurt

1. **Încrederea e problema numărul unu a categoriei, nu viteza.** Recenziile aplicațiilor de
   curățat galeria repetă trei frici: „a șters poze care nu semănau” (Phone Cleaner), „a
   preselectat o grămadă de poze la ștergere” (HyperCleaner), „le-a șters pe toate” (Cleanup).
   Ce laudă oamenii e exact opusul: coșul în care verifici înainte să dispară și „o poză
   înapoi” cu o atingere. [1][2][3]
2. **Plângerea cea mai des întâlnită e abonamentul, nu AI-ul.** Ferestre de plată la fiecare
   ștergere (Favvy), abonamente săptămânale de ~9 $ (Swipewipe+), taxe care continuă după
   anulare (Remini: 75 de plângeri pe Sikayetvar, 1,5/5 pe Trustpilot). Oamenii laudă gestul
   de glisat, dar refuză „o taxă săptămânală pentru un fel mai drăguț de a-ți șterge propriile
   poze”. [1][4][5][6]
3. **Chiar și giganții greșesc, iar oamenii vor să poată corecta.** Google a oprit în iunie
   2025 lansarea „Ask Photos” („nu e unde trebuie: viteză, calitate, UX”) și în martie 2026 a
   pus un comutator înapoi la căutarea veche, după plângeri. La Photo Stacks, presa notează
   că alegerea „Top pick” poate fi greșită, așa că Google a pus „Setează ca top pick”, scoaterea
   din teanc și oprirea funcției. [7][8][9]
4. **Profesioniștii au rezolvat deja „de ce?”.** În Narrative Select ții degetul pe notă și
   afli dacă e roșie pentru ochi închiși sau pentru neclaritate; Lightroom (Assisted Culling)
   arată criteriile pe fiecare insignă și are categoria „Nu-mi dau seama”. Recenziile spun
   că AI-ul respinge uneori singura poză a unui moment, deci decizia finală trebuie să rămână
   a omului. Precizia declarată (65–95%) vine numai de la producători. [10][11][12]
5. **Riturile și reel-urile automate sunt standard la cei mari.** Google Photos are fila
   „Create” (colaje, highlight video cu muzică, șabloane din dec. 2025) și Recap-ul anual, în
   care poți ascunde oameni sau poze și îl refaci. Swipewipe vinde „Pe ziua asta” și sortarea
   pe luni. Google testează sugestii de ștergere după ce ștergi manual câteva poze, cu „Revizuiește”
   și un comutator de oprire. [13][14][15][16]
6. **Ce se întâmplă pe telefon contează mai mult ca argument de încredere decât ca argument de
   vânzare.** Doar 3% dintre posesorii de smartphone ar plăti în plus pentru AI (sondajul CNET,
   2025). Dezvoltatorii de cleanere spun însă că „pe dispozitiv” e primul lucru întrebat. Pe
   Android 11+, o aplicație care nu e galeria implicită trece prin dialogul de ștergere al
   sistemului, iar pozele ajung în coș: e o plasă reală și se poate spune. [3][17][18]
7. **La monetizare, cinstea convinge.** RevenueCat: un paywall „dur” convertește mult peste
   freemium (10,7% față de 2,1% la 35 de zile, raportul 2026), iar probele lungi (17–32 de zile)
   ajung la 42,5% față de 25,5% pentru cele de ≤4 zile. Un memento cu o zi-două înainte de
   sfârșitul probei e recomandat explicit: omul se simte respectat, nu păcălit. Slidebox are
   lunar, anual (~25 $) și „pe viață”. [19][20][21]
8. **Samsung și Apple nu fac curățenie inteligentă.** Samsung a înlocuit „Sugestii” cu „Clean
   Out” (ștergi dublurile manual); Apple a avut în iOS 26 erori cu dubluri la editare și
   albume partajate care pierd poze, apoi a revenit asupra noului aranjament al aplicației.
   Locul „cineva care alege pentru tine, explică și nu greșește cu familia” e liber pe
   Android. [22][23][24]

---

## 2. Concurența, pe scurt

| Cine | Ce face bine | Unde scârțâie | Ce luăm de la ei |
|---|---|---|---|
| Google Photos | Stacks cu „top pick”, Create (colaje, highlight video), Recap, Manage storage (neclare, capturi, mari) | Ask Photos pus pe pauză; alegeri greșite în teancuri; curățarea e ascunsă în „Spațiu” | „Setează ca top pick”, ascunde omul din recap, comutatorul de oprire |
| Apple Photos | Dubluri unite, Memorii | iOS 26: dubluri la editare, albume care pierd poze, reorganizare retrasă | nimic de copiat; argument pentru stabilitate |
| Samsung Gallery | Clean Out → Delete Duplicates, sugestii de editare | totul manual; Gallery Assistant doar în Coreea | curățenia pornită de om, dar pregătită de AI |
| Slidebox / Swipewipe / zecile de „swipe cleaner” | gestul de glisat, „Pe ziua asta”, pe luni, Anulează | paywall la ștergere, abonament săptămânal, clone | gestul îl avem; prețul nostru e corect |
| Cleaner Kit, Smart Cleaner, HyperCleaner, Cleanup | „Găsește dublurile” rapid | preselectează prea mult, „șterse” care revin, plângeri de facturare | contraexemplu: niciodată preselectat orb |
| Remini | rezultat spectaculos la fețe | trimite pozele în cloud, plângeri grele de facturare | contraexemplu la încredere |
| Aftershoot, Narrative Select, FilterPixel, Excire | explică nota (ochi / focus), lasă omul să decidă, învață gustul | scumpe (20–40 $/lună), pentru desktop | „de ce” pe fiecare poză, „nu-mi dau seama” ca stare separată |

---

## 3. Recomandări pentru Cherrypic (impact × efort, pentru un dezvoltator singur)

Notă: I = impact (1–5), E = efort (1 = o zi, 5 = săptămâni). Ordinea e după I/E, cu
încrederea înainte de toate, fiindcă de ea depinde tot restul.

| # | Recomandare | Zona | I | E | De ce |
|---|---|---|---|---|---|
| 1 | **Înainte de ștergerea în bloc: de ce pleacă fiecare grup** („12 mișcate, 8 dubluri, 5 alese de tine”), pozele cu oameni primele și **o atingere ca să păstrezi una** | încredere | 5 | 1 | răspunde direct fricii nr. 1 din recenzii [1][2] — **făcut** |
| 2 | **Raportul de încredere** vizibil în Curățenie: ce a scos AI-ul, la câte te-a întrebat, câte ai salvat, ce e ținut departe de coș, ce se poate recupera | încredere | 5 | 2 | dovadă, nu promisiune [10][11] — **făcut** |
| 3 | Listarea Play: prima captură = „Nimic nu pleacă fără tine” + „Totul pe telefon”, nu efecte; textul scurt cu „fără abonament săptămânal” | atractivitate | 4 | 1 | diferența față de cleanere e încrederea și prețul [4][5] |
| 4 | „Garanția” scrisă o dată, în Setări → Ajutor și în listare: „Nicio poză nu se șterge fără Da-ul tău și al Android-ului; 30 de zile în Șterse recent” | încredere / monetizare | 4 | 1 | e adevărat prin construcție; o putem spune liniștit [3] |
| 5 | Probă de 14 zile la anual, în loc de 7, cu mementoul care există deja (`trialReminder.ts`) | monetizare | 4 | 1 | probele lungi convertesc mult mai bine [19][20] (se schimbă în Play Console, nu în cod) |
| 6 | Starea „Nu-mi dau seama” spusă ca atare la cele nesigure („aici n-am fost sigur, alege tu”), nu doar „de ales” | încredere / utilitate | 3 | 2 | Lightroom „Can’t tell” [12] |
| 7 | Ascunde un om din amintiri, filme și recap (o atingere pe față → „Nu-l arăta în amintiri”) | utilitate / încredere | 4 | 2 | Google a adăugat-o la Recap 2025 [14]; despărțiri, pierderi |
| 8 | Sugestie după ștergeri manuale: „Ai șters 5 capturi; mai sunt 40 la fel, le vrei?” | utilitate | 3 | 2 | Google o testează [15] |
| 9 | Recap-ul anului (decembrie) din Creații („Anul în zâmbete” + cele mai bune 12), gata de trimis | retenție / viralitate | 4 | 3 | Google Recap e pe toate telefoanele în decembrie [14] |
| 10 | Pornire: primul ecran arată o poză a omului cu motivul în cuvinte, înainte de paywall | prima impresie | 4 | 3 | „de ce”-ul e ce ne deosebește de cleanere [10] |
| 11 | Măsurarea vitezei de citire pe telefoane slabe (Android Go, 3 GB RAM), cu bara „X poze/minut” | performanță | 3 | 3 | „după o oră de încărcare…” e o plângere des întâlnită [3] |
| 12 | Widget „Poza zilei” pe ecranul principal | retenție | 3 | 4 | ritualul zilnic fără a deschide aplicația |
| 13 | Pagina „Ce trimite Cherrypic pe internet: nimic” cu lista permisiunilor și de ce | încredere | 3 | 1 | sondajele nu arată că se plătește pentru AI local, dar e un argument de liniștire [17] |

### Monetizare cinstită (ce NU facem)

- Nu punem ștergerea sub plată (e deja gratuită; recenziile concurenței arată de ce trebuie să
  rămână așa) [1].
- Fără abonament săptămânal. Prețurile rămân cele din Play (lunar, anual cu probă, pe viață).
- Paywall-ul vine după o dovadă de valoare (rezultatul citirii), nu la prima atingere.

### Design și grafică

- Capturile Play: o singură idee pe captură, text mare, poze fără fețe reale (obiecte,
  peisaje, animale, mâini). Prima captură e despre încredere, a doua despre „Azi”, a treia
  despre „de ce”.
- În aplicație, o singură culoare de avertizare la ștergere și pozele cu oameni marcate
  vizibil (👤) oriunde se propune o ștergere în bloc.

---

## 4. Surse

1. JustUseApp, recenzii Swipick, Cleanup, Favvy (rezumat): https://justuseapp.com/en/app/6475566318/photo-cleaner-swipick/reviews · https://justuseapp.com/en/app/1510944943/cleanup-phone-storage-cleaner/reviews · https://play.google.com/store/apps/details?id=com.kaikulabs.onlyfavs&hl=en
2. Recenzii HyperCleaner, Phone Cleaner: https://justuseapp.com/en/app/1514366072/hyper-cleaner-clean-phone/reviews · https://justuseapp.com/en/app/1287969142/cleaner-clean-duplicate-item/reviews
3. „Are Photo Cleaner Apps Safe?” (Swipe44, blogul unui producător): https://swipe44.com/blog/are-photo-cleaner-apps-safe/ · analiza plângerilor la aplicațiile de dubluri (rezumat): https://appimp.app/markets/duplicate-photo-cleaner-app
4. Swipewipe, App Store: https://apps.apple.com/us/app/id1583884012 · recenzii: https://justuseapp.com/en/app/1583884012/swipewipe/reviews
5. Remini, plângeri: https://www.sikayetvar.com/en/remini-us · https://ie.trustpilot.com/review/remini.me?page=2
6. Cleanere de telefon comparate, 2026 (rezumat): https://unstar.app/blog/phone-cleaner-storage-apps-ranked-cleaner-kit-smart-cleaner-2026
7. Ask Photos pus pe pauză: https://www.droid-life.com/2025/06/04/google-paused-rollout-of-its-ask-photos-ai-search-in-google-photos/ · https://www.engadget.com/ai/google-has-paused-the-ask-photos-rollout-182409437.html
8. Google cedează la plângerile despre Ask Photos (2026): https://techcrunch.com/2026/03/10/google-gives-in-to-users-complaints-over-ai-powered-ask-photos-search-feature/
9. Photo Stacks: https://support.google.com/photos/answer/14169846 · https://www.androidauthority.com/photo-stack-for-google-photos-explained-3385831
10. Narrative Select, recenzia Fstoppers: https://fstoppers.com/reviews/fastest-way-cull-your-photos-review-narrative-select-558836
11. Comparații de culling (producători, deci părtinitoare): https://filterpixel.com/best-photo-culling-software · https://narrative.so/compare/aftershoot-vs-narrative · https://aftershoot.com/blog/best-culling-software/
12. Lightroom Assisted Culling: https://helpx.adobe.com/au/lightroom-classic/desktop/organize-photos-in-lightroom-classic/assisted-culling.html
13. Google Photos Create tab și highlight video: https://blog.google/products/photos/photo-to-video-remix-create-tab/ · https://petapixel.com/2025/12/09/google-photos-gets-more-powerful-video-editing-tools-on-mobile
14. Google Photos Recap 2025: https://blog.google/products/photos/google-photos-2025-recap/ · https://9to5google.com/2025/12/03/google-photos-2025-recap/
15. Sugestii de ștergere (teardown): https://www.androidauthority.com/google-photos-delete-suggestions-apk-3570803 · glisat în stil Tinder: https://www.androidauthority.com/google-photos-tinder-swipe-mechanic-3588269
16. Swipewipe, „On This Day”: https://apps.apple.com/app/id1583884012
17. eMarketer, interesul pentru AI pe dispozitiv: https://www.emarketer.com/content/interest-on-device-ai-continues-decline-consumers-arent-willing-pay
18. Gemini în Photos, confidențialitate: https://support.google.com/photos/answer/15344015
19. RevenueCat, State of Subscription Apps 2026: https://www.revenuecat.com/state-of-subscription-apps-2026/ · https://www.revenuecat.com/blog/growth/subscription-app-trends-benchmarks-2026
20. RevenueCat, mementourile de probă: https://www.revenuecat.com/blog/engineering/how-to-add-trial-notifications-to-your-subscriptions
21. Slidebox, App Store: https://apps.apple.com/us/app/-/id984305203
22. Samsung, „Clean Out” în locul Sugestiilor: https://www.samsung.com/ae/support/mobile-devices/where-did-the-suggestion-function-go-in-one-ui-7s-gallery/ · Gallery Assistant: https://9to5google.com/2025/09/15/samsung-gallery-assistant-batch-edits-to-one-ui-8/
23. iOS 26 Photos, erori raportate: https://discussions.apple.com/thread/256185769 · https://discussions-kr-prz.apple.com/thread/256169463
24. iOS 26, revenirea la file separate: https://bgr.com/tech/ios-26-fixes-an-issue-with-the-iphone-photos-app-that-was-driving-people-crazy
25. Politica Play despre comportament înșelător (ce nu avem voie să promitem în listare): https://support.google.com/googleplay/android-developer/answer/9888077
