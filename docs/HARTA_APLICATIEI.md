# Harta aplicației Cherrypic

Ce ecrane are aplicația, ce vezi pe fiecare, ce poți face și unde stă fiecare funcție.
Scrisă din cod (`src/lumin/`) și verificată rulând aplicația (Playwright, 393×820, ro-RO;
capturi înainte/după în `research_notes/ia/`, în afara git).

Treaba aplicației, într-o frază: **ține galeria telefonului în ordine** — alege pozele bune,
scoate pozele mișcate sau ratate, dublurile și capturile, și te ajută în fiecare zi cu pozele
noi, pe ecranul **Azi**.

---

## 1. Structura, pe scurt

### Bara de jos (de la stânga la dreapta, în ordinea treburii)

| Poziție | Eticheta (RO) | Ce e | Folosire |
|---|---|---|---|
| 1 | **Azi** | Pozele de azi: ce a păstrat AI-ul, ce mai ai de ales, amintirea zilei | zilnic |
| 2 | **Galerie** | Toate pozele: caută, filtrează, pe zile, oameni, momente | zilnic / des |
| 3 (mijloc, rotund) | **Asistent** | O acțiune, nu o pagină: deschide „Întreabă-ți galeria” (cauți poze sau ceri ceva: „fă-mi un film”, „găsește dublurile”, „adaugă poze”) | des |
| 4 | **Ordine** (până la 4.1: Curățenie) | Câte luni sunt în ordine și care urmează; dedesubt, pozele în plus: serii, „Nu păstrez”, dosare, capturi vechi, clipuri | săptămânal |
| 5 | **Creații** | Filme, colaje, amintiri, jocuri făcute din poze (nu schimbă galeria) | rar |

### În afara barei

| Loc | Cum ajungi | Ce e |
|---|---|---|
| **Setări** | rotița ⚙ sus-dreapta, pe **fiecare** ecran principal (în Galerie stă în rândul căutării) | limbă, text, temă, cât decide AI-ul singur, Pro, aspect, telefon, date, ajutor |
| **AI-ul tău** | cardul „AI-ul tău” de pe Azi (blocul „Galeria ta”) și rândul „AI-ul tău” din Setări | cât de bine te imită, ce a învățat, oamenii, antrenamentul, Cloud |
| **Ajutor** (turul, raport, licențe) | Setări → „Ajutor și despre” (ultimul grup) | |
| Sortarea (pachetul de carduri) | butoanele „Sortează acum”, „Verifică”, „De ales”, „Sortează luna” etc. | glisezi dreapta = Păstrez, stânga = Nu păstrez |
| Poza mare | atingi orice poză | Trimite, Similare, Mai mult, Păstrez / Nu păstrez |

### Înainte → după

| Înainte | După | De ce |
|---|---|---|
| Bara: Azi · Galerie · **Întreabă** · Curățenie · **Studio** | Azi · Galerie · **Asistent** · Curățenie · **Creații** | „Studio” nu spunea ce face (sună a editor foto, iar editorul a fost scos); „Întreabă” părea o pagină de întrebări, nu un asistent care și face lucruri |
| Fila „Studio” = creații **+ tot ecranul „AI-ul tău”** (gust, oameni, „Uită ce a învățat”) dedesubt | „Creații” = doar creații, pe categorii; **„AI-ul tău” are pagina lui** | două lucruri fără legătură pe același ecran; cardul „AI-ul tău” de pe Azi ducea la „Studio” |
| Studio: 10 dale fără categorie + „Mai multe idei” | 4 categorii cu titlu: Filme și colaje · Familie · Amintiri · Jocuri | se vede ce fel de lucru e fiecare dală |
| „Vezi tot” din banda Studio de pe Azi deschidea **o a doua copie** a Studio-ului, peste Azi | „Vezi tot” duce la fila Creații | dublură |
| Rotița Setărilor: pe Azi, Curățenie, Studio; **lipsea în Galerie** | pe toate ecranele principale (și pe AI-ul tău); în Galerie, în rândul căutării | un singur mod de a ajunge la Setări |
| Ecranele n-aveau o frază care să spună la ce folosesc | sub fiecare titlu, un rând: Azi, Galerie, Curățenie, Creații, AI-ul tău, Setări | cerut: „nu e clar ce arată fiecare pagină” |
| Galerie: Poze · Momente · Oameni · Zile · ⋯ (Capturi, Luni, Hartă) | Poze · **Zile** · Oameni · Momente · ⋯ (**Capturi și documente**, **Cât e sortat**, Hartă), fiecare cu un rând de explicație în meniul ⋯ | „Luni” se confunda cu peretele (care e tot pe luni) și cu „Zile”: de fapt arată cât e sortat din galeria telefonului |
| Setări: turul era în „Text, limbă, ajutor”; raportul, recomandarea, licențele, răzlețe la final | „Text, limbă, temă” sus; **„Ajutor și despre”** jos: turul, raportul, recomandarea, licențele | tot ajutorul într-un loc |
| Setări: AI-ul (cât decide, cât de strict, mod) amestecat cu Pro, aspect, fundal, motoare | ordinea: ușor de folosit → AI (pagina lui, cât decide, cât de strict, pentru ce) → Pro → aspect → seara / în fundal / motoare → date și unelte → ajutor | se caută în ordinea asta |
| Turul: 8 pași, „Studio = creații + ce a învățat AI-ul” | 9 pași, în ordinea barei: Azi → sortare → Galerie → Asistent → Curățenie → Creații → **AI-ul tău** → Setări | turul spune structura nouă |
| „‹” din Setări ducea mereu la Azi | „‹” (și butonul înapoi al telefonului) din Setări și AI-ul tău duce de unde ai venit | |

