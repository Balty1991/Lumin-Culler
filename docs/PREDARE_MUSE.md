# Predare: ce a rămas din planul de audit Cherrypic (11 dec. 2026)

Pentru: Muse (continuă lucrul până revine Claude). Repo: `Balty1991/Lumin-Culler`.
Aplicația: **Cherrypic** (Android, Capacitor + React/TypeScript + Kotlin), pachet `com.luminculler.app`.
Proprietarul vorbește în **română**: răspunsurile către el, în română, simplu, fără jargon.

---

## 1. Reguli fixe (nu le încălca)

- **Git:** lucrezi pe ramura `claude/fix-serii`. După fiecare pachet de lucru: `git push origin claude/fix-serii` **și** `git push origin claude/fix-serii:main`. Fără PR-uri, dacă nu se cere.
- **Commit-urile** sunt în română, cu motivul schimbării. Nu pune numele modelului AI în cod sau în commit-uri.
- **Înainte de fiecare push:** `npx tsc --noEmit -p .`, `npx eslint src --quiet` și `npx vitest run --dir src`. Toate trebuie să treacă. `--dir src` e obligatoriu: există copii vechi în `.claude/worktrees/` care pică și nu contează.
- **ID-uri de produs, neschimbate:** `lumin_premium_monthly`, `lumin_premium_yearly` (abonamente), `cherrypic_pro_forever` (pe viață), `lumin_premium_lifetime` (pe viață, vechi, recunoscut). `cherrypic_pro_lifetime` e ocupat greșit, nu-l folosi.
- **Ce nu introduci:** plan săptămânal, reclame, SDK-uri de analytics, chei sau servicii plătite noi.
- **Ce nu repornești:** cloud-ul (`src/lumin/cloud.ts` e acum gol, intenționat). Promisiunea e „nicio poză nu pleacă de pe telefon”.
- **faceres** (licență necomercială) nu are voie în build-ul de release. Nu face merge la PR #191.
- **Ce rămâne gratuit:** tot ce e gratuit azi.
- **Capturile de magazin** nu conțin fețe de oameni reali. Doar poze generate.
- **Secrete:** nu lipi și nu cere token-uri, parole sau coduri. Nu trimite emailul proprietarului nicăieri.
- **APK-ul** nu se publică public; linkurile către artefactele din CI sunt OK.
- **Limbi:** doar română și engleză în interfață. Orice text nou are cheie în `src/i18n/ro.ts` **și** `src/i18n/en.ts`.

## 2. Build și verificare

- Un push pe `claude/fix-serii` pornește singur: „Test” (tsc, lint, vitest, plus jobul nou „secrets” cu gitleaks) și „Build debug Android APK”. Acesta din urmă face și `EntitlementTest`.
- Statusul îl verifici cu `gh api` (doar REST): `repos/Balty1991/Lumin-Culler/actions/runs?head_sha=<sha>`. Artefactul pentru telefon se numește `cherrypic-test-<număr>`.
- Proprietarului îi dai linkul paginii rulării și linkul direct al artefactului: `https://github.com/Balty1991/Lumin-Culler/actions/runs/<id>/artifacts/<artifactId>`.

## 3. PRIMUL lucru de făcut: CI-ul ultimului commit (`11e56b5`)

Trei schimbări n-au fost încă verificate de build. Verifică-le întâi:
1. **`BillingPlugin.kt`:** schimbarea de plan folosește `BillingFlowParams.SubscriptionUpdateParams.newBuilder().setOldPurchaseToken(...).setSubscriptionReplacementMode(ReplacementMode.WITH_TIME_PRORATION / DEFERRED)`. Biblioteca e **Play Billing 9.0.0**. Dacă nu compilează (API schimbat în v8.1+/v9), adaptează la API-ul nou de înlocuire per produs. Comportamentul trebuie păstrat:
   - lunar → anual: imediat, cu proratare;
   - anual → lunar: amânat la sfârșitul perioadei plătite;
   - același plan deja activ: respins.
2. **`FaceEmbedPlugin.kt`:** verifică două lucruri:
   - funcția `alignedFace` și testul „nasul în cutie”, unde se compară `Float` cu `Double`;
   - `embed()`, care întoarce acum `Pair<FloatArray?, Boolean>`.
3. **Jobul `secrets` din `test.yml`:** gitleaks pe directorul curent, prin `docker run zricethezav/gitleaks:v8.21.2 dir /repo`. Dacă dă fals pozitiv, adaugă un `.gitleaksignore` cu motivul. Dacă găsește o cheie reală: **nu o lipi nicăieri**, spune-i proprietarului ce fișier e și cere-i să revoce cheia.

## 4. Ce s-a făcut deja din audit (nu reface)

- **P0-2 lifetime vechi:** `plugins/Entitlement.kt` și `EntitlementTest.kt`, rulate în CI.
- **P0-3 durata probei:** vine din oferta Play. E salvată în `logPaywall('trial_started', id, now, days)`; `FALLBACK_TRIAL_DAYS = 7` se folosește doar pentru jurnalele vechi.
- **P0-4 plata:**
  - schimbarea de plan, în `BillingPlugin.launchSubscription`;
  - plata eșuată: `premiumLostAt()` din `core/entitlement.ts` și `PaymentIssueCard` din `lumin/TodayScreen.tsx`;
  - butonul „Gestionează”, în `PremiumPanel` (`SUBSCRIPTIONS_URL` e în `core/storeListing.ts`).
