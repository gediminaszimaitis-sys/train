# TRAIN architektūra

## Vaizdas

```text
TRAIN – atskira programa (PWA), saugykla train
  /        nukreipia į /train
  /train   ekranai -> src/train/domain -> src/train/data
                                            |-- vietinė saugykla (aktyvi treniruotė, siuntimo eilė, kopija skaitymui)
                                            '-- TRAIN Supabase projektas (Postgres + RLS, Auth)
Iš eatntrain paimtas karkasas: src/components, src/theme, testai, konfigūracija
Claude programėlė -> TRAIN jungtis (Edge Function, MCP, OAuth) -> ta pati TRAIN Supabase
EAT – atskira programa; iki sujungimo ryšio nėra
```

## Pagrindiniai sprendimai

1. **Atskira programa dabar, paprastas sujungimas vėliau.** Atskira saugykla ir duomenų bazė leidžia EAT ir TRAIN kurti lygiagrečiai, netrukdant vienas kitam.
2. **Vardai paruošti sujungimui.** Ekranai `app/train/`, kodas `src/train/`, dokumentai `docs/train/`, lentelės ir jungties įrankiai su priešdėliu `train_`. Bendras karkasas keičiamas kuo mažiau, o pakeitimai užrašomi `SPRENDIMAI.md`.
3. **Treniruotė pirmiausia gyvena telefone.** Serveris yra patvari kopija ir kitų įrenginių šaltinis.
4. **Treniruotė siunčiama kaip vienas vienetas.** Serverio funkcija `train_save_workout` viską įrašo viena transakcija. Nebūna pusės treniruotės.
5. **Skaičiavimai – grynos funkcijos** `domain` kataloge. Jas naudoja ir programa, ir jungtis, todėl skaičiai sutampa.

## Vietinė saugykla ir sinchronizavimas

- Vietinė saugykla slepiama už sąsajos `LocalStore`. Naršyklėje – IndexedDB, būsimoje programėlėje – SQLite.
- ID sukuriami telefone (UUID), todėl pakartotas siuntimas atnaujina tą patį įrašą.
- Aktyvi treniruotė išsaugoma po kiekvieno pakeitimo. Esant ryšiui, siunčiama ir nebaigta, kad telefono praradimas nereikštų treniruotės praradimo.
- Kiekviena treniruotė turi `revision`. Siunčiama `base_revision`; jei serveryje kita, grąžinamas konfliktas ir savininkas renkasi versiją. Atmesta versija 30 dienų lieka telefone.
- Eilė siunčiama atidarius programą, atsiradus ryšiui ir po kiekvieno pakeitimo. Fono siuntimu iPhone nepasikliauti.
- Ekrane visada matyti: „Išsaugota telefone“, „Išsiųsta“ arba „Laukia ryšio (n)“.
- Pasibaigus prisijungimui registravimas tęsiasi; prisijungti prašoma po treniruotės. Atsijungti su neišsiųstais duomenimis leidžiama tik po aiškaus įspėjimo.
- PWA: programos failai laikomi talpykloje, manifestas su `display: standalone`. Nauja versija neįjungiama aktyvios treniruotės metu.
- Prašoma `navigator.storage.persist()`. Savininkui aiškiai parodoma, kaip įdėti programą į pradžios ekraną: Safari neįdėtų svetainių duomenis po 7 nenaudojimo dienų gali ištrinti.
- Ekrano budėjimas – Screen Wake Lock. Į pradžios ekraną įdėtoje programoje iPhone jis veikia nuo iOS 18.4. Grįžus į programą budėjimo prašoma iš naujo.

### Treniruotės telefono saugykla ir siuntimas (TR-1.4)

- Aktyvi, baigta ir atšaukta treniruotė laikoma `workoutStore` (naršyklėje IndexedDB `train-workouts`, griežtas patvarumas, 3 s riba). Raktai: `w.<naudotojas>.<id>`, rodyklė į aktyvią `a.<naudotojas>`. Visi ID – UUID.
- Įrašymas: `update` viena transakcija su versijos patikra (CAS); du langai vienas kito nepersirašo. Aktyvią treniruotę vienu metu tvarko vienas langas (Web Locks), kitas rodo „perimta“.
- „✓“ ekrane rodoma tik tada, kai serija perskaityta iš saugyklos. Jei įrašas užtrunka >1,5 s – „lėtai“, kartojama; ekranas ir saugykla vėl sutapatinami.
- Siuntimas: `train_save_workout` su tuo pačiu `change_id` (dublikatų nebus); po vieną, seniausia pirma; nesėkmė kitų nestabdo. Tinklo / sesijos klaida → lieka „laukia“; serveris atmetė (kodas) → „Serveris nepriėmė“, lieka telefone, kopijuojamas kodas.
- Siunčiamos tik pažymėtos serijos. Atšaukta su pažymėtomis – 7 dienas, galima atkurti.
- Įrašo formatas turi versiją; senesni atnaujinami grandine, naujesni neliečiami. Duomenų kopija (JSON) turi `phone_workouts`.
- Neišsiųstos treniruotės nepriklauso nuo prisijungimo: atsijungus ar pasibaigus sesijai lieka; kitas naudotojas jų nemato.

### Istorijos telefono kopija (TR-1.3 B)

