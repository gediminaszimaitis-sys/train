# Bench Press (Barbell): judesio šaltiniai ir skaičiai

Aprašas: `data/train/video/bench-press-barbell.json`. Būsena: **patikrinta savininko – ne** (`checked_by_owner: false`). Oficialus video palyginimui (`reference_url`): **dar neįrašytas**.

## Technikos tekstas (katalogas, Unlicense)

Šaltinis: `data/train/katalogas/free-exercise-db.json`, „Barbell Bench Press - Medium Grip“:

1. Atsigulti ant suolo. **Vidutinis gniaužtas** (tokio pločio, kad vidury judesio dilbiai ir žastai sudarytų 90° kampą); štangą nuimti nuo stovo ir laikyti tiesiomis rankomis virš savęs.
2. Įkvepiant lėtai leisti, kol štanga paliečia **krūtinės vidurį**.
3. Trumpa pauzė, iškvepiant stumti atgal į pradžią; viršuje rankos ištiestos, krūtinė įsitempusi. **Leidimas turi trukti maždaug dvigubai ilgiau nei kėlimas.**
4. Kartoti. Pabaigoje štangą padėti ant stovo.

## Kaip tekstas tapo skaičiais

| Skaičius | Reikšmė | Šaltinis |
|---|---|---|
| leidimas 1,6 s, kėlimas 0,8 s | leidimas ~2× ilgesnis už kėlimą | **tekstas** |
| pauzė apačioje 0,2 s, viršuje 0,4 s | „trumpa pauzė“, „palaikyti sekundę“ sutrumpinta, kad ciklas neužtruktų | mano sprendimas |
| štanga liečia krūtinę, ~21 cm nuo pečių linijos link kojų | „krūtinės vidurys“ | **tekstas** (atstumas – mano sprendimas) |
| rankos viršuje beveik ištiestos (99,2 % ilgio) | „tiesios rankos“, alkūnės nesusirakina | tekstas + mano sprendimas |
| gniaužtas 66 cm | apie 1,6 peties pločio, „vidutinis“ | mano sprendimas (teksto kriterijus – 90° vidury judesio: žr. žemiau) |
| pėdos ant grindų, 50 cm viena nuo kitos, po keliais, keliai ~90° | standartinė padėtis | mano sprendimas |
| žastas 45–60° nuo liemens apačioje (išmatuota 54°) | Human Kinetics (savininko nurodymas) | **tekstas** |

**Patikrinta skaičiuojant** (alkūnės kampas, iš `solver`): viršuje 165°, vidury judesio manekenui 79°, MakeHuman kūnui 92°, apačioje 57° ir 74°.
Tekstas reikalauja 90° vidury judesio: MakeHuman figūrai tai išpildyta, manekenas (trumpesnės rankos) gauna ~79°. Jei savininkas pasirenka manekeną, gniaužtą galima platinti.

## Palyginimas

1. Savininkas įrašo vieną oficialų video nuorodą į `reference_url` (aš savo aplinkoje `youtube.com` pasiekti negaliu).
2. Žiūrime abu greta: ar sutampa štangos kelias, alkūnių padėtis, laikas.
3. Kadrų iš to video nekopijuojame ir į git nededame.

## Šaltiniai palyginimui (įrašė savininkas 2027-01-01; aš jų pats neatidariau)

1. **MSU Extension, video:** <https://www.canr.msu.edu/videos/barbell-bench-press> (`reference_url`)
2. **JMU / CSCCa, technikos aprašas:** <https://educ.jmu.edu/~strength/CSCCA/CSCCa_ex_tech_Bench_Press.htm> (`extra_references`)
3. Žasto kampas nuo liemens apačioje 45–60°: **Human Kinetics** (savininko nurodymas). Išmatuota rezultate: 54° (B figūra), testas tikrina 45–60° abiem figūroms. Viršuje tas kampas didesnis (~83°), nes štanga virš pečių.

`checked_by_owner` lieka `false`, kol savininkas nepalygins video su šaltiniais.
