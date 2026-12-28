# The Sigma Shed

A repair game, separate from the driving simulator. The orange 1978 Chrysler Sigma is in a 1970s home garage. Press
**Generate a fault** and something goes wrong with it. The owner tells you what they noticed; you find it, mend it and
give back the keys.

Serve the repository over HTTP and open `/garage/`:

    python3 -m http.server
    # then open http://localhost:8000/garage/

It loads nothing from anywhere else.

## Playing

- Drag to look around, scroll or pinch to move closer, and use the tabs along the bottom to walk to another part of the car.
- There are 206 parts. Click one to see what holds it on and what is in the way. Click a bolt to undo it or do it up.
- Tools are on the green board. As an Apprentice or a Tradesman the right one is put in your hand; as a Master you choose.
- **Controls** gives you the key, pedals, lights and switches. **Road test** and **Switch check** list everything that is wrong.
- The multimeter and test lamp work on 79 real points in the wiring. Volts and ohms come from solving the circuit.
- **Manual** has fault finding, how-to steps, figures, wiring and an index of parts.
- There are 108 faults: mechanical, electrical and interior. A Master job has two at once.
- On a phone or tablet it draws a lighter picture. Add `?draw=light` or `?draw=full` to the address to choose for yourself.

## How it works

A fault only ever changes the condition of a part, a level or a setting. Everything you notice follows from that: the
circuit is solved as a network, and the engine works out fuel, spark, timing, compression and cooling for each cylinder.
So a part that is out makes the same trouble as a part that is broken, and mending something else will not help.

| File | What it holds |
| --- | --- |
| `js/10_core.js`, `12_cut.js` | Materials, shape building, and the cutter that turns the shell into separate panels |
| `js/20_sigma.js` | The car's shell, made from `../src/car.js` by `tools/build_car.py`. Do not edit it by hand |
| `js/21_shell.js`, `30_shed.js` | Openings for the bonnet, boot and doors; the garage |
| `js/38_figures.js` | Every torque, gap, fill and resistance, with the book it came from. Change a number here and the parts, the hints, the road test and the manual follow |
| `js/40_parts.js` to `43_cabin.js` | Every part: its shape, fasteners, what is in its way, and what each kind of damage looks like |
| `js/50_circuit.js`, `51_engine.js` | Wiring, engine, cooling, brakes and suspension |
| `js/52_faults.js` | The faults, with the owner's words, hints and the reason each one happens |
| `js/53_work.js`, `54_check.js` | Taking off, putting on, adjusting and filling; the road test, switch check and score |
| `js/60_tools.js` to `63_live.js` | Tools, sound and music, meter points, moving needles and lamps |
| `js/75_weld.js` | Joins everything that is standing still into a few big pieces, so there is less to draw |
| `js/70_book.js`, `71_ui.js`, `80_main.js` | The manual, the cards and sheets, the camera and clicking |

To check every fault can be noticed, mended and handed back, load the page, paste `tools/robot.js` into the console and
run `robot()`. An empty list means they all can.

The music is made by `tools/compose.py`. See `CREDITS.md` for what came from elsewhere.
