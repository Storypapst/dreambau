import json, sys, wave
from pathlib import Path
from piper.voice import PiperVoice
from piper.config import SynthesisConfig
model, outdir, ls = sys.argv[1], Path(sys.argv[2]), float(sys.argv[3])
v = PiperVoice.load(model)
W = json.load(open(sys.argv[4]))
outdir.mkdir(exist_ok=True)
for slug, w in W.items():
    with wave.open(str(outdir / f"{slug}.wav"), "wb") as f:
        v.synthesize_wav(w + ".", f, syn_config=SynthesisConfig(length_scale=ls, volume=0.92))
print("done", outdir)
