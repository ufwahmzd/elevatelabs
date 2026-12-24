#!/usr/bin/env bash
# Rebuild the video. Usage: ./make.sh <folder with Kokoro model.onnx and voices.bin> [python]
set -euo pipefail
cd "$(dirname "$0")"; PY="${2:-python3}"; FRAMES="$(mktemp -d)"; trap 'rm -rf "$FRAMES"' EXIT
# the voice is only made again when the script changed
if [ ! build/voice.wav -nt script.json ] || [ ! build/voice.wav -nt voice.py ]; then "$PY" voice.py "$1"; fi
node render.mjs "$FRAMES"
"$PY" audio.py & AUDIO=$!
ffmpeg -hide_banner -loglevel error -y -framerate 30 -i "$FRAMES/f%05d.jpg" \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv \
  -c:v libx264 -preset medium -crf 19 build/picture.mp4
wait "$AUDIO"
ffmpeg -hide_banner -loglevel error -y -i build/picture.mp4 -i build/mix.wav -t 60 -c:v copy -c:a aac -b:a 192k -movflags +faststart elevate-labs-60s.mp4
