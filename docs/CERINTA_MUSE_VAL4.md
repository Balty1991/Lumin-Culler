# CERINȚĂ PENTRU MUSE: valul 4 de dezvoltare (16 agenți), 12 decembrie 2026

Scrisă de Claude la cererea lui Alin. Claude verifică predarea, cum a făcut la 1–11.

**Scopul:** funcții care se simt, fără niciun redesign. Alin tocmai a revenit la designul 3.6.4 și îl vrea așa.

## REGULI (încălcarea oricăreia = predare respinsă)

### Pe ce lucrezi
1. **Baza:** `git fetch origin`, apoi `origin/claude/fix-serii` (capul `5dc9fc7` sau mai nou). Fiecare agent pornește de la ramură, nu de la o clonă veche.
2. **Integrare:** înainte să aplici diff-ul unui agent, rulezi `git checkout origin/claude/fix-serii -- <fișier>`. Diff-ul final față de ramură conține doar rândurile agentului, niciun rând șters care nu e al lui.

### Ce nu faci
3. **ZERO schimbări de aspect:** fără CSS nou de temă, fără culori sau fonturi noi, fără restructurarea ecranelor. Componentele noi folosesc DOAR clasele existente (`lx-card`, `lx-btn`, `lx-sub`, `lx-row`, `lx-pill` etc.). Dacă un agent crede că trebuie schimbat aspectul, scrie propunerea în raport și nu o implementează.
4. **Ce nu se atinge niciodată:**
   - ID-urile de produs;
   - prețurile;
   - cloud-ul (rămâne oprit);
   - fără reclame, SDK de analytics, chei sau servicii noi cu cost;
   - fără faceres;
   - tot ce e gratuit rămâne gratuit;
   - doar română și engleză ca limbi oferite.

### Texte și teste
5. **Texte:** cheile RO și EN intră în ACELAȘI commit; paritatea trebuie să treacă.
6. **Înainte de push:**
   - `npx tsc --noEmit`;
   - eslint pe fișierele atinse;
   - `npx vitest run src/regressionGuards.test.ts` (dacă pică, NU o ștergi: ai pornit de la o copie veche);
   - suita completă `npx vitest run --dir src`.
7. **Fiecare agent:** cel puțin un test nou pentru logica lui. Un test care trece și fără schimbarea agentului nu se pune.

### Push și predare
8. **Push rar:** o etapă = un commit (sau câteva mari), nu 10 commituri în 3 minute. Maven Central și Docker Hub ne-au limitat deja.
9. **Predarea către Claude:**
   - pentru fiecare agent: ce a făcut, fișiere, teste, ce n-a făcut și de ce;
   - SHA-urile pe ambele ramuri;
   - numărul de teste;
   - linkul APK-ului `cherrypic-test-*`.

## TERITORII (un agent = fișierele lui; suprapuneri doar prin integrator)

### A. Autonomia (F2.3), pasul următor din foaia de parcurs
**A1. `core/autonomy.ts` (nou) + teste**
- Pentru fiecare categorie din modul umbră care e `ready` (`shadowProgress`), omul poate activa „decide singur” (opt-in, oprit implicit).
- Când e activă, propunerile noi din categorie se aplică singure, dar DOAR ca stare în aplicație: pozele trec la „Nu păstrez” (status rejected). NICIODATĂ ștergere sau coș Android; ștergerea rămâne confirmată de om, prin dialogul sistemului.
- Fiecare aplicare se scrie în jurnalul AI (tip nou, de ex. `auto`) și se poate anula din jurnal.
- **Liniile roșii, testate:** niciodată favoritele, pozele din albumele omului, singura poză cu o persoană numită, pozele marcate manual „păstrez”.
- Dacă acordul pe ultimele 100 de verdicte scade sub 90%, categoria se oprește singură și omul e anunțat.

**A2. UI minimal pentru A1, în `ShadowMode.tsx`**
- un comutator pe categorie, vizibil doar când e `ready`;
- un text care spune exact ce face și ce nu face;
- doar clasele existente.

**A3. Anularea din jurnal, în `AiJournal.tsx` + `core/aiJournal.ts`**
- „Anulează” pe un rând de tip `auto` readuce starea de dinainte a pozelor;
- test.

### B. Curățenie: logică nouă, nu aspect
**B1. „Poze neclare” ca unealtă separată**
- În `Housekeeping.tsx`, sau un fișier nou folosit de el, cu logica în `core/`.
- Folosește scorurile de claritate existente (nu modele noi).
- Prag conservator; exclude pozele din serii unde e singura poză a momentului.
- Propune, nu șterge. Test pe prag.

