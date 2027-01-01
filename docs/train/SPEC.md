# TRAIN specifikacija

Versija: 2026-12-16

## Tikslas

TRAIN kol kas yra atskira programa, nesusieta su EAT. Savininkas registruoja visas jėgos, bėgimo ir dviračio treniruotes TRAIN ir nebenaudoja Hevy. Tikslas – subalansuotas kūnas: raumenys, mažai riebalų, gera ištvermė. Treniruojamasi bent 3 kartus per savaitę, pastangos vertinamos RPE skale.

Ne dabar: laikrodžio programėlės, socialinis srautas, technikos vertinimas iš vaizdo, įterpti svetimi vaizdo įrašai (savi pratimų video – TR-1.11 „Pratimų video“, K11; kol jų nėra, kortelėje tik nuoroda į YouTube paiešką, K7), telefonų programėlės, keli naudotojai.

## Funkcijos

P1 – būtina pereiti nuo Hevy. P2 – patarėjas ir Claude jungtis. P3 – planas. Ryšys su EAT – tik po programų sujungimo.

### Registravimas

| Nr. | Funkcija | Priėmimo kriterijus | Etapas |
| --- | --- | --- | --- |
| L1 | Treniruotė iš rutinos arba tuščia | Pradedama 2 paspaudimais nuo pradinio ekrano | P1 |
| L2 | Serijos įrašymas | Jei skaičiai kaip praėjusį kartą, užtenka 1 paspaudimo serijai; RPE siūlomas kiekvienai serijai, bet neprivalomas | P1 |
| L3 | Praėjusios treniruotės skaičiai | Prie kiekvienos serijos matomas to paties pratimo paskutinis svoris, pakartojimai ir RPE | P1 |
| L4 | Serijos tipas | Apšilimas, darbinė, „drop“, iki nesėkmės; apšilimas neįeina į krūvį ir rekordus | P1 |
| L5 | Poilsio laikmatis | Įsijungia pažymėjus seriją; grįžus į programą rodo teisingą likusį laiką. Pagal nutylėjimą 1 min. 30 s, kiekvienam pratimui keičiamas (K3) | P1 |
| L6 | Pratimo keitimas, eiliškumas, superserija, pastaba | Galima treniruotės metu, neprarandant įvestų serijų. Keičiant pratimą pažymėtos serijos lieka prie senojo pratimo, o naujas atsiranda po juo su likusiomis (nepažymėtomis) serijomis; jei pažymėtų serijų nėra, pratimas tiesiog pakeičiamas | P1 |
| L7 | Darbas be interneto | Lėktuvo režimu atlikta ir baigta treniruotė vėliau atsiranda serveryje vieną kartą | P1 |
| L8 | Nutrauktos treniruotės tęsimas | Uždarius programą ir vėl atidarius, visos serijos vietoje | P1 |
| L9 | Baigtos treniruotės taisymas | Galima keisti bet kurią seriją, datą ir trukmę | P1 |
| L10 | Treniruotės tekstas | Vienas mygtukas nukopijuoja aiškų tekstą bet kuriam AI pokalbiui | P1 |

### Pratimai ir rutinos

