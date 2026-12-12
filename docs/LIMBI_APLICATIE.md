# Limbile aplicației

Starea limbilor din interfață, măsurată din cod la 11 dec. 2026 (valul 2 de
testare, agentul „accesibilitate”). Fișele din Play Store pentru alte limbi
sunt separat, în `PLAY_STORE_LISTING_LIMBI.md` — aici e vorba doar de
aplicația însăși.

## Româna și engleza: complete

- **4.137 de chei fiecare** (numărate din `src/i18n/ro.ts` / `en.ts`;
  cifra veche din documentul ăsta, „2.445", număra doar o parte din formatări
  și era greșită). Paritate garantată de tipuri (`en.ts` e
  `Record<TranslationKey, string>` — o cheie doar în română e eroare de
  compilare) și de `src/i18n/parity.test.ts` pentru parametrii interpolați.
- Scanare la aceeași dată: nicio cheie literală folosită în cod nu lipsește
  din dicționare; familiile dinamice (`taste.question.*`, `lx.palette.*`,
  `lx.activity.status.*` etc.) au toate membrele în română și engleză.
- **Regula de lucru:** textul nou de interfață se scrie DOAR în română și
  engleză. Orice altă limbă rămâne în urmă în mod deliberat, nu din uitare —
  cu consecința măsurată mai jos.

## Germana, italiana, spaniola, franceza: parțiale (~42%), NU se pot alege din aplicație

Corectează versiunea anterioară a documentului, care spunea „62 de chei" și
„pot fi alese din aplicație". Realitatea din cod:

- Fiecare dicționar are **1.720 de chei din 4.137 (41,6%)**. Ce lipsește —
  **2.417 chei** — cade pe engleză (lanțul din `t()`, `src/i18n/index.ts`),
  niciodată pe cheia tehnică, niciodată pe ecran gol.
- În plus, ~25 de texte lungi pe limbă sunt încă în engleză în interiorul
  dicționarului (familiile `lx.why.*` și `lx.note.*` — explicațiile „de ce"
  ale verdictelor foto, adică exact textele de încredere ale aplicației).
- **Nu apar în selectorul de limbă din aplicație**: `OFFERED_LOCALES` e
  `['ro', 'en']` (Setări și `LocaleToggle`). Ajung active doar dacă omul își
  pune limba aplicației din setările Android (limba per-aplicație), prin
  `systemAppLocale` în `src/lumin/modernPhone.ts`. Capcană cunoscută: o limbă
  parțială salvată în stocare e citită la pornire ca engleză
  (`readStoredLocale`), apoi reaplicată din setarea Android — prima vopsea a
  ecranului poate fi în engleză.
- Consecința regulii „doar RO/EN": fiecare funcție nouă adâncește amestecul.
  Exemplu proaspăt (redesign v2, 11 dec.): `lx.nav.people`, `lx.nav.more`,
  `lx.nav.ai` și familia `lx.curator.*` nu există în cele patru dicționare,
  deci bara de jos a unui utilizator german arată „Heute · Galerie ·
  Assistent · People · More" — două etichete din cinci în engleză.
- Testul de paritate verifică și aceste patru limbi pentru cheile pe care le
  au: fără chei străine, cu aceiași parametri ca engleza.

Completarea lor e o decizie de produs pentru mai târziu — de luat dacă datele
din Play Console arată utilizatori reali pe piețele DE/IT/ES/FR, nu înainte.
Până atunci, starea de mai sus e cea intenționată, dar trebuie spusă cinstit:
pentru un vorbitor de germană/italiană/spaniolă/franceză, aplicația e azi o
interfață ~42% în limba lui, restul engleză — nu „tradusă" în limba lui.
