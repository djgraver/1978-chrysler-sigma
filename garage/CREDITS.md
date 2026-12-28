# Credits

## Engine and tyre sounds

`sounds/` holds the same files as the simulator's `sounds/` folder, where their history is written down in full.

- `engine_800.wav` to `engine_5000.wav` are made from **"Car Engine Loop 96kHz, 4s" by qubodup**,
  https://opengameart.org/content/car-engine-loop-96khz-4s, licensed CC-BY 3.0
  (https://creativecommons.org/licenses/by/3.0/). The loop was cut into single engine cycles and laid again at six
  engine speeds.
- `skid.wav` is trimmed from the Automobility project, https://github.com/FoundationGames/Automobility, MIT licence
  (copied in `../sounds/LICENSE-Automobility.txt` and in `sounds/LICENSE-Automobility.txt`).

Every other sound (spanners, starter, relays, the hoist, the horn) is made by the page as it plays, in `js/61_sound.js`.

## Music

The six tunes in `music/` are original and were written for this game by `tools/compose.py`. The instruments are from the
FluidR3 GM sound font by Frank Wen, MIT licence.

## Fonts

Archivo Narrow, Caprasimo and Covered By Your Grace are under the SIL Open Font License. Special Elite is under the
Apache License 2.0. The licences are in `fonts/`.

## Code

three.js r128, MIT licence (`three.LICENSE.txt`).

## The car

The shell is the simulator's Sigma (`../src/car.js`), and its lamps and number plate are cut from photographs of the real
car (`car_photos.jpg`). The parts under the bonnet, under the floor and behind the dash were modelled for this game.
The firing order, valve clearances, plug gap and head bolt torque are from a published 4G52 data sheet
(https://www.tamengines.com/specs_mit_4g52.pdf). Other figures are typical for a car of this kind and have not been
checked against the factory manual.