| Nr. | Funkcija | Priėmimo kriterijus | Etapas |
| --- | --- | --- | --- |
| K1 | Pratimų sąrašas | 62 pradiniai pratimai iš `data/train/pratimai.csv` (56 jėgos, 2 laiko, 4 kardio) su lietuviškais pavadinimais; jėgos ir laiko pratimai turi raumenis, kardio – ne; paieška be lietuviškų raidžių ir pagal Hevy pavadinimą | P1 |
| K2 | Savi pratimai | Sukuriami treniruotės metu per 20 s | P1 |
| K3 | Pratimo nustatymai | Pakartojimų ribos, tikslinis RPE, poilsio laikas, svorio − / + mygtukų žingsnis (pagal nutylėjimą 1,25 kg; tai ne įrangos žingsnis `step_kg`, žr. „Treniruotės ekranas“) | P1 |
| K4 | Rutinos | Sukuriamos iš nulio arba iš atliktos treniruotės | P1 |
| K5 | Pratimų katalogas | Prie savininko 62 pratimų prijungtas katalogas (897 šaltinio pratimai: 45 sutampa su savininko, 852 nauji) su kategorija, įranga, lygiu, raumenimis ir judesio rūšimi; savininko pratimų ID, pavadinimai, istorija, rutinos ir Hevy importas nepakinta; šaltinis, jo ID ir licencija saugomi prie kiekvieno pratimo. Kardio ir tempimas slepiami pasirinkime, filtras „Rodyti visus“ | P1 |
| K6 | Pavadinimai ir paieška | Pagrindinis pavadinimas anglų, lietuviškas po juo; kalbos eilė keičiama Nustatymuose; paieška be lietuviškų raidžių pagal anglišką, lietuvišką, Hevy pavadinimą ir sinonimus; ~900 pratimų sąrašas nesulėtina treniruotės ekrano ir pasirinkimo (virtualizuotas sąrašas) | P1 |
| K7 | Pratimo kortelė | Pavadinimai, žingsniai (lietuviškai ir angliškai), raumenys, įranga, „aprašymas iš panašaus pratimo“, kai aprašymas pasiskolintas, mygtukas „Žiūrėti YouTube“ (paieška pagal anglišką pavadinimą naujame lange, be įterpimo); atidaroma iš paieškos, rutinos, treniruotės ir Pažangos; tekstas veikia be ryšio. **Nuo TR-1.10 kortelė su trim skirtukais: Apžvalga (vieta medijai su raumenų schema, raumenys, grafikas, asmeniniai rekordai, „pakartojimai → geriausias svoris“), Istorija (visos treniruotės su pratimu), Kaip atlikti (žingsniai, alternatyvos)**; kardio pratimams – trukmė, atstumas, tempas | P1 |
| K8 | Raumenų schema vietoj nuotraukų | Pratimo kortelėje – žmogeliukas iš priekio ir nugaros: pagrindiniai raumenys sodria spalva ir storu kontūru, padedantys blyškesne ir plonu kontūru; legenda žodžiais; „⚠ Skaidymas spėtas“; raumenys be srities schemoje (klubo lenkiamieji, šlaunų atitraukiamieji) įvardijami tekstu; veikia be ryšio. Pažangos „Savaitės“ schema: virš raumenų sąrašo, praėjusi savaitė (numatyta) arba ši iki šiol; kiekviena sritis vienu iš lygių žodžiais ir skaičiais – nedaryta (0), mažai (1–4), vidutiniškai (5–9), daug (10 ir daugiau serijų per savaitę; trupmena lieka žemesnėje juostoje); „atsilieka“ – punktyrinis kontūras IR eilutė „⚠ Atsilieka: …“ (ši savaitė nevertinama); raumenys be srities – tekstu su lygiu. Nuotraukos neimamos (SPRENDIMAI.md) | P1 |
| K9 | Alternatyvos | 5 artimiausi pratimai su priežastimi („tie patys raumenys, kita įranga“); skaičiuoja `src/train/domain`, ne AI; rodoma kortelėje ir „Pakeisti pratimą“; skirtingų pratimų svoriai nelyginami | P2 |
| K10 | Katalogo papildymas | Įrankis šaltinio pakeitimams: parodo naujus pratimus, nieko nekeičia savininko pratimuose, naujos migracijos pavidalu | P2 |
| K11 | Pratimų video | Savi trumpi pratimų video (daromi patiems, be pirkimo ir be dirbtinio intelekto generatorių); rodomi kortelės medijos vietoje; tikslus apimtis ir formatas – TR-1.11 plane | P2 |

### Kardio

| Nr. | Funkcija | Priėmimo kriterijus | Etapas |
| --- | --- | --- | --- |
| C1 | Bėgimas, dviratis, ėjimas ranka | Trukmė, atstumas, pulsas, RPE, tipas; tempas arba greitis apskaičiuojamas | P1 |
| C2 | Failo įkėlimas (GPX, TCX, FIT) | Įkėlus tą patį failą du kartus, lieka vienas įrašas | P3 |

### Istorija ir duomenys

| Nr. | Funkcija | Priėmimo kriterijus | Etapas |
| --- | --- | --- | --- |
| H1 | Hevy CSV importas | Skaičiai sutampa su failu, pakartotas importas nieko nedubliuoja, importą galima atšaukti | P1 |
| H2 | Kalendorius ir treniruočių sąrašas | Bet kuri 2025 m. treniruotė randama per 10 s | P1 |
| H3 | Eksportas | Visi duomenys atsisiunčiami CSV ir JSON; JSON galima atkurti | P1 |