- Kopija skirta tik skaitymui (istorijos sąrašas, pratimų vardai, atidarytos treniruotės). **Tai nėra siuntimo eilė** – ji priklauso TR-1.5.
- `LocalStore` naršyklėje: IndexedDB (`train-local`, saugykla `kv`); programėlėje ir testuose kol kas atmintis.
- Raktas `train.cache.<naudotojo id>.<vardas>` (`history`, `exercises`, `detail.<id>`); kiekvienas įrašas turi formato versiją (`CACHE_FORMAT`). Kito naudotojo ar kitos versijos įrašas neskaitomas ir pašalinamas.
- Naudotojo id nuskaitomas ir be ryšio – iš išsaugotos sesijos (`storedUserId`).
- Kopija pakeičiama tik perskaičius **visus** puslapius (po 1000 eilučių iš `train_history_summary`); nutrūkęs skaitymas senos kopijos nelieka sugadinęs. Po sėkmingo skaitymo pašalinamos ištrintos treniruotės ir tos, kurių `revision` pasikeitė.
- Atsijungus visos kopijos ištrinamos (`clearAllCopies`); vėlyvas rašymas po atsijungimo atmetamas.
- Telefono saugyklos klaida duomenų neslepia: kiekviena saugyklos operacija turi 3 s ribą (`withStoreLimit`), serveris klausiamas kartu su kopijos skaitymu, perskaityti duomenys rodomi prieš rašant kopiją, o nepavykęs rašymas rodomas atskirai („Nepavyko išsaugoti telefone…“). Atsijungimas dėl neatsakančios saugyklos neužstringa.
- Kopijos formatas 2: pratimų kopijoje yra `load_kind`, pagal kurį rašoma serija (be svorio – „15 kartojimų“; kūno svoris – „+10 kg × 8“; pagalba – „pagalba 14 kg × 8“; viena ranka – prie pratimo pavadinimo).
- Be ryšio: sąrašas iš kopijos; atidaryta anksčiau treniruotė rodoma; neatidaryta rodo „be ryšio“. Pasenęs prisijungimo raktas kopijos nekliudo (`isOnline()` ir laiko limitai 30 s / 20 s).

### Rutinos ir pratimų nustatymai (TR-1.3 C)

- Rašoma tik funkcijomis `train_save_routine`, `train_set_routine_archived`, `train_save_exercise_settings`; kiekvienas pakeitimas turi `change_id` ir `base_revision`.
- Išsaugojimo taisyklė viena abiem (`src/train/domain/save-flow.ts`): dingęs atsakymas siunčiamas **iš naujo tokį pat** (tas pats `change_id`), serveris atsako `duplicate`, ir tai nėra konfliktas su savimi; po to siunčiami vėlesni pakeitimai ant serverio revizijos. Tikras konfliktas (`conflict`) niekada netyliai neperrašomas: rodomos abi versijos ir savininkas renkasi.
- Telefono kopijos `routines` ir `settings` (kartu su pratimų vardais) naudoja tą patį mechanizmą kaip istorija (`use-cached-resource.ts`): kopija rodoma iškart, serveris klausiamas kartu, saugyklos klaida duomenų neslepia. Be ryšio (arba kai paskutinis skaitymas nepavyko) kopija rodoma, o keitimai eina į **pakeitimų eilę** (TR-1.5 PR 2, žemiau).
- Išsaugojimas turi 15 s ribą (`src/train/data/save-limit.ts`): be atsakymo rodoma „Neaišku, ar išsaugota“ su kartojimu tuo pačiu `change_id`. Tas pats rutinoms, nustatymams, archyvavimui ir atkūrimui. Kol saugoma, redaktoriaus laukai ir mygtukai užrakinti.
- Atidarytas redaktorius laiko savo juodraštį ir neišsiųstą pakeitimą (`pending`), kol savininkas išsaugo ar išeina; sąrašo atnaujinimas jo nekeičia. Išėjus iš „neaišku“ būsenos sąrašas skaitomas iš naujo.
- Ekranai skirtukuose lieka įkelti, todėl vienas ekranas kitam pasako „sąrašas pasikeitė“ (`src/train/data/data-changed.ts`: `routines`, `settings`, `history`). `useCachedResource` ir `useHistory` prenumeruoja ir skaito iš naujo; pranešama po rutinos / nustatymų išsaugojimo, archyvavimo, atkūrimo, Hevy importo ir jo atšaukimo.
- Neišsaugotų pakeitimų apsauga (`unsaved.tsx`): išeinant per mygtuką, apatinę juostą ar uždarant puslapį klausiama.
- Kopijos formatas 3: pratimų kopijoje yra ir `step_kg` (įrangos žingsnis).
- Eskizo ir „Bandymo treniruotės“ nebėra (TR-1.4 PR 7). Ekranai rodo tik tikrus duomenis; be duomenų bazės adreso kiekvienas sako „Programa nesujungta su duomenų baze“ ir nieko neleidžia įrašyti. Pažanga išgalvotų grafikų nerodo.
- Klaidų ekranas rodo tik trumpą kodą (`describeError`); trūkstama lentelė, rodinys ar funkcija (PGRST205, PGRST202, 42P01, 42883) rodoma kaip „Duomenų bazė dar neatnaujinta“.

## Duomenų modelis

Lentelės pagal migraciją `supabase/migrations/20261219100000_train_data_model.sql` (TR-1.1). `train_week_plan` ir `train_notes` bus kuriamos savo užduotyse; `train_suggestions` sukurta TR-2.2 PR 2 (`20261227100000_train_suggestions.sql`). Nežinoma reikšmė visur yra `null`, ne 0.

Bendra: `id uuid`, `user_id uuid`, `created_at`, `updated_at`. Darbo lentelės (`train_workouts`, `train_workout_exercises`, `train_sets`, `train_cardio`) ID sukuriami telefone. Vaikinės lentelės turi `user_id`, o išorinis raktas yra sudėtinis (`user_id`, `parent_id`), kad nebūtų galima prisijungti prie svetimo įrašo.

