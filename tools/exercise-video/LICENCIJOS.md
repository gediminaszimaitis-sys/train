# Licences of the data used by the écorché experiment

## BodyParts3D (muscle meshes)

- Source: DBCLS BodyParts3D, https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html (files `isa_BP3D_4.0_obj_99.zip` and `partof_BP3D_4.0_obj_99.zip`,
  version 4.0, polygon reduction 99%; list files `isa_parts_list_e.txt`, `isa_element_parts.txt`).
- Licence, read on the original page https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html (page "Last updated: 2025/02/27"):
  **Creative Commons Attribution 4.0 International** (https://creativecommons.org/licenses/by/4.0/). The page lets anyone freely redistribute the data and
  create and distribute derivative works, as long as the database is credited as follows.
- Required attribution text (copy exactly):

  > BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International

- What we changed (CC BY 4.0 asks us to say so): the muscle meshes were selected, cut (tendons at the wrist and ankle, the part under the shorts), moved and
  scaled to the MakeHuman body, coloured, and skinned to the MakeHuman skeleton (`evlib/bp3d.py`, `evlib/ecorche.py`). Nothing is endorsed by the licensor.
- SHA-256 (start) of the downloaded archives: isa `ac7d9ab0b3d75b4c`, partof `1fba9424c85fafa2`.
- The atlas files themselves are **not** stored in this repository (download them again from the address above). Videos and stills made with them carry the
  attribution above (put it in the app's "about" screen before such a video is shown to users).
- Z-Anatomy (CC BY-SA) is deliberately **not** used.

## MakeHuman (body, skeleton, skin weights, morph targets)

- https://github.com/makehumancommunity/makehuman, checkout commit `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`. The base mesh, the default skeleton, its skin weights
  and the macro morph targets used (`caucasian-male-young`, `universal-male-young-averagemuscle-averageweight`, `universal-male-young-maxmuscle-averageweight`)
  are marked "explicitly released as CC0 in september 2020" in the files.

## Our own code

- `tools/exercise-video/` is GPL-3.0-or-later (see `LICENSE`); the videos and stills made with it are not under the GPL.
