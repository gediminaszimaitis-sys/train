# TR-1.11 Pratimų video – planas (be kodo)

Būsena: **tik planas, laukia savininko patvirtinimo.** Kodas nerašomas.

Savininko sprendimas: viską darome patys (Blender skriptu), nieko neperkame, dirbtinio intelekto video generatorių nenaudojame. Tikslas: `ExerciseMedia` vietoje kartojamas 3D video kaip Hevy – figūra atlieka pratimą, pagrindiniai raumenys ryškiai, pagalbiniai blankiau (iš katalogo raumenų duomenų). Pradžiai 50 pratimų (pirma tie, kuriuos savininkas daro pagal istoriją), pirmas etapas – bandymas su trimis: Bench Press (Barbell), Lat Pulldown (Cable), Leg Press (Machine).

## 1. Ką jau patikrinau (ne spėjimai)

| Klausimas | Rezultatas |
|---|---|
| Ar Blender veikia be ekrano? | **Taip.** `pip install bpy` (Blender kaip Python modulis, versija 5.3.1) įsidiegia šioje aplinkoje (Python 3.13) ir atvaizduoja kadrus be ekrano. Bandymas: 4 paprasti kadrai 480×480 su `Cycles` procesoriumi užtruko ~2 s. |
| Ar veikia greiti varikliai (`Workbench`, `EEVEE`)? | **Ne čia.** Jiems reikia vaizdo plokštės / `libEGL`, šioje aplinkoje jų nėra. Todėl naudosime **`Cycles` (procesorius)**: lėčiau, bet veikia visur ir nereikalauja plokštės. Jei savininko kompiuteryje yra GPU, tas pats skriptas veiks greičiau. |
| Ar yra video kodavimo įrankis? | **Taip**, `ffmpeg` su `libx264` (H.264) ir `libvpx-vp9` (WebM). |
| MakeHuman licencija | Patikrinta originale (saugyklos `LICENSE.md` ir `LICENSE.ASSETS.md`, commit `a8bc2d5`): **kartu su programa einantys ištekliai (pagrindinis modelis, taisomi pokyčiai, tekstūros, pozos) yra CC0 1.0**, o jų pagrindu sukurti išvestiniai dalykai (eksportas, atvaizdai, vaizdo įrašai) **nėra apriboti** (skyrius D). Programos kodas – AGPL, bet jis į mūsų video nepatenka. **Svarbu:** tai taikoma tik pačių MakeHuman pateiktiems ištekliams; trečiųjų šalių papildiniai (drabužiai, plaukai iš atskirų saugyklų) turi savo licencijas ir jų neimsime. |
| Kur dabar dedami failai | `public/` kopijuojamas į `dist/`; `scripts/postbuild-web.mjs` **visus** `dist` failus įrašo į `sw.js` sąrašą (atsisiunčiami kiekvieną kartą atnaujinus programą). Video reikia **išskirti** iš šio sąrašo, kitaip 30 MB atsisiųstų kiekvienas telefonas kiekvieną kartą. |

## 2. Figūra

Dvi galimybės, **pirmame etape padarysiu abi ant spaudimo gulint ir savininkas parenka iš nuotraukų**:

- **A. Savo stilizuotas manekenas** (sukurtas skriptu iš paprastų formų): jokių šaltinių ir licencijų, panašus į programos dabartinę raumenų schemą, raumenų plotai yra atskiros dalys, todėl jas nuspalvinti paprasta. Minusas: atrodo „lėlės“ (mažiau realistiškas nei Hevy).
- **B. MakeHuman pagrindinis modelis (CC0)**: realistiškesnės proporcijos. Minusai: reikia pačiam pririšti skeletą (Blender automatiniai svoriai, be rankinio tapymo) ir raumenų plotus skaičiuoti pagal taškų padėtį; darbo daugiau. Prieš naudojant patikrinsiu, kad reikiami failai saugykloje yra tikri (ne `git-lfs` rodyklės).

Mano nuomonė iš anksto: **A** pradžiai saugesnė (greičiau, jokios licencijos rizikos, panašu į programos stilių), bet tai savininko skonio klausimas, todėl rodysiu abu.

## 3. Raumenų paryškinimas