**B2. Separă „Duplicate exacte” de „Capturi vechi”**
- Azi sunt topite în „Gunoi sigur”: devin două rânduri cu acțiuni separate, aceeași logică de ștergere și același dialog Android.
- Teste că fiecare acțiune atinge doar categoria ei.

**B3. Niveluri de certitudine la duplicate**
- „identic (amprentă SHA-256)” > „aceeași imagine, altă mărime” > „aproape identic”.
- Doar primul nivel intră în curățenia dintr-o atingere; celelalte cer privire.
- Textul spune nivelul. Teste.

### C. Sortare și fluxuri zilnice
**C1. Reluarea sortării de unde a rămas (`SwipeSort.tsx` + `lumin/sortSession.ts` nou)**
- Dacă omul iese la jumătate, data viitoare „Continuă de unde ai rămas (N rămase)”.
- Starea locală se șterge când lotul s-a terminat. Teste.

**C2. Timpul relativ în jurnalul AI („acum 2 ore”, „ieri”)**
- Funcție pură în `lumin/format.ts` sau similar, RO+EN, cu plural corect.
- Peste 7 zile: data. Teste.

**C3. Jurnalul deschide și cadrele retrogradate dintr-o serie, nu doar pe cel păstrat**
- Vizualizatorul primește toată seria, cu păstratul primul. Test.

### D. Bani și cinste
**D1. Starea gratuită vizibilă în Setări**
- „Curățenia gratuită a lunii: folosită / disponibilă, se reface pe <data>”.
- Din `store.ts` (`FREE_CLEANUP_KEY`). Doar text în secțiunea existentă. Teste pe dată.

**D2. Schimbarea de plan din aplicație**
- Abonat lunar → „Treci pe anual”, prin fluxul existent (`subscribe` cu înlocuire WITH_TIME_PRORATION).
- Textul spune că Google Play calculează diferența.
- Fără Kotlin nou, dacă nu e nevoie. Teste pe ce plan se oferă.

### E. Date și încredere
**E1. Inventarul copiei de siguranță**
- La export și la restaurare, ecranul spune ce conține: N poze, N fețe corectate, N colecții, N rânduri de jurnal, N în coș.
- Funcție pură din formatul v3. Teste.

**E2. Dosarul „Acte” de la primul act detectat**
- Azi apare doar după un prag.
- Verifică întâi pragul în cod și scrie-l în raport.
- Fără să lărgești clasificarea: doar pragul de afișare. Teste.

### F. Fețe (fără să schimbi pragurile)
**F1. Setul de evaluare din corecturile omului**
- `core/faceEval.ts` (nou) calculează, din corecturile locale („Nu e X”, confirmări, `notPersonIds`), câte numiri automate au fost greșite pe persoană și pe interval de similaritate.
- Rezultatul apare în Setări → Diagnostic, ca text (local, nu se trimite).
- Scopul: pragurile SFace să fie calibrate pe date reale (vezi `docs/EVAL_IDENTITATE.md`).
- NU schimbi `SAME_PERSON`/`AUTO_NAME`. Teste.

### G. Calitate
**G1. Accesibilitate fără schimbare de aspect**
- `aria-label` pe toate butoanele doar cu pictogramă (bara, viewer, sortare, unelte);
- `role`/`aria-live` pe mesajele de progres.
- Raport cu lista. Fără CSS.

**G2. Zoom-ul telefonului × „Text mare”**
- În `MainActivity`, dacă scala de font a sistemului e ≥ 1.3, „Text mare” din aplicație nu mai înmulțește peste ea (de exemplu un plafon pe produs).
- Comentariu cu calculul. Testat local pe ce se poate.
- Descrie în raport cum se verifică pe telefon.

**G3. Teste pentru drumurile critice care n-au acoperire**
- import → analiză → sortare → coș;
- restaurarea din copie;
- plata „pending”;
- „Nu e X”.
- Întâi listează ce lipsește, apoi scrie testele. Zero cod de producție schimbat.

## CE VERIFIC EU (Claude), ca să știi dinainte
- diff curat față de ramură, santinele, paritate, suita completă, CI verde;
- că nicio poză nu poate fi ștearsă de autonomie fără dialogul Android;
- că liniile roșii din A1 au teste care pică fără ele;
- că nu există CSS nou de aspect.
