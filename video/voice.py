"""Turn script.json into build/voice.wav and build/timing.js (free Kokoro voice, runs locally).
Usage: python voice.py <folder with model.onnx and voices.bin>"""
import json, sys, pathlib, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
here = pathlib.Path(__file__).parent; out = here / "build"; out.mkdir(exist_ok=True)
models = pathlib.Path(sys.argv[1])
S = json.loads((here / "script.json").read_text())
k = Kokoro(str(models / "model.onnx"), str(models / "voices.bin"))
LEAD, TOTAL = 0.7, 60.0
clips = []
for l in S["lines"]:
    a, sr = k.create(l["text"], voice=S["voice"], speed=S["speed"], lang="en-us")
    loud = np.where(np.abs(a) > 0.01)[0]                       # trim silence so gaps are ours
    clips.append(a[max(0, loud[0] - int(.03 * sr)): loud[-1] + int(.08 * sr)])
buf = np.zeros(int(TOTAL * sr), np.float32); t = LEAD; timing = []
for l, a in zip(S["lines"], clips):
    d = len(a) / sr
    timing.append({"id": l["id"], "start": round(t, 3), "end": round(t + d, 3), "caption": l.get("caption", l["text"])})
    i = int(t * sr); a = a[: max(0, len(buf) - i)]; buf[i:i + len(a)] += a; t += d + l["gap"]
print("speech ends at %.2f s of %.0f" % (timing[-1]["end"], TOTAL))
sf.write(out / "voice.wav", buf, sr)
(out / "timing.js").write_text("window.TIMING=" + json.dumps(timing, ensure_ascii=False) + ";\n")
for x in timing: print("%5.2f-%5.2f %s" % (x["start"], x["end"], x["caption"]))
