# Lat Pulldown (Cable): judesio šaltiniai ir skaičiai

Aprašas: `data/train/video/lat-pulldown-cable.json`. **Patikrinta savininko – ne** (`checked_by_owner: false`). Oficialus video palyginimui (`reference_url`): https://www.canr.msu.edu/videos/lat-pulldown (MSU Extension; neatidariau). Raumenys (katalogas): nugara (pagrindinis), bicepsas (pagalbinis).

## Technikos tekstas (katalogas, Unlicense)

Šaltinis: `data/train/katalogas/free-exercise-db.json`, „Wide-Grip Lat Pulldown“ (pas mus – bendras pratimas, žr. `susiejimas.json`):

1. Atsisėsti prie traukos treniruoklio su plačia rankena prie viršutinio skriemulio; **keliai po pagalvėlėmis**.
2. Paimti rankeną **delnais į priekį**; platus griebimas: rankos **platesnės už pečius**.
3. Rankos ištiestos priekyje; **liemuo atlošiamas apie 30°** (katalogo tekstas; mes rodome mažiau, žr. žemiau), apatinė nugaros dalis įlenkta, krūtinė pastumta į priekį. Tai pradinė padėtis.
4. Iškvepiant nuleisti rankeną, **kol ji paliečia viršutinę krūtinę**, traukiant pečius ir žastus žemyn ir atgal. **Viršutinė kūno dalis nejuda**, juda tik rankos; dilbiai tik laiko.
5. **Sekundę** palaikyti apačioje, lėtai grąžinti į pradžią, kol rankos visiškai ištiestos ir nugaros raumenys ištempti.

## Kaip tekstas tapo skaičiais

| Skaičius | Reikšmė | Šaltinis |
|---|---|---|
| liemuo atloštas ~17° (15–20°), be juosmens išlenkimo | savininko nurodymas 2027-01-01: didelis atlošimas perkelia darbą į vidurinę trapeciją; **nukrypstame nuo katalogo „apie 30°“** | **tekstas** (savininko pateiktas; šaltinio nuorodos neatidariau) |
| liemuo nejuda per pakartojimą | „viršutinė kūno dalis nejuda“ | **tekstas** |
| delnai į priekį, gniaužtas 85 cm (platesnis už pečius) | „platus griebimas“; skaičius tekste nenurodytas | tekstas + mano sprendimas (85 cm) |
| rankena liečia viršutinę krūtinę (raktikaulio aukštyje, 3 cm po peties sąnariu) | „paliečia viršutinę krūtinę“ | **tekstas** (aukštis – mano sprendimas) |
| rankos viršuje beveik ištiestos (98,5 %) | „visiškai ištiestos“, be užrakinimo | tekstas + mano sprendimas |
| traukimas 0,9 s, pauzė apačioje 0,5 s, grįžimas 1,3 s, pauzė viršuje 0,3 s | „lėtai grąžinti“ | mano sprendimas; tekstas siūlo 1 s pauzę, trumpinta iki 0,5 s, kad ciklas tilptų į 3 s |
| alkūnės žemyn ir šiek tiek atgal | „žastus žemyn ir atgal“ | **tekstas** |
| pėdos ant grindų, keliai po pagalvėle, šlaunys horizontalios | „keliai po pagalvėlėmis“ | tekstas + mano sprendimas |

Įranga (supaprastinta): sėdynė, šlaunų pagalvė, bokštas su svorių dėklu priekyje, viršutinis skriemulys, lynas su V formos pakaba ir plati rankena.

## Palyginimas

Savininkas įrašo oficialaus video nuorodą į `reference_url` (aš savo aplinkoje pasiekti internetinių video negaliu). Kadrų iš to video nekopijuojame ir į git nededame.
