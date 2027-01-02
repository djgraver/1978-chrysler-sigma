# The music on the car radio

The 21 songs in `radio/` were written for this game and are played by Magenta RealTime 2, an open music model by Google DeepMind
(weights CC BY 4.0, code Apache 2.0; Google claims no rights in what it plays). No recording by anyone else is in them.

- `songs.py` is the lead sheets: for each song its chords, tune, form, tempo and a description of the band. Edit this to change the music.
- `styles.py` turns the descriptions into the tokens the model reads.
- `band.py` has all the songs played side by side and writes the model's sound codes. `mrt2_torch.py` is the model itself in PyTorch; it needs
  about 14 GB of memory and a processor with AMX to go at a sensible speed (an hour of music in about half an hour on four cores). No graphics card.
- `master.py` turns the codes into sound (`decode.py`), measures each song, evens the level, fades the end, and writes `radio/*.mp3` and
  `src/sim/f0_songs.js` (tempo and chords, for the people who walk and hum to the radio). Run `tools/build6.py` after it.

The weights are on Google's public bucket, `https://storage.googleapis.com/magenta-rt-public/magenta-rt-2/`: `checkpoints/mrt2_base.safetensors`
(9.8 GB) and `resources/`, which the `magenta-rt` package looks for under `$MAGENTA_HOME/magenta-rt-v3/`. Two Python environments are easiest:
one with `torch safetensors numpy` for `band.py`, one with `magenta-rt[jax] scipy soundfile` for the rest.

    python styles.py styles.json
    python band.py mrt2_base.safetensors styles.json codes 1              # seed 1, every song
    python band.py mrt2_base.safetensors styles.json codes 2 funk1 toy3   # only these again, with another seed
    python master.py mrt2_base.safetensors codes wavs ../..

`master.py` prints three numbers for each song. *Harmony* is how well the notes heard agree with the chord written (1 exactly, 0 chance). *Beat* is
how much stronger the start of sounds is on the beat than elsewhere (1 is not at all), and where the beat falls after the count.