| Lentelė | Svarbiausi laukai |
| --- | --- |
| `train_exercises` | `user_id` (tuščias – bendras pratimas), `name_lt`, `kind` (strength, time, cardio), `load_kind` (external, per_hand, bodyweight, assisted, none; `none` tik kardio), `equipment`, `step_kg` (įrangos svorio žingsnis; pradinė reikšmė iš `data/train/pratimai.csv`), `archived_at` |
| `train_exercise_muscles` | `user_id` (kaip pratimo), `exercise_id`, `muscle` (17 kodų), `share` (1 arba 0,5), `deleted_at`. Daugiausia vienas pagrindinis raumuo; kardio raumenų neturi |
| `train_exercise_aliases` | `user_id` (tuščias – bendras pavadinimas), `source` (hevy, manual), `external_name`, `exercise_id`, `deleted_at` |
| `train_exercise_info` | bendra, tik skaitoma: `exercise_id`, `lang` (en, lt), `steps` (JSON sąrašas), `review` (source, machine, reviewed); vienas įrašas pratimui ir kalbai. Pratimas su `info_from` rodo to, iš kurio skolinasi, tekstą |
| `train_exercise_settings` | `user_id`, `exercise_id`, `rep_min`, `rep_max`, `target_rpe`, `rest_s`, `button_step_kg` (svorio − / + mygtukų žingsnis, pagal nutylėjimą 1,25), `step_kg` (neprivalomas savininko pakeitimas; tuščias – galioja `train_exercises.step_kg`) |
| `train_routines` | `name`, `position`, `archived_at` |
| `train_routine_exercises` | `routine_id`, `exercise_id`, `position`, `sets`, `superset_group`, `note`, `deleted_at` |
| `train_workouts` | `name`, `status` (active, done), `started_at`, `ended_at`, `local_date`, `routine_id`, `session_rpe`, `note`, `source`, `external_key`, `import_id`, `revision`, `last_change_id`, `deleted_at`, `deleted_by` (owner, import) |
| `train_workout_exercises` | `workout_id`, `exercise_id`, `position`, `superset_group`, `note`, `pain`, `deleted_at` |
| `train_sets` | `workout_exercise_id`, `position`, `set_type` (warmup, normal, drop, failure), `weight_kg`, `reps`, `duration_s`, `rpe`, `completed_at`, `deleted_at` |
| `train_cardio` | `workout_id` (gali būti tuščias), `exercise_id`, `type` (easy, tempo, interval, long), `started_at`, `local_date`, `duration_s`, `distance_m`, `avg_hr`, `max_hr`, `rpe`, `source`, `external_key`, `import_id`, `revision`, `last_change_id`, `deleted_at`, `deleted_by` |
| `train_imports` | `source`, `file_hash`, `counts`, `undone_at` |
| `train_suggestions` | `exercise_id`, `based_on_workout_id` (savininko treniruotė, iš kurios padarytas siūlymas; sudėtinis raktas), `rule_version` (pvz. `dp-1`), `rule_code` (pain, break, below_range, missing_rpe, step_up, step_up_reps, more_reps, consolidate), `suggested_weight_kg` (`null` – pratimas be svorio kg), `suggested_reps` (sąrašas), `facts` (ką taisyklė matė, kad priežastį būtų galima pasakyti iš naujo), `advise_specialist`, `status` (proposed, accepted, edited, rejected, superseded), `final_weight_kg`, `final_reps`, `decided_at`, `revision`, `last_change_id` |
| `train_week_plan`, `train_notes` | Dar nesukurtos (P3) |

Ribos bazėje: svoris 0–1000, pakartojimai 0–1000, RPE 1–10 kas 0,5 (arba `null`), `ended_at ≥ started_at`, baigta treniruotė turi pabaigą, `local_date` skaičiuoja serveris pagal Europe/Vilnius.

### Siūlymai (`train_suggestions`)
- Siūlymą skaičiuoja telefonas (`src/train/domain/suggestion.ts`), serveris jį tik saugo. Įsigalioja tik savininkui patvirtinus: `train_decide_suggestion` – `accept` (galutiniai skaičiai = siūlyti), `edit` (savininko skaičiai) arba `reject`.
- Rašoma tik funkcijomis `train_save_suggestion` ir `train_decide_suggestion` (tiesioginis įrašymas ir keitimas atmetami; trynimo teisės nėra). Pats siūlymas po įrašymo nekeičiamas niekam, net `service_role`; keičiasi tik sprendimas.
- Vienas atviras (`proposed`) siūlymas pratimui: naujesnis pažymi seną `superseded`. Siūlymas iš senesnės treniruotės nei jau esantis atsakomas `stale`. Ta pati taisyklės versija apie tą pačią treniruotę antrą kartą neklausia (atmestas negrįžta): `conflict`.
- Sprendimas su `base_revision` ir `change_id` kaip rutinoms: pakartojimas – `duplicate`; jau nuspręstas (kitame telefone) ar pakeistas – `conflict`, nieko neperrašoma, savininkas sprendžia iš naujo.
- Telefone: `useSuggestions` (kopija `suggest-history` + `suggestions`, plius laukiančios treniruotės ir eilė), `SuggestionBar`, eilės žingsniai `suggest` → `decide` (`change-queue.ts`).
- Siūlymas gali rodyti tik savininko treniruotę ir bendrą ar savo pratimą (ne kardio).

