# Sounds

These three loops are trimmed, converted to mono 22 kHz WAV and cross-faded at the loop point so they repeat cleanly.

| File | Made from | Use in the game |
| --- | --- | --- |
| engine_idle.wav | `iron_engine.ogg` | engine off the throttle |
| engine_load.wav | `copper_engine.ogg` | engine on the throttle |
| skid.wav | `skid.ogg` | tyre squeal |

The source files come from the Automobility project, at commit e43f78b12786fd0c490b4fa2356a324b57290994
(`common/src/main/resources/assets/automobility/sounds/`):
https://github.com/FoundationGames/Automobility

That project is released under the MIT licence (copied here as LICENSE-Automobility.txt).
Its README says that all its sound effects are made from originals licensed CC0 on freesound.org. These include:

- ENGINE~1.WAV by MarlonHJ: https://freesound.org/people/MarlonHJ/sounds/242739/
- Marine diesel engine by AugustSandberg: https://freesound.org/people/AugustSandberg/sounds/264864/
- car park skiding corner.wav by martian: https://freesound.org/people/martian/sounds/178889/

The game reads these files from this folder. It fetches nothing from the internet.
