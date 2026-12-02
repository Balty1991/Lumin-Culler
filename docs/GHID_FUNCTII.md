# Ghidul funcțiilor Cherrypic

Ce face fiecare funcție, unde o găsești și dacă merge. Verificat pe 2 decembrie 2026 în
browser (Vite + Playwright, ecran de telefon 393×820, limba română, ~30 de poze: reale,
dubluri, poze neclare, capturi de ecran), plus citirea codului pentru ce merge doar pe
telefon.

**Starea:**
- **merge**: am apăsat-o și a făcut ce spune;
- **reparată**: nu mergea sau spunea altceva decât face; reparată acum;
- **doar pe telefon**: are nevoie de aplicația Android (galeria telefonului, camera,
  motoarele AI native); în browser nu apare sau nu poate merge, iar codul arată că pe
  telefon e legată corect. De verificat pe un telefon real;
- **nu s-a putut încerca**: cere date pe care testul nu le-a avut (oameni numiți, serii).

---

## 1. Poza mare („Mai mult” din poza deschisă)

Deschizi o poză din Galerie, Azi, Momente, Zile sau Galeria 3D. Jos: „Trimite”, „Similare”,
„Mai mult”, apoi „Nu păstrez” / „Păstrez”. Sub fiecare unealtă din „Mai mult” scrie acum,
pe un rând, ce face.

| Funcția | Ce face | Starea |
|---|---|---|
| Trimite | Deschide foaia de trimitere a telefonului cu poza originală. Dacă poza are fețe, întâi îți propune „Trimite protejat”. | doar pe telefon (în browser originalul nu se păstrează după reîncărcare). **Reparată:** o trimitere eșuată nu mai mută poza la „Păstrate”. |
| Similare | Arată în Galerie pozele care seamănă cu aceasta; „× Toate pozele” revine. | merge |
| Păstrez / Nu păstrez | Hotărăști pentru poza asta; AI-ul învață din alegere. Nimic nu se șterge. | merge |
| Poza perfectă | Dintr-o serie: ia ochii deschiși din alt cadru și salvează o copie; originalul rămâne. Apare doar când are ce repara. | nu s-a putut încerca (cere serii cu fețe) |
| Poza vie | Face din poză un film scurt cu mișcare 3D (adâncimea calculată pe telefon). | doar pe telefon |
| Refă poza | Pentru poze mai vechi de 3 luni: deschide camera cu poza veche ca ghid, ca s-o refaci azi; apoi „atunci și acum”. | doar pe telefon (în browser fără cameră arată „Camera nu s-a putut deschide”, cu ✕) |
| Votul familiei | Telefonul trece din mână în mână; fiecare alege preferata din serie, pe ascuns; câștigătoarea rămâne păstrată. Apare doar la serii. | nu s-a putut încerca (seriile nu s-au format în browser) |
| Trimite protejat | Trimite o copie cu fețele estompate (le alegi tu) și fără locație. | merge (în browser descarcă copia; pe telefon deschide foaia de trimitere) |
| În capsula timpului | Pune poza (și altele, plus un mesaj) într-o capsulă sigilată; Cherrypic ți-o arată din nou peste o lună–5 ani. | merge („Capsula e sigilată. Se deschide pe …”) |
| Mini-film | Din poza asta și seria ei face un film scurt, cu trecerile calculate de AI. | doar pe telefon |
| Copiază textul | Copiază textul citit în poză (bonuri, acte). Apare doar când poza are text. | doar pe telefon (cititul textului e nativ) |
| Descriere AI | Scrie un text pentru postare despre poză. | doar pe telefon, cu AI-ul din cloud pornit |
| Privată | Ascunde poza cu un PIN, doar în Cherrypic (în galeria telefonului rămâne). O găsești în Setări → Date și unelte → Poze private. | merge (cere PIN, poza dispare din Galerie, mesaj de confirmare) |
| Șterge | Pentru pozele de la „Nu păstrez”: le șterge din telefon, după confirmarea Android (30 de zile în coș). | doar pe telefon |

## 2. Galerie