### Pažanga ir patarėjas

| Nr. | Funkcija | Priėmimo kriterijus | Etapas |
| --- | --- | --- | --- |
| T1 | Pratimo pažanga | Geriausia serija, įvertintas 1 pakartojimo maksimumas (e1RM), grafikas. **Nuo TR-1.10 – pratimo kortelėje (Apžvalga):** rekordai (sunkiausias svoris, geriausias 1RM, geriausia serija, didžiausias treniruotės tonažas; drop serijos tonaže taip, 1RM ir rekordiniame svoryje ne), lentelė „pakartojimai → geriausias svoris“ (1–15), grafikas su rodikliu ir laikotarpiu (3 mėn. / metai / viskas); assisted: tik mažiausia pagalba ir daugiausia pakartojimų; kardio: trukmė, atstumas, tempas (tempo rekordas tik nuo 1 km) | P2 |
| T2 | Serijos raumeniui per savaitę | Tiesioginė serija 1, netiesioginė 0,5; matyti, kas atsilieka | P2 |
| S1 | Kitos treniruotės siūlymas | Svoris ir pakartojimai su priežastimi; patvirtinti, keisti arba atmesti | P2 |
| S2 | Sustojimo įspėjimas | Trys treniruotės be pažangos – parodomos galimos priežastys | P2 |
| S3 | Claude jungtis (MCP) | Klausimas Claude programėlėje „išanalizuok šios dienos treniruotę“ atsakomas pagal TRAIN duomenis | P2 |
| S4 | Savaitės krūvis | Jėga ir kardio viename skaičiuje: treniruotės RPE × minutės | P3 |
| S5 | Savaitės planas | Jėgos, kardio ir poilsio dienos; įspėjama, kai sunkios kojos ir intensyvus bėgimas greta | P3 |
| S6 | Ryšys su EAT | EAT gauna treniruočių dienas pagal `docs/train/ARCHITEKTURA.md` sutartį | Po sujungimo |

## Prisijungimas (TR-0.4)

- El. paštas ir slaptažodis. Nuorodos iš laiško nenaudojamos: iPhone ji atsidarytų Safari, o ne pradžios ekrano programoje.
- Registracijos nėra. Paskyrą savininkas susikuria pats Supabase skydelyje.
- Prisijungus vieną kartą, programa atsidaro ir be ryšio. Programa rodoma iškart (per 2 s), pagal tai, kas išsaugota telefone: nė viena tinklo užklausa jos neprilaiko. Sesija tikrinama fone; kai ryšys grįžta, pasenęs prisijungimas atsinaujina pats.
- Būsenos: **prisijungta**; **reikia prisijungti iš naujo** (serveris atmetė sesiją arba sesijos telefone nebėra); **atsijungta** (tik savininko paspaustas „Atsijungti“ su patvirtinimu, arba telefonas, kuris dar niekada neprisijungė). Ryšio trūkumas niekada nekeičia būsenos. Savaiminis serverio atjungimas niekada neišmeta į prisijungimo ekraną.
- „Reikia prisijungti iš naujo“: programa ir telefone esantys duomenys lieka pasiekiami, treniruotė nenutraukiama. Viršuje matoma juosta „Prisijunkite iš naujo, kad duomenys būtų išsiųsti“ su mygtuku į prisijungimą (ekranas atsidaro virš programos ir jį galima uždaryti). „Nustatymai → Paskyra“ rodo tikrą būseną. Prisijungus iš naujo juosta dingsta.
- Pirmą kartą be ryšio prisijungti negalima, ir tai pasakoma.
- Klaidos rodomos žodžiais: neteisingas el. paštas ar slaptažodis, nėra ryšio, kita klaida. Yra krovimosi būsena.
- Be nustatytos duomenų bazės ekranai tik praneša, kad programa nesujungta (išgalvotų duomenų nėra).

## Treniruotės ekranas

Svarbiausias ekranas. Viena eilutė – viena serija. 360 px plotyje telpa visi elementai, kiekvienas liečiamas bent 48 px: numeris (tipas), svoris su „kg“, „×“ ir pakartojimai, RPE, varnelė (pvz., 101,25 kg × 12, RPE 9,5):

