# Sounds

## Engine (v11)

`engine_800.wav` … `engine_5000.wav` are made by `tools/engine_bands.py` from
`src/qubodup_car_engine_loop.ogg`, which is **"Car Engine Loop 96kHz, 4s" by qubodup**,
https://opengameart.org/content/car-engine-loop-96khz-4s, licensed CC-BY 3.0
(https://creativecommons.org/licenses/by/3.0/). The copy here was taken from SuperTuxKart's
assets, where it is `sfx/engine_small.ogg`. The loops are cut into single engine cycles and re-laid
at six engine speeds, then resampled to mono 22 kHz.

## Tyre squeal

`skid.wav` is trimmed, converted to mono 22 kHz and cross-faded at the loop point from `skid.ogg` in the
Automobility project, at commit e43f78b12786fd0c490b4fa2356a324b57290994
(`common/src/main/resources/assets/automobility/sounds/`): https://github.com/FoundationGames/Automobility.
That project is released under the MIT licence (copied here as LICENSE-Automobility.txt). Its README says its
sound effects are made from originals licensed CC0 on freesound.org, including
"car park skiding corner.wav" by martian: https://freesound.org/people/martian/sounds/178889/

The game reads these files from this folder. It fetches nothing from the internet.
