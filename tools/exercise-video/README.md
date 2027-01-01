# Pratimų video įrankiai (TR-1.11)

Šitas katalogas gamina 3D „kartojamą video“ pratimo kortelei: figūra atlieka pratimą, pagrindiniai raumenys paryškinti ryškiai, pagalbiniai blankiau.
Programa (`app/`, `src/`) **nieko iš čia neimportuoja**: į programą patenka tik gatavi `.mp4` failai.

**Licencija.** Šis katalogas (Python skriptai, kurie naudoja Blender modulį `bpy`) platinamas pagal **GPL-3.0-or-later** (žr. `LICENSE`), nes `bpy`
yra GPL. Tai taikoma **tik šiam katalogui**. Pagaminti video ir jų aprašai (`data/train/video/`, `docs/train/video/`, `public/media/`) nėra GPL, jie mūsų.
Naudojamų išorinių išteklių (MakeHuman, CC0) sąrašas ir patikra: `docs/train/video/LICENCIJOS.md`.

## Kaip tai veikia

1. `data/train/video/<pratimas>.json` – pratimo aprašas: įranga, kameros, judesio fazės ir skaičiai (kiekvienas pažymėtas `text` = paimtas iš technikos teksto,
   arba `decision` = mano sprendimas, kurį tikrina savininkas), `reference_url` (oficialus video palyginimui, kol kas tuščias) ir `checked_by_owner`.
2. `evlib/solver.py` – kiekvieno kadro sąnarių padėtys: kūnas guli ant suolo, pėdos ant grindų, rankos laiko štangą, alkūnės ir keliai iš dviejų kaulų
   atvirkštinės kinematikos. Kadras yra laiko funkcija, todėl ciklas tikslus.
3. `evlib/muscles.py` – kuri figūros dalis kuriam raumeniui priklauso (17 programos raumenų kodų). Ta pati lentelė abiem figūroms.
4. `evlib/rig.py` – dvi figūros: **A** savo manekenas iš paprastų formų, **B** MakeHuman kūnas (CC0), skaitomas iš MakeHuman saugyklos kopijos.
5. `evlib/scene.py` – Blender: figūra, įranga, kamera, šviesa (`Cycles`, procesorius, be ekrano).
6. `render.py` – kadrai į PNG (ant kortelės fono), `encode.py` – PNG į MP4 (H.264, `yuv420p`, be garso, `faststart`).
7. `theme.json` – spalvos iš programos (`node scripts/make-video-theme.mjs`; `--check` tikrina, ar atnaujinta).

## Paleidimas

```bash
python3 -m pip install -r tools/exercise-video/requirements.txt      # bpy 5.3.1 (išbandyta su Python 3.13), numpy, Pillow
git clone --depth 1 https://github.com/makehumancommunity/makehuman ~/makehuman     # tik figūrai B; commit: žr. LICENCIJOS.md
export MAKEHUMAN_DIR=~/makehuman/makehuman/data

# kontrolinės nuotraukos (pradžia ir apatinė padėtis, abi temos, šonas ir 3/4 vaizdas)
python3 tools/exercise-video/render.py --spec data/train/video/bench-press-barbell.json --figures a,b \
  --themes light,dark --views side,front --frames start,bottom --size 720 --samples 32 --out /tmp/cmp

# visas ciklas ir MP4
python3 tools/exercise-video/render.py --spec data/train/video/bench-press-barbell.json --figures a --themes light \
  --views front --frames all --size 512 --samples 20 --out /tmp/loop
python3 tools/exercise-video/encode.py --frames /tmp/loop --prefix a-front-light --out /tmp/bench-press-barbell-light.mp4
```

`Workbench` ir `EEVEE` reikalauja vaizdo plokštės, todėl naudojamas `Cycles` (procesorius). Testai (be atvaizdavimo): `npm run video:test`.

## Taisyklės

- Judesys kuriamas iš skaičių ir technikos teksto, **ne** iš kitų video: internetinius video tik žiūrime palyginimui; jų kadrų nekopijuojame, neperpiešiame ir į git nededame.
- Tikrų savininko duomenų čia nėra.