- Raumenų kodai tie patys 20 kaip programoje (`krūtinė, nugara, bicepsas, tricepsas, priekiniai / šoniniai / galiniai deltai, keturgalvis, užpakalinė šlaunų dalis, sėdmenys, blauzdos, pilvo presas, trapecijos, dilbiai, apatinė nugaros dalis, klubo lenkiamieji, įstrižieji, pritraukiamieji, atitraukiamieji, kaklas`).
- Kiekvienam raumeniui aprašoma **sritis figūros koordinatėmis** (kuris kaulų segmentas, kuri pusė – priekis / nugara / šonas, kiek išilgai): skriptas kiekvienam figūros taškui duoda svorį 0–1 su sklandžiu kraštu. Rezultatas – taško spalvų atributas, kuris atvaizduojamas be šešėlių dirbtinumo.
- **Spalvos iš to paties šaltinio kaip programos raumenų schema** (`trainColors(...).muscle`: `high` – pagrindiniai, `low` – pagalbiniai, `empty`, `outline`), eksportuojamos į JSON, kad video ir schema sutaptų ir abiejose temose.
- **Duomenys iš to paties šaltinio, iš kurio programa gauna raumenis** (`train_exercise_muscles`: dalis ≥ 1 – pagrindiniai, mažesnė – pagalbiniai); atskiro raumenų sąrašo nekuriu.
- Deltos programoje rodomos kartu; video galės atskirti priekinį / šoninį / galinį, bet paryškins pagal katalogo priskyrimą, o „spėtas skaidymas“ (`needs_review`) turi tą pačią žymą kortelėje.

## 4. Įranga

Paprasti, bet atpažįstami modeliai iš pagrindinių formų, sukuriami skriptu (`equipment.py`), kiekvienas su savo „pririšimo taškais“ (kur rankos, kojos, nugara):
- **Štanga** su diskais, **suolas** ir stovai (spaudimas gulint).
- **Viršutinio bloko treniruoklis**: sėdynė, kojų pagalvėlė, lynas ir rankena, svorių dėklas.
- **Kojų spaudimo treniruoklis**: pasvirusi sėdynė, platforma su vežimėliu, vadovai.
Toliau naujos įrangos (hanteliai, svarmuo, lynų stovas, gyvatėlė) – po vieną modelį, naudojama visuose pratimuose.

## 5. Judesys

- Kiekvienam pratimui **vienas aprašas** (`data/train/video/<pratimas>.json`): įranga, kameros kampas, fazės (pvz., nuleidimas, pauzė, pakėlimas) su **sąnarių kampais** (peties, alkūnės, klubo, kelio, čiurnos, stuburo), įrankio kelias ir laikas.
- Pozas skriptas taiko ant skeleto **raktiniais kadrais** su lygiu pradėjimu ir stabdymu; rankos ir kojos prie įrankio pririšamos „atvirkštine kinematika“, kad rankos neatitrūktų nuo štangos.
- Vienas pakartojimas **~3 s (72 kadrai po 24/s)**: pvz. 1,3 s nuleidimas, 0,2 s pauzė, 1,1 s pakėlimas, 0,4 s pauzė. Pirmas kadras lygus paskutiniam, kad ciklas nešoktų.
- **Kampai – mano sprendimas iš tekstų ir bendrų technikos gairių, ne trenerio**: kiekvienas skaičius aprašuose pažymėtas „iš teksto“ arba „mano sprendimas“. Savininkas tikrina.

Pirmų trijų pratimų juodraštis (tikrinti):
1. **Bench Press (Barbell)**: guli, pėdos ant žemės, nedidelis natūralus nugaros įlinkis; gniaužtas ~1,5× pečių plotis; štanga iš ištiestų rankų virš krūtinės nuleidžiama prie apatinės krūtinės dalies, alkūnės ~45–70° nuo liemens, dilbiai statmeni; kelias šiek tiek į veido pusę.
2. **Lat Pulldown (Cable)**: sėdi, šlaunys po pagalvėle, platus gniaužtas iš viršaus, liemuo atlošiamas ~10–15°, rankena traukiama prie viršutinės krūtinės, alkūnės žemyn ir šiek tiek atgal.
3. **Leg Press (Machine)**: pasvirusi sėdynė, pėdos pečių plotyje vidurinėje platformos dalyje, keliai lenkiami iki ~90° (apatinė nugara neatitrūksta nuo atlošo), stumiama beveik iki ištiesimo (keliai neužsirakina).

## 6. Šaltiniai savininko palyginimui

Kiekvienam pratimui **`docs/train/video/<pratimas>.md`**:
1. technikos tekstas (programos žingsniai – LT ir EN iš katalogo, Unlicense duomenys) ir mano kampų lentelė su žyma „iš teksto“ / „mano sprendimas“;
2. **nuoroda į oficialų video internete** palyginimui.

Apribojimas, kurį sakau iš anksto: **šioje aplinkoje tinklas uždarytas daugumai svetainių (pvz. `youtube.com` atsako 403)**, todėl aš patikimų nuorodų pats nerasiu ir jų neišgalvosiu. Siūlau: savininkas prie kiekvieno pratimo įrašo vieną nuorodą, kurią laiko tinkama (gamintojo, specializuotos organizacijos ar treniruoklių gamintojo video), arba leidžia reikiamus domenus aplinkoje. Iki tol palyginimas vyksta su technikos tekstu ir programos „Žiūrėti YouTube“ paieška.

