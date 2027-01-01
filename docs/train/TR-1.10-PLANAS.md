# TR-1.10 Pratimo kortelė su skirtukais – planas (be kodo)

Būsena: **tik planas, laukia savininko patvirtinimo.** Kodas nerašomas.

## 1. Kas dabar yra

- **Pratimo kortelė** (`ExerciseCardView`, langas virš ekrano; atidaroma iš treniruotės, rutinų, pratimų sąrašų): pavadinimai, raumenys su schema, žingsniai, YouTube nuoroda, alternatyvos. Skaičių nėra.
- **Pažanga → pratimas** (`ProgressView` → `Detail`, tame pačiame ekrane): geriausia serija, sunkiausia serija, grafikas (viena rodiklio rūšis pagal pratimo tipą), laikotarpis 3 mėn. / 6 mėn. / viskas, treniruočių lentelė, sustojimo įspėjimas. Skaičiuoja `src/train/domain/progress.ts` ir `progress-view.ts`.
- Dvi vietos apie tą patį pratimą = tai, ko norime išvengti.

## 2. Pasiūlymas: viena pratimo vieta

**Kortelė tampa vienintele pratimo vieta**, su trim skirtukais: **Apžvalga · Istorija · Kaip atlikti**. Pažangos sąraše paspaudus pratimą atsidaro ta pati kortelė (skirtukas „Apžvalga“), o dabartinis `Detail` ekranas ištrinamas (jo turinys persikelia į kortelę). Taip lieka vienas ekranas, o iš treniruotės, rutinos ir Pažangos matoma tas pats.

- Sustojimo įspėjimas (S2) ir „rekordas“ žyma persikelia į „Apžvalgą“.
- „Pažangos“ sąrašas lieka kaip yra (paieška, tempimo pratimai, žyma sąraše), keičiasi tik tai, kur veda paspaudimas.
- Atidarius iš treniruotės kortelė rodo tą patį, tik uždarius grįžtama į treniruotę (kaip dabar, langas).

## 3. Skirtukai (360 px, bendras `SegmentedControl`, mygtukai ≥ 44 px)

### Apžvalga
1. **Vieta medijai**: dabar raumenų schema (esama `MuscleFigure`). Vėliau video – paliekamas tik vietos laikiklis (komponentas `ExerciseMedia`, kuris dabar rodo schemą). *Pastaba: SPEC (9 eilutė) sako, kad savų ir įterptų video kol kas nėra, o TR-1.9 UZDUOTYS yra kardio rutinose, ne video. Todėl video neplanuoju, tik vietą.*
2. Pavadinimas (anglų pirma, lietuviškas po juo – kaip dabar), **pagrindiniai ir pagalbiniai raumenys**.
3. **Grafikas** su rodikliu: *Sunkiausias svoris / 1RM (Epley) / Geriausia serija (svoris × pak.)* ir laikotarpiu *3 mėn. / metai / viskas*. Esamas grafikas (`ProgressChart`) perpanaudojamas; jis dabar turi vieną rodiklį ir 3 mėn. / 6 mėn. / viskas, laikotarpis „metai“ pakeičia „6 mėn.“ (jei norite visus keturis – pasakykite).
4. **Asmeniniai rekordai**: sunkiausias svoris, geriausias 1RM, geriausia serija, didžiausias vienos treniruotės tonažas – kiekvienas su data.
5. **Lentelė „pakartojimai → geriausias svoris“** (1–15): geriausias svoris, kuriuo padaryta lygiai tiek pakartojimų; nežinoma / nedaryta rodoma „–“, ne 0.

### Istorija
Visos treniruotės su šiuo pratimu, naujausios viršuje: data, treniruotės pavadinimas, serijos (svoris × pak., RPE, serijos rūšis žodžiu – apšilimas, drop, iki nesėkmės), „rekordas“ žyma; paspaudus atidaroma ta treniruotė Istorijoje (esamas detalės ekranas; kortelės langas uždaromas). Dar neišsiųstos treniruotės telefone įtraukiamos (kaip dabar `overlayProgress`). Ištrintos nerodomos.

### Kaip atlikti
Esami žingsniai (LT; „vertimas nepatikrintas“ žyma ten, kur dabar rodoma `stepsOnlyEnglish` ir pan. – žr. klausimą 6), įranga, lygis, judesys, YouTube nuoroda, alternatyvos (esamas `AlternativesList`).

Be „Leaderboard“ ir „Strength Level“.

## 4. Skaičiavimai (tik `src/train/domain`, be antro skaičiavimo)

Nauja `src/train/domain/exercise-stats.ts` **naudoja** `progress.ts` (`exerciseProgress`, `PROGRESS_RULES`) ir `metrics.ts` (`e1rm`, `isRecordSet`) – formulės nekopijuojamos:

