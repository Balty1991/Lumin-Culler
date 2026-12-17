# Raport integrat — Valul 13 (Ultimele ecrane vechi, abonatul în prima lună, verificarea valului 12)

**Programul „Venituri din abonamente" · Cercetare Muse, implementare Claude**
Data: 17 decembrie 2026 · Design: `origin/claude/redesign-c` la `5aae9b6e`+ · Logică: `origin/claude/fix-serii`
**Zero modificări în repo.** Structura: primele 10 constatări, apoi A (specificația ecranelor vechi), B (abonatul în prima lună), C (restanțele), D (reverificarea valului 12).

**Notă despre valul 10:** valul 10 a fost făcut și livrat lui Alin pe 16 decembrie, dar nu a ajuns la Claude. E relivrat separat, odată cu acest raport (`docs/rapoarte/val-10.md`). Partea B de mai jos trimite la el și îi rezumă concluziile, ca acest raport să stea singur.

---

## PRIMELE 10 CONSTATĂRI P0/P1

1. **[D-1 · P1 · Reverificare] Trei restanțe de butoane au aceeași cauză: regulile noi sunt cu scop pe stratul nou, iar unele portaluri n-au clasa pe rădăcină.** „Cu cine seamănă" — exact suprafața raportată de Alin — rămâne nereparată (rădăcina stratului n-are clasa de scop; corecția: o clasă); regula pentru segmentele de fundal din colaje nu se aplică niciodată (creatorul de colaje e portalat fără scop; segmentele rămân la 34 px și „Întunecat" depășește cu ~15 px la text mărit); butoanele de pe portalurile fără scop își păstrează înălțimea fixă la text mărit. **O singură trecere care adaugă clasa de scop pe cele ~11 rădăcini rămase închide toate cele trei restanțe.** Restul părții D a valului 12 e reparat măsurat: 9 din 13 rânduri complet, inclusiv bara de corectare a persoanei (cel mai greu caz încape acum, și la text mărit).
2. **[D-3 · P1 · Reverificare] Sarcina mare de după Azi rămâne, dar cauza s-a mutat: nu mai e aplicarea, e citirea.** Felierea implementată e reală și aplicarea nu mai formează un bloc. Dar primul minut după Azi conține încă o sarcină unică de ~14,7 s la ~10 s după apariție, iar profilul CPU o atribuie fără echivoc citirii integrale a pozelor din baza locală cu care începe lucrarea (plus colectarea de gunoi) — aproape zero timp de cod al aplicației. Corecția următoare e pe citire: pozele sunt deja în memorie în depozit, citirea integrală e de prisos. (Descompunerea din valul 12, măsurată în Node, nu se reproduce în browser — aici citirea domină.)
3. **[D-3 · P1 · Reverificare] Momente la a doua vizită: REPARAT, măsurat.** Se montează exact 40 de albume (nu ~700); a doua vizită se stabilizează în ~2,0 s, față de 5–19 s în valul 12; cea mai mare sarcină e 155 ms. Rămâne peste aspirația de 0,5 s din valul 11, dar defectul numit e închis.
4. **[D-2 · P1 · Reverificare] Bara de jos opacă: REPARAT (din cod).** Pastila are fundal opac pe ambele teme, fâșia de dedesubt e opacă până la marginea ecranului și acoperă complet zona butoanelor telefonului; foile, vizualizatorul și bara de selecție nu sunt acoperite de fâșie. Dovada finală rămâne filmarea pe telefon.
5. **[A · P1 · Specificație] Ultimele ecrane vechi pot fi stinse într-o singură tură, iar cadrul simplifică tot:** ancora stratului nou e deja pe tot ecranul și variabilele vechi sunt deja rescrise pe valorile noi — jumătate din „vechi" e deja stins; tura acoperă doar resturile scrise direct. Specificația completă (partea A) dă per suprafață clasele, echivalentele exacte, regulile noi scrise efectiv, izolările obligatorii și lista de verificare. Capcana turei, documentată: stratul pus gol pe dialogul de confirmare ar face vălul opac — dialogul și panoul Pro primesc doar clase de scop.
6. **[A · P1 · Defecte măsurate azi pe ecranele vechi]:** cuvântul accentuat din titlul de prima pornire e text cireașă la 3,67:1 pe tema închisă; butonul de pericol din dialog e la 4,01:1 pe tema luminoasă (variabila lui nu e rescrisă de stratul nou, vine din paleta veche) și are o umbră roz străină; câmpul de prompt din dialog dispare vizual sub noul sistem (fundal identic cu foaia); pastilele de beneficii și sclipirile din prima pornire sunt invizibile pe tema luminoasă; titlul panoului Pro e ultimul titlu de foaie rămas în fontul vechi. Interiorul panoului Pro e deja conform — doar coaja a rămas.
7. **[C · P1 · Restanță] Textul care promite „rezultate în câteva secunde" e încă live.** Cheia nouă propusă în valul 12 nu există în niciun dicționar (amânată declarat); textul actual e singura supra-promisiune rămasă pe drumul de prima pornire, acum că dialogul de confirmare a dispărut. Specificația actualizată (partea C) ține cont de reparația repornirii citirii și de starea motoarelor accesibilă din același ecran.
8. **[C · P1 · Numele funcției] Aceeași funcție are 4 nume, iar un rând de jurnal spune „Autonomia" în română și „the pilot" în engleză.** Recomandarea raportului: **„Pilotul" / „the Pilot"** — dominantă în suprafețele de plată, aceeași rădăcină în ambele limbi; 9 chei de schimbat, doar valori. **Alegerea e marcată ca decizie de confirmat de Alin/Claude**, cu alternativa costată. „Decid tot" rămâne numele nivelului maxim, nu al funcției.
9. **[C · P1 · Chei moarte] 817 chei distincte sunt moarte în cele 6 dicționare** (română/engleză câte 817 din 4.309; celelalte patru limbi câte 317 din 1.718) — inclusiv motoarele editorului anulat și familiile de panou vechi. Verificarea a inclus cheile compuse dinamic; capcanele de NEȘTERS sunt demonstrate separat (chei care par moarte dar sunt vii prin concatenare de sufix). Ștergerea e sigură cu testul-santinelă propus; fără el, testele existente nu prind o cheie lipsă. Lista completă, grupată pe familii, e anexa părții C.
10. **[D-4 · P2 · Reverificare] Bara editorului de poze nu mai există — premisa întrebării a căzut.** Editorul a fost scos din aplicație pe 29 noiembrie 2026, înainte de valul 12: nicio componentă nu mai randează bara, garda de CSS adăugată în valul 12 e CSS mort, iar cheile editorului intră pe lista de chei moarte din partea C. Tiparul de grilă se verifică însă corect pe barele rămase (Povestea: două secundare pe un rând, „Salvează" pe tot rândul, ținte de 48 px). Plus o observație: foaia de film lasă jumătate din primul rând goală când are doar două butoane.

---

# PARTEA B — Abonatul în prima lună: trimitere la valul 10 (relivrat separat)

Valul 10, partea B, a parcurs drumul abonatului nou zi cu zi (1, 2, 3, 7, 14, 30) pe o galerie sintetică de ~2.000 de poze. Concluziile lui, pe scurt:

- **Proba e invizibilă până în ziua 6–7.** Numărătoarea zilelor de probă are un singur apelant, poartă la cel mult 2 zile rămase; în ziua 3 — momentul clasic de anulare a probelor — nu există niciun semnal de probă nicăieri. Panoul abonatului n-are rând de probă, deși data de sfârșit și prețul primei plăți se pot calcula local. Cele 5 propuneri (AB-P1…P5, gata de implementat, în raportul valului 10): rândul de probă în panou din ziua 1; confirmarea trecerii probă→plătit; starea goală a pilotului explicată cu cifrele omului; luna anterioară arătată etichetat 7 zile; selectorul de autonomie spune ce-i lipsește lui „Decid tot", măsurat.
- **Pilotul e structural tăcut cel puțin 14 zile** (categorie „gata" = ≥14 zile + ≥50 de decizii + ≥95% acord în umbră, iar verdictele din umbră se adună doar dacă omul deschide secțiunea).
- **„Pro luna asta" are capcana lunii calendaristice:** un abonament pornit pe 20 își vede cardul resetat pe 1 ale lunii următoare, în ziua ~12 de abonament.

Raportul complet al valului 10 e relivrat odată cu acesta; propunerile lui rămân valabile și neimplementate, după știința noastră.

---

---

# PARTEA A — Ultimele ecrane vechi: specificația pentru o singură tură (M1)

# Valul 13, Partea A — Ultimele ecrane vechi: specificație completă pentru o singură tură

**Suprafețele:** FirstRun (pașii 0 și 2) · HowItWorks · ConfirmDialog (coaja `detail`) · coaja panoului Pro (PremiumPanel)
**Baza:** `origin/claude/redesign-c` la `5aae9b6e`+ (verificat pe capul `2403a385`, care adaugă doar cerința valului 13) · **Zero modificări în repo** — acesta e un raport de specificație.
**Convenția turei (cea a fișierului însuși):** nicio regulă veche nu se editează. Totul intră ca suprascrieri în `src/lumin/redesign-c.css`, la finalul fișierului, într-un singur bloc „Valul 13". În JSX se schimbă **doar clase**, pe două din cele patru suprafețe.

---

## 0. Faptele de cadru (verificate în cod — de ele atârnă toată specificația)

1. **Ancora `.rc` e pe `body`.** `LuminApp.tsx:246` face `document.body.classList.add('rc')`. Deci orice regulă `.rc .x` din `redesign-c.css` se aplică deja tuturor celor patru suprafețe, fără nicio schimbare de JSX. Suprafețele târzii migrate anterior și-au pus `rc` și pe rădăcina proprie (TasteQuiz: `rc tq`, `src/ui/TasteQuiz.tsx:194`; EnginesIntro: `lx lx-perm rc`, `src/lumin/EnginesIntro.tsx:38`; ecranul de lucru: `lx lx-work rc`, `src/lumin/SampleFlow.tsx:310`) — specificația urmează același tipar unde e sigur (vezi punctul 3).
2. **Lanțul de import** (`src/main.tsx:13–23`): styles.css → styles.concept.css → styles.v3.css → palettes.css → **redesign-c.css ultimul**; lumin.css și design/system.css vin din `LuminApp.tsx:50–51`, deci înaintea tuturor. La specificitate egală câștigă redesign-c.css.
3. **CAPCANA TUREI — nu puneți `rc` gol pe rădăcina unui `.detail`.** Regula `.rc { background: var(--rc-bg); … }` (`redesign-c.css:21`) e prescurtare `background`: la specificitate egală (0,1,0) cu `.detail { background: rgba(5,6,8,0.92) }` (`styles.css:1993`), dar din fișierul încărcat ultimul — ar câștiga și ar face vălul **opac** `--rc-bg`, omorând efectul de foaie peste aplicație. De aceea: **ConfirmDialog și PremiumPanel NU primesc `rc` pe rădăcină.** Primesc doar o clasă de scop (`confirm-layer` există deja; `premium-layer` se adaugă), iar regulile noi se scriu `.rc .confirm-layer …` / `.rc .premium-layer …` (ancora rămâne `body.rc`). La FirstRun și HowItWorks (suprafețe pline, opace prin definiție) `rc` pe rădăcină e sigur și e tiparul casei.
4. **Variabilele vechi sunt deja rescrise pe valorile noi în scopul `.rc`** (`redesign-c.css:267` tema închisă, `:316` tema luminoasă): `--bg → --rc-bg`, `--surface/--surface-2 → --rc-surface`, `--surface-3 → --rc-raised`, `--text → --rc-ink`, `--text-dim/--text-faint → --rc-dim`, `--glass-bg → --rc-surface`, `--glass-border → --rc-hair`, `--accent-gradient/--brand-grad → #c92f47` plat. Consecința practică: **jumătate din „designul vechi" al acestor suprafețe e deja stins prin variabile**; ce a rămas sunt valorile scrise direct (hex-uri, raze, umbre, fonturi, imagini de fundal) și regulile pe care stratul nou nu le-a numit încă. Specificația de mai jos acoperă exact restul — nu reface ce e deja făcut (lista „deja conform" e la fiecare suprafață).
5. **Contrastele sistemului nou, calculate** (formula WCAG din `redesignContrast.test.ts`):

| Pereche | Închis | Luminos |
|---|---|---|
| `--rc-ink` pe `--rc-bg` | 16,96 | 15,90 |
| `--rc-ink` pe `--rc-surface` | 15,60 | 17,72 |
| `--rc-dim` pe `--rc-bg` | 7,47 | 5,55 |
| `--rc-dim` pe `--rc-surface` | 6,87 | 6,19 |
| `--rc-pill-ink` (#fff) pe `--rc-pill-bg` (#c92f47) | 5,27 | 5,27 |
| `--rc-accent-ink` pe `--rc-accent` | 5,45 | — (cireașa-plăcii e doar pe închis ca umplere mare) |

Toate trec 4,5:1. Orice regulă nouă de mai jos folosește doar perechile astea (sau perechi deja verificate în testul existent).

---

## SPEC 1 — FirstRun (pașii 0 și 2)

Componenta: `src/ui/FirstRun.tsx`. Rădăcina: `v3-screen fr` (rândul 110). Pașii: 0 = `fr-step fr-hero` (rândul 122), 2 = `fr-step` (rândul 148).

### 1.1 Inventarul claselor vechi și regulile care le stilează azi

| Element | JSX (FirstRun.tsx) | Clase | Regula care îl stilează azi (fișier:linie) | Starea efectivă sub `.rc` azi |
|---|---|---|---|---|
| Rădăcina | :110 | `v3-screen fr` | `styles.v3.css:128–135` (fix, z-60, fundal `--bg` + **imagine-grilă violet**), `:206–211` (grila pe luminos), `design/system.css:260` (`border-radius: var(--radius-xl)` pe `.fr`, regulă comună cu `.detail-inner` și `.error-boundary-card`) | Fundalul e plat prin variabilă, dar **grila violet rămâne** (imagine scrisă direct, nestinsă). Razele de 30 px pe un ecran fix sunt invizibile azi, dar regula e comună — nu se atinge (vezi riscuri) |
| Interiorul | :111 | `v3-screen-inner fr-inner` | `styles.v3.css:136–140` + `:290` (`.fr-inner`: padding cu `--safe-top` și `max(--safe-bottom, env, 48px)`) | **Conform** — marginile sigure sunt deja corecte; nu se schimbă |
| Punctele de progres | :113–115 | `fr-dots` | `styles.v3.css:293–295` | `.on`/`.done` sunt cireașă plată prin variabile ✓; **urma** (`rgb(255 255 255 / .1)`) e gândită pe închis: pe luminos = ~1,1:1, aproape invizibilă ✗ |
| Comutatorul de limbă | :117 | `LocaleToggle` (`locale-toggle`, `locale-toggle-option`) | `styles.css:2338–2347` + `styles.v3.css:461` (ținte de 44 px în `.fr`) | Prin variabile: activ = `--accent` cu text `--bg` (5,77 închis / ~4,9 luminos) ✓ — **conform, nu se schimbă** |
| „Mai târziu" | :117 | `fr-skip` | `styles.v3.css:296`, rescris la `:462` (44 px, 15 px/600, `--text-dim`) | `--rc-dim` prin variabilă ✓ — conform |
| Scena (ilustrația) | :126–133 | `fr-stage`, `fr-card` (×3), `fr-logo`, `fr-spark` | `styles.v3.css:390–404`, animațiile `:405–409` | Cardurile sunt ilustrație cu culori scrise direct — **excepție declarată, rămâne**. Două defecte reale: `::before` (`:391`) e o aurora radială roz→violet cu blur — exact familia interzisă de sistemul nou (aceeași cu `lx-work-aurora`, ascunsă în valul 12); `.fr-spark` e `color:#fff` cu umbră violet — pe luminos, alb pe crem = **~1,07:1, invizibil** ✗ |
| Marca | :134 | `fr-brand` | `styles.v3.css:410–411` (Space Grotesk, degrade tricolor) | Degradeul e deja stins de `redesign-c.css:545` → text `--rc-ink` plat ✓; rămâne fontul vechi (Space Grotesk) |
| Titlul | :135, :150 | `fr-title` (+ `small`) | `styles.v3.css:299–301` (font `--font-display` = **Space Grotesk**, `styles.css:212`), `:412` apoi `:421` (eroul: 36 px efectiv), `.small` 28 px | Nu e Fraunces ✗. Cuvântul accentuat (`em`, `:300`) stă pe `--accent-gradient` aplatizat la #c92f47 cu `background-clip: text` → **text cireașă #c92f47 pe `--rc-bg`: 3,67:1 pe închis** (sub regula casei de 4,5:1; trece doar pragul WCAG de text mare, 3:1, la 36 px) / 4,73:1 pe luminos |
| Subtitlul | :136 | `fr-sub` | `styles.v3.css:413`, `:422` | `--text-dim` → `--rc-dim` ✓ prin variabilă — conform |
| Pastilele de beneficii | :137–141 | `fr-feats` | `styles.v3.css:414–417` | Fundal `rgb(255 255 255 / .05)` + chenar `rgb(255 255 255 / .1)` + `backdrop-filter: blur(8px)` — scrise pentru închis: **pe luminos pastilele își pierd conturul** (alb ~5–10% peste crem) ✗; textul e `--rc-ink` ✓ |
| Butonul principal | :144, :166, :175 | `v3-cta` (+ `fr-cta` pe pasul 0) | `styles.v3.css:231–237` (52 px, rază 14 px, `--accent`/`--on-accent`), `:418` (`.fr-cta`: `--brand-grad` + umbră mare de accent) | Fundalul/culoarea/raza sunt **deja pastila cireașă** prin regula (0,6,1) de la `redesign-c.css:440`. Rămân: înălțimea fixă de 52 px fără regulă de înfășurare (cauza-mamă din valul 12, L4-6 — regula de rădăcină de la `redesign-c.css:1214` acoperă doar `.lx-btn`), umbra lui `.fr-cta` (stinsă tot de regula 440, care pune `box-shadow: none` — verificat) și săgeata în `.v3-mono` |
| Săgeata din buton | :144, :166, :175 | `v3-mono` | `styles.v3.css:111`, `:236` | Font mono (JetBrains Mono prin `--mono`) — vocea veche; glifa însăși e decorativă |
| Legătura „Vezi cum merge" | :146 | `fr-demo-link` | `styles.v3.css:438`, `:463` | Culoare `--accent-text` → cireașă ca text (5,77 / 4,73 — trece, dar e excepția de la regula „cireașa e umplere"); 44 px ✓. **Se lasă** — e o legătură, nu un buton; trecerea ei pe ink ar șterge singurul semnal de atingere de pe pasul 0 în afara butonului principal. Decizie declarată, nu scăpare |
| Textul de încredere | :147, :178 | `fr-trust` | `styles.v3.css:420`, `:464` | `--rc-dim`, 13,5 px ✓ — conform |
| Kickerul pasului 2 | :149 | `v3-kicker` | `styles.v3.css:98–104` (mono, 11 px, `--text-faint`), rescris în `.fr` la `:465` (12,5 px, `--text-dim`) | Culoarea e `--rc-dim` ✓; rămâne **fontul mono** — singurul element mono de pe drumurile noi (echivalentul nou, `.lx-eyebrow`, e sans: `redesign-c.css:783`) |
| Titlul pasului 2 | :150 | `fr-title small` | ca titlul | Aceeași corecție ca titlul |
| Textul principal | :153 | `fr-lead` | `styles.v3.css:302` | `--rc-dim` ✓ — conform |
| Rândul de siguranță | :156 | `fr-safe` | `styles.v3.css:467–470` | Cutie cu tentă verde semantică (`--pick`), rază 16 px. Verdele semantic rămâne (nu e accent de marcă); raza trece la 20 px, ca plăcile noi |
| Macheta permisiunii | :159–165 | `fr-permission` | `styles.v3.css:322–324` | Rânduri transparente cu chenar `--glass-border` (→ `--rc-hair` prin variabilă): pe fundalul plat nou, rândurile plutesc fără suprafață; raza 12 px. Text `--rc-dim` ✓ |
| Indiciul de notificări | :167 | `fr-hint` | `styles.v3.css:303`, `:466` | `--rc-dim`, 13,5 px ✓ — conform |
| Butonul secundar | :170 | `v3-outline-btn` | `styles.v3.css:159–162` (50 px, rază 14 px, chenar `--accent` 40%, text `--accent`) | Textul trece contrastul (5,77 închis / 4,73 luminos), dar forma e a sistemului vechi: colțuri de 14 px și chenar colorat, față de secundarul nou (pastilă, chenar neutru `--rc-btn2-line`, text ink — `redesign-c.css:455`, `:790`) |

**Deja conform (nu se reface):** fundalul plat prin variabile; CTA-ul deja pastilă cireașă (regula 440); marca deja fără degrade (regula 545); marginile sigure din `.fr-inner`; țintele de 44 px din blocul de lizibilitate `styles.v3.css:460–467`.

### 1.2 Schimbarea de JSX (doar clase)

- `src/ui/FirstRun.tsx:110`: `className="v3-screen fr"` → **`className="v3-screen fr rc"`**. Atât. (Nicio altă clasă nu se schimbă; `v3-*` rămân ca structură, aspectul vine din blocul nou.)

### 1.3 Regulile noi (se adaugă în `redesign-c.css`, în blocul „Valul 13")

```css
/* ── Valul 13 · Prima deschidere (FirstRun) ───────────────────────────────
   Rădăcina primește `rc` (FirstRun.tsx), deci regulile se scriu pe `.fr.rc`.
   Ce era deja stins prin variabile (fundalul plat, CTA-ul pastilă prin
   regula (0,6,1) de mai sus, marca fără degrade) nu se repetă aici. */
/* Grila violet de pe .v3-screen (styles.v3.css:128) și raza comună de
   30 px (design/system.css:260) nu au ce căuta pe un ecran plin. */
.fr.rc { background-image: none; border-radius: 0; }
/* Titlurile: Fraunces, ca toate titlurile noi. Cuvântul accentuat devine
   cerneală plină — precedentul e .lx-h1 em (regula (2f) de mai sus):
   cireașa ca text pe fundal închis măsoară 3,67:1, sub regula casei. */
.fr.rc .fr-title { font-family: var(--rc-font-display); }
.fr.rc .fr-title em { background: none; -webkit-background-clip: unset; background-clip: unset; color: var(--rc-ink); }
.fr.rc .fr-brand { font-family: var(--rc-font-display); }
/* Kickerul: sans, ca .lx-eyebrow — mono rămâne doar la cifre. */
.fr.rc .v3-kicker { font-family: var(--rc-font); }
/* CTA-ul: aceeași reparație de rădăcină ca la .lx-btn (valul 12, L4-6) —
   crește cu textul, nu îl împinge afară. Fundalul e deja pastila (regula
   (0,6,1)); săgeata iese din mono. */
.fr.rc .v3-cta { height: auto; min-height: 52px; padding-top: 6px; padding-bottom: 6px; line-height: 1.25; white-space: normal; }
.fr.rc .v3-cta .v3-mono { font-family: var(--rc-font); font-size: 15px; }
/* Secundarul: pastilă cu chenar neutru, ca .lx-btn.ghost (regula (2c)). */
.fr.rc .v3-outline-btn { background: transparent; border: 1px solid var(--rc-btn2-line); color: var(--rc-ink); border-radius: 999px; height: auto; min-height: 50px; }
/* Pastilele de beneficii: suprafață ridicată în loc de sticlă albă —
   pe luminos, albul de 5–10% peste crem le ștergea conturul. */
.fr.rc .fr-feats span { background: var(--rc-raised); border-color: var(--rc-hair); backdrop-filter: none; }
/* Urma punctelor de progres: din cerneala suprafeței, vizibilă pe ambele
   teme (albul de 10% era gândit doar pe închis). */
.fr.rc .fr-dots i { background: color-mix(in srgb, var(--rc-ink) 16%, transparent); }
/* Scena: aurora decorativă dispare (aceeași familie cu lx-work-aurora,
   ascunsă în valul 12); sclipirile devin cireașă — albul era invizibil
   pe tema luminoasă. Cardurile ilustrate rămân cum sunt (ilustrație). */
.fr.rc .fr-stage::before { background: none; }
.fr.rc .fr-spark { color: var(--rc-pill-bg); text-shadow: none; }
/* Macheta permisiunii: rânduri pe suprafață, raza plăcilor noi. */
.fr.rc .fr-permission span { background: var(--rc-surface); border-color: var(--rc-hair); border-radius: 16px; }
.fr.rc .fr-safe { border-radius: 20px; }
```

Contraste după tură: titlul ink/bg 16,96 / 15,90; kickerul și textele secundare dim/bg 7,47 / 5,55; pastilele de beneficii ink/raised ≈ 13,4 / ≈ 13,9 (calculate din valorile `--rc-*`); secundarul ink/bg 16,96 / 15,90, chenarul e decorativ. Nicio pereche nouă sub 4,5:1.

### 1.4 Efort: **mediu** (14 reguli, o clasă de JSX; scena cere o privire pe ambele teme la verificare)

---

## SPEC 2 — HowItWorks (demonstrația „Vezi cum merge")

Componenta: `src/ui/HowItWorks.tsx`, portal pe `document.body` din FirstRun (`:52`), rădăcina `hiw` (rândul 25). Regulile: `styles.v3.css:439–453`.

### 2.1 Inventarul

| Element | JSX | Clase | Regula azi | Starea sub `.rc` |
|---|---|---|---|---|
| Rădăcina | :25 | `hiw` | `styles.v3.css:439` (fix, z-4000, fundal `--bg`, padding 24 px, **fără margine sigură jos**) | Fundal plat prin variabilă ✓; lipsește `--safe-bottom` în padding (butonul final poate sta pe bara de gesturi) |
| Închiderea | :26 | `hiw-close` | `styles.v3.css:440` (44×44, rază **14 px**, `--surface-2`, chenar `--line`) | Suprafața și chenarul sunt ale noului sistem prin variabile ✓; raza de 14 px e a sistemului vechi (butoanele rotunde noi sunt pastile) |
| Punctele | :47 | `hiw-dots` | `styles.v3.css:442–443` | Urma e `--line-strong` → vizibilă pe ambele teme prin variabile ✓; `.on` = `--accent` plat ✓ — **conform, nu se schimbă** |
| Grilele de poze | :31–44 | `hiw-grid`, `hiw-tile` | `styles.v3.css:444–451` | Ilustrație (pozele demonstrației, cu destinele lor: ștearsă/estompată/păstrată cu inel `--pick`) — **excepție declarată, rămâne** |
| Textul explicativ | :46 | `hiw-text` | `styles.v3.css:452` (17 px, `--text`) | `--rc-ink` ✓ prin variabilă — conform |
| Butonul final | :48 | `v3-cta fr-cta` | ca la FirstRun | Deja pastilă prin regula (0,6,1); îi lipsește aceeași reparație de înălțime și săgeata e în `.v3-mono` |

### 2.2 Schimbarea de JSX (doar clase)

- `src/ui/HowItWorks.tsx:25`: `className="hiw"` → **`className="hiw rc"`**. (Suprafață plină, opacă — `rc` pe rădăcină e sigur aici, spre deosebire de cojile `detail`.)

### 2.3 Regulile noi

```css
/* ── Valul 13 · Demonstrația (HowItWorks) ─────────────────────────────────
   Fundalul, punctele și textul erau deja ale sistemului nou prin
   variabile; rămân marginea sigură de jos, raza închiderii și CTA-ul. */
.hiw.rc { padding-bottom: calc(24px + var(--safe-bottom, env(safe-area-inset-bottom, 0px))); }
.hiw.rc .hiw-close { border-radius: 999px; }
.hiw.rc .v3-cta { height: auto; min-height: 52px; padding-top: 6px; padding-bottom: 6px; line-height: 1.25; white-space: normal; }
.hiw.rc .v3-cta .v3-mono { font-family: var(--rc-font); font-size: 15px; }
```

(Regulile `.v3-cta` de aici și de la FirstRun se pot scrie o singură dată, cu selectorul combinat `.fr.rc .v3-cta, .hiw.rc .v3-cta` — la fel pentru `.v3-mono`. Forma de mai sus le ține per suprafață, cum e scris restul fișierului.)

### 2.4 Efort: **mic**

---

## SPEC 3 — ConfirmDialog (coaja `detail`)

Componenta: `src/ui/ConfirmDialog.tsx`. Rădăcina: `detail confirm-layer` (rândul 67) — **`confirm-layer` e clasa de scop, există deja**; interiorul: `detail-inner narrow confirm-dialog` (rândul 69). Dialogul e viu în aplicație: apeluri `askConfirm`/`askPrompt` din `src/lumin/BrainScreen.tsx:33,66` (uitarea unei învățări, `danger: true`) și `src/lumin/CloudParts.tsx:16,24,72,80,116,133` (consimțăminte). Montat în `LuminApp.tsx` (~rândul 661).

### 3.1 Inventarul

| Element | JSX | Clase | Regula azi | Starea sub `.rc` |
|---|---|---|---|---|
| Vălul | :67 | `detail` | `styles.css:1993–2007` (z-20, `rgba(5,6,8,0.92)`, blur 16 px) | Blur-ul e deja stins (`redesign-c.css:374`); vălul întunecat rămâne — **e vălul comun al tuturor foilor, se lasă** (decizie declarată: schimbarea lui e altă tură, nu a dialogurilor) |
| Foaia | :69 | `detail-inner narrow` | `styles.css:2009–2019` (fundal `--glass-bg`, rază `--radius-xl` = 30 px sus, umbră `--shadow-lg`), `:2027` (narrow = 460 px) | Fundalul e deja `--rc-surface` (`redesign-c.css:371`); rămân **raza de 30 px** (plăcile noi au 20–22 px) și **umbra veche** `--shadow-lg` (pe închis: negru 65%; plăcile noi folosesc `--elev-1`, care pe închis e `none`) |
| Mesajul | :84 | `confirm-dialog-message` | `styles.css:2073` (0,95 rem, `--text`) | `--rc-ink` ✓ — conform, nu se schimbă |
| Câmpul de text (prompt) | :86 | `confirm-dialog-input` | `styles.css:2074–2078` (fundal `--surface-2`, chenar `--line`, rază `--radius` 16 px) | **Defect real sub noul sistem:** `--surface-2` e rescris pe `--rc-surface` = exact culoarea foii → câmpul se vede doar din chenarul de 1 px `--rc-hair`. Are nevoie de suprafața ridicată (`--rc-raised`) |
| Rândul de butoane | :93 | `confirm-dialog-actions` | `styles.css:2079` + `redesign-c.css:1256–1257` (înfășurarea din valul 12, L4-12) | Înfășurarea e deja reparată ✓; butoanele rămân sub 44 px înălțime |
| Anulează | :94 | `ghost` | `styles.css:1007–1017` (fundal `--surface`, chenar `--line`, rază 16 px, padding 8×12) | Forma veche (cutie cu rază de 16 px) — secundarul nou e pastilă cu chenar neutru. Vezi regula comună `.rc .ghost` (§5) |
| Confirmă (normal) | :97 | `btn-accent` | `styles.css:1018–1023` | **Deja pastila cireașă** prin `redesign-c.css:440` și `:789` ✓ — nu se schimbă |
| Confirmă (pericol) | :97 | `reject` | `styles.css:1024` (fundal `--reject`, text `--reject-deep`, **umbră roz tare** `rgba(251,113,133,.4)`) | **Defect măsurat:** `--reject` NU e rescris de stratul nou; vine din paleta „cherry" (`palettes.css:47,95`). Pe închis: #2b0a11 pe #ffa36e = 9,28 ✓. **Pe luminos: #2b0a11 pe #c2560f = 4,01:1 ✗** (sub 4,5; textul e ~15 px bold, nu text mare). Plus: rază implicită de buton și umbra roz din tema veche, străine de sistem |

### 3.2 Schimbarea de JSX

**Niciuna.** Scopul vine din clasa existentă `confirm-layer` + ancora `body.rc`. (Și, repetat din §0.3: rădăcina NU primește `rc`.)

### 3.3 Regulile noi

```css
/* ── Valul 13 · Dialogul de confirmare (coaja detail, scopul confirm-layer) ──
   Rădăcina NU primește `rc` (vezi nota de la începutul blocului): scopul
   e clasa veche confirm-layer, sub ancora body.rc. */
.rc .confirm-layer .detail-inner { border-radius: 22px 22px 0 0; box-shadow: var(--elev-1); }
/* Câmpul de text: suprafața ridicată — sub rescrierea de variabile,
   --surface-2 a devenit chiar culoarea foii și câmpul dispărea. */
.rc .confirm-layer .confirm-dialog-input { background: var(--rc-raised); border-color: var(--rc-btn2-line); border-radius: 14px; }
/* Butoanele dialogului: ținte de cel puțin 48 px. */
.rc .confirm-layer .confirm-dialog-actions button { min-height: 48px; }
/* Pericolul: pastila cireașă a sistemului, ca orice acțiune principală
   distructivă din interfața nouă (butonul de coș din foaia de curățenie).
   Perechea veche --reject/--reject-deep măsura 4,01:1 pe luminos;
   pericolul îl poartă mesajul și faptul că focalizarea pornește pe
   „Anulează" (comportamentul existent al componentei, neatins).
   Scopul e obligatoriu: .reject mai e și butonul de respingere din
   sortare (SwipeSort.tsx), care NU se schimbă. */
.rc .confirm-layer .reject { background: var(--rc-pill-bg); color: var(--rc-pill-ink); border-radius: 999px; box-shadow: none; }
```

Butonul „Anulează" (`.ghost`) e acoperit de regula comună din §5. Contraste după tură: pastila de pericol 5,27 pe ambele teme; câmpul: text ink pe raised ≈ 13,4 / ≈ 13,9.

### 3.4 Efort: **mic**

---

## SPEC 4 — Coaja panoului Pro (PremiumPanel)

Componenta: `src/ui/PremiumPanel.tsx`. Rădăcina: `detail` (rândul 183); interiorul: `detail-inner narrow` (rândul 185); antetul: `detail-head` (rândul 188).

**Interiorul panoului e DEJA în sistemul nou — nu se reface:** textul principal Fraunces (`redesign-c.css:737`), grupurile pe suprafață cu rază 20 (`:738–739`), avantajele (`:740–744`), planurile (`:745–750` + grila de la `:1049–1054`), insigna PRO aplatizată (`:522`), „Pro luna asta" (`:1125–1132`), termenii la 12,5 px (`:1054`). Ce a rămas vechi e **doar coaja** și trei piese mici:

### 4.1 Inventarul resturilor

| Element | JSX | Clase | Regula azi | Starea sub `.rc` |
|---|---|---|---|---|
| Foaia | :185 | `detail-inner narrow` | ca la SPEC 3 | Fundal deja `--rc-surface` (`redesign-c.css:371`); rămân raza de 30 px și umbra `--shadow-lg` |
| Titlul din antet | :188 | `detail-head > span` | `styles.css:2029–2038` (font `--font-display` = **Space Grotesk** 700) + `styles.concept.css:3293` (titlul curge pe mai multe rânduri) | **Singurul titlu de foaie rămas în Space Grotesk** — titlurile de foaie noi sunt Fraunces (regula serif de la `redesign-c.css:772`, care acoperă `.lx-sheet h2`, `.premium-lead` etc., dar nu și `.detail-head`) |
| Butonul de închidere | :190 | `ghost icon-btn` | `styles.css:1007–1017` (ca la dialog) | Cutia veche de 16 px rază, ~38 px înălțime (sub ținta de 44 px). Vezi §5 + regula de mai jos |
| Cutia contextului personal | :204 | `premium-personal` | `styles.css:4440` (tentă `--accent-rgb` 12%, rază 12 px, fără chenar) | Tenta e din familia cireșii, dar raza de 12 px e a sistemului vechi (plăcile: 20 px) și regula nu e în stratul nou |
| Prețul curent | :208 | `premium-price` | `styles.concept.css:2458–2463` (culoare `--accent-text`, 750) | **Cireașă ca text** — contrastele trec (5,44 închis pe suprafață / 5,27 luminos pe alb), dar e singurul text-cireașă din panou și contrazice regula casei („cireașa e umplere, niciodată text pe suprafețe deschise" — aceeași regulă din `redesignContrast.test.ts`) |
| „Restabilește" | :336 | `ghost premium-restore` | `styles.css:1935–1939` (100% lățime, 44 px, **0,76 rem = 12,2 px**, `--text-dim`) | Forma veche (vezi §5); textul e cel mai mic din panou — termenii au fost ridicați la 12,5 px în valul 8, acesta a rămas la 12,2 px |
| Blocul lipicios de cumpărare | — | `premium-buy` | `styles.concept.css:4285–4300` | Fundal `--bg` → `--rc-bg` prin variabilă ✓; umbra de separare e funcțională — **se lasă, declarat** |
| Abonare / Reluare | :318, :346 | `btn-accent big` | `styles.css:1070,1928–1929` | Deja pastila cireașă (`redesign-c.css:440,789`) ✓ |
| „în curând" | — | `premium-soon` | `styles.css:2290` | `--rc-dim` prin variabilă ✓ |

### 4.2 Schimbarea de JSX (doar clase)

- `src/ui/PremiumPanel.tsx:183`: `className="detail"` → **`className="detail premium-layer"`**. (Doar clasa de scop. NU `rc` pe rădăcină — capcana din §0.3.)

### 4.3 Regulile noi

```css
/* ── Valul 13 · Coaja panoului Pro (scopul premium-layer) ─────────────────
   Interiorul panoului e deja în sistemul nou (regulile .premium-* de mai
   sus); aici se închide doar coaja: foaia, titlul, închiderea. */
.rc .premium-layer .detail-inner { border-radius: 22px 22px 0 0; box-shadow: var(--elev-1); }
/* Titlul foii: Fraunces, ca toate titlurile de foaie noi. */
.rc .premium-layer .detail-head > span:first-child { font-family: var(--rc-font-display); font-weight: 560; font-size: 19px; letter-spacing: -0.015em; white-space: normal; text-wrap: pretty; }
/* Închiderea: țintă pătrată de 44 px (forma vine din regula comună .ghost). */
.rc .premium-layer .detail-head .ghost { width: 44px; height: 44px; padding: 0; display: grid; place-items: center; }
/* Cutia contextului: raza plăcilor noi; tenta rămâne a accentului, dar
   scrisă pe variabila nouă. */
.rc .premium-personal { background: color-mix(in srgb, var(--rc-accent) 10%, transparent); border-radius: 20px; }
/* Prețul: cerneală, nu cireașă — cireașa e umplere (regula casei). Greutatea
   de 750 rămâne, deci ierarhia nu se schimbă. */
.rc .premium-price { color: var(--rc-ink); }
/* „Restabilește": același corp ca termenii (12,5 px). */
.rc .premium-restore { font-size: 12.5px; }
```

Atenție la testul existent (§6): regula `.rc .premium-personal` folosește `var(--rc-accent)` ca **umplere** — trebuie adăugată în lista de excepții a testului „cireașa e umplere doar…" din `redesignContrast.test.ts`, alături de plăcile existente.

### 4.4 Efort: **mic–mediu** (6 reguli, o clasă de JSX; interiorul e deja făcut)

---

## 5. Regula comună: `.rc .ghost` (butonul secundar al cojilor vechi)

„Anulează" din ConfirmDialog și „închidere"/„Restabilește" din PremiumPanel folosesc clasa goală `.ghost` (`styles.css:1007–1017`) — nu `.lx-btn.ghost`, care e deja pastilă (`redesign-c.css:790`). O singură regulă nouă închide ambele suprafețe:

```css
/* ── Valul 13 · Butonul secundar al cojilor vechi (.ghost gol) ────────────
   Pastilă cu chenar neutru, ca .lx-btn.ghost. Butoanele .lx-btn.ghost NU
   se mișcă: regula lor (0,3,0) bate regula de față (0,2,0) pe toate cele
   patru proprietăți. În arborele viu, .ghost gol mai există doar în
   dialogul de confirmare și în panoul Pro. */
.rc .ghost { background: transparent; border: 1px solid var(--rc-btn2-line); color: var(--rc-ink); border-radius: 999px; box-shadow: none; }
```

Verificare de cascadă (făcută la scriere): `.rc .lx-btn.ghost` (`redesign-c.css:790`, specificitate 0,3,0) declară exact aceleași patru proprietăți (background, border, color, border-radius) → câștigă în fața regulii noi (0,2,0) pentru orice element cu ambele clase. Singurul efect colateral posibil: variantele vechi `.ghost.small/.slim` din panourile moarte (§7) și-ar lua pastila dacă ar fi remontate sub `body.rc` — verdict: neutru spre dorit.

---

## 6. Testele de contrast care se extind

### 6.1 `src/lumin/redesignContrast.test.ts` (testul principal — tiparul lui: perechi din `PAIRS` + teste structurale pe regulile fișierului)

1. **Nicio pereche nouă în `PAIRS`** — toate regulile turei refolosesc perechi deja asertate (pastila, ink/bg, ink/surface, dim). Se spune explicit, ca să nu caute nimeni variabile noi: tura nu introduce nicio variabilă `--rc-*`.
2. **Test structural nou** (în stilul testelor „infractorii" din fișier — se citește lista de reguli parsată din `redesign-c.css`):

```ts
it('suprafețele târzii (valul 13) au regulile lor în stratul nou', () => {
  const deSelector = (frag: string) => rules.find(r => r.selector.includes(frag));
  // Titlul primei deschideri e Fraunces, iar cuvântul accentuat e cerneală.
  expect(deSelector('.fr.rc .fr-title')?.body).toContain('font-family: var(--rc-font-display)');
  expect(deSelector('.fr.rc .fr-title em')?.body).toContain('color: var(--rc-ink)');
  // Pericolul din dialog e pastila sistemului, nu perechea veche --reject.
  expect(deSelector('.rc .confirm-layer .reject')?.body).toContain('background: var(--rc-pill-bg)');
  // Cojile de dialog au raza foilor noi.
  expect(deSelector('.rc .premium-layer .detail-inner')?.body).toContain('border-radius: 22px');
  expect(deSelector('.rc .confirm-layer .detail-inner')?.body).toContain('border-radius: 22px');
  // Secundarul cojilor vechi e pastilă.
  expect(deSelector('.rc .ghost')?.body).toContain('border-radius: 999px');
  // Prețul din panou nu mai e text-cireașă.
  expect(deSelector('.rc .premium-price')?.body).toContain('color: var(--rc-ink)');
});
```

3. **Lista de excepții a testului existent** „cireașa e umplere doar prin plăci/butoane, niciodată text pe suprafețe deschise": se adaugă `'.rc .premium-personal'` în `allowed` (e o tentă-umplere, aceeași familie cu plăcile permise). Fără adăugarea asta, testul pică pe regula nouă — e parte din tură, nu ocolire.

### 6.2 `src/regressionGuards.test.ts` (santinele de sursă — tiparul există deja: rândul 30, `expect(quiz).not.toContain('v3-')` pentru TasteQuiz)

```ts
it('valul 13: rădăcinile suprafețelor târzii poartă scopul noului sistem', () => {
  expect(src('./ui/FirstRun.tsx')).toContain('className="v3-screen fr rc"');
  expect(src('./ui/HowItWorks.tsx')).toContain('className="hiw rc"');
  expect(src('./ui/PremiumPanel.tsx')).toContain('className="detail premium-layer"');
  // Capcana turei: `rc` gol pe o rădăcină .detail ar face vălul opac.
  expect(src('./ui/PremiumPanel.tsx')).not.toContain('className="detail rc"');
  expect(src('./ui/ConfirmDialog.tsx')).toContain('className="detail confirm-layer"');
});
```

### 6.3 Ce NU se atinge

- `src/styles.contrast.test.ts` citește doar `styles.css`/`styles.concept.css` (tokenii temei vechi) — tura nu schimbă niciun token vechi, deci nicio aserție nouă acolo. Defectul `--reject` pe luminos (4,01:1) nu se „repară" în token (butonul de sortare folosește altă pereche, `--reject-solid`, deja acoperită de acel test); se ocolește prin scopul `.confirm-layer`, iar santinela stă în testul de la 6.1.
- Testele de componente existente (`a11yLabels.test.tsx` citește FirstRun; testele de paywall) nu își schimbă obiectul: se adaugă clase, nu se mișcă etichete sau structuri. Suita întreagă trebuie să treacă fără modificări la ele.

---

## 7. Riscuri — cine mai folosește aceleași clase vechi

Verificat prin căutare în tot `src/` pe capul curent. Faptul-cheie: **`src/App.tsx` nu e importat de nimic** (`src/main.tsx` randează doar `LuminApp`) — toate panourile `src/ui/*` care atârnă de el sunt cod mort în aplicația vie. Riscurile reale sunt doar cele din arborele viu.

| Clasă | Alți utilizatori (fișier) | Viu/Mort | Verdict |
|---|---|---|---|
| `.v3-cta` | `src/ui/RitualDone.tsx:87` (sfârșitul ritualului zilnic, importat de `src/lumin/SwipeSort.tsx:7`) | **VIU** | Regulile noi sunt scopate `.fr.rc`/`.hiw.rc` → RitualDone **nu se mișcă**. O „reparare" globală a lui `.v3-cta` l-ar schimba și pe el — **de evitat**; scoparea e obligatorie |
| `.v3-cta` | `src/ui/TodayCard.tsx:91` (prin HomeDashboard ← App) | mort | neutru |
| `.v3-outline-btn`, `.v3-kicker` | `RitualDone.tsx:94,102` / `:69`; `AiProfileScreen.tsx:47,50,80,129,178`; `TodayCard.tsx` | viu (RitualDone) / mort | Aceeași scopare → RitualDone neatins; declarat |
| `.v3-screen` | `src/ui/AiProfileScreen.tsx:41` | mort | neutru |
| `.fr-*` (restul) | doar FirstRun + `fr-cta` în HowItWorks (în tură) | — | fără risc |
| CSS mort `.fr-option/.fr-modes/.fr-mode` (`styles.v3.css:306–321,456`) | niciun JSX (pasul de strictețe a fost scos; starea `mode` din `FirstRun.tsx:44` nu mai e randată — constatarea L1-9 din valul 12) | mort | în afara turei; nu se șterge nimic (regula casei: fișierele vechi nu se editează) |
| `.detail` / `.detail-inner` / `.detail-head` | 27 de componente `src/ui/*` (AlbumsPanel, AppearancePanel, BatchOpsPanel, …, ZenModePanel) | **toate moarte** (doar prin App.tsx); vii: doar PremiumPanel + ConfirmDialog | Regulile noi sunt scopate `.premium-layer`/`.confirm-layer` → chiar și o remontare viitoare a unui panou vechi își păstrează aspectul de azi. O regulă nesocopată pe `.detail-inner` ar fi **de evitat** |
| `.detail-head` | 26 de fișiere | moarte + PremiumPanel | regula de titlu e scopată `.premium-layer` ✓ |
| regula comună `design/system.css:260` (`.detail-inner, .error-boundary-card, .fr { border-radius: … }`) | ErrorBoundary — **viu** (înfășoară aplicația din `main.tsx`) | viu | **Nu se editează.** Raza nouă vine din suprascrieri scopate, nu din regula comună |
| `.ghost` (gol) | în viu: doar PremiumPanel + ConfirmDialog; variante `.ghost.small/.slim/.export-cta` în panouri moarte | mort | neutru spre dorit la o eventuală remontare |
| `.ghost` ca a doua clasă | `.lx-btn.ghost` peste tot în `src/lumin/*` | **viu** | protejat de specificitate (0,3,0 > 0,2,0, §5) — verificat proprietate cu proprietate |
| `.btn-accent` | 15 fișiere, majoritatea panouri moarte; vii: PremiumPanel, ConfirmDialog | mixt | deja aplatizat de regulile 440/789 — tura nu îl atinge |
| `.reject` | `src/lumin/SwipeSort.tsx` (butonul de respingere din sortare), `src/ui/ScoreReason.tsx`, `src/ui/TikTokSort.tsx`, BatchOpsPanel | **viu** (SwipeSort) | scopul `.confirm-layer` e **obligatoriu** — o regulă globală pe `.reject` ar recolora butonul de sortare. Așa cum e scrisă, sortarea nu se mișcă |
| `--font-display` (Space Grotesk) ca variabilă | zeci de reguli vechi (`.v3-today-title`, toate `.detail-head` etc.) | mixt | Tura **nu redefineste variabila** (ar reschimba toate suprafețele moarte și vechi dintr-un foc); fontul nou se aplică prin suprascrieri scopate, per suprafață |
| `.premium-*` | doar PremiumPanel (+ `ProThisMonth`, deja conform) | viu | fără risc |
| `.hiw-*` | doar HowItWorks | — | fără risc |

---

## 8. Ordinea sigură a turei + efortul

1. **Întâi cojile de dialog** (SPEC 3 + regula comună §5 + coaja din SPEC 4): raza de explozie cea mai mică, ambele scopate pe clase care există sau se adaugă o dată; se verifică imediat cu testele structurale noi (6.1). Dacă ceva arată greșit, dialogul și panoul sunt singurele afectate.
2. **Apoi HowItWorks** (SPEC 2): o clasă de JSX, 4 reguli, fără niciun alt utilizator al claselor.
3. **La urmă FirstRun** (SPEC 1): cele mai multe reguli și singura suprafață cu excepții de ilustrație (scena) — se verifică vizual pe ambele teme, inclusiv pastilele și punctele pe luminos, unde erau defectele.
4. **Testele** (6.1 + 6.2 + excepția `premium-personal`) intră în același commit cu regulile pe care le păzesc; suita întreagă + `redesignContrast.test.ts` verzi înainte de orice altceva.
5. **Verificarea pe ecran** (din APK, ambele teme): cele patru suprafețe + cele două suprafețe martor care NU trebuie să se miște — sfârșitul ritualului (RitualDone, după o sortare completă) și butonul de respingere din sortare (`.reject` din SwipeSort).

| Suprafață | Efort |
|---|---|
| ConfirmDialog (SPEC 3) | mic |
| Coaja Pro (SPEC 4) + regula `.ghost` (§5) | mic–mediu |
| HowItWorks (SPEC 2) | mic |
| FirstRun (SPEC 1) | mediu |
| **Tura întreagă** | **mediu** (un singur bloc de ~35 de reguli în redesign-c.css, 3 clase de JSX, 2 teste extinse) |

---

## 9. Lista de verificare a turei (pentru Claude, pas cu pas)

**Pregătire**
- [ ] Pornesc de la capul curent al lui `claude/redesign-c`; nu ating niciun fișier CSS vechi (`styles.css`, `styles.concept.css`, `styles.v3.css`, `lumin.css`, `design/system.css`, `palettes.css` rămân neatinse).
- [ ] Reconfirm regula de cascadă din §0.3: niciun `rc` gol pe o rădăcină `.detail`.

**JSX (doar clase, 3 atingeri)**
- [ ] `FirstRun.tsx:110` → `className="v3-screen fr rc"`.
- [ ] `HowItWorks.tsx:25` → `className="hiw rc"`.
- [ ] `PremiumPanel.tsx:183` → `className="detail premium-layer"`.
- [ ] ConfirmDialog: **zero** schimbări de JSX (scopul e `confirm-layer`, existent).

**CSS — un singur bloc nou la finalul `src/lumin/redesign-c.css`**
- [ ] Regula comună `.rc .ghost` (§5).
- [ ] Blocul FirstRun: grila stinsă + raza 0, titlul Fraunces, `em` pe ink, marca Fraunces, kickerul sans, CTA cu înălțime elastică + săgeata ieșită din mono, secundarul pastilă, pastilele de beneficii pe `--rc-raised`, urma punctelor din cerneală, aurora scenei stinsă, sclipirile cireașă, macheta permisiunii pe suprafață, `.fr-safe` la raza de 20 px (§1.3).
- [ ] Blocul HowItWorks: marginea sigură de jos, raza închiderii 999 px, CTA elastic + săgeata (§2.3).
- [ ] Blocul ConfirmDialog: foaia la 22 px + `--elev-1`, câmpul pe `--rc-raised`, butoanele la minimum 48 px, `.reject` scopat pe pastila cireașă (§3.3).
- [ ] Blocul coaja Pro: foaia la 22 px + `--elev-1`, titlul Fraunces 19 px, închiderea 44×44, `.premium-personal` la raza de 20 px, `.premium-price` pe ink, `.premium-restore` la 12,5 px (§4.3).
- [ ] Nicio variabilă `--rc-*` nouă; niciun degrade nou; cireașa rămâne umplere.

**Teste**
- [ ] `redesignContrast.test.ts`: testul structural nou de la §6.1 trece; `'.rc .premium-personal'` adăugat în lista `allowed` a testului de umplere.
- [ ] `regressionGuards.test.ts`: santinela de rădăcini de la §6.2 trece (inclusiv aserția negativă `detail rc`).
- [ ] `styles.contrast.test.ts`: neatins, trece ca înainte.
- [ ] Suita întreagă verde, fără modificări la testele de componente existente.

**Verificare pe ecran (APK, ambele teme)**
- [ ] FirstRun pasul 0: fără grilă violet, fără aurora în scenă; titlu serif cu cuvântul accentuat în cerneală; pastilele de beneficii au contur și pe luminos; punctele de progres se văd și pe luminos; sclipirile se văd și pe luminos.
- [ ] FirstRun pasul 2: kickerul nu mai e mono; butonul secundar e pastilă cu chenar neutru; macheta permisiunii stă pe suprafață.
- [ ] HowItWorks: butonul final stă deasupra barei de gesturi; închiderea e rotundă.
- [ ] ConfirmDialog (de ex. „uită învățarea" din BrainScreen): foaie cu colțuri de 22 px; „Anulează" e pastilă; varianta de pericol e pastila cireașă pe ambele teme (pe luminos nu mai e portocaliul de 4,01:1); promptul cu câmp de text: câmpul se distinge de foaie.
- [ ] Panoul Pro: titlul e serif; închiderea e pastilă de 44 px; prețul curent e în cerneală; interiorul (planuri, avantaje, „Pro luna asta") e neschimbat.
- [ ] Martorii nemișcați: sfârșitul ritualului zilnic (RitualDone) arată ca înainte; butonul de respingere din sortare arată ca înainte; orice foaie veche `.detail` deschisă din cod mort nu există în aplicația vie (verificarea e prin construcție: scopurile).

**Ce NU face parte din tură** (declarat, ca să nu se amestece): vălul `rgba(5,6,8,0.92)` al foilor rămâne; scena FirstRun și grilele HowItWorks rămân ilustrații cu culorile lor; legătura `fr-demo-link` rămâne text-accent; CSS-ul mort `.fr-option/.fr-modes` și starea `mode` din FirstRun rămân (curățenia lor e altă tură); umbrele funcționale (`.premium-buy`, separarea foii prin `--elev-1`) rămân.

---

*(Continuarea — părțile C și D — e în fișierul pereche `val-13-anexa.md`, același commit; raportul a fost împărțit în două fișiere doar din limita tehnică a trimiterii.)*