### Bendri ir savi pratimai
- Pratimas su tuščiu `user_id` yra bendras: jį mato visi prisijungę, keičia tik migracija. Programa negali sukurti, pakeisti, archyvuoti ar ištrinti bendro pratimo, jo raumenų ar bendro pavadinimo.
- Treniruotėje, rutinoje, nustatymuose, kardio ir pavadinimuose galima naudoti tik bendrą arba savo pratimą. Tai tikrina trigeris (sudėtinis raktas bendro pratimo neapima). Treniruotėse ir rutinose negalima kardio pratimo, kardio įraše – tik kardio pratimas.
- Pradiniai pratimai (62: 56 jėgos, 2 laiko, 4 kardio) yra migracijoje; ID pastovūs (iš Hevy pavadinimo). Katalogo pakeitimas po pritaikymo – nauja migracija.
- Savo pratimas gali turėti to paties pavadinimo savo pavadinimą kaip bendras Hevy pavadinimas; ieškant pirmenybė savininko pavadinimui.

### Pratimų katalogas (TR-1.7)
- `train_exercises` turi: `name_en`, `source` (`own` arba `free-exercise-db`), `source_id`, `source_license`, `source_version`, `name_review` (`machine` / `reviewed`), `category`, `level`, `movement`, `info_from`. Šaltinio ID priklauso daugiausia vienam pratimui (unikalus indeksas); savas pratimas negali būti susietas su katalogu.
- Tas pats pratimas (judesys, įranga ir krūvio rūšis sutampa) gauna `source_id`; panašus – atskirą šaltinio pratimą ir `info_from` į pratimą, kurio aprašymą skolinasi.
- Raumenų sąrašas: 20 reikšmių (papildyta `adductors`, `abductors`, `neck`); `needs_review` žymi mašinos padalytus deltus. Slapyvardžiai turi šaltinį `catalogue` (paieškai); Hevy importas naudoja tik `hevy`.
- Duomenys ir generatorius: `data/train/katalogas/`, `scripts/make-catalogue-sql.mjs` (kuria migracijas, patikros užklausas ir dokumentus; `npm run check` tikrina, ar jie atitinka duomenis). Dvi migracijos: schema + 62 faktai; 852 nauji pratimai (vykdyti, kai ekranai moka ~900).
- Raumenų schema (TR-1.8): piešinį duoda biblioteka `react-native-body-highlighter` (tiksli versija 3.2.0, vyriška figūra); `src/train/domain/muscle-figure.ts` sako, kurią sritį kuris mūsų raumuo nuspalvina (testas lygina su duomenų bazės sąrašu), `MuscleFigure` piešia. Duomenys – jau esamos telefono kopijos, naujų lentelių nėra.
- Vėlesni PR prideda lentelę `train_exercise_info` (instrukcijų tekstai pagal pratimą ir kalbą) ir ekranus; paieškos indeksas laikomas telefone.

### Šalinimas ir atkūrimas
- Programa neturi `DELETE` teisės jokioje lentelėje. Pašalinta serija, pratimas, rutinos pratimas, kardio įrašas, raumuo ar pavadinimas lieka su `deleted_at`; skaitymas jų nerodo.
- Treniruotė siunčiama visa: kas dingo iš siunčiamų duomenų, gauna `deleted_at` (pratimo serijos kartu); kas vėl siunčiama, atgyja. Visa treniruotė ir kardio ištrinami ar atkuriami funkcijomis `train_set_workout_deleted` ir `train_set_cardio_deleted`; vidus nekeičiamas.
- `position` nėra unikalus: tvarka yra (`position`, `created_at`, `id`). Taip perkėlimas, apkeitimas ar grąžinimas niekada neužkliūva už pašalintos eilutės.

### Ištrintos treniruotės vidus nerodomas
Ištrynus treniruotę žymima tik ji (kad atkūrimas viską grąžintų kaip buvo), o jos pratimai, serijos ir kardio lieka be `deleted_at`. **Taisyklė: kardio, serija ar pratimas, kurio treniruotė ištrinta, niekur nerodomas ir neskaičiuojamas.** Todėl istorija, grafikai, savaitės skaičiavimai, eksportas, Claude jungtis ir bet kuri kita užklausa (TR-1.3, TR-1.6, TR-2.1 ir vėlesnės) skaito ne lenteles, o rodinius `train_workouts_live`, `train_workout_exercises_live`, `train_sets_live`, `train_cardio_live`. Jie slepia ir pašalintas eilutes, ir viską ištrintos treniruotės viduje; kardio be treniruotės lieka. Jie sukurti su `security_invoker`, todėl RLS galioja. Bazės testas tikrina, kad ištrynus kardio dingsta iš rodinio, o atkūrus grįžta.

### Importo atšaukimas
- Unikalu (`user_id`, `source`, `external_key`), **išskyrus** eilutes su `deleted_by = 'import'`. Atšaukus importą (TR-1.2) pažymimos tik dar negrąžintos eilutės: `deleted_at`, `deleted_by = 'import'`. Jų raktas atlaisvinamas, todėl tas pats failas gali būti importuotas iš naujo.
- Ranka ištrinta treniruotė turi `deleted_by = 'owner'` ir išlaiko raktą, todėl pakartotas importas jos negrąžina: raktas užimtas, importas ją praleidžia. Importas ją atpažįsta pagal eilutę su tuo raktu ir `deleted_by = 'owner'`.
- Atšaukto importo eilutė neatkuriama (`not_restorable`); `train_imports` to paties failo (`file_hash`) antras įrašas leidžiamas tik po `undone_at`.

