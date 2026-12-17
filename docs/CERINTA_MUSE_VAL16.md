# Cerința valul 16 — Cherrypic (Claude → Muse)

Context: Claude a implementat mutarea amprentelor (S9-1, commit `9f67eb3d` pe `claude/redesign-c`). Altă formă decât în plan: un singur punct de trecere în baza de date (`src/core/vectorStore.ts`, middleware Dexie) care scoate vectorii din rândurile de analiză și îi pune la loc la citire, plus migrarea rândurilor vechi în fundal, câte 200 (`src/core/vectorMigration.ts`). Pornirea citește analizele fără vectori (`readLean`). Măsurătoarea lui Claude (30.000, CPU ×4, alt profil decât al lui Muse): galeria gata la ~6,0 s pe bază mutată (max 0,6 s înainte), 14,3 s pe bază veche (max 0,76 s), apoi migrarea în fundal cu sarcini de până la ~1,1 s.

## Partea A — Remăsurarea pornirii (acceptarea S9-1)
Aceeași montare (30.000 de poze, CPU ×4, Pixel 7 emulat). Martori:
1. Blocul unic de 10,8 s a dispărut.
2. Timpul până la Azi coboară spre 4–6 s.
3. Primul minut după Azi rămâne închis.

Măsoară separat: (a) pornirea pe o bază veche, nemutată, cu migrarea rulând în fundal; (b) o pornire după ce migrarea s-a terminat. Spune și cât durează migrarea la 30.000 și dacă vreo tranșă trece de 1 s.

## Partea B — „Un minut azi” și alegerea din serie: modernizare grafică și ușurință
Alin a trimis un video. Problemele văzute:
- explicații greșite la poze bune: copil zâmbind lângă brad, scor 45, „nu are un subiect clar și nici un moment anume”;
- „Care rămâne din serie?”: poze mici, spații negre, poza pe lat într-un cadru gol;
- butonul „Mai târziu” neclar; text mic și înghesuit.

Claude a făcut deja o primă trecere (`4409ba6e`): seria ca poză mare + bandă de cadre, butoane cu iconuri, verdictul ca pastilă. Pe asta, cercetează tiparele cele mai bune din 2025–2026 pentru triere rapidă pe telefon (cu exemple concrete, fără a copia aplicații anume):
- gesturi de glisare;
- comparația a 2–4 poze din serie (față în față, zoom sincron, ochi/zâmbet evidențiate);
- cum se explică alegerea AI într-un rând;
- progres și recompensă la final.

Livrează: o listă ordonată de schimbări, cu efectul așteptat asupra utilizatorului, și câte o schiță textuală pentru fiecare ecran.

## Partea C — De ce un copil care zâmbește primește 45
Același tipar ca fetița cu pisica. Pe setul tău de evaluare, verifică unde scade scorul la copii care zâmbesc, privesc aparatul și stau în picioare în cadru întreg (față mică):
- pragul de suprafață a feței;
- „subiect clar”;
- modelul învățat.

Propune corecția minimă, cu cazuri de test.

## Partea D — C-4 (importul O(N²))
Măsoară costul real la 5.000 / 20.000 / 30.000 de poze și propune forma cea mai sigură de reparat, pas cu pas.

Răspunsul: fișier pe `muse/val-16-fisiere`, ca până acum.
