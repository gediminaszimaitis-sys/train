# Pratimų katalogo šaltinis

- **Šaltinis:** yuhonas/free-exercise-db (https://github.com/yuhonas/free-exercise-db)
- **Versija:** commit `a304abf2afcf2d2e89db658431f2a1ae52b5ebf1` (2026-12-20)
- **Failas:** `free-exercise-db.json` yra to commit'o `dist/exercises.json` kopija (897 pratimai).
  SHA-256: `92bc8e1dc8f083023edfdf3e10eae7e829e9f64d3d3631d7d268b438b38dc248`
- **Licencija:** duomenys – Unlicense (viešoji sritis), žr. `LICENSE-free-exercise-db.txt`.
  Autoriai pažymi, kad duomenys „adaptuoti iš wrkout/exercises.json“, o tame saugyklos šaltinyje licencijos failo nerasta.
- **Nuotraukos:** NENAUDOJAMOS. Šaltinio README nurodo neprilaikyti nuotraukų viešąja sritimi ir patikrinti autorių teises
  (žr. jų issue #13); TODO.md teigia, kad nuotraukos buvo surinktos iš interneto. Nuotraukos nėra nei git, nei kur nors talpinamos.
  Tyrimas ir sprendimas – `docs/train/SPRENDIMAI.md`.

## Kiti failai šiame kataloge

| Failas | Kas tai |
|---|---|
| `susiejimas.json` | Kiekvienam iš 62 savininko pratimų: `same` (tas pats judesys, įranga ir krūvio rūšis kaip šaltinio pratimas – šaltinio pratimas atskirai neimportuojamas), `info_from` (šaltinio pratimas importuojamas atskirai, o mūsiškis tik pasiskolina aprašymą ir raumenis) arba `none` |
| `vertimai-lt.txt` | Importuojamų šaltinio pratimų lietuviški pavadinimai ir sinonimai. Pavadinimus parašė mašina, jie **neperžiūrėti** (`name_review = machine`). Formatas: `angliškas pavadinimas\|lietuviškas pavadinimas\|sinonimas;sinonimas` |

Iš šių failų `node scripts/make-catalogue-sql.mjs` sugeneruoja migracijas. `npm run check` pasako, jei failai ir migracijos išsiskyrė.