```text
Krūtinės spaudimas treniruokliu             poilsis 1:24
Praėjusį kartą: 60 × 12, 12, 12 · RPE 8,5
 [1] [ 60 ] kg × [12] [RPE 8,5] [✓]
 [2] [ 60 ] kg × [12] [RPE –  ] [ ]
     [−]      žingsnis 1,25 kg      [+]     ← tik palietus svorio arba pakartojimų lauką
 + serija
```

- Nauja serija užpildoma ankstesnės serijos arba praėjusios treniruotės skaičiais. Neužpildytos vertės rodomos pilkai ir tampa tikromis tik pažymėjus.
- Mygtukai − / + nerodomi nuolat. Svorio ir pakartojimų laukams reikia dviejų palietimų:
  - Pirmas palietimas tik pasirenka lauką: po ta eilute atsiranda − / + tam laukui, pasirinktas laukas aiškiai pažymimas (storesnis rėmelis), klaviatūra neatsidaro ir laukas fokuso negauna. Juostoje matyti dabartinis žingsnis ir užuomina „Palieskite skaičių dar kartą, kad įrašytumėte ranka“.
  - Antras palietimas ant to paties lauko atidaro skaičių klaviatūrą, o esamas skaičius pažymimas, kad jį būtų galima iškart pakeisti.
  - Palietus kitą lauką (toje pačioje eilutėje ar kitame pratime), juosta persikelia prie jo, vėl be klaviatūros. Visoje treniruotėje atidaryta tik viena juosta.
  - Spaudžiant − / + juosta lieka atidaryta, o klaviatūra neiššoka ir nesusiskleidžia. Pažymėjus seriją juosta užsidaro.
  - Techniškai: iPhone klaviatūrą atidaro tik palietimas tiesiai į įvesties lauką, todėl iki antro palietimo lauką dengia permatomas sluoksnis (laukas fokuso negauna), o pasirinkus jį sluoksnis dingsta ir antras palietimas pataiko į tikrą lauką be jokio `setTimeout`.
- Svorio − / + žingsnis pagal nutylėjimą 1,25 kg (60 + vienas paspaudimas = 61,25). Jis keičiamas kiekvienam pratimui, pratimo meniu ir nustatymuose: 0,5; 1; 1,25; 2; 2,5; 5; 10 kg. Pakartojimų žingsnis visada 1.
- Mygtukų žingsnis ir įrangos žingsnis (`step_kg` faile `data/train/pratimai.csv`) yra skirtingi dalykai. Įrangos žingsnį ateityje naudos svorio siūlymai; jis nekeičia mygtukų.
- Pakartojimai – sveikas skaičius nuo 1. Serijos be pakartojimų ar su 0 pažymėti negalima. Jei pažymėtos serijos pakartojimai ištrinami, išėjus iš lauko grąžinamas ankstesnis skaičius.
- Treniruotę galima atšaukti („Atšaukti treniruotę“) po patvirtinimo; ji išmetama kartu su pažymėtomis serijomis.
- RPE pasirenkamas iš 6–10 kas 0,5. Jis siūlomas kiekvienai serijai: pažymėjus seriją atsiranda RPE pasirinkimas. Jis neprivalomas: serija pažymima ir be jo, tada RPE lieka `null`. Be RPE svorio siūlymas neskaičiuojamas.
- Poilsio laikas pagal nutylėjimą 1 min. 30 s (90 s). Jis keičiamas kiekvienam pratimui (žingsnis 15 s) treniruotės ekrane ir nustatymuose.
- Treniruotės metu ekranas neužgęsta. Laikmatis skaičiuojamas pagal pabaigos laiką, todėl užrakinus telefoną nesustoja. Užrakintame telefone garso signalas negarantuojamas – tai parodoma nustatymuose.
- Baigiant prašoma bendro treniruotės RPE (1–10). Jis reikalingas savaitės krūviui ir nėra serijų vidurkis.

### Ekranas ir garsas treniruotės metu (sprendimas po TR-0.3 bandymo, kuriama TR-1.4)