| Funcția | Unde | Ce face | Starea |
|---|---|---|---|
| Căutare (⌕) | sus | Caută după cuvinte, oameni, luni, locuri, text din poză. | merge (cuvinte, luni, „capturi”); căutarea după ce se vede („mare”, „pădure”) cere motorul vizual descărcat: doar pe telefon |
| + | sus | Adaugă poze în Cherrypic. | merge |
| Poze | filă | Toate pozele, pe luni; filtre Toate / Păstrate / De ales / Nu păstrez; „⋯” schimbă mărimea grilei. | merge |
| Galerie 3D | buton | Pozele într-un tunel 3D, înapoi în timp; atingi una ca s-o deschizi. | merge |
| Neclare | buton | Doar pozele mișcate sau neclare. | merge |
| Capturi și documente | buton | Capturile, bonurile și actele puse deoparte; „Selectează”, „Revezi-le pe rând”. | merge |
| Momente | filă | Pozele grupate pe momente (o zi, o parte a zilei); în moment: Decide tu, Trimite, Film, Colaj. | merge |
| Oameni | filă | Fețele găsite, le dai nume; de aici pleacă uneltele cu oameni. | doar pe telefon (recunoașterea fețelor e nativă); în browser: „Oamenii tăi apar aici” |
| Legăturile familiei | Oameni | Cine apare cu cine în poze. | nu s-a putut încerca (cere oameni numiți) |
| Zile | filă | Câte o zi pe rând, cu cifrele: păstrate / de decis / nu păstrez. | merge |
| ⋯ → Capturi / Luni / Hartă | filă | Capturile; cât e sortată fiecare lună; pozele pe hartă (dacă au locație). | merge (Harta e goală fără locație în poze și spune asta) |
| Selecție multiplă | ții apăsat pe o poză | Bifezi mai multe; jos: Trimite, Colaj (min. 3), Reel (min. 2). | merge. **Reparată:** după „Trimite” reușit selecția se închide, iar o trimitere eșuată nu mai marchează pozele „Păstrate”. |

## 3. Studio (fila Studio și banda de pe Azi)

Fiecare dală are sub titlu un rând cu ce face.

| Funcția | Ce face | Starea |
|---|---|---|
| Reel / TikTok | Cele mai bune poze ale săptămânii, vertical, cu muzică. | doar pe telefon (dala apare doar unde se pot face filme). Filmul din selecție a mers și în browser. |
| Mini-film | Alegi pozele, viteza, trecerea, formatul, culorile și muzica. | doar pe telefon (la fel) |
| Un an într-un minut | Câte o poză pe zi, pe muzică (cere poze din cel puțin 10 zile). | doar pe telefon |
| Cum a crescut | Fața unui om, lună de lună, într-un film. | doar pe telefon |
| Creator de colaje | 7 modele, format, fundal, spațiu, colțuri, titlu; Salvează / Trimite. | **reparată**: în browser rămânea la nesfârșit la „Pregătesc pozele…”; acum pornește cu pozele tale, iar fără poze spune ce e de făcut. Salvarea merge. |
| Luna pentru bunici | Cele mai bune 20 de poze păstrate cu oameni din ultima lună, colaj + trimite toate. | merge (fără destule poze spune „păstrează întâi cel puțin 3 poze cu oameni…”) |
| Cu cine semeni? | Compară fețele și arată procentul și pozele cele mai asemănătoare. | doar pe telefon; fără oameni numiți te duce la Oameni |
| Premierele | Prima zăpadă, prima mare, primul tort ale unui om. | doar pe telefon (cere oameni numiți) |
| Legăturile familiei | Cine apare cu cine. | doar pe telefon (cere oameni numiți; spune asta) |
| Alegeți împreună | Altcineva alege din 10 poze ce ar păstra; vezi cât vă seamănă gustul. Nu schimbă ce a învățat AI-ul de la tine. | merge (cere numele celui care alege) |
| Anul în zâmbete | Calendarul anului, fiecare zi colorată după cel mai mare zâmbet. | merge (în browser 0 zile: zâmbetele se măsoară pe telefon) |
| Capsula timpului | Poze și un mesaj, sigilate; ți le arăt din nou peste o lună–5 ani. | merge. **Descrierea reparată** (spunea „un mesaj pentru tine din viitor”). |
| Coperta lunii | Luna ta ca o copertă de revistă; salvezi sau trimiți. | **reparată**: la salvare spunea „Profilul e în galerie”; acum „Coperta e în galerie”. |
| Profilul foto | Ce fel de fotograf ai fost în ultima lună, într-un card. | merge. **Descrierea reparată** (spunea „luna asta”, dar în prima jumătate a lunii arată luna trecută). |
| Rezumate | Săptămâna, cele mai frumoase din lună și anul: colaj, film, calendar, carte foto. | **reparată**: fără poze păstrate destule, foaia era complet goală; acum spune ce lipsește. |
| Duelul pozelor | Din două poze aproape la fel alegi una; cealaltă merge la „Nu păstrez”. | **reparată**: fără serii arăta „0/0 — Ați fost de acord în 0 din 0 — Gusturile voastre seamănă deja mult”; acum spune că n-are perechi. **Descrierea reparată** (nu spunea că cealaltă poză e mutată). |
| AI-ul tău (la capătul filei) | Ce a învățat AI-ul, „Antrenează-mă”, oamenii, „Uită ce a învățat”. | merge |

## 4. Întreabă (butonul din mijloc)

