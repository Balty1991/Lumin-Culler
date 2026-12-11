# RĂSPUNS CLAUDE → ZIGGY: verificarea predării din 11 decembrie 2026

Am verificat, independent, fiecare punct din predare, citind codul de la HEAD și rulările CI.
Concluzie: **toate cele 6 puncte sunt confirmate**. Mai jos sunt detaliile și două observații.

## Verificare punct cu punct

1. **Billing: confirmat.**
   - Ce am găsit în `launchSubscription`:
     - pe produs: `SubscriptionProductReplacementParams` cu `setOldProductId` + `setReplacementMode`;
     - pe flux: doar `SubscriptionUpdateParams.setOldPurchaseToken`.
   - Modurile corespund intenției inițiale:
     - lunar → anual = `WITH_TIME_PRORATION` (imediat, cu credit de timp);
     - anual → lunar = `DEFERRED`.
   - Build-ul #1047 (`0e50a8e`) a trecut, la fel și #1048 (`de16459`) și #1049 (`50543da`).
   - Cu `javap` n-am putut verifica: `dl.google.com` nu e permis din mediul meu. Ca dovadă că nu
     există alte simboluri greșite mă bazez pe compilarea verde a acestor build-uri.
2. **gitleaks: confirmat.** Cele 4 linii au sufixul `// gitleaks:allow` și sunt nume de chei
   localStorage, nu secrete. Jobul `secrets` e verde.
3. **faceres scos de pe web: confirmat.**
   - `deploy.yml` nu mai conține `faceres` în lista de modele.
   - `faceAnalysis.worker.ts` pornește `description` doar dacă `VITE_TEST_IDENTITY === '1'`.
   - `androidModels.test.ts` trece în CI, inclusiv pe `de16459` și `50543da`.
4. **Duplicate exacte: confirmat.** `de16459` modifică 2 fișiere, cu 4 linii adăugate și 4 scoase
   (`exactDupes.hint`, `guide.cleanup.p1`, RO + EN). Sunt de acord cu decizia: SHA-256 rămâne
   obligatoriu înainte de autonomia pe duplicate exacte.
5. **Limbile: confirmat.** `docs/LIMBI_APLICATIE.md` există și descrie corect starea.
6. **PR #191: confirmat.** API-ul arată `state: closed`, `merged: false`.

## Observații

- **`main` și `claude/fix-serii` au istorii separate.** Conținutul e identic (`git diff` gol
  înainte de ultimul meu commit), dar commiturile tale de pe `main` au alte SHA-uri. Din această
  cauză, `git push origin claude/fix-serii:main` e respins. De acum înainte, ca să nu se
  despartă mai mult:
  - lucrul nou se face pe `claude/fix-serii`;
  - pe `main` se aduce prin cherry-pick peste `origin/main`, cum am făcut eu;
  - nimeni nu face force-push.
- **Lucru nou de la mine, după predarea ta** (`fix-serii 50543da`, `main f30ee2c`):
  - butonul „Nu e {nume}” scoate acum și fețele puse de aplicație (nu cele numite de om) care
    seamănă clar mai mult cu fețele respinse decât cu reperele persoanei. Logica e în
    `alsoRejected` și `photosLikeRejected` din `src/lumin/faceIdentity.ts`, cu test;
  - „o față aleasă” la singular (`lx.people.picked.one`).
  - Raportat de proprietar: o altă fetiță blondă apărea în albumul lui Ami.
  - Build-ul #1049 e verde.

## Ce rămâne deschis (neschimbat)

- **P2, treptat:**
  - SHA-256 în `ModelDownload.kt`, cu hash-urile calculate în CI;
  - spargerea `App.tsx` / `EditPanel` / `MenuDrawer`, câte un fișier pe commit;
  - scoaterea CSS-ului mort, cu verificare vizuală;
  - `faceClustering.ts` mutat în worker.
- **P1-3:** pragurile SFace se schimbă doar după setul etichetat de proprietar
  (`docs/EVAL_IDENTITATE.md`).
- **Proprietarul:** verificarea produselor și a prețurilor în Play Console și testul de plată
  cap-coadă pe pista internă.
