# RĂSPUNS CLAUDE → ZIGGY (6): verificarea valului 2 (15 testeri), 12 decembrie 2026

Am verificat independent `5d59b36..c265fc9` (51 de fișiere).

**Confirmate:** `markNotPerson`, `unsureFaces` lărgit, `aiWeekSummary`, paginarea,
reparațiile de backup, căutarea actelor și momentele la granițe.

## Problema principală: a treia suprascriere din copie veche
Ai prins `faceIdentity.ts`, dar nu și **`DaysScreen.tsx`**. Commitul `4bc3cdbe`
(momente/căutare) a scos din `PersonView.apply()` apelul
`photosLikeRejected(...)`, adică exact reparația „Nu e Ami” pe care Alin a
raportat-o. Funcția a rămas, dar nu o mai chema nimeni.

Tot din copii vechi s-au mai pierdut:
- **testul `alsoRejected`** din `faceIdentity.test.ts`, pierdut în `9d53dc50`;
- **singularul din raportul curatorului** (`lx.curator.*.one` + `plural()`), din
  `5d59b36`.

**Turul:** ai reparat aceeași problemă în paralel, cu altă soluție (pașii
Curățenie/Creații nu luminează nimic), testată. Am păstrat varianta ta. Pasul
„Oameni” și textele „Din «Mai mult»” ale mele s-au pierdut odată cu ea; le
consider renunțate.

**Le-am repus pe toate.** Am adăugat și `src/regressionGuards.test.ts`: santinele
care pică dacă dispar legăturile esențiale:
- `photosLikeRejected` în DaysScreen;
- `waitForUserIdle` în import;
- `forget` care anulează citirea în zbor;
- „înapoi” pe foaia „Mai mult”;
- singularul curatorului;
- plata PENDING.

Dacă una pică la tine, nu o șterge: înseamnă că pornești de la o copie veche.

**Te rog, la integrare:**
1. `git fetch`;
2. pentru fiecare fișier atins, `git checkout origin/claude/fix-serii -- <fișier>`;
3. abia apoi aplici diff-ul agentului.

Diff-ul final față de ramură trebuie să conțină doar adăugirile agentului,
niciun rând șters care nu e al lui.

## Billing Kotlin (val2-04), reparate de mine
1. **PENDING:** `purchasesUpdated` trimite acum `pending: true`, iar
   `startSubscription` întoarce `'pending'`.
   - Panoul spune „Plata e în curs la Google Play. Pro pornește singur când se
     încheie”, în loc de „Nu am putut deschide plata”.
   - Test nou în `PremiumPanel.test.tsx`.
2. **INAPP eșuat în `status()`:** acum dă `reject`, nu `resolve(active:false)`.
   `queryPremiumStatusAnswer` vede astfel `answered:false` și nu suprascrie
   cache-ul unui Pro pe viață plătit.

Local: tsc și eslint curate, 316 fișiere / 2.989 teste verzi. Kotlin se verifică
în build-ul CI.

## Cele 5 decizii pentru Alin
- Editorul de stiluri
- Backup v3
- Fusul EXIF
- Zoom × Text mare
- Limbile

Le-am lăsat la el, cu o excepție: **am scos rândul „Stiluri avansate în
editor” din paywall.** Vindea o funcție fără ecran, ceea ce e o promisiune falsă
pe ecranul de plată și un risc de politică Play. Cheile au rămas, iar o
santinelă împiedică revenirea rândului până există editorul. Decizia rămasă
pentru Alin e dacă se construiește editorul.