### Hevy importas (TR-1.2)
- Failas skaitomas telefone; serveris gauna tik paruoštas treniruotes per `train_save_workout`. Planavimas yra grynas kodas: `src/train/domain/hevy-import.ts` (+ `csv.ts`, `vilnius-time.ts`, `decimal.ts`, `uuid-v5.ts`).
- **ID išvedami iš `import_id` + treniruotės rakto**, ne vien iš rakto: tas pats importas po nutrūkimo naudoja tuos pačius ID (pakartotas siuntimas = `duplicate`), o naujas importas po atšaukimo gauna naujus, nes atšauktos eilutės lieka su `deleted_at` ir `train_save_workout` joms grąžintų `deleted`. Dublikatus tarp importų stabdo unikalus `external_key`. Bazės testas: importas → atšaukimas → tas pats failas → viskas matoma → trečias kartas prideda 0.
- **Nutrūkęs importas.** Naujas importas gali turėti `continues_import_id` (`train_imports`), rodantį į nebaigtą. Esamos gyvos treniruotės pagal raktą praleidžiamos. `train_undo_import` eina grandine ir atšaukia visus, ją sudarančius. Ekranas prie nebaigto importo rodo: „pradėtas <data> · įrašyta N iš M“ ir mygtukus: tęsti tuo pačiu failu, tęsti su kitu failu, atšaukti importą. Su kitu failu peržiūra sako, kiek ankstesnio importo treniruočių jau yra (jos praleidžiamos) ir kad tos, kurių naujame faile nėra, lieka.
- `train_undo_import(p_import_id, p_include_edited)`: žymi `deleted_at`/`deleted_by = 'import'` gyvas treniruotes ir jų kardio; ranka pataisytos (`revision > 1`) lieka, nebent `p_include_edited`; ranka ištrintų nelieskia; kartojimas saugus (`already_undone`).
- `train_hevy_summary(p_keys)` grąžina sumas iš `*_live` rodinių po importo patikrai; `compareTotals` lygina su failo sumomis.
- **Skaitymas puslapiais.** Supabase API grąžina daugiausia 1000 eilučių (`max_rows`). Kas skaito visą istoriją ar kopiją (kopija, eksportas, importo patikra, Claude jungtis), skaito puslapiais su stabilia tvarka (`order id`, `range`) ir palygina su `train_data_counts()` (visos 11 lentelių, iš viso ir ištrintų). `train_schema_version()` grąžina naujausią migraciją; ją įrašo kopija.
- Importo ekranas (TR-1.2 B): `src/train/components/import-screen.tsx`; ryšys su serveriu – `src/train/data/hevy-import-client.ts` (puslapiavimas `readAll`, siuntimas su kartojimu, atšaukimas, suvestinė), kopija – `backup-client.ts`; telefone žyma apie nebaigtą importą – `import-marker.ts`.
- Duomenų kopijos (JSON) turinys: visos lentelės, ir ištrintos eilutės, migracijos versija, eilučių skaičiai; „kopija paruošta“ rodoma tik kai skaičiai sutampa su serverio.

### Istorija, rutinos ir pratimų nustatymai (TR-1.3 A)
- **Istorijos sąrašas** (sąrašas, kalendorius, paieška) skaito rodinį `train_history_summary`: `security_invoker`, pastatytas ant `*_live` rodinių. Pavadinime nėra `_live`, nes migracijos `20261219100000` patikra skaičiuoja keturis `train_%_live`. Viena eilutė – treniruotė (`kind = 'workout'`) arba kardio **be** treniruotės (`kind = 'cardio'`); treniruotės viduje esantis kardio atskirai nerodomas: jis skaičiuojamas (`cardio_count`), o jo pratimas yra `exercise_ids`.
- Stulpeliai: `kind`, `id`, `local_date`, `started_at`, `ended_at`, `status`, `name`, `note`, `duration_s` (nežinoma = `null`), `source`, `revision`, `rpe` (treniruotės arba kardio), `exercise_count`, `exercise_ids` (pagal tvarką), `set_count`, `working_sets` (be apšilimo), `cardio_count`, `has_pain`, `cardio_type`, `distance_m`, `avg_hr`. Pavadinimų nėra: telefonas juos ima iš savo pratimų sąrašo (B dalis).
- **Skaitymo tvarka:** `local_date` mažėjančiai, `started_at` mažėjančiai, `id`; puslapiais po 1000 (`readAll`). Indeksai: `train_workouts_day`, `train_cardio_day` (`user_id`, `local_date`) jau yra.
- **Greitis** (vietinė bazė, RLS, 3000 treniruočių ir 60 000 serijų): ≈ 100 ms 1000 eilučių, visas sąrašas per API ≈ 0,4 s, 1,9 MB. Kartoti: `npm run measure:history`. Telefono greitis nežinomas.
- **Rutinos ir pratimų nustatymai rašomi tik funkcijomis** `train_save_routine`, `train_set_routine_archived`, `train_save_exercise_settings`; tiesioginis rašymas į `train_routines`, `train_routine_exercises`, `train_exercise_settings` atmetamas trigeriu (42501). Atsakymai: `saved`, `duplicate`, `conflict`, rutinoms dar `archived` ir `not_found`. Taisyklės kaip treniruotėms: `revision` ir `change_id`, dingęs atsakymas = `duplicate`, ne konfliktas su savimi, `exercises` privalo būti sąrašas.
- **Nustatymai** – visa eilutė: tuščias laukas = `null` (numatytoji), ne 0; išsaugojus viską tuščią grįžtama prie numatytųjų. `button_step_kg` be reikšmės = 1,25.

