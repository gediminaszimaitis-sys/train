# Pratimų video: naudojami ištekliai ir licencijos

Ne teisinė konsultacija: tai mūsų užrašas, ką naudojame ir iš kur, kad prieš komercinę versiją būtų lengva patikrinti (ir, jei reikia, parodyti teisininkui).

## Kas naudojama

| Išteklius | Kam | Šaltinis | Licencija | Pastabos |
|---|---|---|---|---|
| **Mūsų manekenas** (figūra A) | figūra | sukurta skriptu `tools/exercise-video/evlib/rig.py` iš paprastų formų | mūsų | jokių išorinių duomenų |
| **MakeHuman numatytasis kūnas, skeletas, odos svoriai** (figūra B) | figūra | `github.com/makehumancommunity/makehuman`, commit `a8bc2d54ff0ac92e78ff71431b1023eda42bf482` | **CC0 1.0** (`LICENSE.ASSETS.md`) | žr. žemiau |
| **Blender kaip Python modulis** (`bpy` 5.3.1) | atvaizdavimas | `pip install bpy` | GPL | žr. „Skriptai“ |
| **Pratimų katalogas** (raumenys, technikos tekstai) | duomenys | `data/train/katalogas/` (free-exercise-db) | Unlicense | jau naudojamas programoje |

### MakeHuman (tik figūra B)

Skaitomi tik trys MakeHuman **pateikiami ištekliai** (jokių papildinių ar atskirų saugyklų drabužių, plaukų, tekstūrų): 

| Failas (`makehuman/data/...`) | SHA-256 |
|---|---|
| `3dobjs/base.obj` | `8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c` |
| `rigs/default.mhskel` | `99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24` |
| `rigs/default_weights.mhw` | `0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625` |

Licencijos tekstas: saugyklos `LICENSE.ASSETS.md` (CC0 1.0 Universal, SHA-256 `f6089cba01cb570a24712b41ab8a586ccd3cc5ef53dc266ca50b95c288956d2c`), o `LICENSE.md` skyriuje D rašoma, kad jų išvestiniai
dalykai (eksportas, atvaizdai, scenarijais sugeneruota grafika) **nėra apriboti**. Programos kodas (AGPL) į mūsų video nepatenka: kodo iš MakeHuman nenaudojame,
skaitome tik tris duomenų failus. **MakeHuman failų į mūsų saugyklą nekeliame**: kas nori atkurti video, pats atsisiunčia nurodytą commit.

Patikrinta 2027-01-01 pagal saugyklos failus (ne pagal atmintį). Jei commit keičiamas, šią lentelę atnaujinti.

### Skriptai (`tools/exercise-video/`)

`bpy` yra GPL. Pagal Blender projekto poziciją skriptai, kurie importuoja `bpy` ir yra platinami, turi būti GPL suderinami; **atvaizdų ir video tai neliečia**.
Todėl katalogas `tools/exercise-video/` turi savo `LICENSE` (**GPL-3.0-or-later**) ir `README.md`, o programos kodas jo neimportuoja. Pagaminti video ir jų aprašai – ne GPL.
Savininko sprendimas 2027-01-01. Prieš komercinę versiją rekomenduojama tai parodyti teisininkui.

## Ko nenaudojame

- **Mixamo** (Adobe): kitokia licencija, nenaudojame.
- **Kitų žmonių pratimų video ar jų kadrų**: tik žiūrime palyginimui (žr. `tools/exercise-video/README.md`).
- **Dirbtinio intelekto video generatorių.**
