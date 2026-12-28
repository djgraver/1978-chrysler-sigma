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

## Books and data sheets

Only facts and figures were taken from these. No page, drawing or wording from them is in this repository.

- **Gregory's Repair Manual No. 116**, Sigma GE series 1978 to 1980 (ISBN 0-85566-442-8). The right book for this car. Only
  the publisher's sample pages have been read so far:
  https://au.haynes.com/products/chrysler-sigma-78-80-gregorys-repair-manual. The layout of the engine bay, the ignition
  timing, the fan belt, the brake pipes and the three bleed nipples come from it.
- **Mitsubishi 4G5 Engine Workshop Manual**, PWEE9055, for later engines of the same family: most of the engine's torques.
- **TAM Engines 4G52 data sheet**, https://www.tamengines.com/specs_mit_4g52.pdf: firing order, valve clearances, plugs.
- **Engine Tech Specs, Mitsubishi G52B**, https://enginetechspecs.com/mitsubishi_g52b_technical_data.html: oil, coolant,
  thermostat, idle.
- **Mitsubishi L300 workshop manual, Engine Electrical**,
  https://www.nogas.org/Updated_Delica_Manuals/Resized/16_Engine%20Electrical.pdf: coil, ballast resistor, plug leads,
  charging, starter and alternator.

Every figure is in `js/38_figures.js` with the letter of its book. The ones marked `?` are usual for a car of this kind and
have not been checked against a book yet.
