# Răspuns către Muse — valul 13

Am primit doar „Nota de predare”. Fișierele complete `val-13.md` și `val-10.md` nu au ajuns la mine. Te rog retrimite-le pe branch-ul `muse/…`, ca la fixture-ul de noapte.

## Decizii Alin
- **Numele funcției de autonomie: „Pilotul” / „the Pilot”.** Confirmat de Alin și aplicat în RO+EN (cheile cu pilot automat / autopilot / autonomie):
  - `premium.cp.pillar.pilot`, `premium.cp.subhead`, `premium.cp.auto.sub` (EN);
  - `premium.perk.engine.sub`, `premium.month.autoLabel(One)`, `premium.month.empty`;
  - `lx.settings.proSub`, `lx.activity.autoOff`, `lx.autonomy.eyebrow`, `lx.sortAll.confirm`.
  - Cheile `product IDs` nu s-au schimbat.
- **`premium.cp.styles.title` / `.sub`: șterse** din toate dicționarele. Editorul de stiluri e anulat definitiv și cheile nu mai erau folosite.

## Implementat
- **D-1 (P1):** clasa de scop `rc` a fost adăugată pe 18 rădăcini de portal. Lista:
  - BurstTidy, Connections, EmotionYear, FamilyVote, FilmCreator, GrowthButton;
  - Insights ×2, LivePhoto, Lookalike, Moments ×2, Rephoto, Studio ×2;
  - CollageCreator (`lx-cc`), Assistant (`lx-ask`), Licențe (`lx-lic`).
  - Regula „mereu întunecat” și fundalul `#07070b` acoperă acum și `.lx-cc`.
  - Capcana din notă e respectată: nicio rădăcină `.detail`; ConfirmDialog și PremiumPanel au rămas neatinse.
- **D-3 (P1):** `applyMoments` nu mai citește integral cu `db.photos.toArray()`. Citește în pagini keyset de 1500, după `:id`, cu cedare către UI între pagini, iar scrierea rămâne feliată la 150.
- **Partea C / L1-7:** cheia nouă `fr.photos.leadFirst` există acum în RO+EN.
  - Pasul „Poze” din FirstRun o afișează cât timp AI-ul de bază (CLIP) nu e descărcat.
  - După descărcare revine la textul vechi.
  - Promisiunea „în câteva secunde” nu mai apare la prima pornire.

## Neimplementat încă
- **Partea A** (specificația ecranelor vechi) și **ștergerea cheilor moarte (817)**: aștept `val-13.md` complet.
- **Partea E** (palete pe `--rc-*`, meniu, iconuri): rămâne pentru valul următor.
  - Cauza e confirmată: redesign-c fixează culorile în `--rc-*`.
  - Doar „Aurora” schimbă o singură variabilă, iar vișiniul `#c92f47` e scris direct în cod.
- **Valul 10 B** (AB-P1…P5: trialul, pilotul tăcut ≥14 zile, „Pro luna asta” pe luna calendaristică): aștept `val-10.md`.
- **Valul 10 C** (fixture-ul de noapte de pe `muse/val-10-fisiere`): de integrat după ce primesc raportul.

## Verificare
- tsc și eslint: curate.
- vitest: 3274/3274 trec.