**Taisyklės**: internetinius video **tik žiūrime**; jų kadrų nekopijuojame, neperpiešiame (joks sekimas kadras po kadro), į git nededame. Judesys kuriamas iš skaičių ir teksto, o ne iš kito video.

## 7. Stilius, formatas, dydis

- Stilius: plokščias, be perteklinių šešėlių; fonas = kortelės fonas; figūra neutrali (pilka), raumenys programos spalvomis. **Dvi versijos** (šviesi ir tamsi tema), nes `iPhone` nepalaiko permatomo `WebM`.
- Formatas: **MP4 H.264**, `yuv420p`, be garso, `faststart` (veikia visur, ir `iPhone`); kvadratas, pradžiai 512×512 (kortelėje rodoma iki ~328 px), 24 kadrai/s, ~3 s ciklas.
- Dydis: tikslas **≤ 300 kB vienas failas (spėjimas; išmatuosiu pirmame etape)**; 50 pratimų × 2 temos ≈ iki 30 MB (tikėtina mažiau). Jei per didelis – mažinsiu raišką ar kadrų skaičių.
- Jokių `WebM` rezervų, kad nedvigubinti failų; `canPlayType` patikra programoje.

## 8. Kur laikomi failai ir kaip kraunami

- **Pirmame etape (3 pratimai, ~6 failai, < 2 MB):** `public/media/exercises/<pratimas>-<tema>.mp4` kartu su programa (`Cloudflare Workers` statiniai failai, jokios migracijos). Kai bus apie 15 MB – perkelsime į viešą saugyklą (`Supabase Storage`, jai reikėtų migracijos, kurią pritaikytumėte jūs, arba `R2`); tą sprendimą priimsime tada, ne dabar.
- **Išskiriama iš `sw.js` sąrašo** (`media/` neįtraukiama), kad atnaujinimas nesiųstų video.
- **Kraunama tik atidarius kortelę** (Apžvalgos skirtukas rodomas pirmas): `<video muted loop playsInline autoPlay>`, kol kraunasi – raumenų schema; paskui ją pakeičia video. Be ryšio, nepavykus krauti arba nesuderinamam formatui – **lieka raumenų schema**, kaip dabar. Video **nekešuojamas paslaugos darbuotojo** (`iPhone` su `Range` užklausomis iš `Cache` sukelia klaidų), tik naršyklės kešu.
- **Prieinamumas**: `prefers-reduced-motion` – be automatinio judėjimo, schema ir mygtukas „Rodyti judesį“; vaizdo įrašas turi tekstinį pavadinimą („Pratimo judesys: …“); raumenys ir taip surašyti žodžiais.
- **Naršyklės specifika** (`<video>`) uždaroma už `src/platform/` sąsajos (`CLAUDE.md` taisyklė), kad vėliau telefonų programėlėje galima būtų naudoti `expo-video`.
- **Žemo energijos režimo `iPhone`** gali neleisti automatinio grojimo: tada lieka schema ir mygtukas. **Šito čia patikrinti negaliu** – duosiu bandymo žingsnius savininkui.

## 9. Atsakomybė už licencijas ir teisinės pastabos (ne teisinė konsultacija)

- `docs/train/video/LICENCIJOS.md`: kiekvieno naudoto šaltinio pavadinimas, versija/commit, licencija, failo kontrolinė suma (MakeHuman, jei B).
- **Viešoje saugykloje bus skriptai, kurie naudoja `bpy`.** Blender bendruomenės pozicija: tokie skriptai, jei platinami, turi būti suderinami su GPL; **išvesties vaizdo įrašų tai neliečia**. Kadangi saugykla viešai matoma, ar skriptus laikyti viešai (tada pasirinkti GPL suderinamą licenciją skriptų aplankui), ar `private/`, ar atskiroje saugykloje – **prieš komercinę versiją verta pasitikslinti su teisininku**. Aš tai darau kaip techninį atsargumą, ne kaip teisinį patarimą.
- Savininko istorijos pagrindu sudarytas pratimų sąrašas yra **tikri savininko duomenys** (ką treniruoja). Jo nedėsiu į git: pirmumo tvarka gaunama savininko paleidžiamu skriptu, rezultatas `private/`. Tačiau **video failai ir aprašai viešoje saugykloje vis tiek parodys, kuriems pratimams jie padaryti.** Jei tai nepriimtina – vietoje to imsime populiariausius katalogo pratimus. Reikia savininko atsakymo (žr. klausimus).

## 10. Eiga ir PR skaidymas

