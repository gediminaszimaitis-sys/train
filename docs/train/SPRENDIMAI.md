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

## Bendro karkaso pakeitimai

Pradžia: `eatntrain` commit `88196ed` (0.1 karkasas). Čia įrašyk kiekvieną bendro failo pakeitimą (`src/components`, `src/theme`, `src/platform`, konfigūracija, bibliotekų versijos), nes sujungiant juos reikės suderinti su EAT.

| Data | Failas | Kas ir kodėl pakeista |
| --- | --- | --- |
| 2026-12-16 | `src/i18n/lt.ts` | Palikti tik bendri būsenų tekstai; TRAIN tekstai – `src/train/i18n/lt.ts` |
| 2026-12-16 | `app.json`, `package.json`, `package-lock.json` | Pavadinimas TRAIN / `train`; sujungiant lieka EAT reikšmės |
| 2026-12-16 | `.env.example`, `scripts/db-types.mjs` | Nuoroda į TR-0.4 vietoj EAT užduoties 0.3 |
| 2026-12-16 | `e2e/screens.spec.ts`, `src/__tests__/i18n.test.ts` | Tikrina TRAIN ekranus ir tekstus; EAT ekranų testai pašalinti |
