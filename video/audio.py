"""Music bed and sound effects, synthesised here (no samples, nothing to license), then mixed under the voice.
Usage: python audio.py   (needs build/voice.wav and build/cues.json) -> build/mix.wav"""
import json, pathlib, subprocess, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
B = pathlib.Path(__file__).parent / "build"; SR = 48000; N = 60 * SR; rng = np.random.default_rng(7)
cue = json.loads((B / "cues.json").read_text()); W = cue["wipe"]
drop, end = W[0], W[-1]; bar = (end - drop) / 18; beat = bar / 4         # 18 bars, so both cuts land on a downbeat
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
filt = lambda x, f, k="low", o=2: sosfilt(butter(o, f, k, fs=SR, output="sos"), x)
music, fx, verb = np.zeros((N, 2)), np.zeros((N, 2)), np.zeros((N, 2))
def put(dst, x, t, g=1, pan=0, send=0):
    i = int(t * SR); x = x[: max(0, N - i)]
    st = np.stack([x * np.sqrt((1 - pan) / 2), x * np.sqrt((1 + pan) / 2)], 1) * g * 1.414
    dst[i:i + len(x)] += st; verb[i:i + len(x)] += st * send
def pad(notes, d, bright=900):
    t = np.arange(int((d + .9) * SR)) / SR; x = 0
    for m in notes:
        for det in (-.06, .05):
            f = hz(m + det); x = x + sum(np.sin(2 * np.pi * f * h * t + rng.random() * 6) / h ** 1.6 for h in range(1, 6))
    env = np.minimum(1, t / .5) * np.minimum(1, np.maximum(0, (d + .9 - t) / .9)); return filt(x * env, bright) / len(notes)
def pluck(m, d=.9):
    t = np.arange(int(d * SR)) / SR; f = hz(m)
    return np.sin(2 * np.pi * f * t + 1.6 * np.exp(-t * 14) * np.sin(2 * np.pi * 2 * f * t)) * np.exp(-t * 6) * np.minimum(1, t / .004)
def bass(m, d):
    t = np.arange(int(d * SR)) / SR; f = hz(m)
    return (np.sin(2 * np.pi * f * t) + .25 * np.sin(4 * np.pi * f * t)) * np.minimum(1, t / .01) * np.minimum(1, (d - t) / .06) * np.exp(-t * .9)
def kick():
    t = np.arange(int(.32 * SR)) / SR; return np.sin(2 * np.pi * (46 * t + 70 * (1 - np.exp(-t * 32)) / 32)) * np.exp(-t * 11)
def noise(d, k): t = np.arange(int(d * SR)) / SR; return rng.standard_normal(len(t)) * np.exp(-t * k)

# night: low drone and a quiet clock
put(music, pad([45, 52, 57, 60], drop - .2, 500), 0, .16)
for i in range(int(drop / .6)): put(fx, filt(noise(.03, 160), 2600, "high"), .3 + i * .6, .09 if i % 2 else .13, .3, .5)
# main part: F, C, G, Am
CH = [([53, 57, 60, 64], 41), ([55, 60, 62, 64], 36), ([55, 59, 62, 67], 43), ([57, 60, 64, 67], 45)]
for b in range(18):
    n, lo = CH[b % 4]; t0 = drop + b * bar; full = b >= 3
    put(music, pad(n, bar, 1100 if full else 800), t0, .15)
    for k, m in ((0, .7), (1.5, .45), (2.5, .8)): put(music, bass(lo, m * beat * 1.3), t0 + k * beat, .26)
    for s in range(8): put(music, pluck(n[[0, 2, 1, 3, 2, 0, 3, 1][s]] + 12), t0 + s * beat / 2, .075 if s % 2 else .1, .5 * (-1) ** s, .5)
    for k in range(4):
        if full or k in (0, 2): put(music, kick(), t0 + k * beat, .34)
        if full: put(music, filt(noise(.05, 70), 7000, "high"), t0 + (k + .5) * beat, .06, .2)
# end card: resolve and ring out
put(music, pad([48, 55, 60, 64, 67], 60 - end - 1.2, 1300), end, .2); put(music, bass(36, 3), end, .32); put(music, kick(), end, .4)
for i, m in enumerate([72, 76, 79, 84, 79, 88]): put(music, pluck(m, 1.6), end + i * beat / 2, .1, .4 * (-1) ** i, .8)
# effects
for w in W:
    t = np.arange(int(.9 * SR)) / SR; x = rng.standard_normal(len(t)); k = np.exp(-((t - .42) / .17) ** 2)
    put(fx, (filt(x, [500, 2200], "band") * k + .5 * filt(x, [2500, 7000], "band") * np.exp(-((t - .5) / .12) ** 2)), w - .42, .2, 0, .3)
for m in cue["msg"]: put(fx, pluck(81, .25), m, .2, .3, .3); put(fx, pluck(88, .3), m + .07, .2, .3, .3)
for m in cue["tick"]: put(fx, pluck(93, .12), m, .09, 0, .3)
for m in cue["thud"]: put(fx, filt(noise(.12, 38), 900), m + .05, .5, .3, .2); put(fx, kick(), m + .05, .22, .3)
# room
t = np.arange(int(1.8 * SR)) / SR; ir = filt(rng.standard_normal((len(t), 2)).T, 5000).T * np.exp(-t * 3.6)[:, None]; ir /= np.sqrt((ir ** 2).sum(0))
music += np.stack([fftconvolve(verb[:, c], ir[:, c])[:N] for c in (0, 1)], 1) * .5
tail = np.ones(N); k = int(1.6 * SR); tail[-k:] = np.cos(np.linspace(0, np.pi / 2, k)) ** 2
v, sr = sf.read(B / "voice.wav"); v = resample_poly(v, SR // 1000, sr // 1000)[:N]; v = np.pad(v, (0, N - len(v)))
# music steps back while the voice speaks
lvl = np.convolve(np.abs(v)[::480], np.ones(25) / 25, "same"); talk = np.clip(lvl / .02, 0, 1); talk = np.convolve(talk, np.hanning(41) / np.hanning(41).sum(), "same")
duck = np.interp(np.arange(N), np.arange(len(talk)) * 480, 1 - .5 * talk)
v = filt(v, 75, "high"); v *= .16 / np.sqrt((v[np.abs(v) > .01] ** 2).mean())
mix = v[:, None] + (music * duck[:, None] * .62 + fx * .8) * tail[:, None]
sf.write(B / "raw.wav", mix / max(1, np.abs(mix).max() / .98), SR, subtype="PCM_24")
af = "loudnorm=I=-15:TP=-1.5:LRA=11"
m = subprocess.run(["ffmpeg", "-hide_banner", "-i", B / "raw.wav", "-af", af + ":print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
j = json.loads(m[m.rindex("{"):])
af += ":linear=true:measured_I=%(input_i)s:measured_TP=%(input_tp)s:measured_LRA=%(input_lra)s:measured_thresh=%(input_thresh)s:offset=%(target_offset)s" % j
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", B / "raw.wav", "-af", af, "-ar", str(SR), B / "mix.wav"], check=True)
rms = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9); on = np.abs(v) > .01
print("voice %.1f dB, music under voice %.1f dB" % (rms(v[on]), rms((music * duck[:, None] * .62)[on])))
