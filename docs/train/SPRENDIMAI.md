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
| 2026-12-17 | Svorio − / + žingsnis pagal nutylėjimą 1,25 kg, keičiamas kiekvienam pratimui: 0,5; 1; 1,25; 2; 2,5; 5; 10 kg. Tai mygtukų žingsnis, ne įrangos `step_kg` (CSV nekeičiamas, jį naudos svorio siūlymai); duomenų modelyje – `button_step_kg` | Savininko sprendimas |

## Bendro karkaso pakeitimai

Pradžia: `eatntrain` commit `88196ed` (0.1 karkasas). Čia įrašyk kiekvieną bendro failo pakeitimą (`src/components`, `src/theme`, `src/platform`, konfigūracija, bibliotekų versijos), nes sujungiant juos reikės suderinti su EAT.

| Data | Failas | Kas ir kodėl pakeista |
| --- | --- | --- |
| 2026-12-16 | `src/i18n/lt.ts` | Palikti tik bendri būsenų tekstai; TRAIN tekstai – `src/train/i18n/lt.ts` |
| 2026-12-16 | `app.json`, `package.json`, `package-lock.json` | Pavadinimas TRAIN / `train`; sujungiant lieka EAT reikšmės |
| 2026-12-16 | `.env.example`, `scripts/db-types.mjs` | Nuoroda į TR-0.4 vietoj EAT užduoties 0.3 |
| 2026-12-16 | `e2e/screens.spec.ts`, `src/__tests__/i18n.test.ts` | Tikrina TRAIN ekranus ir tekstus; EAT ekranų testai pašalinti |
| 2026-12-16 | `src/platform/query-param.ts` (+ `.web.ts`) | Naujas: skaito `?bukle=` adreso parametrą būsenų peržiūrai; naršyklės galimybė už sąsajos pagal CLAUDE.md. Kiti bendri failai (`src/components`, `src/theme`) nekeisti |