### Treniruotės siuntimas ir konfliktas
Rašoma tik funkcijomis `train_save_workout`, `train_save_cardio`, `train_set_workout_deleted`, `train_set_cardio_deleted`; tiesioginis rašymas į darbo lenteles atmetamas. Jos veikia prisijungusio naudotojo teisėmis (RLS galioja), `user_id` imamas iš `auth.uid()`, o duomenyse jis ignoruojamas. Viskas vienoje transakcijoje.

**Siuntimas turi būti pilnas.** `exercises` ir `cardio` laukai visada privalo būti sąrašai, o kiekvienas pratimas privalo turėti `sets` sąrašą. Trūkstamas laukas arba ne sąrašas (`null`, objektas, tekstas) atmeta visą siuntimą su klaida ir nieko nekeičia, nes kitaip jis reikštų „viskas pašalinta“. Aiškiai tuščias `[]` leidžiamas ir reiškia „nėra“: ankstesnės eilutės pažymimos `deleted_at`. Tas pats serijos ar pratimo ID dviejuose vietose viename siuntime irgi atmetamas.

**Serija gali pereiti prie kito pratimo tos pačios treniruotės viduje.** Pakeitus pratimą po pažymėtos serijos, ekranas nepažymėtas serijas perkelia prie naujo pratimo su tais pačiais ID. Funkcija atnaujina serijos `workout_exercise_id`, jei ankstesnis jos pratimo įrašas priklauso tam pačiam naudotojui ir tai pačiai treniruotei, ir seriją atgaivina. Serija iš kitos treniruotės (net savo) ar kito naudotojo atmetama. Po siuntimo kiekviena treniruotės serija, kurios siunčiamuose duomenyse nebėra jokiame pratimuje, pažymima ištrinta; serija visada lieka viena eilutė.

Kiekvienas siuntimas turi `change_id` (naujas UUID) ir `base_revision`. Atsakymas: `{ result, revision, last_change_id }`.

| `result` | Reikšmė |
| --- | --- |
| `saved` | Įrašyta, `revision` padidėjo 1 |
| `duplicate` | Šis `change_id` jau įrašytas; nieko nepakeista |
| `conflict` | `base_revision` ne serverio; nieko nepakeista |
| `deleted` | Treniruotė ištrinta; pirma atkurti |
| `not_found`, `not_restorable` | Ištrynimo ir atkūrimo funkcijoms |

**Taisyklė telefonui (TR-1.5): dingęs atsakymas nėra konfliktas su savimi.** Telefonas kiekvieną išsiųstą, bet nepatvirtintą pakeitimą laiko kaip (`change_id`, `base_revision`). Gavęs `conflict`, lygina:
1. Jei `last_change_id` yra vienas iš šio telefono nepatvirtintų `change_id` ir `revision` = to pakeitimo `base_revision` + 1, tai serveris turi telefono paties ankstesnį siuntimą (atsakymas dingo). Telefonas pažymi jį patvirtintu, perima `revision` kaip naują `base_revision`, siunčia dabartinę būseną su nauju `change_id` ir **neklausia savininko**.
2. Kitu atveju pakeitimą padarė kitas įrenginys: savininkas renkasi versiją, o atmesta versija 30 dienų lieka telefone.
Konflikto atsakymas nieko nekeičia. Kelių nepatvirtintų siuntimų grandinėje taisyklė taikoma paskutiniam, kurį serveris matė.

Du skirtingi žingsniai: `button_step_kg` (`train_exercise_settings`) yra mygtukų − / + žingsnis, o įrangos žingsnis `step_kg` yra `train_exercises` (pradinė reikšmė iš `data/train/pratimai.csv`), o savininkas gali jį pakeisti `train_exercise_settings.step_kg`. Svorio siūlymai naudoja įrangos žingsnį: pirma `train_exercise_settings.step_kg`, jei jo nėra – `train_exercises.step_kg`. Jų nesumaišyti.

Kūno svorį ir apimtis registruoja EAT. TRAIN jų neregistruoja ir lentelės nekuria; po sujungimo skaitys iš EAT `measurements`.

Istorija nekeičiama atgaline data: pakeitus pratimo raumenis perskaičiuojami grafikai, bet ne įrašytos serijos.

## „Ką dariau paskutinį kartą“ (TR-1.4)

- `train_last_sets(p_exercise_ids)` – tik skaitoma, `security invoker`, skaito tik `*_live` rodinius ir tik baigtas (`done`) treniruotes. Kiekvienam pratimui grąžina visas paskutinės baigtos treniruotės serijas (su tipu, trukme, RPE, data); apšilimo serijos pažymėtos `set_type`. Be sąrašo – visi naudotojo pratimai.
- Greitis (3000 treniruočių, 60 000 serijų, `npm run measure:last-sets`, `authenticated` rolė su RLS): visi pratimai ~150 ms be statistikos ir ~70 ms po `ANALYZE`; vienas pratimas ~30 ms. Funkcija turi `enable_bitmapscan = off`, nes be statistikos planuotojas pasirinkdavo planą, trunkantį sekundes.
- Telefonas atsisiunčia visų savininko pratimų skaičius iš anksto (veikia be ryšio ir pakeitus pratimą). Dar neišsiųsta vietinė treniruotė laikoma naujesne už serverio.

## Treniruotės ekranas (TR-1.4, PR 4)