| Rodiklis | Taisyklė |
|---|---|
| Sunkiausias svoris | didžiausias svoris iš normalių ir „iki nesėkmės“ serijų; apšilimas ir drop – ne |
| 1RM (Epley) | esamas `e1rm()` (1–15 pak.; 1 pak. = svoris); drop ir apšilimas – ne (taisyklė v1) |
| Geriausia serija | didžiausias svoris × pak. (tonažas vienos serijos); normalios ir „iki nesėkmės“; kad nesiskirtų nuo 1RM, rodoma ir svoris × pak. |
| Didžiausias treniruotės tonažas | vienos treniruotės suma svoris × pak. per **darbines** serijas (normalios, „iki nesėkmės“ ir drop – nes tai realiai pakelta; apšilimas – ne). Pasiūlymas, žr. klausimą 1 |
| Pakartojimai → svoris | lygiai tiek pak., normalios ir „iki nesėkmės“ serijos, geriausias svoris |

- **Hanteliai** (`per_hand`): visi skaičiai – vienos rankos svoris, su užrašu „vienos rankos svoris“ (esamas `handNote`); tonažas pažymimas „vienos rankos“.
- **Assisted** (pagalbos svoris): nėra krūvis. Rekordas = **mažiausia pagalba** (kaip dabar), o tonažo, 1RM ir „pak. → svoris“ nerodomi. Alternatyva (nerodyti rekordų visai) – žr. klausimą 2. Pasiūlymas: rodyti „mažiausia pagalba“ ir „daugiausia pakartojimų“, kitus slėpti su paaiškinimu.
- **Kūno svoris** (`bodyweight`): rodikliai – daugiausia pakartojimų ir daugiausia pridėto svorio (kaip dabar); 1RM nerodomas.
- **Skirtingi treniruokliai**: įranga `machine`/`cable` rodoma su esama pastaba, skaičiai nelyginami su kitu treniruokliu ir **nesumuojami į vieną rekordą** – kaip dabar, vienas pratimas = vienas treniruoklis; jei savininkas to paties katalogo pratimo kitą treniruoklį veda kaip kitą pratimą, tai kitos kortelės.
- Nežinomas svoris / pak. = `null`, rodoma „–“; tokia serija į rekordus nepatenka.
- Laiko pratimai (planka): rodiklis – trukmė (esama `duration`), rekordas – ilgiausia; tonažo ir 1RM nėra.

## 5. Kardio pratimams (pasiūlymas)

Kardio šiandien Pažangoje neturi nieko (kardio sąrašo nėra), todėl čia nauja. Skaitymas iš `train_cardio_live` (jau yra); savo skaičiavimai `src/train/domain/cardio-stats.ts`:
- **Rodikliai**: trukmė, atstumas, vidutinis tempas (min/km, tik kai yra ir trukmė, ir atstumas), vidutinis pulsas.
- **Rekordai** (su data): ilgiausia trukmė, ilgiausias atstumas, geriausias vidutinis tempas (tik ≥ 1 km atstumo įrašams, kad 200 m greitėjimas netaptų „rekordu“ – riba rašoma į taisykles), didžiausias savaitės atstumas atidedamas.
- **Grafikas**: atstumas arba tempas arba trukmė (pasirinkimas), tie patys laikotarpiai.
- **Istorija**: kardio įrašai (data, trukmė, atstumas, tempas, pulsas, RPE).
- **Lentelės „pakartojimai → svoris“ nėra.** Nežinomos reikšmės (pvz., atstumas) – „–“.
- „Kaip atlikti“ skirtukas kardio pratimams: įranga ir YouTube, nes žingsnių tekstų jiems nėra (dabar tas pats).

## 6. Duomenys ir būsenos

- **Nauja bazės pusė: nereikia.** Visi skaičiai iš to, ką `useProgress` jau perskaito (serijos, svoris, pak., rūšis, RPE) ir telefono kopijos; kardio – `train_cardio_live` (skaitymas, RLS jau yra), **migracijų nereikia**.
- **Trūksta vienam skirtukui**: „Istorija“ rodo treniruotės pavadinimą ir pridėtą pastabą, kurių `ProgressWorkout` neturi. Reikia plėsti `progress-client` (pridėti `name` iš `train_workouts_live`) – pakeitimas skaitymo, be bazės pakeitimų.
- **Būsenos kiekviename skirtuke**: tuščia (pratimas nedarytas – „Dar nedaryta“ su trumpu paaiškinimu, kortelė vis tiek atidaroma, nes ją atidaro ir iš rutinos), krovimasis, klaida su „Bandyti dar kartą“, be ryšio (telefono kopija + „rodoma iš telefono“ žyma, kaip dabar).
- **Dizainas**: esami bendri komponentai (`SegmentedControl`, `Card`, `Notice`, `ScreenState`, `Chip`, `Text`), 360 px, šviesi ir tamsi tema, būsenos ne vien spalva, skaičių ir ženklų taisyklės kaip kitur.