| Întrebarea | Ce face | Starea |
|---|---|---|
| Cele mai bune poze | Cele mai reușite poze, primele cele bune. | merge (textul reparat: era „Cele mai reușite o poză…”) |
| Găsește dublurile | Seriile cu poze în plus și butonul de sortat. | merge; în browser seriile nu s-au format, deci „Galeria e curată” |
| Ce mă așteaptă? | Câte poze sunt de văzut + „Sortează acum”. | merge |
| Câte poze am? | Totalul, păstrate, de văzut. | merge |
| Fă-mi un film / fă un reel | Alege cele mai bune poze ale săptămânii și face Reel-ul. | **reparată**: fără poze păstrate spunea „N-am găsit destule poze cu „” pentru un Reel”; acum „Păstrează întâi câteva poze — apoi fac din ele un Reel.” |
| Adaugă poze | Deschide alegerea pozelor. | merge |
| poze neclare | Pozele mișcate/neclare. | **reparată**: răspundea „n-am găsit nimic” deși Galeria arăta 7 neclare (prag pe altă scară); acum găsește aceleași ca filtrul „Neclare”. |
| capturi / bonuri / facturi | Capturile și documentele. | merge |
| anul meu | Cardul anului, gata de trimis. | merge (descarcă / trimite cardul) |
| curăță WhatsApp | Te duce la Curățenie, la dosare. | merge |
| studio | Te duce la Studio. | merge |
| unde trimiți pozele? | Explică ce rămâne pe telefon. | merge |
| cine apare cel mai des | Oamenii numiți, cu numărul de poze. | merge (fără nume spune unde-i numești) |
| antrenează | Testul de gust de 2 minute. | merge |
| mare / pădure / geacă roșie | Caută după ce se vede în poză. | doar pe telefon (motorul vizual) |

## 5. Azi

| Funcția | Ce face | Starea |
|---|---|---|
| Ritualul zilei → Începe | Treci prin pozele de azi: Păstrez / Nu păstrez / Mai târziu. | merge |
| Decide tu | Pozele la care AI-ul nu e sigur, una câte una. | merge |
| Vezi care și de ce / Vezi ziua | Deschide ziua în Galerie, cu cifrele și pozele. | merge |
| Fă cardul (Rezumatul anului) | Cardul anului cu cele mai bune cadre. | merge |
| AI-ul tău | Duce la ce a învățat AI-ul. | **reparată**: ducea în capul filei Studio (la colaje), departe de partea cu AI-ul; acum derulează direct acolo. |
| Banda Studio + „Vezi tot” | Aceleași unelte ca în fila Studio. | merge |
| Capsula timpului (card) | Apare când ai capsule; se deschide la data aleasă. | merge (cardul apare după sigilare) |

## 6. Setări (rotița)

| Funcția | Ce face | Starea |
|---|---|---|
| Text mare | Normal / Mare / Foarte mare, în toată aplicația. | merge |
| Limba | RO, EN, DE, IT, ES, FR. | merge |
| Tema | Întunecat / Luminos / Auto. | merge |
| Turul aplicației | Ce face fiecare ecran, 8 pași. | merge |
| Cherrypic Pro | Abonamentul. | neatins în acest test |
| Cât decide singur | Doar îmi arăți / Decid ce e sigur / Decid tot. | merge (se poate alege) |
| Cât de strict e AI-ul | Blând / Echilibrat / Strict. | merge (se poate alege) |
| Pentru ce folosești pozele | Zilnic / Părinte / Vânzător / Creator. | merge (se poate alege) |
| Culori | Cherrypic / Aurora. | merge |
| Vibrații fine | Vibrație scurtă la decizii. | doar pe telefon |
| Luminozitate HDR | Pozele HDR mai luminoase pe ecranele care pot. | doar pe telefon |
| Date și unelte | Se deschide pe loc: albume în galerie (pe luni / pe oameni), poze private, copie automată, arhivare, copie de siguranță a AI-ului, „Șterge tot din aplicație”. | merge (albumele și copia automată: doar pe telefon) |
| Trimite un raport de probleme | Un fișier text cu versiunea și erorile, fără poze. | merge (în browser se descarcă) |
| Recomandă unui prieten | Trimite linkul din Play. | **reparată**: în browserul fără foaie de trimitere nu se întâmpla nimic; acum copiază linkul și spune asta. |
| Licențe | Modelele și bibliotecile folosite, cu autorii. | merge |

## 7. Ce am scos

Cartonașe vechi de pe Azi, înlocuite de dalele din Studio și pe care nu le mai afișa niciun
ecran (cod mort): Anul în zâmbete (card), Alegeți împreună (card), Cum a crescut (card),
Profilul foto (card), Duelul (card), Cu cine semeni (card), Premierele (card), Un an
într-un minut (card), Curățenia video de pe Azi (rând). Uneltele în sine au rămas, în
Studio și la Curățenie.

## 8. De verificat pe un telefon real

- Trimite / Trimite protejat / Șterge din poza mare (foaia de trimitere și confirmarea Android).
- Poza vie, Mini-film, Reel, Un an într-un minut, Cum a crescut (filme native).
- Refă poza (camera), Copiază textul (citirea textului), Descriere AI (cloud).
- Oamenii: recunoașterea fețelor, Cu cine semeni?, Premierele, Legăturile familiei, Luna pentru bunici cu fețe.
- Seriile (dubluri): Votul familiei, Duelul, Poza perfectă, „Găsește dublurile”, Curățenia.
- Vibrații, HDR, albumele în galeria telefonului, copia automată.
