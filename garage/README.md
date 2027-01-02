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
- It is drawn for a desktop computer with a graphics card of about a GTX 1070. If the card can't keep up it draws fewer pixels
  while things move. A phone or tablet gets a lighter picture. Add `?draw=light` or `?draw=full` to the address to choose for
  yourself.

## How it works

A fault only ever changes the condition of a part, a level or a setting. Everything you notice follows from that: the
circuit is solved as a network, and the engine works out fuel, spark, timing, compression and cooling for each cylinder.
So a part that is out makes the same trouble as a part that is broken, and mending something else will not help.

| File | What it holds |
| --- | --- |
| `js/10_core.js`, `12_cut.js` | Materials, shape building, and the cutter that turns the shell into separate panels |
| `js/11_light.js`, `13_frame.js`, `14_open.js` | How light falls on every surface, how a picture is put together, and how much of the room each corner of the car can see |
| `art/` | The shed's shapes, the light worked out beforehand, scanned surfaces, the floor and the view outside. Made by `tools/shed/` |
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

## The picture

three.js 0.188 (WebGL 2), with its own way of putting a picture together in `js/13_frame.js`:

1. The shed never changes, so its light is worked out beforehand in Blender's Cycles (`tools/shed/bake.py`): sun through the
   roller door, sky, tubes, and every bounce between the walls. It is kept as pictures, one for the walls and two for the floor
   (car down, car up).
2. The car and its parts do move. They take the room's light from 540 places in the air, less what each of their corners can't
   see, which is worked out again whenever a lid, a door or a part moves.
3. The sun is drawn as it happens, with shadows that get softer with distance. So are the reflections in paint, chrome, glass
   and the wet patches on the floor.
4. When nothing moves, up to 24 pictures are averaged into one.
5. Glow, dust in the sunlight, an eye that gets used to the dark, and a film-like print come last.

To change the shed: edit `tools/shed/room.py`, then

    pip install bpy numpy scipy pillow
    python tools/shed/bake.py WORK light                 # about an hour on four cores
    python tools/shed/surfaces.py SCANS ENVIRO SURF      # only if a surface changes
    python tools/shed/outside.py art/view.jpg 8192 40    # only if the view changes
    python tools/shed/pack.py WORK SURF DECALS art

To check every fault can be noticed, mended and handed back, load the page, paste `tools/robot.js` into the console and
run `robot()`. An empty list means they all can.

The music is made by `tools/compose.py`. See `CREDITS.md` for what came from elsewhere.
