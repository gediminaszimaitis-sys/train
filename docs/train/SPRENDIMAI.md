# TRAIN sprendimai

| Data | Sprendimas | Priežastis |
| --- | --- | --- |
| 2026-12-16 | TRAIN – įrankis, į kurį iš Hevy perkeliamas visas treniruočių registravimas | Savininko tikslas |
| 2026-12-16 | TRAIN kol kas yra atskira programa atskiroje saugykloje `train`, sukurtoje iš `eatntrain` 0.1 karkaso; su EAT jungiama vėliau | Savininko sprendimas. Keičia ankstesnį pasirinkimą naudoti vieną saugyklą |
| 2026-12-16 | Iki sujungimo TRAIN turi atskirą Supabase projektą, prisijungimą ir Claude jungtį | Seka iš atskiros programos: dvi migracijų istorijos vienoje bazėje gadintų viena kitą |
| 2026-12-16 | Ekranai adresu `/train`, kodas `src/train/`, dokumentai `docs/train/`, lentelės `train_` | Sujungiant perkeliami katalogai, nekeičiant vardų ir adresų |
| 2026-12-16 | Laikrodžio programėlių nekurti; kardio registruojamas kartu su jėga | Savininko pasirinkimas |
| 2026-12-16 | Expo SDK 58, TypeScript ~6.0.3, React 19.3.0, React Native 0.88.2 | Iš EAT karkaso; versijos iš oficialaus SDK 58 šablono |
| 2026-12-16 | `web.output = single` (viena SPA) | Iš EAT karkaso; paprasta talpinti statiškai |
| 2026-12-16 | `expo lint`, jest-expo su Testing Library, Playwright su `serve` | Iš EAT karkaso; oficialūs Expo įrankiai, veikia ir telefonuose |
| 2026-12-16 | Apatinės juostos užrašų šriftas 10 px | Iš EAT karkaso; kad užrašai tilptų 360 px plotyje, tai tikrina e2e testas |
| 2026-12-16 | `npm run db:types` kol kas tik išveda pranešimą | Supabase prijungiamas TR-0.4 |
| 2026-12-16 | Poilsis pagal nutylėjimą 1 min. 30 s, keičiamas kiekvienam pratimui (žingsnis 15 s, nuo 15 s iki 10 min.) | Savininko sprendimas TR-0.2; SPEC L5 ir treniruotės ekranas papildyti |
| 2026-12-16 | RPE siūlomas kiekvienai serijai, bet neprivalomas: serija pažymima ir be jo, RPE lieka `null` | Savininko sprendimas TR-0.2; SPEC L2 ir treniruotės ekranas papildyti |
| 2026-12-16 | TR-0.2 eskizų duomenys yra išgalvoti ir gyvena tik atmintyje (`src/train/data/sketch-*`); perkrovus puslapį dingsta | Užduotis „duomenų nesaugo“; saugojimas – TR-1.x |
| 2026-12-16 | Eskizuose serijos eilutė dviejų eilučių (tipas, svoris − / +, varnelė; pakartojimai, RPE), nes viena eilutė su 48 px mygtukais netelpa 360 px plotyje | CLAUDE.md: treniruotės ekrane mygtukai bent 48 px |
| 2026-12-16 | Mygtukų būsenos (`aria-checked`, `aria-pressed`, `aria-disabled`) nustatomos tiesiogiai, ne per `accessibilityState` | Patikrinta e2e testu: `react-native-web` 0.21 `accessibilityState` į naršyklės atributus neperduoda, todėl varnelė ir pasirinkimas būtų nematomi ekrano skaitytuvui |
| 2026-12-16 | Eskizų grafikai nupiešti iš `View` elementų, be naujų bibliotekų | Mažiau priklausomybių; tinka ir naršyklei, ir telefonui |
| 2026-12-16 | Eskizuose „atsilieka“ riba – 6 serijos per savaitę raumeniui; tai tik eskizo reikšmė | Galutinė T2 taisyklė – TR-2.1 |
| 2026-12-16 | Būsenų peržiūra eskizuose: adresas su `?bukle=krovimas`, `klaida`, `tuscia` arba `be-rysio` | Kad savininkas galėtų pamatyti visas būsenas; bendras `ScreenState` dar neturi „be ryšio“ (TR-1.5), todėl ji rodoma TRAIN komponentu |
| 2026-12-16 | Pakartojimai – sveikas skaičius 1–1000; kitos reikšmės (0, kablelis, tuščia) yra `null`. Pažymėtai serijai ištrynus pakartojimus, išėjus iš lauko grąžinamas skaičius, buvęs įeinant į lauką (ne tarpinis, pvz. „1“ trinant „12“) | Savininko pataisa TR-0.2; SPEC „Treniruotės ekranas“ papildytas |
| 2026-12-16 | Pratimo keitimas: pažymėtos serijos lieka prie senojo pratimo, naujas atsiranda po juo su likusiomis serijomis (jei likusių nėra – viena tuščia); be pažymėtų serijų – keičiama vietoje | Savininko pataisa TR-0.2; SPEC L6 patikslintas |
| 2026-12-16 | „Atšaukti treniruotę“ turi patvirtinimą ekrane (ne naršyklės langas) ir išmeta visą treniruotę. Patvirtinimas užima ekraną vietoje pratimų sąrašo, kad abu mygtukai matytųsi be slinkimo; jis priklauso konkrečiai treniruotei, todėl nauja treniruotė prasideda be jo | Savininko pataisa TR-0.2 |
| 2026-12-17 | Viena serija – viena eilutė 360 px: numeris, svoris + „kg“, „×“ + pakartojimai, RPE, varnelė; visi liečiami elementai bent 48 px (laukų plotis 66 ir 48 px, RPE mygtukas 52 px). Mygtukai − / + nerodomi nuolat, o atsiranda po eilute palietus lauką; atidaryta viena juosta visoje treniruotėje | Savininko pakeitimas po bandymo telefone; keičia 2026-12-16 dviejų eilučių sprendimą |
| 2026-12-17 | Svorio − / + žingsnis pagal nutylėjimą 1,25 kg, keičiamas kiekvienam pratimui: 0,5; 1; 1,25; 2; 2,5; 5; 10 kg. Tai mygtukų žingsnis, ne įrangos `step_kg` (CSV nekeičiamas, jį naudos svorio siūlymai); duomenų modelyje – `button_step_kg` (įrangos `step_kg` – žr. 2026-12-17 įrašą žemiau) | Savininko sprendimas |
| 2026-12-17 | Įrangos žingsnis `step_kg` duomenų modelyje: `train_exercises.step_kg` (pradinė reikšmė iš `pratimai.csv`) ir neprivalomas savininko pakeitimas `train_exercise_settings.step_kg`; mygtukų žingsnis lieka `button_step_kg` | Savininko pataisa: po TR-0.2 papildymo įrangos žingsniui nebuvo vietos modelyje. Pakeistas tik `ARCHITEKTURA.md`; lentelės kuriamos TR-1.1 |
| 2026-12-17 | Talpinimas: Cloudflare Workers Static Assets su GitHub integracija (ne Pages), kaip EAT. Atskiras Worker `train` tame pačiame Cloudflare paskyroje; `wrangler.jsonc` (`assets.directory ./dist`, `not_found_handling single-page-application`, `workers_dev true`, `preview_urls false`). Kuriama tik iš `main` šakos. `eatntrain` saugykla nekeičiama | Savininko sprendimas TR-0.3 |
| 2026-12-17 | Viešas adresas rodo tik išgalvotus eskizų duomenis su ženklu „Eskizas“. Raktų nėra: jų nėra nei kode, nei `dist/` | TR-0.3: adresą gali atidaryti bet kas; tikri duomenys atsiras tik po prisijungimo (TR-0.4) |
| 2026-12-17 | Programa telefone išsaugoma service worker'iu (`sw.js`, kuriamas `scripts/postbuild-web.mjs` po `expo export`; versija – failų santrauka, `version.json`). Nauja versija įsidiegia fone ir **laukia**: rodomas mygtukas „Yra nauja versija – atnaujinti“, bet ne per aktyvią treniruotę (`src/train/domain/update-policy.ts`). Registruojasi tik surinktoje svetainėje, ne `npm run web` | TR-0.3: telefonas negali likti ant senos versijos, o atnaujinimas negali pertraukti treniruotės. Tikrina e2e testas (`e2e/pwa.spec.ts`) |
| 2026-12-17 | Telefono bandymo ekrane (Nustatymai → „Telefono galimybių bandymas“) aiškiai atskirta: ką programa patikrino pati ir ką gali patvirtinti tik savininkas (taip / ne). iPhone elgsena laikoma neveikiančia ar nežinoma, kol savininkas neatsako; ekrano budėjimo užklausos priėmimas ar garso paleidimas nereiškia, kad telefone tai veikia | CLAUDE.md: iPhone elgsenų, kurių negalima patikrinti, neskelbti veikiančiomis |
| 2026-12-17 | Piktograma: žalias kvadratas su baltu štanga (`scripts/make-icons.py`, `public/icons/*`, `assets/images/icon.png`, `favicon.png`); tai laikina, galima keisti | TR-0.3 reikia manifesto ir piktogramos |
| 2026-12-17 | Service worker saugo programos apvalkalą po adresu „/“ (ne `/index.html`) ir niekada nesaugo nukreipto (`redirected`) atsakymo; failai su „@“ kelyje prašomi `%40` forma, bet saugomi pagal tikrą kelią. Cloudflare Workers Static Assets nukreipia (307) `/index.html` į „/“ ir „@“ į `%40`; išsaugotas nukreipimas naršyklėje duoda `net::ERR_FAILED` | Rasta peržiūros metu; atkartota su `wrangler dev`, patikrinta: atidarymas, perkrovimas, atidarymas be ryšio. E2E testų serveris (`e2e/static-server.ts`) elgiasi taip pat, o testas be pataisos krito |
| 2026-12-17 | Ekrano budėjimas bandomas atskiru 2 min. bandymu (mygtukas Nustatymuose): budėjimas laikomas įjungtas, rodomas likęs laikas, nutraukimas pranešamas. Vien užklausos priėmimas nelaikomas įrodymu | Savininko pataisa TR-0.3; telefono „Auto-Lock“ bandymo metu – 30 s arba 1 min. |
| 2026-12-18 | Svorio ir pakartojimų laukai keičiami dviem palietimais: pirmas pasirenka lauką ir rodo − / + juostą be klaviatūros (laukas fokuso negauna, pažymimas storesniu rėmeliu), antras atidaro klaviatūrą su pažymėtu skaičiumi. Palietus kitą lauką juosta persikelia. Juostoje užuomina „Palieskite skaičių dar kartą, kad įrašytumėte ranka“. Laukas iki antro palietimo uždengtas permatomu sluoksniu, o pasirinkus jį sluoksnis dingsta (be `setTimeout`) | Savininko bandymas iPhone (iOS 27.2.1): palietus lauką iššokdavo klaviatūra, o paspaudus + ar − susiskleisdavo ir ekranas šokinėjo. Keičia 2026-12-17 sprendimą, kad juosta atsiranda palietus lauką |
| 2026-12-18 | Treniruotės metu: per aktyvią treniruotę programa laiko ekraną budintį (veikia, patvirtinta iOS 27.2.1); poilsio pabaigoje skamba garsas, kai ekranas atrakintas (veikia); nustatymuose budėjimą galima išjungti; užrakintame telefone garso signalas nežadamas (nepavyko), laikmatis po atrakinimo rodo teisingą laiką, nes skaičiuojamas pagal pabaigos laiką. Įgyvendinama TR-1.4, dabar nekuriama | Savininko sprendimas pagal TR-0.3 rezultatus |
| 2026-12-18 | Talpinimas veikia: Cloudflare Worker `train`, adresas https://train.ntx-crm.workers.dev; kitų šakų (ne `main`) kūrimas Cloudflare išjungtas | Savininko nustatymas |
| 2026-12-18 | Prisijungimas el. paštu ir slaptažodžiu, ne nuoroda iš laiško: iPhone tokia nuoroda atsidarytų Safari, o ne pradžios ekrano programoje | Savininko sprendimas TR-0.4 |
| 2026-12-18 | Paskyrą savininkas susikuria pats Supabase skydelyje; registracija išjungta (`enable_signup = false`). Slaptažodis pokalbyje neprašomas. Minimalus slaptažodžio ilgis 10 | Savininko sprendimas TR-0.4 |
| 2026-12-18 | Prisijungus vieną kartą programa atsidaro ir be ryšio. Pradinė būsena nustatoma iškart iš to, kas išsaugota telefone (sesija `train.auth.session` arba žyma `train.auth.signedIn`), be jokios tinklo užklausos: anksčiau `getSession()` be ryšio su pasenusiu token kartojo atnaujinimą ir programa ~26 s rodė krovimąsi. Sesija tikrinama fone ir iš naujo, kai ryšys grįžta (`online`). Ryšio klaida būsenos nekeičia | Savininko pataisa TR-0.4 (klaida rasta surinktoje programoje) |
| 2026-12-18 | Nauja būsena „reikia prisijungti iš naujo“ (`needsSignIn`): ją sukelia tik serverio atmesta sesija (pvz., `refresh_token_not_found`), dingusi sesija arba savaiminis `SIGNED_OUT`. Programa ir telefono duomenys lieka, treniruotė nenutraukiama; rodoma juosta „Prisijunkite iš naujo, kad duomenys būtų išsiųsti“ su mygtuku, „Nustatymai → Paskyra“ rodo tikrą būseną. Į prisijungimo ekraną išmeta tik savininko paspaustas „Atsijungti“. Anksčiau `SIGNED_OUT` įvykdavo prieš užsiprenumeruojant `onAuthStateChange`, o pradžios būsena rėmėsi vien žyma, todėl programa likdavo „prisijungusi“ be galimybės prisijungti iš naujo; dabar prenumerata prasideda prieš patikrą ir sesijos nebuvimas pats keičia būseną | Savininko pataisa TR-0.4 |
| 2026-12-18 | Prisijungimo vartai rodomi tik kai nurodyti `EXPO_PUBLIC_SUPABASE_URL` ir `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Be jų programa lieka eskizo režime (kaip dabar viešame adrese). Ekranų duomenys lieka išgalvoti su žyma „Eskizas“, kol jų nepakeis TR-1.x. Į Cloudflare kintamuosius eina tik viešas adresas ir publishable raktas; secret / `service_role` raktas niekada | Savininko sprendimas TR-0.4 |
| 2026-12-18 | Migracijas į tikrą Supabase bazę leidžia tik savininkas pagal Claude žingsnius; Claude jų pats netaiko. Vietinė bazė (Docker) – bandymams | Savininko sprendimas TR-0.4 |
| 2026-12-18 | Supabase `auto_expose_new_tables = false`: naujos lentelės Data API nematomos be aiškių `grant`. Pirma lentelė `train_profiles` (`user_id`, `timezone` pagal nutylėjimą Europe/Vilnius) sukurta TR-0.4, kad būtų ką tikrinti RLS testu; visos kitos – TR-1.1. Programa lentelėje trynimo teisės neturi | CLAUDE.md: RLS ir `grant` patikra naujam projektui |
| 2026-12-18 | Vietinėje Supabase išjungti nereikalingi servisai (studio, realtime, storage, edge runtime); lieka duomenų bazė, auth ir API | Mažiau atsisiunčiama, greičiau paleidžiama; įjungsime, kai prireiks |
| 2026-12-18 | Testai: `npm run test:db` (RLS, išjungta registracija, svetimų duomenų nematymas) ir `npm run test:e2e:auth` (prisijungimas naršyklėje, be ryšio, atsijungimas) veikia prieš vietinę Supabase ir yra atskirame GitHub darbe `database`; `npm run check` jų nereikalauja | Docker nebūtinas kasdieniam darbui |

## Bendro karkaso pakeitimai

Pradžia: `eatntrain` commit `88196ed` (0.1 karkasas). Čia įrašyk kiekvieną bendro failo pakeitimą (`src/components`, `src/theme`, `src/platform`, konfigūracija, bibliotekų versijos), nes sujungiant juos reikės suderinti su EAT.

| Data | Failas | Kas ir kodėl pakeista |
| --- | --- | --- |
| 2026-12-16 | `src/i18n/lt.ts` | Palikti tik bendri būsenų tekstai; TRAIN tekstai – `src/train/i18n/lt.ts` |
| 2026-12-16 | `app.json`, `package.json`, `package-lock.json` | Pavadinimas TRAIN / `train`; sujungiant lieka EAT reikšmės |
| 2026-12-16 | `.env.example`, `scripts/db-types.mjs` | Nuoroda į TR-0.4 vietoj EAT užduoties 0.3 |
| 2026-12-16 | `e2e/screens.spec.ts`, `src/__tests__/i18n.test.ts` | Tikrina TRAIN ekranus ir tekstus; EAT ekranų testai pašalinti |
| 2026-12-16 | `src/platform/query-param.ts` (+ `.web.ts`) | Naujas: skaito `?bukle=` adreso parametrą būsenų peržiūrai; naršyklės galimybė už sąsajos pagal CLAUDE.md. Kiti bendri failai (`src/components`, `src/theme`) nekeisti |
| 2026-12-17 | `app.json` | `web.lang = "lt"` (dokumento kalba) |
| 2026-12-17 | `package.json` | `build:web` po `expo export` paleidžia `scripts/postbuild-web.mjs` (versija ir service worker) |
| 2026-12-17 | `tsconfig.json` | `types` papildyta `node` (e2e testų statiniam serveriui) |
| 2026-12-17 | `assets/images/icon.png`, `assets/images/favicon.png` | Pakeistos TRAIN piktogramomis |
| 2026-12-17 | `src/platform/pwa.ts` (+ `.web.ts`), `src/platform/capabilities.ts` (+ `.web.ts`, `capability-types.ts`) | Nauji: service worker ir naršyklės galimybių tikrinimas už sąsajos |
| 2026-12-17 | `public/` (`index.html`, `manifest.webmanifest`, `_headers`, `icons/`) | Nauji: Expo šablonas su manifestu ir iPhone žymomis, talpyklos antraštės. Pastaba: `output: single` ignoruoja `app/+html.tsx`, todėl naudojamas `public/index.html` |

## TR-0.3 telefono bandymo rezultatai

Savininko bandymo rezultatai: iOS versija, kas patvirtinta „taip“, kas „ne“. Kas nepatvirtinta, nelaikoma veikiančiu. Viešas adresas: https://train.ntx-crm.workers.dev

| Data | iOS versija | Rezultatai |
| --- | --- | --- |
| 2026-12-18 | 27.2.1 | iPhone, programos versija `f25100fd185e`, atidaryta iš pradžios ekrano. **Programos patikra:** „Telefonas žada nešalinti duomenų“ – gerai. **Savininko patvirtinimai:** piktograma ir pavadinimas – taip; 2 min. ekranas neužgeso – taip; garsas atrakintame telefone – taip; **garsas užrakintame telefone – NE**; laikmatis po atrakinimo rodo teisingą laiką – taip; atsidaro lėktuvo režimu – taip; užrašas išliko uždarius ir atidarius – taip. Išvada: veikia viskas, išskyrus garsą užrakintame telefone, todėl signalas užrakintame telefone nežadamas (žr. sprendimą žemiau). Bandymo metu rastas − / + klaviatūros šokinėjimas, žr. 2026-12-18 sprendimą |
| 2026-12-18 | `package.json`, `package-lock.json` | Pridėta `@supabase/supabase-js`, skriptai `test:db` ir `test:e2e:auth` |
| 2026-12-18 | `.env.example`, `.gitignore`, `.github/workflows/check.yml` | Kintamasis `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; Supabase ir `dist-auth` ignoruojami; naujas darbas `database` |
| 2026-12-18 | `src/platform/auth-storage.ts` (+ `.web.ts`) | Nauji: kur laikoma prisijungimo sesija (naršyklėje – `localStorage`) |
| 2026-12-18 | `app/train/_layout.tsx`, `app/train/nustatymai.tsx` | Prisijungimo vartai ir skyrius „Paskyra“ |
| 2026-12-18 | `src/platform/network.ts` (+ `.web.ts`) | Nauji: pranešimas, kad grįžo ryšys (`online`) |
