# TR-1.6 PR 5: duomenų kopija ir CSV – bandymas telefone

Nieko netrinama ir nekeičiama.

## A. Kopija (JSON)
1. Nustatymai → **Paruošti kopiją**. Palaukite, kol parašys „✓ Kopija paruošta“ (skaičiai sutapo su serverio).
2. **Išsaugoti per bendrinimą** (arba **Atsisiųsti failą**) → išsaugokite į Failus. Failo pavadinimas: `train-kopija-YYYY-MM-DD.json`.
3. Patikrinkite Failuose, kad failas yra ir ne tuščias (tikra kopija būna šimtai KB ar daugiau). Priminimas „Laikas pasidaryti kopiją“ turi dingti.

## B. CSV
1. Tame pačiame bloke: **CSV: išsaugoti per bendrinimą** (arba **CSV: atsisiųsti failą**) → `train-treniruotes-YYYY-MM-DD.csv`.
2. Atidarykite telefone (Numbers, Excel ar Failų peržiūra) arba nusiųskite sau į kompiuterį.
3. Patikrinkite: lietuviškos raidės tinkamos; viena eilutė = viena serija; kablelis – tik tekste, skaičiai su tašku; ten, kur serija be RPE ar be pakartojimų, langelis **tuščias** (ne 0); ištrintų treniruočių nėra.
4. Priminimas apie kopiją po CSV **nedingsta** (CSV nėra kopija) – taip ir turi būti.

## C. Failo patikra kompiuteryje (nebūtina)
Perkelkite JSON į kompiuterį, į aplanką `private/` (jis nekeliamas į git), ir paleiskite:
```bash
npm run backup:check -- private/train-kopija-2026-12-23.json
```
(įrašykite savo failo pavadinimą). Turi parašyti „✓ Kopija tvarkinga“ ir lentelių eilučių skaičius. **Failo niekam nesiųskite ir į git nedėkite.** Atkūrimo (`backup:sql`) tikram duomenų bazių atkūrimui kol kas nenaudokite – prieš tai pasakykite man.

Žinoma neišbandyta: iPhone Safari failų išsaugojimas ir CSV atidarymas telefone (tik naršyklės testai; kopijos išsaugojimas jau buvo bandytas ankstesniuose etapuose).