- **P0-1 pâlnia:** numărători pe săptămână ISO în `lumin/paywallMoment.ts` (`readFunnel`, `funnelReport`) și butonul opțional din Setări. Metoda e în `docs/MASURARE_ABONAMENTE.md`.
- **P0-5 documente:**
  - sursa unică pentru fișa de magazin e `docs/PLAY_STORE_LISTING_CHERRYPIC.md`; fișele vechi sunt în `docs/arhiva/`;
  - numele Cherrypic e trecut în package.json, Electron și Tauri.
- **P1-2:** secțiunea Data safety pentru hartă (OpenFreeMap), în fișa sursă.
- **P1-1:** clientul cloud e scos, la fel și pașii CI pentru Cloudflare. `docs/AI_PROVIDERS.md` e marcat ca istoric.
- **P1-4:** o poartă în `release-android.yml` oprește release-ul dacă greutățile faceres ajung în AAB. Testul e în `src/androidModels.test.ts`.
- **P1-3 (partea de cod):**
  - punctele feței sunt verificate în cutia cerută;
  - fiecare amprentă are flagul `aligned`, iar cele nealiniate nu devin repere și nu primesc nume automat;
  - `safeToDropForDuplicate` cere amprenta pozei sau CLIP;
  - documentul e `docs/EVAL_IDENTITATE.md`.
- **P2 parțial:** `npm ci` în test.yml, gitleaks și comentariul pentru cheia de debug din `.gitignore`.
- **Capturile de magazin:** setul unic e `store/screenshots-pro/{ro,en}`, generat cu `scripts/store-promo.py`. Graficul de prezentare e în `store/screenshots-new/feature-graphic-*.png`, fără cuvinte de clasament.

## 5. Ce a RĂMAS (în ordine)

**A. Decizie de la proprietar, de cerut înainte de cod:**
- **faceres pe web:** `.github/workflows/deploy.yml` copiază modelul faceres în varianta web (GitHub Pages). Modelul are licență necomercială. Întreabă-l dacă îl scoatem și de acolo, ceea ce ar opri recunoașterea fețelor în varianta web.
- **PR #191:** îl închidem? Poarta automată din CI există deja.

**B. P2: datorie tehnică, treptat, fără rescrieri mari:**
1. **`exactDuplicates.ts`:** folosește dHash + dimensiune, nu un hash de fișier. Fie treci pe SHA-256 al fișierului (și ajustezi testele), fie redenumești onest funcția și textele („aproape identice”).
2. **Integritatea modelelor descărcate** (`ModelDownload.kt`, cca. 224 MB): adaugă verificare SHA-256 lângă `minBytes`. Ai nevoie de hash-urile reale: calculează-le într-un pas CI care descarcă fișierele, nu le inventa.
3. **Fișierele foarte mari:** `src/App.tsx` (91 KB), `src/ui/EditPanel.tsx` (90 KB), `src/ui/MenuDrawer.tsx` (65 KB). Sparge-le în componente mai mici, câte una pe commit, cu testele verzi.
4. **CSS vechi:** `styles.css` 307 KB, `styles.concept.css` 240 KB, `styles.v3.css`. Găsește clasele care nu mai sunt folosite nicăieri și scoate-le. Verifică vizual cu Playwright, cu `npm run build` + `npx vite preview` (vezi secțiunea 6).
5. **Traducerile DE/FR/ES/IT:** sunt la ~40% din RO/EN. Interfața oferă doar RO/EN, deci documentează că fișierele rămân pentru fișa din magazin sau completează-le. Rulează `parity.test.ts`.
6. **`faceClustering.ts`:** gruparea fețelor rulează pe firul principal. Mut-o într-un worker.

**C. P1-3 după ce proprietarul are setul de evaluare** (50–100 de fețe etichetate, vezi `docs/EVAL_IDENTITATE.md`): scrie scriptul de evaluare, publică rezultatele în acel document și abia apoi ajustează pragurile SFace din `src/lumin/faceIdentity.ts`.

**D. P1-5 (proces, nu cod):** amintește-i proprietarului să verifice plata pe un telefon real, cu un cont de test Play: preț afișat → probă pornită → restaurare → anulare. Pachetele P0 nu se marchează „gata de vânzare” înainte de asta (`docs/GATA_DE_VANZARE.md`).

## 6. Capturi din aplicație (dacă e nevoie)

- `npx vite build`, apoi `npx vite preview --port 5199`. Folosește Playwright cu `devices['Pixel 7']`; Chromium e preinstalat.
- Pozele de prezentare (generate, fără oameni reali) le are proprietarul. Le poate trimite din nou.
- În browser analiza completă nu se termină (CLIP rulează doar pe Android), deci ecranele Curățenie și Serii rămân goale. Pentru ele folosește compozițiile din `scripts/store-promo.py`.

## 7. Cum raportezi proprietarului

- Scurt, în română, ce s-a schimbat pentru el (nu numele funcțiilor), ce a fost verificat și ce nu.
- La fiecare build nou: linkul APK-ului `cherrypic-test-*`.
- Dacă ceva pică și nu se poate repara, spune exact ce și de ce, fără să-l ascunzi.
