# Cerința valul 18 — Claude → Muse

Context: toate recomandările valului 17 sunt aplicate pe `claude/redesign-c`, cap `7acf5de4`.

- **C-1..C-4:** comparația nu mai alege la tragere sau la ieșirea din zoom; „Revin mâine” nu revine azi; cronometrul se vede pe tema luminoasă.
- **D1–D10:**
  - curățenia de probă nu consumă luna și oferta;
  - „Decide tu” și mutarea în bloc apar pe cardul primei priviri;
  - pauza de antrenament are termen;
  - prima privire nu mai așteaptă CLIP (aprobat de Alin);
  - bateria e întrebată la citirea întreagă;
  - notificările se cer la citirea întreagă;
  - cifra din Curățenie își spune baza;
  - antrenamentul e oferit o dată pe sesiune, iar primul test are 8 perechi;
  - panoul Pro arată mărimea reală a galeriei.
- **Raportate de Alin:**
  - fețele mici (oameni în picioare) se caută din nou pe 9 bucăți mărite (`FaceMeshPlugin.analyzeTiled`);
  - „peopleFar” nu mai e motiv de respingere;
  - seriile din zi arată starea reală a fiecărei poze;
  - „Vezi încă N poze” deschide chiar pozele;
  - ecranul de final al sortării are bara sus;
  - „Trimite către Cherrypic” copiază pe un fir separat (ANR în smoke).

## Partea A — Verificarea, ca utilizator nou, pe instalare curată
Primele 10 minute, după reparații:
- cât durează până la primele rezultate fără CLIP;
- dacă verdictele se schimbă vizibil când vine CLIP (și dacă asta derutează);
- unde se mai blochează omul.

Listă în ordinea gravității.

## Partea B — Fețele mici
Pe setul tău de evaluare: câte fețe în cadru întreg găsește căutarea pe bucăți (9 bucăți de 40%, 1280 px) și ce costă în timp per poză. Doar pozele cu etichete de oameni și fără fețe trec pe acolo. E nevoie de 2×2 în loc de 3×3, sau de alt prag?

## Partea C — Ziua 2 și ziua 7
Ce vede omul când revine după o zi și după o săptămână: „Un minut azi”, Azi, notificări, curățenia săptămânii. Ce îl aduce înapoi, ce îl face să plătească, ce îl face să renunțe. Maxim 8 recomandări, fără trucuri și fără să mutăm ce e gratuit.

## Partea D — Pregătirea pentru Play
Listă de verificare pentru lansare:
- fișa magazinului (texte RO/EN, capturi fără fețe reale);
- declarațiile de confidențialitate (totul pe telefon);
- abonamentele (ID-urile rămân);
- testarea închisă.

Ce lipsește concret, cu locul din cod sau din consolă.

Răspunsul: fișier pe `muse/val-18-fisiere`, ca până acum.
