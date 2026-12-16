# Checklist publicare pe Google Play

Ghid concret pentru a duce Lumin Culler Pro de la "cod care merge" la "aplicatie live
pe Play Store". Impartit in ce e deja gata (facut de Claude in repo) si ce ramane de
facut manual de tine (necesita contul tau Google/Play Console, decizii de business,
sau artefacte pe care nu ai voie sa le generezi/tii altundeva decat la tine).

## Deja gata in repo

- **Icon aplicatie**: `public/icon-*.png` + iconitele native Android (`android/app/src/main/res/mipmap-*`) — deja generate, nu sunt placeholder-uri Capacitor.
- **Manifest PWA**: `vite.config.ts` (VitePWA) — nume, descriere, culori, iconite.
- **Configurare de semnare release**: `android/app/build.gradle` citeste automat `android/app/keystore.properties` daca exista (vezi `keystore.properties.example` din acelasi folder pentru cum il generezi). Fara acel fisier, build-ul de release ramane nesemnat ca inainte — nu strica nimic pana esti gata.
- **Politica de confidentialitate**: `public/privacy-policy.html`, publicata automat la fiecare push pe `main` (workflow-ul existent `Build & Deploy`) la adresa:
  `https://balty1991.github.io/Lumin-Culler/privacy-policy.html`
  Verifica manual ca link-ul chiar functioneaza dupa urmatorul deploy, inainte sa-l pui in Play Console.
- **Fara tracking/reclame**: aplicatia nu are SDK-uri de analytics/publicitate — simplifica mult raspunsurile din formularul "Data Safety" (mai jos).

## Ce trebuie sa faci TU (nu poate face Claude pentru tine)