Patikrinta tikrame iPhone (iOS 27.2.1, programa atidaryta iš pradžios ekrano):
- Ekrano budėjimas per 2 min. veikia: per aktyvią treniruotę programa laiko ekraną budintį. Nustatymuose tai galima išjungti. Grįžus į programą (telefonas ar programa buvo paslėpti) budėjimas paprašomas iš naujo.
- Poilsio pabaigoje skamba garsas, kai telefonas atrakintas ir garsas įjungtas.
- Užrakintame telefone garsas negirdimas, todėl signalas užrakintame telefone nežadamas ir nerodomas kaip galimybė. Poilsio laikmatis skaičiuojamas pagal pabaigos laiką, todėl atrakinus rodo teisingą likusį laiką ar pranešimą, kad poilsis baigėsi.
- Atidarymas lėktuvo režimu ir vietinė saugykla veikia.

## Hevy importas

Savininkas failą įkelia per programos ekraną. Į git jis nekeliamas. Išgalvotas pavyzdys – `src/train/__tests__/fixtures/hevy-pavyzdys.csv`.

Stulpeliai: `title, start_time, end_time, description, exercise_title, superset_id, exercise_notes, set_index, set_type, weight_kg, reps, distance_km, duration_seconds, rpe`.

1. Laikas yra `14 Dec 2026, 06:40` be laiko juostos: laikyti Europe/Vilnius, įvertinti vasaros laiką.
2. Treniruotės raktas = tik pradžios laikas (`hevy:YYYY-MM-DDTHH:mm`, vietinis laikas, kaip faile); pavadinimas rakto nesudaro. Dvi treniruotės su ta pačia pradžia faile – klaida sąraše. Kardio įrašo raktas – treniruotės raktas + `#c0`, `#c1`… Naujausios faile yra viršuje; pratimų ir serijų eilė treniruotės viduje – kaip faile.
   Senų serijų `completed_at` = treniruotės pabaigos laikas; poilsio analizė šaltinio `hevy` serijų nenaudoja (tikro poilsio laiko nėra).
3. Tuščias laukas tampa `null`. `0` lieka `0`. Svoris tik kg (`weight_kg`), atstumas tik km (`distance_km`). Jei faile yra `weight_lbs`, `distance_miles` ar panašus vienetų stulpelis, visas importas atmetamas su aiškiu pranešimu ir niekas neperskaičiuojama.
4. `set_type`: `normal`, `warmup`, `dropset`, `failure`. Nežinoma reikšmė – klaida sąraše, ne tylus praleidimas.
5. Visos savininko istorijos serijos pažymėtos `normal`. Pirma serija, kurios RPE ≤ 7 ir svoris mažesnis už vėlesnes, tik siūloma pažymėti apšilimu. Nekeisti automatiškai.
6. Eilutės, kurių pratimas yra `Running`, `Walking`, `Sprints` ar kitas `kind = cardio`, tampa kardio įrašais, susietais su ta treniruote.
7. Peržiūra prieš įkėlimą: treniruočių, eilučių ir pratimų skaičius, laikotarpis, neatpažinti pratimai, įtartini įrašai (trukmė per 120 min., lentos pratimas trumpesnis nei 5 s).
8. Neatpažintas pratimas susiejamas ranka arba sukuriamas naujas. Susiejimas įsimenamas.
9. Pakartotas importas pagal išorinį raktą atpažįsta jau esamas treniruotes. Jei treniruotė TRAIN pusėje pataisyta, importas jos neperrašo; ranka ištrintos negrąžina.
10. Reikšmės, kurių bazė nepriima (RPE ne kas 0,5, svoris daugiau nei 3 skaitmenys po kablelio ar virš 1000, trupmeniniai pakartojimai, nežinomas `set_type`, pabaiga prieš pradžią), rodomos kaip problemos; nieko tyliai neapvalinama. Treniruotė su problema neįkeliama.
11. Nutrūkęs importas: įrašytos treniruotės lieka. Tą patį ar naujesnį failą galima įkelti ir užbaigti – esamos praleidžiamos, dublikatų nebūna. Atšaukus pratęstą importą atšaukiamas ir tas, kurį jis tęsė.
12. Po importo failo sumos lyginamos su serverio sumomis (treniruotės, pratimai, serijos, kardio, pakartojimų, svorio, trukmės, atstumo sumos); nesutapimas rodomas, ne slepiamas.

## Skaičiavimai

Taisyklių versija `v1`. Visos konstantos vienoje vietoje, kad būtų galima keisti ir perbandyti.