### Scoase sau unite

| Ce | Ce s-a întâmplat | Motiv |
|---|---|---|
| `StudioScreen` (ecranul Studio deschis peste Azi de la „Vezi tot”) | scos; „Vezi tot” duce la fila Creații | era o copie a filei, cu aceleași dale |
| „AI-ul tău” din fila Studio | mutat pe pagina „AI-ul tău” (`AiPage.tsx`) | n-avea legătură cu creațiile |
| Rândul „Turul aplicației” din grupul „Text, limbă, ajutor” | mutat în „Ajutor și despre” | |

Nicio funcție nu a fost scoasă: toate rămân accesibile. `BrainScreen` în varianta „ecran
întreg” (cu „Cât îmi dai voie”, spațiu eliberat, curățenia casei, clipuri) nu era montat
nicăieri nici înainte (cod mort, lăsat neatins: acele carduri trăiesc în Setări și Curățenie).

---

## 2. Pagină cu pagină

### Azi (`TodayScreen.tsx`)

**Ce vezi aici.** Salutul și data, cu rândul „Pozele de azi: ce am păstrat și ce mai ai de
ales.” Când există, sus stau **poveștile** pe tot ecranul (cadre: „3 poze de văzut”, poza
zilei, seria de ordonat…). Apoi:

- **Poza zilei** (amintire de acum N ani sau cea mai frumoasă din săptămână): „Vezi pozele”,
  „Poza vie”, „Refă poza”, „Poveste”.
- **Blocul principal**: în timpul citirii — progresul; altfel „N poze noi în galerie”
  („Lasă AI-ul să le aleagă”), sau „Azi ai făcut N poze. Ți-am păstrat M.” cu defalcarea și
  „Vezi care și de ce ›” (duce la Galerie → ziua de azi).
- Carduri care apar doar când e cazul, câte unul: sfârșitul probei Pro, oferta „lasă-mă să
  decid singur”, raportul de dimineață, descărcarea motoarelor AI, pauza pentru antrenament,
  citirea galeriei (Oprește / Continuă / „Lucrez la galeria ta”), citirea oprită, rezultatul
  primei priviri („Te-am ghicit?”), rezultatul citirii (cu oferta Pro înainte/după),
  „Am sortat N poze noi”.
- **Alegerile de azi** (pozele păstrate, mari, cu motivul).
- **„Un minut azi”** (5+ poze vechi de ales, când azi nu mai e nimic): anii vechi, câte o lună pe rând
  („Punem în ordine iulie 2023?”), cel mult 10–12 întrebări, cele mai nesigure întâi (`minuteBatch.ts`). La final,
  restul lunii se închide dintr-o atingere, cu „Pune înapoi” (`pastMonth.ts`): „Iulie 2023 e gata. Mai ai 14 luni.”
