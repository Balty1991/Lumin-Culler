# Limbile aplicației

Starea limbilor din interfață, măsurată la 11 dec. 2026. Fișele din Play Store
pentru alte limbi sunt separat, în `PLAY_STORE_LISTING_LIMBI.md` — aici e vorba
doar de aplicația însăși.

## Româna și engleza: complete

- 2.445 de chei fiecare, paritate garantată de tipuri (`en.ts` e
  `Record<TranslationKey, string>` — o cheie doar în română e eroare de
  compilare) și de `src/i18n/parity.test.ts` pentru parametrii interpolați.
- **Regula de lucru:** textul nou de interfață se scrie DOAR în română și
  engleză (`src/i18n/ro.ts`, `src/i18n/en.ts`). Orice altă limbă rămâne în
  urmă în mod deliberat, nu din uitare.

## Germana, italiana, spaniola, franceza: parțiale, acceptat

- Pot fi alese din aplicație, dar dicționarul fiecăreia are doar **62 de chei**:
  ecranele principale și textele Premium.
- Ce lipsește cade pe engleză, apoi pe română (lanțul din `t()`,
  `src/i18n/index.ts`) — niciodată pe cheia tehnică, niciodată pe ecran gol.
- Dicționarele se încarcă la cerere (`ensureLocaleLoaded`), deci nu costă
  nimic la pornire pentru cine nu le folosește.
- Testul de paritate verifică și aceste patru limbi pentru cheile pe care le
  au: fără chei străine, cu aceiași parametri ca engleza.

Completarea lor e o decizie de produs pentru mai târziu — de luat dacă datele
din Play Console arată utilizatori reali pe piețele DE/IT/ES/FR, nu înainte.
Până atunci, starea de mai sus e cea intenționată.
