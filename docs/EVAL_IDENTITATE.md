# Evaluarea recunoașterii fețelor (audit Ziggy P1-3)

## Pragurile de azi și unde se aplică

| Prag | Fișier | Model | Pe ce cale |
|---|---|---|---|
| `SAME_PERSON = 0.42` (grupare „Cine e?”) | `src/lumin/faceIdentity.ts` | SFace 128 (aliniat, `sface2`) | **Release** |
| `AUTO_NAME = 0.56`, `SAME_DAY_NAME = 0.5`, `AUTO_MARGIN = 0.08` | `src/lumin/faceIdentity.ts` | SFace 128 | **Release** |
| `ASK_FROM = 0.38` („E tot Ami?”) | `src/lumin/faceIdentity.ts` | SFace 128 | **Release** |
| `OUTLIER_BELOW = 0.2` (fețe străine scoase din album) | `src/lumin/faceIdentity.ts` | SFace 128 | **Release** |
| 0,67 | `core/backgroundIdentity.ts`, `core/nativeAnalysis.ts`, `workers/faceAnalysis.worker.ts`, `state/store.ts` | FaceRes 1024 (Human.js) | Doar APK de test / web |
| 0,65 | `core/faceClustering.ts` | FaceRes 1024 | Doar APK de test / web |
| 0,5 | `workers/hashCompare.worker.ts` | FaceRes 1024 | Doar APK de test / web |

Pragurile FaceRes nu ating amprentele SFace: fiecare cale compară doar amprente ale propriului
model (`embeddingModel`). Pragurile SFace au fost alese după documentația modelului (prag oficial
≈ 0,363 pe fețe aliniate), nu măsurate pe pozele noastre. De aici nevoia setului de mai jos.

## Setul de evaluare (îl construiește proprietarul)
1. Alege 50–100 de fețe din galeria ta: cel puțin 5 oameni, câte 10+ poze fiecare; amestecă
   aproape/departe, din față/profil, copii la vârste diferite, poze de grup.
2. Etichetează-le cu numele corect (în aplicație: Oameni → numește). Fețele numite de tine devin
   „adevărul”.
3. Exportă etichetele (Setări → Copie de siguranță) și pune fișierul în `scripts/identity-eval/`
   (doar amprentele și etichetele, fără poze).
4. Scriptul de evaluare (de scris când există setul) calculează, pentru fiecare prag: câte perechi
   „același om” trec, câte perechi „oameni diferiți” trec greșit, separat pentru aliniat/nealiniat
   și față mică/mare. Rezultatele se publică în acest fișier.
5. Abia apoi se ajustează pragurile, cu tabelul ca justificare în commit.

## Ce s-a schimbat deja (11 dec. 2026)
- Fața e îndreptată (ochi, nas, gură → șablonul SFace) înainte de amprentă.
- Punctele găsite trebuie să cadă în cutia feței cerute; altfel (vecinul din poza de grup) amprenta
  se face nealiniată și e marcată `aligned: false`.
- Amprentele nealiniate nu devin repere și nu primesc nume automat (omul le poate numi).