- **„N poze de ales”**: „Verifică” (sortarea) și „Acceptă tot” (Pro).
- **Antrenamentul** (sub 30 de alegeri, galerie de 50+ poze).
- „Cine e?” / „E el?” (numele fețelor), **„Cherrypic îți propune”** (propuneri dintr-o
  atingere: lună de terminat, serii, eveniment, capturi vechi, salvarea…).
- **„Acum un an”** (cu „Refă poza” și „Film”).
- **„Galeria ta”**: cât e sortat (→ Galerie → Cât e sortat) și cardul **AI-ul tău** (→ pagina AI-ul tău).
- **„Mai multe”** (pliat): banda Creații („Vezi tot” → fila Creații), poza uitată, votul
  familiei pe seria săptămânii, „Ai mai fost aici”, capsula de deschis, cine lipsește din
  poze, zilele trecute.

**Ce poți face.** Să sortezi pozele de azi, să accepți alegerile AI-ului, să deschizi
ziua în Galerie, să vezi amintirea zilei, să numești oameni, să pornești/oprești citirea
galeriei, să antrenezi AI-ul. Modul de început (`beginner.ts`) ascunde blocurile secundare.

### Galerie (`DaysScreen.tsx`, `GalleryWall.tsx`)

**Ce vezi aici.** „Toate pozele tale. Caută, filtrează și vezi ce e păstrat.” Sus: căutarea
(cu microfon), „+” (adaugă poze), „Sortează tot” (pe telefon), ⚙. Apoi filele:

| Filă | Ce arată |
|---|---|
| **Poze** (peretele) | toate pozele, pe luni, cu coperta lunii; filtre Toate / Păstrate / De ales / Nu păstrez; ⋯ = mărimea grilei (2–5); chips: Galerie 3D, Neclare, Ochi închiși, dosarele inteligente, „Capturi și documente →”. La „De ales”: „Alege-le pe rând”; la „Nu păstrez”: cardul de ștergere. Apăsare lungă = selecție (Trimite, Colaj, Reel). |
| **Zile** | o carte pe zi: câte a păstrat, câte așteaptă; o zi deschisă: păstrate (Trimite, În galeria telefonului, Poveste, Colaj), de ales („Verifică”), serii, „Nu păstrez” (cu ștergerea), puse deoparte |
| **Oameni** | „Legăturile familiei” + grila fețelor (numești, unești). Un om deschis: Toate / Pe luni, Corectează (Nu e el / E altcineva / Păstrează ca astea), grup (Familie/Prieteni/Colegi), ziua de naștere, „Caută-l în toată galeria”, „Trimite un colaj”, album în telefon, Cum a crescut, Cu cine seamănă, Premierele, Jurnalul (PDF), film „de-a lungul timpului”, „Atunci și azi” |
| **Momente** | „Albumele tale” (păstrate de om; se redenumesc sau se desfac, pozele rămân), evenimentele găsite și momentele făcute singure. Evenimentele se propun pe Azi, cel mult unul pe zi: „Da, păstrează albumul” / „Alt nume” / „Nu” (`eventOffer.ts`) |
| ⋯ **Capturi și documente** | capturi de ecran, bonuri, documente, ținute separat; dosare, selecție multiplă, ștergere; intrarea în **Arhivă** |
| ⋯ **Cât e sortat** | lună de lună: cât din galeria telefonului e văzut și sortat; „Sortează” / „Verifică” pe lună; luna deschisă: cele mai bune (colaj, „printează” în album) |
| ⋯ **Hartă** | pozele pe hartă (online, OpenFreeMap) |

### Poza mare (`GalleryWall.tsx` → `Viewer`)

Jos: **Trimite** (cu scutul de partajare), **Similare**, **Mai mult**, apoi **Nu păstrez** /
**Păstrez**. Trage foaia în sus pentru detalii (ce vede AI-ul, de ce a ales, „Copia ta”).

„Mai mult” (grilă, doar ce se aplică pozei): Poza perfectă (din serie, cu fețe) · Poza vie ·
Refă poza (poze de 90+ zile) · Votul familiei (în serie) · Trimite protejat · În capsula
timpului · Mini-film (serie) · Copiază textul (dacă are text) · Descriere AI (cu Cloud) ·
Privată (PIN) · Șterge (doar pozele „Nu păstrez”).

