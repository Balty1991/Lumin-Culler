# Măsurarea abonamentelor (pâlnia ofertă → probă → plată)

Scris 11 dec. 2026, după auditul Ziggy (P0-1). Răspunde la: câte afișări ale ofertei, câte probe
pornite, câte cumpărări, pe plan (lunar / anual / pe viață), pe săptămână.

## De ce fără SDK de analytics
Cherrypic promite „nicio poză nu pleacă de pe telefon, fără cont, fără reclame”. Un SDK terț
(Firebase, Amplitude etc.) ar trimite automat date despre folosire și ar schimba Data safety și
politica de confidențialitate. Varianta aleasă dă aceleași cifre fără să trimită nimic singură.

## De unde vin cifrele

| Cifra | Sursa | Exactă? |
|---|---|---|
| Probe pornite, pe plan, pe săptămână | **Play Console** → aplicația → Generează bani cu Play → Abonamente → statisticile abonamentului (achiziții noi, probe gratuite, conversii probă → plată) | Da, toate conturile |
| Cumpărări lunar / anual, pe săptămână | Play Console, la fel (pe fiecare ID: `lumin_premium_monthly`, `lumin_premium_yearly`) | Da |
| Cumpărări pe viață | Play Console → Comenzi (Order management) / rapoartele financiare, filtrat pe `cherrypic_pro_forever` | Da |
| Anulări, rambursări | Play Console → statisticile abonamentului (anulări, motivele din sondajul de anulare) | Da |
| **Afișări ale ofertei** | Doar aplicația le știe: numărate pe telefon, pe săptămână ISO (`src/lumin/paywallMoment.ts`, `readFunnel`) | Doar de la cei care le trimit |

## Afișările ofertei: cum ajung la tine
Setări → Ajutor → **„Trimite cifrele anonime ale ofertei”** (apare după prima afișare). Se
trimite, prin foaia de partajare aleasă de om, un CSV de felul:

```
cherrypic-funnel v1 · 3.6.4 · <build>
week,paywall_shown,paywall_dismissed,trial_started,purchase_monthly,purchase_yearly,purchase_lifetime,purchase_cancelled,restore_found
2026-W50,3,2,1,0,1,0,0,0
```

Fără poze, fără nume, fără identificatori de cont sau de poze; doar numere pe săptămână
(ultimele 26). Nimic nu pleacă dacă omul nu apasă.

## Cum le citești săptămânal
1. Din Play Console: probe pornite și cumpărări, pe plan, pe săptămână.
2. Din CSV-urile primite: raportul **probe / afișări** (cât convinge oferta) și **renunțări / afișări**.
3. Experimentele de preț (anual mai sus, lifetime ~79,99 USD) abia după ce ai 3–4 săptămâni de cifre.

## Limita, spusă pe față
Afișările ofertei vin doar de la cei care aleg să le trimită, deci sunt un eșantion, nu totalul.
Pentru total ar trebui un server sau un SDK, adică o schimbare de confidențialitate (politică +
Data safety + consimțământ), făcută ca lansare separată, nu pe ascuns.