- `LiveWorkoutProvider` (`src/train/data/live-workout.tsx`) laiko vykstančią treniruotę šiam langui: paima ją iš telefono saugyklos atidarius programą, laiko vieno lango užraktą, pradeda (`repo.start`, atsisako jei saugykla neveikia) ir baigia / atšaukia tik per `WorkoutSession`. Jame pat – praėjusių kartų skaičiai (`train_last_sets` visiems pratimams, kopija telefone, plius neišsiųstos telefone esančios treniruotės).
- Keitimai – gryni veiksmai `src/train/domain/workout-edit.ts` (`patchSet`, `tickSet`, …), perduodami `session.apply`. Praėjusio karto grupavimas – `src/train/domain/last-times.ts`.
- Ekranas: `live-workout-view.tsx`, `live-exercise-card.tsx`, `live-set-row.tsx` (varnelė iš `stored`, skaičiai iš `intended`), `live-picker.tsx`, `live-start.tsx` (pradžia ir atkūrimas „Šiandien“).
## Poilsio laikmatis, garsas ir ekrano budėjimas (TR-1.4, PR 5)
- `domain/rest-state.ts` – grynos funkcijos (pradžia, ±15 s, likutis, ar garsas dar tinka). `data/rest-timer.tsx` (`RestTimerProvider`, `useRest`) laiko poilsį kaip pabaigos laiką telefono saugykloje ir valdo garsą bei Wake Lock. `data/prefs.ts` – du jungikliai (ekranas, garsas) kiekvienam telefonui.
- Naršyklės dalys už `src/platform/`: `rest-signal(.web).ts` (garsas, nuostatų saugykla), `capabilities(.web).ts` (Wake Lock). Klaidos jose gaudomos – serijos įrašymo niekas nestabdo.
- Juosta `live-rest-bar.tsx` yra virš slenkamos dalies, todėl matoma slenkant ir neuždengia serijų.

## Hevy importas ir TRAIN treniruotės (TR-1.4)

- `src/train/domain/hevy-overlap.ts`: laiko persidengimas (`spansOverlap`), serverio ir telefono treniruočių sujungimas (`mergeSpans`, kartą skaičiuojama ir išsiųsta, bet dar telefone esanti), `findOverlaps` (tik tos Hevy treniruotės, kurios būtų importuotos), `skipKeysFor`.
- Serverio treniruotes skaito `loadTrainSpans` (`train_workouts_live`, `source = train`, `done`); telefono – `phoneSpans(unsent)`.
- Praleistos treniruotės į `planImport` perduodamos `skipKeys` (būsena `skipped`, be `payload`), todėl `expectedAfterImport` jų nelaukia ir patikros lentelėje jos klaida nelaikomos.

## Claude jungtis

Atskira TRAIN jungtis: Supabase Edge Function su OAuth 2.1 ir sutikimo puslapiu. Vadovas: https://supabase.com/docs/guides/ai-tools/byo-mcp. Sujungus programas, įrankiai perkeliami į bendrą jungtį, todėl jau dabar turi priešdėlį.

| Įrankis | Ką daro |
| --- | --- |
| `train_get_workout` | Viena treniruotė su palyginimu su ankstesne |
| `train_list_workouts` | Treniruotės ir kardio per laikotarpį |
| `train_get_exercise_history` | Pratimo serijos, e1RM, sustojimas |
| `train_get_week_summary` | Serijos raumeniui, krūvis, RPE pasiskirstymas |
| `train_save_note` | Išsaugo analizės išvadą prie treniruotės arba savaitės |
| `train_propose_change` | Sukuria siūlymą, kurį savininkas tvirtina programoje |

TRAIN įrankiai treniruočių nekeičia ir netrina. Grąžina tik prašomą laikotarpį, ne visą istoriją. Treniruotės pastabos yra duomenys, ne nurodymai AI.

## Sutartis su EAT (po sujungimo)

Dabar nekuriama. Užrašyta, kad duomenų modelis leistų ją pateikti.

`train_day_summary(date)` grąžina vieną eilutę dienai:

| Laukas | Reikšmė |
| --- | --- |
| `local_date` | Diena Europe/Vilnius |
| `planned_kind` | strength, cardio, rest arba `null` |
| `done_strength`, `done_cardio` | Ar atlikta |
| `minutes` | Bendra trukmė be dvigubo skaičiavimo |
| `load` | RPE × minutės arba `null` |
| `version` | Sutarties versija, pradžioje 1 |

Kalorijų TRAIN neperduoda: EAT sąnaudas vertina pagal svorio tendenciją, todėl sporto kalorijos būtų įskaičiuotos du kartus.

## Sujungimas vėliau

1. Abu įrankiai naudojami kasdien ir veikia stabiliai.
2. `app/train/`, `src/train/`, `docs/train/`, `data/train/` perkeliami į `eatntrain`; bendro karkaso skirtumai suderinami pagal `SPRENDIMAI.md` sąrašą.
3. `train_` migracijos pritaikomos bendroje Supabase.
4. Duomenys perkeliami iš JSON eksporto, `user_id` pakeičiamas, palyginami skaičiai.
5. Claude jungtys sujungiamos į vieną. Senas TRAIN projektas išjungiamas tik po patikros.

## Pakeitimų eilė rutinoms ir nustatymams (TR-1.5 PR 2)

