# TR-1.11 PR 3: pratimo video kortelėje – bandymas telefone

Ką daro: pratimo kortelės **Apžvalga** viršuje groja 3 s ciklu kartojamas video, jei pratimas jį turi (dabar: Bench Press (Barbell), Lat Pulldown (Cable), Leg Press (Machine)). Video prašomas tik atidarius kortelę. Kitais atvejais rodoma raumenų schema: nėra video, nėra ryšio, telefone įjungtas „Sumažinti judėjimą“, video neužsikrovė arba naršyklė neleido groti.

**Svarbu:** video failų git'e dar nėra (jūsų sprendimas „video į git nekelti“). Todėl bandymas turi dvi dalis.

## A dalis: be failų (tikrinama, kad rezervas veikia)

1. Atidarykite programą telefone (prisijungę, su ryšiu), **Pratimai** → „Štangos spaudimas gulint“.
2. Kortelėje turi būti **raumenų schema** (priekis ir nugara), kaip ir anksčiau. Video nėra ir jokios klaidos nėra.
3. Tas pats su „Lat Pulldown“ ir „Leg Press“. Tiesiog schema.

## B dalis: su failais (tik po jūsų sprendimo)

Failai: `public/media/exercises/<pratimas>-light.mp4` ir `-dark.mp4` (6 failai, kartu ~170 kB). Kai pasakysite „failus kelti“, įdėsiu juos atskiru PR ir sutartinai parašysiu, kada bandyti.

1. Telefono **Nustatymai → Ekranas ir ryškumas**: šviesi tema. Atidarykite „Štangos spaudimas gulint“. Schema trumpam, paskui **groja video** (be garso, be valdiklių), žemiau mygtukas „Sustabdyti video“.
2. Paspauskite „Sustabdyti video“: kadras sustoja, mygtukas tampa „Paleisti video“. Paspauskite: vėl groja.
3. Uždarykite kortelę ir atidarykite iš naujo: video vėl groja (pauzė neišlieka).
4. Pakeiskite telefono temą į tamsią, grįžkite į programą ir atidarykite kortelę: groja **tamsi** versija.
5. **Lėktuvo režimas** (ryšys išjungtas), uždarykite ir vėl atidarykite kortelę: rodoma **schema**, ne tuščias langas.
6. **Nustatymai → Prieinamumas → Judėjimas → Sumažinti judėjimą** įjunkite, atidarykite kortelę: **schema**, ne video. Išjunkite: vėl video.
7. Jei telefone įjungtas **Mažos energijos režimas** (Low Power Mode), iPhone gali neleisti groti: turi likti schema. Tai tik pastebėjimas, ne klaida.
8. Atidarykite kortelę, vietoj Apžvalga eikite į **Istorija** ir **Kaip atlikti**, o paskui atgal: video vėl užsikrauna ir groja.
9. Pratimas be video (pvz. „Hantelių spaudimas gulint“): tik schema.

Pažymėkite, ką matėte; ko nepavyko – parašykite, kuriame žingsnyje.

## Ko aš nepatikrinau

- Grojimo tikroje naršyklėje ar iPhone: testai tikrina sprendimo taisykles ir komponentą su pakaitalu, ne pačią `<video>`.
- Kaip Cloudflare atsako į neegzistuojantį failą (A dalis): tikimasi, kad naršyklė negali jo paleisti ir lieka schema; reikia patikrinti telefone.
- Telefono (ne naršyklės) programėlė video dar negroja: ten visada schema.