### Asistent — „Întreabă-ți galeria” (`Assistant.tsx`)

**Ce vezi aici.** O conversație, pe telefon, fără internet. Sugestii din galeria ta: „Cele
mai bune poze cu {nume}”, „Găsește dublurile”, „Ce mă așteaptă?”, „Câte poze am?”,
„Fă-mi un film”, „Adaugă poze”.

**Ce poți face.** Să cauți („Mia la mare”, „geaca roșie”, „ieri”), să numeri, să afli când
ai făcut prima/ultima poză cu ceva, să deschizi sortarea pe ce așteaptă sau pe serii, să
faci un Reel sau un colaj, să faci anul în poze, să deschizi Ordine sau Creațiile, să
adaugi poze. Diferența față de căutarea din Galerie: căutarea doar filtrează peretele;
asistentul răspunde și face treaba.

### Ordine (`CleanScreen.tsx`)

**Ce vezi aici.** Sus: câte luni sunt în ordine și un singur lucru de făcut acum (citirea galeriei,
o lună veche, pozele aproape la fel). Apoi ce a hotărât AI-ul singur și harta lunilor, pe ani: o lună
gata e bifată, una deschisă arată câte poze are de ales și le deschide. Cât galeria nu e citită toată
sau e mică, nu se spune despre nicio lună că e în ordine. Dedesubt, doar cardurile care au ceva de arătat:

| Card | Ce face |
|---|---|
| Curățenia săptămânii | ce a pregătit pilotul din ultimele 7 zile, un buton (Pro săptămânal; gratuit, o dată pe lună) |
| Seriile, dintr-o atingere | în fiecare serie rămâne una (o alegi tu); restul trec la „Nu păstrez” |
| „Nu păstrez” încă în telefon | le trimite în coșul galeriei (confirmare Android) |
| Pe dosare | WhatsApp, descărcări, capturi…: „Vezi și alege” sau „Curăță dosarul” |
| Curățenia casei | „Nu păstrez” rămase în lunile trecute; capturi vechi de 30+ zile; copii identice |
| Clipuri video | copii ale aceluiași clip, clipuri de o clipă, cele mai mari |
| Spațiu eliberat | cât ai eliberat până acum |
| Raportul de încredere | cifre verificabile: poze cu oamenii tăi ținute departe de ștergerea în bloc, poze lăsate ție când AI-ul n-a fost sigur, respingeri verificate și salvate de tine, câte se mai pot pune înapoi; garanția „nimic fără Da-ul tău” |
| Cum se șterge | cei trei pași, spuși o dată |

### Creații (`Studio.tsx`)

**Ce vezi aici.** „Filme, colaje și amintiri făcute din pozele tale, gata de trimis. Nu mută
și nu șterge nimic din galerie.” Dalele, pe categorii:

| Categorie | Dale |
|---|---|
| Filme și colaje | Reel (cele mai bune ale săptămânii, vertical, cu muzică)\* · Creator de colaje · Luna pentru bunici · Mini-film\* · Un an într-un minut\* |
| Familie | Cum a crescut\* (alegi omul) · Cu cine semeni? (alegi omul) · Premierele (alegi omul) · Legăturile familiei · Alegeți împreună |
| Amintiri | Rezumate (săptămâna, luna, anul) · Anul în zâmbete · Capsula timpului · Coperta lunii · Profilul foto |
| Jocuri | Duelul pozelor (alegi poza mai bună, AI-ul învață) |

\* doar unde telefonul poate face filme (`burstFilmAvailable`). Fără oameni numiți, dalele
„pentru cine?” duc direct la Galerie → Oameni.

### AI-ul tău (`AiPage.tsx` + `BrainScreen.tsx`)

**Ce vezi aici.** „Cât de bine alege ca tine, ce a învățat și oamenii pe care îi
recunoaște.” Inelul cu procentul („Copia ta”), regula de siguranță (până verifici 15 poze
scoase, la cele nesigure te întreabă), portretul gustului, Cherrypic Cloud (pornit doar cu
acord), cifrele (poze văzute, alegeri, oameni), „Ce am învățat despre tine” (zi de zi vs.
un AI obișnuit, oamenii preferați, subiecte), **Antrenează-mă (2 minute)**, Oamenii tăi,
nota de confidențialitate, **Uită ce a învățat**.

