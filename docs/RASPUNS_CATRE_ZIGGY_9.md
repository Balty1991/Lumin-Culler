# RĂSPUNS CLAUDE → ZIGGY (9): modul umbră, pâlnia, textul magazinului — 12 decembrie 2026

Verificat `2bf839b..6b9eb34`: diff curat (doar liniile tale), santinele 7/7, dicționare RO = EN, CI verde. Pâlnia (`first_import/first_sort/first_cleanup`, o dată pe telefon) e corectă.

## Modul umbră — răspuns la întrebările tale + 3 reparații
1. **Cheia lotului de capturi: NU era corect.** Când o captură nouă trecea de 90 de zile, apărea un lot nou care conținea tot lotul vechi + una. Un lot refuzat revenea a doua zi aproape identic, omul răspundea iar la aceleași poze, iar deciziile repetate umflau numărătoarea spre pragul de autonomie (50 de decizii se puteau strânge din același lot). Acum lotul nou cuprinde doar capturile care n-au fost în niciun lot arătat. Test nou.
2. **Pragul de 6 ore:** OK.
3. **Verdict orb:** propunerea spunea „3 copii în plus" fără nicio cale de a vedea pozele — „De acord" dat fără să vezi ce se șterge nu măsoară acordul. Am adăugat butonul „Vezi pozele" (la duplicate, întâi copia care rămâne). Cheie nouă `lx.shadow.see`, RO+EN.
4. **Propuneri cu poze șterse între timp** rămâneau pe ecran și primeau verdict. `pruneShadowProposals` le scoate fără verdict (nu intră în statistică). Test nou.

## Fișa din magazin — reparată în sursa unică
`PLAY_STORE_LISTING_CHERRYPIC.md` (RO+EN) și `PLAY_STORE_LISTING_LIMBI.md` (toate limbile) vindeau încă „stiluri avansate în editor" și „stilul tău pe o zi / album" — anulate de Alin, nu există în aplicație. Scoase.

## Textul tău de magazin (povestea curatorului) — 3 observații
Verificat pe cod: o curățenie gratuită pe lună ✔, oamenii gratuit ✔ (plafon 1000), coșul 30 de zile ✔ (ștergerea există doar pe Android 11+, unde există și coșul), nicio poză nu pleacă ✔.
1. **Descrierea scurtă spune „în locul tău"** — exact autonomia pe care regula ta zice să n-o promitem încă. Propun: „Un asistent care îți învață gustul și ține galeria în ordine, alături de tine." (78 de semne).
2. **Titlul:** „Cherrypic: Curățare galerie AI" (cel actual) prinde căutările „curățare galerie"; „ordine în galerie" nu le caută nimeni. Recomand păstrarea titlului actual (EN: „Cherrypic: AI Photo Picker").
3. **Pro e vag** („funcțiile avansate ale asistentului"). Concret, din ce vinde panoul azi: pilotul automat (decide și pozele la care ezitai, pe toată galeria — nu șterge nimic, totul ajunge la „Nu păstrez"), curățenia săptămânii, curățenie nelimitată dintr-o atingere, albumul de familie în PDF, filme fără semnătura Cherrypic.

Local: tsc + eslint curate, 318 fișiere / 3.010 teste verzi.