- **Kur.** `src/train/domain/change-queue.ts` (grynos taisyklės, testuojamos be React), `src/train/data/change-queue-store.ts` (telefono saugykla), `src/train/data/change-queue.tsx` (siuntėjas ir kontekstas). Eilė laikoma tame pačiame patvariame IndexedDB kaip treniruotės (`train-workouts`), raktas `q.<naudotojo id>`; vienas dokumentas keičiamas **vienu žingsniu** (`store.update`), todėl du langai vienas kito neperrašo. Serveryje naujo nėra: migracijų nėra, naudojamos tos pačios `train_save_routine`, `train_set_routine_archived`, `train_save_exercise_settings`.
- **Grandinė.** Viena grandinė kiekvienai rutinai (`r:<id>`: redagavimas, archyvavimas, atkūrimas) ir kiekvieno pratimo nustatymams (`s:<pratimo id>`). Grandinė siunčiama iš eilės, po vieną; skirtingos grandinės viena kitos nelaukia.
- **Įrašo būsenos.** `unsent` (serveris nematė), `sent` (siuntimas pradėtas, atsakymo nėra), `conflict` (kitas įrenginys pakeitė; laukia savininko), `failed` (serveris atmetė: archyvuota, nebėra, arba klaida).
- **Naujas pakeitimas.** Įrašomas į eilę, telefone rodoma kaip padaryta („⏳ laukia išsiuntimo“), ir bandoma siųsti iškart. `base_revision` skaičiuoja eilė pati: serverio revizija (didžiausia iš paskutinio sąrašo ir paskutinio atsakymo `known`), po jos kiekvienas laukiantis +1. Pakeistas dar nesiųstas tos pačios rūšies pakeitimas (tas pats `base_revision`, naujas `change_id`); išsiųstas, bet neatsakytas **nekeičiamas**, naujas dedamas po juo.
- **Savo siuntimas nėra konfliktas.** `conflict` su `last_change_id`, kuris yra mūsų `sent` įrašas, o revizija = jo `base_revision` + 1: įrašas laikomas patvirtintu, kitas siunčiamas ant gautos revizijos su nauju `change_id`, savininkas neklausiamas. Bet koks kitas `conflict` – tikras: įrašas lieka eilėje, rodomas „mano / serverio“ pasirinkimas; „palikti mano“ = tas pats turinys ant serverio revizijos kaip naujas pakeitimas, „palikti serverio“ = grandinė išmetama.
- **Kada siunčiama.** Atidarius programą ar prisijungus, grįžus ryšiui (`online`), grįžus į programą, kas 15 s ir iškart po kiekvieno pakeitimo; mygtukas „Siųsti dabar“. Vienas siuntimas ribotas 15 s; be atsakymo įrašas lieka `sent` ir siunčiamas dar kartą **tuo pačiu `change_id`** (serveris atsako `duplicate`).
- **Ką rodo sąrašai.** Kopija / serverio sąrašas su eilės pakeitimais viršuje (`overlayRoutines`, `overlaySettings`): telefonas rodo tai, ką savininkas padarė, ir ekranas „Šiandien“ pagal tai pradeda treniruotę. Kol grandinė laukia savininko pasirinkimo, tos rutinos ar pratimo redaguoti negalima (tai vienintelis užraktas).
- **Atsijungimas.** Paskyros skiltis perspėja, jei telefone laukia nepasiųstų pakeitimų; eilė po atsijungimo nenaikinama (kaip ir treniruotės).
- **Bendra „be ryšio“ būsena.** `ScreenState kind="offline"` (`src/components/screen-state.tsx`): pavadinimas, užuomina ir „Bandyti dar kartą“; naudoja Rutinos, Nustatymai, Istorija ir Šiandien, kai nėra nei ryšio, nei kopijos.


## Baigtos treniruotės taisymas (TR-1.6 PR 1)
- Taisymas = juodraštis telefone (`e.<naudotojas>.<id>`, `phase: 'editing'`), atskirai nuo vykstančios treniruotės. „Išsaugoti“ jį paverčia baigtu įrašu eilėje (`w.<naudotojas>.<id>`) su nauju `change_id`, `base_revision` = serverio revizija; siunčia tas pats `train_save_workout`.
- `train_workouts.original_started_at / original_ended_at` (tik trigeris): pirmasis laikas prieš pakeitimą; naudojamas Hevy persidengimo patikroje. Rodiniai `*_live` jų nemato – skaitoma lentelė.
- Failai: `domain/workout-edit-flow.ts` (juodraštis, tikrinimas, laikas), `data/workout-edit-store.ts` (atidarymas/saugojimas), `components/edit-workout-view.tsx`, ekranas `app/train/taisyti.tsx`.

## Ištrynimas ir atkūrimas (TR-1.6 PR 2)
- `train_workouts.deleted_at/deleted_by` (ir `train_cardio`): žyma, niekada fizinis trynimas. Rodiniai ir `train_last_sets` ištrintų neįtraukia, todėl ištrinta treniruotė nebeįtakoja istorijos ir „praėjusio karto“; atkūrus – vėl.
- Pakeitimų eilėje: `wdelete` / `cdelete` (`w:<id>`, `c:<id>`). Telefone: `domain/deleted.ts` (`hideDeleted`, `withoutDeleted`, `deletedList`), `data/deleted-client.ts`, ekranas `app/train/istrintos.tsx`.

## Pažanga (TR-2.1)

- `src/train/domain/progress.ts`: pratimo pažanga (`exerciseProgress`), savaitės raumenų serijos (`weeklyMuscles`), telefone esančių treniruočių sluoksnis (`overlayProgress`) ir visos taisyklių konstantos (`PROGRESS_RULES`). Be React ir Supabase; skaičiuoja telefonas, serveryje nieko.
- `src/train/data/progress-client.ts`: skaito gyvus rodinius (ištrinti neateina) ir sujungia į `ProgressWorkout`. Ekranai ir telefono kopija – PR 2 ir PR 3.