### 1. Cont Google Play Console
- [play.google.com/console](https://play.google.com/console) — taxa unica **25 USD**.
- Verificare de identitate (poate dura cateva zile pentru conturi noi) — fa asta cat mai devreme, e pe drumul critic.

### 2. Genereaza cheia de semnare (keystore) — CRITIC, ireversibil
- Ruleaza **local, pe calculatorul tau** (nu intr-un mediu temporar/cloud):
  ```
  keytool -genkey -v -keystore lumin-culler-release.jks -alias lumin-culler -keyalg RSA -keysize 2048 -validity 10000
  ```
- **Fa imediat backup** al fisierului `.jks` + parolelor (manager de parole + o copie separata, offline). Daca il pierzi si nu ai activat Play App Signing, nu mai poti niciodata publica o actualizare la aceeasi aplicatie — doar o listare noua, fara review-urile/istoricul actual.
- La primul upload in Play Console, accepta **Play App Signing** (Google pastreaza o copie securizata a cheii de semnare finala) — reduce riscul de mai sus.
- Completeaza `android/app/keystore.properties` (copie din `.example`) cu caile/parolele reale — fisierul e deja in `.gitignore`, nu ajunge niciodata in GitHub.

### 3. Build de productie (.aab)

**Optiunea recomandata — automat prin GitHub Actions** (`.github/workflows/release-android.yml`, deja in repo), fara sa instalezi Android Studio local:
1. In acest repo, Settings → Secrets and variables → Actions, adauga 4 secrete: `ANDROID_KEYSTORE_BASE64` (rezultatul din `base64 -w0 lumin-culler-release.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
2. Actions → "Build signed Android release" → Run workflow (sau push un tag `v1.0.0`).
3. Descarci `.aab`-ul din artifacts-urile rularii (pastrat 90 de zile) si-l urci direct in Play Console.

**Optiunea locala** (daca ai deja Android Studio):
```
npm run build
npx cap sync android
cd android && ./gradlew bundleRelease
```
Rezultatul (`android/app/build/outputs/bundle/release/app-release.aab`) e fisierul pe care-l urci in Play Console.

### 4. Assets grafice pentru fisa Play Store
- **Feature graphic**: 1024×500 px — gata generat, `store/feature-graphic.png` (foloseste iconita si paleta reala a aplicatiei). Verifica-l vizual inainte sa-l urci, il poti regenera/ajusta oricand.
- **Screenshot-uri telefon**: gata 5, in `store/screenshots/` — din aplicatia instalata (fara interfata browserului), cu poze fara continut personal. Acopera minimul de 2 cerut de Play Console; poti adauga altele daca vrei sa arati si alte ecrane (Persoane cunoscute, Statistici etc.).
- Optional: screenshot-uri tableta, video demo.

### 5. Fisa aplicatiei (Store listing)
- Titlu, descriere scurta si lunga (RO + EN) — gata scrise in `docs/PLAY_STORE_LISTING_CHERRYPIC.md`, gata de copiat in Play Console.
- Categorie: **Fotografie**.
- Email de contact: foloseste-l pe cel real de business, nu neaparat cel personal.
- URL politica de confidentialitate: link-ul de mai sus.

### 6. Formularul "Data Safety" (obligatoriu, Google verifica manual)
Pe baza a ce chiar face aplicatia (vezi `public/privacy-policy.html`):
- **Colectare date**: NU colectezi/transmiti date catre servere — totul e procesat si stocat local pe dispozitiv.
- **Poze**: procesate local, nu sunt incarcate.
- **Date faciale ("persoane cunoscute")**: declara-le ca informatie sensibila procesata **doar local, niciodata transmisa** — Google Play e strict aici, raspunde cu atentie, nu bifa "nu se aplica".
- **Permisiuni și Data safety**: sursa unică e `docs/PLAY_STORE_LISTING_CHERRYPIC.md` (tabelul „Verificare permisiuni” și secțiunea „Data safety”), recitită din `android/app/src/main/AndroidManifest.xml` la fiecare versiune. Lista veche „cinci permisiuni” de aici era depășită (azi sunt 11 în manifest + BILLING) și a fost scoasă.
- Daca in viitor adaugi sincronizarea prin GitHub (sau alt cloud), formularul trebuie actualizat ATUNCI, inainte de urmatorul update — sa reflecte ca acele date (setari + model AI, fara nume/poze) pot fi transmise optional, la cererea utilizatorului.

### 7. Content rating questionnaire
Completezi un chestionar standard Google (violenta/continut adult/etc.) — pentru o aplicatie de organizare foto, ar trebui sa iasa ratingul cel mai permisiv ("Everyone"/"3+"), dar raspunde onest la fiecare intrebare.

### 8. Track de testare inainte de productie
Recomandat: **Internal testing** (cativa testeri, tu insuti) → **Closed testing** (grup mai larg, cateva zile/saptamani) → **Production**. Nu trece direct la productie fara sa fi rulat macar internal testing pe un telefon real.

### 9. Monetizare — DECISA SI IMPLEMENTATA

Sectiunea asta era scrisa ca o decizie inca neluata ("inainte de a scrie cod de
billing"). Intre timp codul exista si e complet, deci mai jos e ce e chiar in
aplicatie, nu variante de ales.

**Modelul ales: freemium, cu plafon pe IESIRE, nu pe intrare.**
Triajul e gratuit si nelimitat — import, scor AI, sortare, grupare, comparare
serii, oricate poze. Se plateste pentru ce faci cu rezultatul:

| Ce | Gratuit | Premium |
|---|---|---|
| Poze scoase din aplicatie (exportate **sau** sterse din telefon) | 150 la fiecare 30 de zile (fereastra glisanta) | nelimitat |
| Persoane recunoscute inrolate | 1 | oricate |
| Predare Lightroom (XMP), plansa de contact, dosar privat | — | da |
| Recap lunar, prezentare, calatorii | — | da |
| Sugestia de combinare a doua cadre | — | da |

Numerele traiesc in `src/core/entitlement.ts` (`FREE_PHOTOS_PER_MONTH`,
`FREE_ENROLLED_PERSONS`) — se schimba acolo, intr-un singur loc.

**Ce e deja scris:**
- `android/.../plugins/BillingPlugin.kt` — Play Billing scris de mana
  (status/price/subscribe + confirmarea achizitiei, fara care Google
  ramburseaza automat in 3 zile).
- `src/core/billing.ts` + `src/core/entitlement.ts` — puntea si cache-ul local.
- `src/ui/PremiumPanel.tsx` — cele trei stari (abonat / cumparabil / in curand)
  si butonul de restaurare a achizitiei.

**Regula care tine tot modelul, si care nu trebuie stricata:** nimic nu se
blocheaza cat timp nu exista o cale reala de plata pe dispozitiv (vezi
`isPurchasable()`). Pe web/PWA, si pe orice build in care produsul nu e inca
publicat in Play Console, plafoanele doar informeaza. Un plafon care opreste
utilizatorul fara sa-i dea cum sa treaca de el nu e freemium, e un perete.

**Ce a mai ramas de facut, si e in AFARA codului:**

> **Corectat 16 dec. 2026 (raportul Muse val 1: R11, R14, R18).** Ce e mai jos
> are prioritate fata de punctele vechi 1–7 cand se contrazic.
>
> - **Trei produse, cu ID-urile exacte din cod** (nu se redenumesc):
>   `lumin_premium_monthly` (abonament lunar), `lumin_premium_yearly`
>   (abonament anual) si `cherrypic_pro_forever` (produs **unic**, nu abonament:
>   Play Console → Produse in aplicatie). `lumin_premium_lifetime` e vechiul ID,
>   recunoscut doar pentru cine l-a cumparat deja; nu se mai creeaza.
> - **Perioada de proba se pune pe planul ANUAL**, nu pe lunar: aplicatia
>   impinge anualul ca plan recomandat, iar butonul scrie singur „Începe
>   gratuit — apoi …” cand Play trimite oferta. Pe lunar, fara proba.
> - **Profilul de plati** (Play Console → Configurare → Profil de plati) trebuie
>   creat si verificat INAINTE de produse; fara el, abonamentele nu se pot
>   activa si `price()` intoarce gol.
> - **Testare inchisa obligatorie pentru conturile personale noi:** minim
>   **12 testeri** inscrisi continuu **14 zile** pe closed testing, inainte ca
>   butonul de acces la productie sa se deblocheze. Porneste-o cat mai devreme;
>   e pe drumul critic.
> - **Declaratii in Play Console → Continutul aplicatiei:**
>   - *Permisiuni pentru poze si videoclipuri* (READ_MEDIA_IMAGES si
>     READ_MEDIA_VIDEO): aplicatia e un manager de galerie; acces larg ca functie
>     de baza. Atasezi un video scurt: importul, sortarea, stergerea in cos.
>   - *Servicii in prim-plan* (`foregroundServiceType="dataSync"`,
>     `BackgroundAnalysisService`): analiza locala a pozelor importate, pornita
>     de om, cu notificare vizibila. Video scurt cu notificarea in timpul
>     importului.
> - Fisa de magazin e `docs/PLAY_STORE_LISTING_CHERRYPIC.md` (nu
>   `PLAY_STORE_LISTING.md`, care nu mai exista), doar RO si EN.
1. In Play Console, un abonament cu ID-ul **`lumin_premium_monthly`** (exact
   acesta — vezi `monthlyId` in BillingPlugin.kt), cu cel putin un plan de
   baza activ. Fara el, `price()` intoarce gol si butonul de cumparare nici nu
   se afiseaza.
2. **`lumin_premium_yearly`** — al doilea abonament, tot cu un plan de baza
   activ, facturat anual. Codul il cauta deja si arata singur cele doua carduri
   de plan, cu eticheta de economie calculata din preturile REALE primite de la
   Play (vezi `core/premiumPlans.ts`). Cat timp nu exista, aplicatia se
   comporta exact ca inainte, cu un singur plan — nu e nimic de schimbat in cod
   in ziua in care il creezi.
   - Pretul anual pe care il pui decide singur eticheta: sub ~5% economie fata
     de 12 luni, aplicatia n-o mai afiseaza deloc (o reducere de rotunjire nu e
     o oferta). Reperul obisnuit e 2 luni gratuite, adica 10 x pretul lunar.
3. Optional, dar e cea mai ieftina crestere de conversie: pe planul de baza
   ANUAL (corectat dec. 2026; vezi nota de mai sus), o **oferta cu perioada de proba** (Play Console → abonament → plan de
   baza → Adauga oferta → Free trial). Nu cere nicio linie de cod: aplicatia
   citeste faza gratuita si scrie singura "primele 7 zile gratuite" pe card si
   "Începe gratuit — apoi ..." pe buton. Play trimite oferta doar conturilor
   eligibile, deci un fost abonat nu o primeste a doua oara.
4. Build **semnat cu cheia de release**, incarcat macar pe internal testing.
   Play Billing nu raspunde niciodata unui APK de debug instalat cu adb.
5. Contul de test adaugat ca **licensed tester** in Play Console.
6. ~~In fisa din Store: mentionarea explicita a abonamentului in descriere.~~
   GATA in `docs/PLAY_STORE_LISTING_CHERRYPIC.md`, in ambele limbi: sectiunile "CE E
   GRATUIT" (RO) si "FREE AND PREMIUM" (EN) spun ce e gratuit, ce aduce
   Premium, ca se reinnoieste automat si cum se anuleaza. Randul asta a ramas
   invechit dupa ce textele au fost scrise, si m-a pacalit si pe mine o data —
   verifica fisa, nu lista.
   Ce ramane de completat DOAR in Play Console (nu exista in repo): sectiunea
   de preturi a abonamentelor. Fisa nu scrie o cifra intentionat — pretul se
   vede in aplicatie, in moneda contului, exact cum il intoarce Play.
7. De testat pe device, in ordinea asta: cumparare → repornire aplicatie
   (abonamentul trebuie sa persiste) → "Am deja abonament — restaureaza" pe o
   instalare curata → anulare din Play (dupa expirare, aplicatia trebuie sa
   revina la gratuit singura, la prima pornire cu retea). Cu doua planuri, de
   verificat si ca butonul cumpara EXACT planul bifat, si ca trecerea de pe
   lunar pe anual (upgrade din Play) lasa abonamentul activ.

## Ordinea recomandata

1. Cont Play Console (verificarea de identitate poate dura — porneste-o primul).
2. Keystore + build de productie functional local.
3. Internal testing pe un telefon real — prinde bug-urile reale de packaging inainte de orice altceva.
4. Assets grafice + fisa Store + Data Safety + content rating.
5. Monetizare: codul e scris (vezi 9) — mai raman configurarea produsului in Play Console, un build semnat si testarea fluxului pe device.