### Setări (`SettingsScreen.tsx`)

**Ce vezi aici.** „Limba, textul, cât decide AI-ul singur, copiile de rezervă și ajutorul.”
Grupurile, în ordine:

1. **Text, limbă, temă**: Text mare, Limba (6), Tema (întunecat/luminos/auto).
2. **AI-ul tău** (→ pagina lui) · **Cât îmi dai voie să fac singur** (cu nota „nimic nu se
   șterge fără tine”) · **Cât de strict e AI-ul** · **Pentru ce îți folosești pozele**
   (zilnic, părinte, vânzător, creator).
3. **Cherrypic Pro**.
4. **Aspect**: culori, vibrații, HDR (și, doar în build-urile de test, „nelimitat”).
5. **Seara** (notificările), **Lucru în fundal** (bateria), **Motoare AI pe telefon**.
6. **Date și unelte** (pliat): albume în telefon pe luni / pe oameni (și automat), Poze
   private (PIN), Copie automată, Arhivă automată, Copie de rezervă, Golește sesiunea.
7. **Ajutor și despre**: Turul aplicației, Trimite un raport de probleme, Recomandă unui
   prieten, Licențe; jos, versiunea.

### Suprapuneri (nu sunt file)

| Ce | De unde se deschide |
|---|---|
| Sortarea (`SwipeSort`) | Azi, Galerie (zi, lună, „De ales”), Curățenie (dosare), Asistent, notificări |
| Primii pași (`FirstRun`), testul de gust (`TasteQuiz`), motoarele AI (`EnginesIntro`) | singure, la început; testul și din AI-ul tău / Azi |
| Turul (`AppTour`) | singur, după prima sortare sau a doua zi; din Setări → Ajutor |
| Pro (`PremiumPanel`) | Setări, „Acceptă tot”, ofertele de pe Azi și Curățenie; o singură dată, după o probă oarbă cu cel puțin 17 din 20 |
| „Lucrez la galeria ta” | cardul de citire de pe Azi |
| Bara „Anulează” (`UndoBar`), confirmările, previzualizarea coșului (peste 10 poze: de ce pleacă, pe grupuri; cele cu oameni primele; atingi una și rămâne) | după acțiuni |

---

## 3. Toate funcțiile

Frecvența: Z = zilnic, S = săptămânal, L = lunar / ocazional, R = rar.