| Etapas | Turinys | Rezultatas savininkui |
|---|---|---|
| **0. Sprendimai** | savininko atsakymai į klausimus | – |
| **PR 1: pagrindas + Bench Press** | `tools/video/`: figūros variantai A ir B, raumenų plotai, spalvų eksportas, kodavimas, aprašo formatas, kontroliniai kadrai; pirmas video (spaudimas gulint) | nuotraukų lapas (A ir B), kontrolinis video, kampų lentelė, šaltinių failas; savininkas parenka figūrą ir sako, kas neteisinga |
| **PR 2: dar du pratimai** | viršutinio bloko ir kojų spaudimo treniruokliai, jų įranga, pakoregavimai | 3 video abiem temom, dydis, render trukmė |
| **PR 3: programos pusė** | `ExerciseMedia` rodo video (`src/platform/` sąsaja), katalogas `id → failai`, schema kaip rezervas, jokios `sw.js` apkrovos, patikros `check` (kiekvienas įrašas turi abu failus, dydis ≤ riba, yra licencijų įrašas), e2e | savininkas telefone žiūri, kaip atrodo kortelėje |
| **Paskui** | partijomis po 5–10 pratimų (naujos įrangos – pirma), kiekviena partija – savas PR | 50 pratimų |

Renderis vyksta **ne CI** (kad CI nebūtų lėtas): failai sukuriami ir įkeliami sukurti, CI tik tikrina, ar jie nesugadinti ir sąrašas tvarkingas.

## 11. Laikas ir rizikos (sąžiningai)

- **Pagrindas (PR 1) – didžiausias darbas**: figūra, raumenų plotai, skeletas, atvirkštinė kinematika, kodavimas. Realiai kelios sesijos. Tai nežinomas kiekis, nes animacijos kokybės nematau gyvai – vertinu tik pagal atskirus kadrus (galiu juos peržiūrėti nuotraukomis), o judesio tikslumą vertina savininkas.
- **Atvaizdavimo laikas** viename pratimui: spėju **minutės (2 temos × 72 kadrai, `Cycles` procesorius)**; išmatuosiu PR 1. Jei per lėta – mažesnis raiškos / mėginių skaičius.
- **Vienas pratimas po pagrindo**: jei įranga jau yra – viena peržiūros iteracija (aprašas, 1–2 taisymai); nauja įranga – papildomai modelis. 50 pratimų neįsipareigoju terminu, kol nepamatuosiu PR 1 ir PR 2.
- **Testai**: „Chromium“ bandymuose nėra H.264 dekoderio, todėl `e2e` gali patikrinti elementą, šaltinį ir rezervinį elgesį (be ryšio lieka schema), bet **ne tikrą grojimą**; failų tinkamumą tikrins `ffprobe`. **Tikras grojimas `iPhone` patikrinamas tik telefone.**

## 12. Klausimai (ko negaliu nuspręsti pats)

1. **Figūra**: rodyti abu variantus (A manekenas, B MakeHuman) ir jūs parenkate – tinka?
2. **Pratimų sąrašas**: ar nesijaudinate, kad viešoje saugykloje matysis, kuriems pratimams padaryti video (tai iš dalies rodo jūsų treniruotes)? Jei taip – imsime populiariausius katalogo pratimus, o ne jūsų istoriją.
3. **Skriptai su `bpy` viešoje saugykloje**: laikyti viešai (su GPL suderinama licencija skriptų aplankui) ar ne viešai (`private/` / kita saugykla)? Komercinei versijai rekomenduoju pasitarti su teisininku.
4. **Nuorodos palyginimui**: ar jūs įrašysite po vieną oficialią nuorodą prie kiekvieno pratimo, ar leisite aplinkai pasiekti konkrečius domenus?
5. **Dvi temos – du failai**: tinka (dvigubas dydis, bet veikia `iPhone`)? Alternatyva – vienas failas su neutraliu fonu, jis atrodytų kaip lipdukas kortelėje.
6. **Failų vieta pradžioje**: kartu su programa (`public/media/`), o perkeliame į saugyklą, kai bus daug – tinka?

## 13. Kas keičiama

Nauji: `tools/video/` (Blender skriptai, aprašų schema), `data/train/video/*.json` (pratimų aprašai), `docs/train/video/*.md` ir `LICENCIJOS.md`, `public/media/exercises/*.mp4`, `src/platform/video.*` (`<video>` už sąsajos). Keisti: `exercise-media.tsx`, `scripts/postbuild-web.mjs` (neįtraukti `media/` į `sw.js`), `SPEC.md` (K11), `UZDUOTYS.md`, `SPRENDIMAI.md`, `package.json` (patikros scenarijus). Nekeičiu: `workout-store`, `workout-session`, migracijų (kol nepasirinkta `Supabase Storage`).
