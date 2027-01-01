# Leg Press (Machine): judesio šaltiniai ir skaičiai

Aprašas: `data/train/video/leg-press-machine.json`. **Patikrinta savininko – ne** (`checked_by_owner: false`). Oficialus video palyginimui (`reference_url`): https://www.nasm.org/resource-center/exercise-library/leg-press (NASM; neatidariau). Raumenys (katalogas): keturgalvis (pagrindinis), sėdmenys (pagalbinis).

## Technikos tekstas (katalogas, Unlicense)

Šaltinis: `data/train/katalogas/free-exercise-db.json`, „Leg Press“ (bendras pratimas):

1. Atsisėsti, **pėdos ant platformos priešais, vidutinis (pečių pločio) atstumas**.
2. Nuleisti apsaugas ir stumti platformą, **kol kojos visiškai ištiestos**, **nerakinant kelių**. **Liemuo ir kojos sudaro 90° kampą.** Tai pradinė padėtis.
3. Įkvepiant lėtai leisti platformą, **kol šlaunys ir blauzdos sudaro 90° kampą**.
4. Stumti atgal daugiausia **kulnais**, dirbant keturgalviu, iškvepiant.
5. Kartoti; pabaigoje užfiksuoti apsaugas.

## Kaip tekstas tapo skaičiais

| Skaičius | Reikšmė | Šaltinis |
|---|---|---|
| viršuje kojos ištiestos (97 % ilgio), keliai nerakinti | „visiškai ištiestos“, „nerakinti kelių“ | **tekstas** |
| viršuje liemuo ir kojos 90° (sėdynės atlošas 45°, platforma 45° nuolydžio) | „perfect 90-degree angle“; testas tikrina 90° ±8° | **tekstas** (45°/45° – mano išvedimas) |
| apačioje keliai 90° | „upper and lower legs make a 90-degree angle“ | **tekstas** (testas 85–95°) |
| pėdos pečių pločio (42 cm), plokščios ant platformos | „medium stance“ | **tekstas** |
| leidimas 1,4 s, kėlimas 1,0 s, pauzės 0,2 s ir 0,4 s | „lėtai leisti“ | mano sprendimas |
| rankos ant šoninių rankenų prie klubų | bendra padėtis | mano sprendimas |

**Klubai lieka ant sėdynės (teisinga technika):** kilstelėjimas nuo sėdynės apačioje yra klaida, todėl jo nerodome (savininko nurodymas).

**Supaprastinimai:** stumiama „daugiausia kulnais“ nerodoma (pėdos plokščios). Įranga (supaprastinta): pasvirusi sėdynė su atlošu, bėgeliai, platforma, rankenos.

## Palyginimas

Savininkas įrašo oficialaus video nuorodą į `reference_url`. Kadrų iš to video nekopijuojame ir į git nededame.
