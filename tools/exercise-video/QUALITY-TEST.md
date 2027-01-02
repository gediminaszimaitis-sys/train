# Quality experiment (Bench Press only, not used by the app or CI)

`quality_render.py` + `evlib/quality.py` try to get closer to the look of commercial exercise apps: a smooth muscular male figure with
sculpted muscle relief, target muscles in a strong colour, a soft studio light, 1024 px frames.

- **Body:** MakeHuman base mesh with the macro targets `caucasian-male-young` and `universal-male-young-maxmuscle-averageweight` (weight 1.0 each).
  Both files say "explicitly released as CC0 in september 2020" (SHA-256 start: 70e228ba7164737d, c171ff9cc95e9627); MakeHuman checkout commit
  a8bc2d54ff0ac92e78ff71431b1023eda42bf482. The skeleton joints follow the reshaped mesh.
- **Smoothness:** Catmull-Clark subdivision, 2 levels (about 214 000 vertices); skin weights from the MakeHuman default rig are kept (they are
  interpolated by the subdivision); armature deformation with "preserve volume".
- **Muscle relief and colours:** our own, in `evlib/quality.py` (`fields`): smooth bumps and grooves (pectorals, deltoids, abs, obliques, traps,
  lats, glutes, arms, legs) laid along the surface normal. The same fields colour the muscles, so colour follows the shape. No third-party mesh,
  texture, normal map or sculpt is used. Licence of our code: GPL-3.0-or-later (this folder), of the result: ours.
- **Hands:** the fingers turn about the bar axis, each bone by its own angle, so the hand closes round the bar; forearms twisted so the palms face the feet.
- **Light:** three area lights (key, fill, rim) and a soft world light; Cycles with OpenImageDenoise.

```bash
python quality_render.py --frames start,bottom --views angle,side --size 1024 --samples 96 --out /tmp/q --makehuman DIR
python quality_render.py --frames all --views angle --size 1024 --samples 40 --out /tmp/q/loop --makehuman DIR
```
