# TRAIN

Asmeninis treniruočių registras ir patarėjas naršyklėje. Pirmas tikslas: savininkas perkelia visą treniruočių registravimą iš Hevy.

TRAIN kol kas yra atskira programa. Saugykla sukurta iš mitybos programos EAT (`eatntrain`) 0.1 karkaso; vėliau abi bus sujungtos. EAT funkcijų čia nekurk ir `eatntrain` saugyklos nekeisk.

- Reikalavimai: `docs/train/SPEC.md` (funkcijų numeriai L1, K1, T1, S1 ir t. t.; P1–P3 yra etapai)
- Architektūra ir duomenų modelis: `docs/train/ARCHITEKTURA.md`
- Užduotys ir jų būsena: `docs/train/UZDUOTYS.md`
- Sprendimai ir bendro karkaso pakeitimai: `docs/train/SPRENDIMAI.md`

Kol neatlikta TR-0.1, saugykloje dar yra EAT ekranų ir dokumentų (`docs/SPEC.md`, `docs/UZDUOTYS.md`, `docs/SPRENDIMAI.md`). Jie negalioja: jais nesivadovauk.

## Bendravimas

- Su savininku bendrauk lietuviškai ir paprastai: jis ne programuotojas.
- Ko reikia iš jo (paskyra, raktas, mygtukas), rašyk numeruotais žingsniais ir nurodyk, kur spausti.
- Klausk tik to, ko negali nuspręsti pats. Smulkius techninius sprendimus priimk ir užrašyk `docs/train/SPRENDIMAI.md`.
- Jei specifikacija prieštarauja sau ar užduočiai, sustok ir paklausk.

## Darbo eiga

1. Dirbk tik su viena užduotimi iš `docs/train/UZDUOTYS.md`. Nepradėk kitos be savininko sutikimo.
2. Pirma pateik trumpą planą ir palauk patvirtinimo.
3. Dirbk atskiroje git šakoje. Commit pranešimai anglų kalba.
4. Parašyk testus kartu su kodu ir paleisk `npm run check`.
5. Pabaigoje parašyk: kas padaryta, kaip tai išbandyti telefone, kas neveikia ar nepatikrinta.
6. Savininkui patvirtinus, sujunk šaką ir atnaujink užduoties būseną.

Nesakyk, kad kažkas veikia, jei to nepaleidai.

## Technologijos

- Expo (React Native, Expo Router) ir TypeScript `strict` režimu; dabar leidžiama kaip naršyklės programa.
- Supabase ES regione: Postgres, Auth, Edge Functions. TRAIN turi savo projektą, atskirą nuo EAT.
- Testai: skaičiavimams – vienetų testai, pagrindiniams keliams – Playwright telefono dydžio lange.
- Naudok naujausias stabilias versijas, kurios dera tarpusavyje. Prieš naudodamas biblioteką pasitikrink jos oficialią dokumentaciją.
- Nenaudok bibliotekų, kurios veikia tik naršyklėje, jei yra tinkanti ir telefonų programėlėms. Neišvengiamas naršyklės galimybes slėpk už sąsajos `src/platform/`.

## Struktūra

```text
app/train/            ekranai (Expo Router); `/` nukreipia į `/train`
src/train/domain/     skaičiavimai ir taisyklės be React ir be Supabase
src/train/data/       užklausos, vietinė saugykla, sinchronizavimas
src/train/components/ TRAIN komponentai
src/train/i18n/lt.ts  TRAIN tekstai
src/components/       bendri komponentai (iš eatntrain)
src/theme/            išvaizda (iš eatntrain)
src/i18n/lt.ts        tik bendri būsenų tekstai
src/platform/         naršyklės galimybės už bendros sąsajos
data/train/           pradinis pratimų sąrašas
supabase/migrations/  duomenų bazės pakeitimai
supabase/functions/   serverio funkcijos ir MCP jungtis
docs/train/           dokumentai
```

Kad vėliau būtų lengva sujungti su EAT
- Viskas, kas priklauso TRAIN, laikoma `train` kataloguose. Lentelės ir jungties įrankiai turi priešdėlį `train_`.
- Bendrus failus keisk tik kai būtina ir kiekvieną pakeitimą užrašyk `docs/train/SPRENDIMAI.md` sąraše.

## Nekeičiamos taisyklės

Treniruotės duomenys
- Pažymėta serija niekada neprarandama: pirma įrašoma telefone, tik tada rodoma kaip atlikta, po to siunčiama į serverį.
- Ryšio klaida nestabdo registravimo. Siuntimas kartojamas ir nesukuria dublikatų.
- Dviejų įrenginių pakeitimai netyliai neperrašomi – klausiama savininko.
- Nežinoma reikšmė yra `null`, niekada ne 0. Serija be RPE yra serija be RPE.
- Svoris saugomas kg, hanteliams – vienos rankos svoris. Pagalbos svoris (`assisted`) nėra krūvis.
- Skirtingų treniruoklių svoriai nelyginami ir nesumuojami į vieną rekordą.
- Bazėje UTC laikas ir atskira vietinė diena (`local_date`). Laiko juosta – Europe/Vilnius.
- Ištrynimas – žyma `deleted_at`, su galimybe atkurti.

Saugumas
- Kiekvienoje lentelėje su naudotojo duomenimis įjungtas RLS. Testas tikrina, kad kitas naudotojas duomenų nemato.
- Raktų nerašyk į kodą, pokalbį ar git. `service_role` raktas nepatenka į programą.
- MCP įrankiai veikia prisijungusio naudotojo teisėmis. Juose nėra trynimo.
- Jau pritaikytos migracijos nekeisk – kurk naują. Prieš naikindamas duomenis ar stulpelius, gauk aiškų sutikimą ir padaryk kopiją.
- Tikrų savininko treniruočių duomenų nekelk į git. Testams naudok išgalvotus. Katalogas `private/` įtrauktas į `.gitignore`.

Sąsaja
- Kalba lietuviška; tekstai tik `src/train/i18n/lt.ts`, bendri – `src/i18n/lt.ts`.
- Pirmiausia telefonas: 360 px plotis, mygtukai bent 44 px, treniruotės ekrane – bent 48 px, veikia šviesi ir tamsi tema.
- Būsenos rodomos ne vien spalva. Kiekvienas ekranas turi tuščią, krovimosi, klaidos ir „be ryšio“ būseną.
- Skaičių laukai priima ir kablelį, ir tašką.
- iPhone elgsenos, kurios patikrinti negali, neskelbk veikiančia: duok savininkui bandymo žingsnius.

Patarėjas
- Svorį, pakartojimus ir krūvį skaičiuoja `src/train/domain`, ne AI. AI paaiškina ir gali pasiūlyti pakeitimą.
- Kiekvienas siūlymas turi priežastį ir taisyklės versiją, įsigalioja tik savininkui patvirtinus.
- Programa nediagnozuoja. Pažymėjus skausmą, svoris nedidinamas ir patariama kreiptis į specialistą.

## Komandos

Jau yra karkase, palaikyk veikiančias:

- `npm run web` – paleisti naršyklėje
- `npm run check` – tipai, lint ir vienetų testai
- `npm run test:e2e` – pagrindinių kelių testai
- `npm run db:types` – atnaujinti duomenų bazės tipus