**e1RM** (Epley): `svoris × (1 + pakartojimai / 30)`; vienam pakartojimui e1RM = pats svoris. Tik normalioms ir „iki nesėkmės“ serijoms su žinomu svoriu ir 1–15 žinomais pakartojimais: apšilimo ir drop serijų, serijų su nežinoma reikšme (`null`) ir virš 15 pakartojimų į e1RM bei rekordus neįtraukiame. Rodoma kaip įvertis; virš 12 pakartojimų jis mažiau tikslus. Pagalbos svoris (`assisted`) – ne krūvis: e1RM nėra, mažesnė pagalba geriau. Skirtingų pratimų (ir treniruoklių) svoriai nelyginami.

**Serijos raumeniui:** kiekviena serija, kuri nėra apšilimas ir kurios pakartojimai ar trukmė žinomi (drop ir „iki nesėkmės“ serijos skaičiuojamos); pagrindiniam raumeniui – 1, pagalbiniam – 0,5. Savaitė – pirmadienis–sekmadienis pagal treniruotės pradžios dieną Vilniaus laiku. „Atsilieka“: paskutinė pilna savaitė mažiau nei pusė savininko paties ankstesnių 4 pilnų savaičių vidurkio, kai tas vidurkis ≥ 4 serijų (konstantos `PROGRESS_RULES` faile `src/train/domain/progress.ts`).

**Krūvis:** jėgos treniruotei `bendras RPE × minutės`, iš trukmės atėmus joje buvusį kardio; kardio įrašui `RPE × minutės`. Trūkstant RPE, krūvis nežinomas, o ne 0.

**Svorio siūlymas** (dviguba progresija). Vertinamos paskutinės treniruotės darbinės serijos sunkiausiu svoriu. Numatytosios ribos: 10–12 pakartojimų, RPE iki 9. Taikoma pirma tinkanti lentelės eilutė.

| Sąlyga | Siūlymas |
| --- | --- |
| Pažymėtas skausmas | Svoris nedidinamas |
| Pertrauka: nuo paskutinės BET KOKIOS treniruotės (jėgos ar kardio) praėjo daugiau nei 14 dienų ARBA šio pratimo nedaryta daugiau nei 28 dienas | Svoris − 10 %, suapvalinus iki ARTIMIAUSIO žingsnio; jei tai tas pats svoris – vienu žingsniu mažiau. Gylio ribos nėra (22,5 kg, žingsnis 2,5 → 20 kg; 8 kg, žingsnis 2 → 6 kg) |
| Dvi treniruotes iš eilės tuo pačiu svoriu bent viena serija žemiau apatinės ribos | Svoris − 5 %, suapvalinus iki artimiausio žingsnio; jei tai tas pats svoris – vienu žingsniu mažiau; ne daugiau − 10 % (jei net vienas žingsnis daugiau nei 10 % svorio – svoris paliekamas) |
| Trūksta RPE | Tas pats svoris ir prašymas įrašyti RPE |
| VISOSE darbinėse serijose sunkiausiu svoriu (bent vienoje) pasiekta viršutinė riba, visur RPE įrašytas ir ≤ 9 | Svoris + vienas žingsnis, pakartojimai nuo apatinės ribos |
| Visose serijose sunkiausiu svoriu jau viršutinė riba, bet „+ žingsnis“ negalimas (RPE > 9, nežinomas įrangos žingsnis arba pratimas be svorio kg) | Tas pats svoris ir pakartojimai ties viršutine riba („įtvirtinti“) |
| Visais kitais atvejais (silpniausia serija žemiau viršutinės ribos) | Tas pats svoris, vienu pakartojimu daugiau silpniausioje serijoje, kitos serijos kaip praėjusį kartą |

Pakartojimų tikslas niekada nėra virš viršutinės ribos (kitų serijų tikslas ribojamas ja: 12/9/13 → 12/10/12); vienintelė išimtis – kita eilutė. Jei vienas žingsnis didesnis nei 10 % svorio, pirma siūloma pridėti pakartojimų iki viršutinės ribos + 3; kai VISOS darbinės serijos sunkiausiu svoriu jau pasiekė viršutinę ribą + 3 ir RPE įrašytas ir ≤ 9, „+ žingsnis“ taikomas vis tiek (pakartojimai nuo apatinės ribos), kad siūlymas neužstrigtų (15 × 15, RPE 8,5, žingsnis 2,5 → 17,5 × 10; 15 × 14 → 15 × 15). Ribos (14 ir 28 dienos, 10 %, 5 %) yra konstantos `SUGGESTION_RULES` faile `src/train/domain/suggestion.ts`. Pertrauka skaičiuojama ne vien pagal pratimą: kai pratimai rotuojami, pratimo „nedaryta 15–28 dienas“ dar nėra pertrauka.