| Funcție | Unde (drumul principal) | Alte drumuri | Ce face | Frecv. |
|---|---|---|---|---|
| Sortarea zilei | Azi → „Sortează acum” / „Verifică” | notificarea de seară, poveștile | glisezi Păstrez / Nu păstrez; AI-ul învață | Z |
| Acceptă alegerile AI-ului | Azi → „Acceptă tot” (Pro) | | păstrează ce a propus AI-ul | Z |
| Adaugă poze | Galerie → „+” | Azi (fără poze), Asistent | import manual din telefon | R |
| Sortează toată galeria | Galerie → „Sortează tot” | Galerie → Cât e sortat | citește și sortează lunile lipsă | L |
| Căutare | Galerie → căutarea (și cu vocea) | Asistent, notificarea | după cuvinte, oameni, ce se vede | S |
| Filtre Păstrate / De ales / Nu păstrez | Galerie → Poze | | | S |
| Neclare / Ochi închiși / dosare inteligente | Galerie → Poze (chips) | | | L |
| Galerie 3D (tunelul) | Galerie → Poze (chip) | | plimbare prin ani | R |
| Mărimea grilei | Galerie → Poze → ⋯ | ciupit | 2–5 coloane | R |
| Selecție multiplă: Trimite / Colaj / Reel | Galerie → apăsare lungă | | | L |
| Ziua deschisă | Galerie → Zile | Azi („Vezi care și de ce”) | ce a păstrat, serii, „Nu păstrez” | S |
| Oamenii: numire, corectare, grupuri, zi de naștere | Galerie → Oameni | Azi („Cine e?”), AI-ul tău | | L |
| Legăturile familiei | Galerie → Oameni | Creații → Familie | | R |
| Momente (albume automate) | Galerie → Momente | | | L |
| Capturi și documente (dosare, ștergere) | Galerie → ⋯ → Capturi și documente | chip „Capturi și documente →” | | L |
| Arhiva | Galerie → ⋯ → Capturi și documente → Arhivă | Setări → Date (automat) | pozele vechi și slabe, scoase din drum | R |
| Cât e sortat (pe luni) | Galerie → ⋯ → Cât e sortat | Azi → „Galeria ta” | | L |
| Harta | Galerie → ⋯ → Hartă | notificare | | R |
| Poza mare: Trimite, Similare, Păstrez/Nu păstrez | orice poză | | | Z |
| Poza perfectă, Poza vie, Refă poza, Votul familiei, Trimite protejat, Capsulă, Mini-film, Copiază textul, Descriere AI, Privată, Șterge | poza mare → Mai mult | Azi (poza zilei, amintiri, vot) | | R |
| Asistentul | butonul din mijloc | | caută și face (film, colaj, dubluri, sortare) | S |
| Curățenia săptămânii | Ordine | notificare | | S |
| Seriile, dintr-o atingere | Ordine | Asistent („Găsește dublurile”), Azi (propuneri) | | S |
| Ștergerea „Nu păstrez” | Ordine | Galerie → Nu păstrez, zi deschisă | coșul galeriei, 30 de zile | S |
| Pe dosare | Ordine | | | L |
| Curățenia casei (capturi vechi, copii identice) | Ordine | | | L |
| Clipuri video | Ordine | | | L |
| Spațiu eliberat | Ordine | | | L |
| Reel, colaj, luna pentru bunici, mini-film, un an într-un minut | Creații | Azi → Mai multe (bandă), zi / lună (Colaj, Poveste), Asistent | | L |
| Cum a crescut, Cu cine semeni, Premierele | Creații | Galerie → Oameni → omul | | R |
| Alegeți împreună, Duelul | Creații | | | R |
| Rezumate, Anul în zâmbete, Coperta lunii, Profilul foto | Creații | | | R |
| Capsula timpului | Creații | poza mare → Mai mult; Azi (de deschis) | | R |
| Jurnalul unui om (PDF), „Atunci și azi”, film „de-a lungul timpului” | Galerie → Oameni → omul | | | R |
| Albume în galeria telefonului | zi / lună / om | Setări → Date | | R |
| Cât de bine te imită, ce a învățat | AI-ul tău | | | L |
| Antrenamentul | AI-ul tău | Azi (card), Asistent | | L |
| Uită ce a învățat | AI-ul tău (jos) | | | R |
| Cherrypic Cloud | AI-ul tău | | a doua părere, cu acord | R |
| Cât decide singur, cât de strict, pentru ce | Setări | Azi (oferta „decid singur”) | | R |
| Limbă, text mare, temă, culori, vibrații, HDR | Setări | | | R |
| Notificări de seară, lucru în fundal, motoare AI | Setări | Azi (bateria, motoarele) | | R |
| Poze private (PIN) | Setări → Date | poza mare → Privată | | R |
| Copie automată / de rezervă, arhivă automată, golește | Setări → Date | | | R |
| Turul, raport, recomandă, licențe | Setări → Ajutor și despre | | | R |
| Pro | Setări | Azi, Curățenie (ofertele) | | R |

---

## 4. Ce a rămas de discutat (nu s-a schimbat acum)

- **Azi e încă lung** pentru un om care are de toate (până la ~15 blocuri când sunt toate
  active). Cardurile secundare sunt deja sub „Mai multe”; următorul pas ar fi ca o parte din
  „Mai multe” (votul săptămânii, „Ai mai fost aici”, cine lipsește) să treacă în Creații.
- **Creațiile sunt și pe Azi** (banda din „Mai multe”) și **pe pagina omului** (Cum a crescut,
  Cu cine seamănă, Premierele). Sunt intrări din context, intenționat; pot fi rărite dacă
  testele arată că încurcă.
- **„Mai mult” din poza mare** are până la 11 unelte; Poza vie, Refă poza, Capsula și
  Descriere AI sunt rare și ar putea sta sub un al doilea nivel.
- Textele de marketing Pro (`premium.cp.*`) încă spun „Studio”; nu le-am atins (prețuri /
  abonament nu sunt în această lucrare).
