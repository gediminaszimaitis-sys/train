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

## Duomenų modelis

Bendra: `id uuid`, `user_id uuid`, `created_at`, `updated_at`. Vaikinės lentelės taip pat turi `user_id`, o išorinis raktas yra sudėtinis (`user_id`, `parent_id`), kad nebūtų galima prisijungti prie svetimo įrašo.

| Lentelė | Svarbiausi laukai |
| --- | --- |
| `train_exercises` | `user_id` (tuščias – bendras pratimas), `name_lt`, `kind` (strength, time, cardio), `load_kind` (external, per_hand, bodyweight, assisted, none), `equipment`, `step_kg` (įrangos svorio žingsnis; pradinė reikšmė iš `data/train/pratimai.csv`), `archived_at` |
| `train_exercise_muscles` | `exercise_id`, `muscle`, `share` (1 arba 0,5) |
| `train_exercise_aliases` | `user_id`, `source`, `external_name`, `exercise_id` |
| `train_exercise_settings` | `user_id`, `exercise_id`, `rep_min`, `rep_max`, `target_rpe`, `rest_s`, `button_step_kg` (svorio − / + mygtukų žingsnis, pagal nutylėjimą 1,25), `step_kg` (neprivalomas savininko pakeitimas; tuščias – galioja `train_exercises.step_kg`) |
| `train_routines` | `name`, `position`, `archived_at` |
| `train_routine_exercises` | `routine_id`, `exercise_id`, `position`, `sets`, `superset_group`, `note` |
| `train_workouts` | `name`, `status` (active, done), `started_at`, `ended_at`, `local_date`, `routine_id`, `session_rpe`, `note`, `source`, `external_key`, `revision`, `deleted_at` |
| `train_workout_exercises` | `workout_id`, `exercise_id`, `position`, `superset_group`, `note`, `pain` |
| `train_sets` | `workout_exercise_id`, `position`, `set_type` (warmup, normal, drop, failure), `weight_kg`, `reps`, `duration_s`, `rpe`, `completed_at` |
| `train_cardio` | `workout_id` (gali būti tuščias), `exercise_id`, `type` (easy, tempo, interval, long), `started_at`, `local_date`, `duration_s`, `distance_m`, `avg_hr`, `max_hr`, `rpe`, `source`, `external_key`, `deleted_at` |
| `train_suggestions` | `exercise_id`, `workout_id`, `rule_version`, `weight_kg`, `rep_min`, `rep_max`, `reason`, `origin` (rule, ai), `status` (proposed, accepted, rejected) |
| `train_week_plan` | `weekday`, `kind` (strength, cardio, rest), `routine_id`, `valid_from` |
| `train_imports` | `file_hash`, `source`, `counts`, `undone_at` |
| `train_notes` | `workout_id` arba `week_start`, `body`, `origin` (owner, ai) |

Ribos bazėje: svoris 0–1000, pakartojimai 0–1000, RPE 1–10 kas 0,5 (arba `null`), `ended_at ≥ started_at`. Unikalu: (`user_id`, `source`, `external_key`).

Du skirtingi žingsniai: `button_step_kg` (`train_exercise_settings`) yra mygtukų − / + žingsnis, o įrangos žingsnis `step_kg` yra `train_exercises` (pradinė reikšmė iš `data/train/pratimai.csv`), o savininkas gali jį pakeisti `train_exercise_settings.step_kg`. Svorio siūlymai naudoja įrangos žingsnį: pirma `train_exercise_settings.step_kg`, jei jo nėra – `train_exercises.step_kg`. Jų nesumaišyti. Lentelės bus kuriamos TR-1.1; čia tik duomenų modelio aprašas.

Kūno svorį ir apimtis registruoja EAT. TRAIN jų neregistruoja ir lentelės nekuria; po sujungimo skaitys iš EAT `measurements`.

Istorija nekeičiama atgaline data: pakeitus pratimo raumenis perskaičiuojami grafikai, bet ne įrašytos serijos.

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
