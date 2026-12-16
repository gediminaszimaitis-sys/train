# TRAIN sprendimai

| Data | Sprendimas | Priežastis |
| --- | --- | --- |
| 2026-12-16 | TRAIN – įrankis, į kurį iš Hevy perkeliamas visas treniruočių registravimas | Savininko tikslas |
| 2026-12-16 | TRAIN kol kas yra atskira programa atskiroje saugykloje `train`, sukurtoje iš `eatntrain` 0.1 karkaso; su EAT jungiama vėliau | Savininko sprendimas. Keičia ankstesnį pasirinkimą naudoti vieną saugyklą |
| 2026-12-16 | Iki sujungimo TRAIN turi atskirą Supabase projektą, prisijungimą ir Claude jungtį | Seka iš atskiros programos: dvi migracijų istorijos vienoje bazėje gadintų viena kitą |
| 2026-12-16 | Ekranai adresu `/train`, kodas `src/train/`, dokumentai `docs/train/`, lentelės `train_` | Sujungiant perkeliami katalogai, nekeičiant vardų ir adresų |
| 2026-12-16 | Laikrodžio programėlių nekurti; kardio registruojamas kartu su jėga | Savininko pasirinkimas |

## Bendro karkaso pakeitimai

Pradžia: `eatntrain` commit `88196ed` (0.1 karkasas). Čia įrašyk kiekvieną bendro failo pakeitimą (`src/components`, `src/theme`, `src/platform`, konfigūracija, bibliotekų versijos), nes sujungiant juos reikės suderinti su EAT.

| Data | Failas | Kas ir kodėl pakeista |
| --- | --- | --- |
