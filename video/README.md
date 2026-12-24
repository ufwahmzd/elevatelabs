# 60-second explainer video

`elevate-labs-60s.mp4`: what Elevate Labs is, what it does and who it is for. 1920×1080, 30 fps, captions included.

| File | What it does |
| --- | --- |
| `script.json` | The spoken words, captions, voice and pauses. Edit this to change what is said |
| `video.html` | The animation, using the site's fonts, colours and ClassCollect screenshots |
| `voice.py` | Makes the voiceover with Kokoro, a free voice model that runs locally |
| `audio.py` | Makes the music and sound effects and mixes them under the voice |
| `render.mjs` | Saves the animation as frames |
| `make.sh` | Runs everything and writes the MP4 |

To rebuild: `pip install kokoro-onnx soundfile scipy`, download `kokoro-v1.0.onnx` (save it as `model.onnx`)
and `voices-v1.0.bin` (save it as `voices.bin`) from the
[kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases), then run
`./make.sh <folder with both files>`. It also needs Node with Playwright, and ffmpeg.

If a change to the script moves the timing, check that the last line still ends before 58 seconds.
The chats, names and figures on screen are examples or ClassCollect demo data, not real customers.
