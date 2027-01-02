"""SpectroStream codes to sound, with the decoder of the magenta-rt package (JAX)."""
import numpy as np, jax, jax.numpy as jnp, flax.traverse_util as ft
from safetensors import safe_open
import sequence_layers.jax as sl, magenta_rt.jax.spectrostream as SS
cfg = SS.stft_spectrostream_40ms_generic_48khz_stereo_config(rvq_truncation_level=12, use_unique_codes=False); N = 25

class Chain(sl.SerialCombinatorMixin, sl.Emitting):
    def setup(self): s = cfg.make(); self.soundstream = s; self.layers = [s.quantizer.codes_to_embeddings_layer, s.embeddings_to_waveform_layer]

class Decoder:
    def __init__(s, weights):
        d = Chain(name=None); P = {}
        with safe_open(weights, 'flax') as f:
            for k in f.keys():
                if 'soundstream' in k: P[tuple(k.split('/'))] = f.get_tensor(k)
        s.P = ft.unflatten_dict(P)
        s.init = jax.jit(lambda P: d.apply(P, 1, jax.ShapeDtypeStruct([12], jnp.int32), training=False, method=d.get_initial_state))
        def step(P, x, st): y, st, _ = d.apply(P, sl.Sequence.from_values(x), st, training=False, method=d.step_with_emits); return y.values[0], st
        s.step = jax.jit(step)
    def __call__(s, codes):                   # [frames, 12] -> [samples, 2] at 48 kHz
        T = len(codes); c = np.concatenate([codes, np.repeat(codes[-1:], -T % N, 0)]).astype(np.int32); st = s.init(s.P); out = []
        for i in range(0, len(c), N): y, st = s.step(s.P, jnp.asarray(c[None, i:i + N]), st); out.append(np.asarray(y, np.float32))
        return np.concatenate(out)[:T * 1920] * .5