## 7. PR skaidymas

1. **PR 1 – skaičiavimai (domain) ir duomenys**: `exercise-stats.ts` (rekordai, tonažas, „pak. → svoris“, grafiko taškai), `cardio-stats.ts`, `progress-client` papildymas (treniruotės pavadinimas) ir kardio skaitymas; vienetiniai testai pagal kiekvieną taisyklę (drop ne į 1RM, assisted, hanteliai, nežinoma = `null`, kardio tempas), be ekranų pakeitimų.
2. **PR 2 – kortelė su skirtukais**: `SegmentedControl` skirtukai, „Apžvalga“ (media vieta, raumenys, grafikas, rekordai, lentelė) ir „Kaip atlikti“ (perkeliamas esamas turinys), būsenos, 360 px / abi temos testai; e2e: kortelė iš treniruotės ir rutinos.
3. **PR 3 – „Istorija“ skirtukas ir Pažangos suvienijimas**: istorija su atidarymu į treniruotę, kardio rodikliai, Pažangos sąrašas veda į kortelę, `Detail` ištrinamas, e2e `progress-screen` ir `stall` atnaujinami (testai neprarandami: tie patys patikrinimai kortelėje), sustojimo įspėjimas ir „rekordas“ persikelia.

Kiekvienas PR: `npm run check`, e2e, ekrano nuotraukos prieš/po abiem temomis, dokumentai (`SPEC` K7/T1 papildomi, `SPRENDIMAI`).

## 8. Eskizas žodžiais (360 px)

```
[ Uždaryti ]
[ Apžvalga | Istorija | Kaip atlikti ]      <- skirtukai, aktyvus su varnele ir rėmeliu
 ┌ media vieta ─────────────┐
 │  raumenų schema          │
 └──────────────────────────┘
 Štangos spaudimas gulint
 Barbell Bench Press
 Pagrindiniai: krūtinė. Pagalbiniai: tricepsas, priekinis deltas.
 [ Sunkiausias svoris | 1RM | Geriausia serija ]   [ 3 mėn. | Metai | Viskas ]
 ┌ grafikas ────────────────┐
 Asmeniniai rekordai
  Sunkiausias svoris   100 kg × 3   2026-11-17
  Geriausias 1RM       108,3 kg
  Geriausia serija     90 kg × 8
  Didžiausias tonažas  4 320 kg
 Pakartojimai → geriausias svoris
  1: 100 kg   2: –   3: 100 kg ... 15: –
```

## 9. Klausimai (ko negaliu nuspręsti pats)

1. **Tonažas ir „geriausia serija“**: ar drop serijos į treniruotės tonažą skaitomos? Siūlau taip (nes tai realiai pakelta), į 1RM ir rekordinį svorį – ne.
2. **Assisted**: siūlau rodyti tik „mažiausia pagalba“ ir „daugiausia pakartojimų“, o 1RM, tonažo ir lentelės nerodyti. Ar tinka, ar nerodyti rekordų visai?
3. **Laikotarpis**: „metai“ vietoj „6 mėn.“ (3 mėn. / metai / viskas) – patvirtinate?
4. **Kardio**: ar tinka rodikliai ir riba „tempo rekordas tik nuo 1 km“?
5. **Pažanga**: ar sutinkate, kad dabartinis Pažangos pratimo ekranas dingsta ir paspaudus atsidaro kortelė?
6. **Vertimo žyma**: dabar „vertimas nepatikrintas“ rodoma tik kai žingsniai tik angliški (`stepsOnlyEnglish`). Ar to užtenka, ar norite žymos ir ant mašininių lietuviškų žingsnių? (Duomenyse tokio požymio dar nėra; jei reikia – tai migracija, kurią pritaikytumėte jūs.)
7. **Video**: SPEC neleidžia video kol kas, ir TR-1.9 yra apie kardio. Ar vieta medijai dabar tik schema – taip?

## 10. Ką keisčiau (failai)

Nauji: `src/train/domain/exercise-stats.ts`, `cardio-stats.ts`, `src/train/components/exercise-card-tabs.tsx` (skirtukai), `exercise-overview.tsx`, `exercise-history.tsx`. Keisti: `exercise-card-view.tsx` (skirtukai, „Kaip atlikti“ = esamas turinys), `progress-view.tsx` (`Detail` pašalinamas, paspaudimas atidaro kortelę), `progress-client.ts` (treniruotės pavadinimas), `progress-chart.tsx` (trys rodikliai), `src/train/i18n/lt.ts`, testai, `docs/train/SPEC.md` (K7, T1), `UZDUOTYS.md`, `SPRENDIMAI.md`. Nekeičiu: `workout-store`, `workout-session`, `platform`, migracijų nėra.