**Sustojimas (S2, taisyklė st-1):** paskutinės **3** to paties pratimo treniruotės, kurių nė viena griežtai neviršijo treniruotės PRIEŠ jas (4-os nuo galo) e1RM. Lyginama su ta viena treniruote, ne su visų laikų geriausiu; lygu nėra pažanga. Reikia bent 4 treniruočių su e1RM. Taikoma tik pratimams, kurių pažanga matuojama e1RM (išorinis ar per ranką svoris).
- **Pertrauka lange:** jei tarp tų 4 treniruočių yra pertrauka pagal siūlymų taisyklę (bet kokia treniruotė, įskaitant kardio, nedaryta > 14 d. arba šis pratimas > 28 d.) arba bent vienoje pažymėtas skausmas, neįspėjama.
- **Kur rodoma:** treniruotės ekrane pratimo kortelėje po serijomis (kad nieko nepastumtų) ir Pažangos ekrane: sąraše žyma „⚠ 3 treniruotės be geresnio e1RM“, pratimo puslapyje visas pranešimas. Pažangos ekrane žymimi tik pratimai, daryti per paskutines 8 savaites.
- **Tekstas** tik pasako skaičius ir ką galima patikrinti (poilsį, krūvį, mitybą, pratimo keitimą). Priežasties neteigia, nediagnozuoja, svorio nekeičia.
- **„Supratau“** paslepia įspėjimą tam pratimui, kol atsiras nauja jo treniruotė; atmintis tik šiame telefone. Be ryšio veikia iš telefono kopijos.

**Siūlymas treniruotės ekrane.** Po kiekvieno jėgos pratimo (ne laiko, ne kardio) serijomis (kad atsiradusi juosta nepastumtų serijų eilučių) rodoma juosta: siūlomi skaičiai, priežastis, taisyklės versija ir trys mygtukai (≥ 48 px): **Priimti**, **Keisti**, **Atmesti**. Siūlymas įsigalioja tik savininkui pasirinkus.
- **Priimti** tik užpildo planuojamas reikšmes (svorį ir pakartojimus) įprastose ir „iki nesėkmės“ serijose, kurios dar nepažymėtos; apšilimo, drop ir pažymėtų serijų nekeičia ir nieko nepažymi. Daugiau serijų, nei siūlomų pakartojimų sąrašas, gauna tik svorį; serijų nepridedama.
- **Keisti** leidžia įrašyti savo svorį ir pakartojimus (kablelis ar taškas); jie užpildomi taip pat ir įrašomi kaip „pakeista“.
- **Atmesti** nieko nekeičia. Kiekvienas sprendimas įrašomas į `train_suggestions`; to paties pratimo ta pati taisyklė apie tą pačią treniruotę antrą kartą neklausia.
- Skausmas: juosta sako „Svoris nedidinamas“ ir pataria kreiptis į specialistą; siūlomi paskutinės treniruotės skaičiai.
- Be ryšio siūlymas skaičiuojamas iš telefono kopijos (rodoma „pagal telefone išsaugotą istoriją“), o sprendimas laukia eilėje ir išsiunčiamas sugrįžus ryšiui, vieną kartą. Nėra kopijos ir ryšio – siūlymo nėra ir tai pasakoma. Kitame telefone jau nuspręstas siūlymas serverio sprendimo neperrašo: savininkui parodomas pranešimas.

Ribos 12 pakartojimų ir RPE 9 pasirinktos išbandžius su savininko 2026-11-17 – 12-14 istorija. Imtis maža, todėl po 8 savaičių naudojimo taisyklę būtina perbandyti.

## Kokybė

- Pažymėta serija telefone išsaugoma per 100 ms.
- Treniruotės ekranas atsidaro per 2 s, taip pat ir be ryšio.
- 60 serijų treniruotė slenka ir redaguojama sklandžiai.
- Sveikatos ir treniruočių duomenys privatūs: RLS, prisijungimas, eksportas ir visiškas ištrynimas.
