#!/usr/bin/env bash
set -euo pipefail

OUT_DIR="$(cd "$(dirname "$0")" && pwd)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

FFMPEG="/opt/homebrew/bin/ffmpeg"
if [[ ! -x "$FFMPEG" ]]; then
  FFMPEG="$(command -v ffmpeg)"
fi

# Pure Hindi voices with clear acoustic contrast for pyannote.audio:
# SM = Lekha pitched lower (deeper Hindi voice)
# GK = Lekha natural pitch (female Hindi voice)
make_hi_sm() {
  local text="$1"
  local out="$2"
  say -v "Lekha" -r 150 -o "$TMP_DIR/turn.aiff" "$text"
  "$FFMPEG" -y -v error -i "$TMP_DIR/turn.aiff" \
    -af "asetrate=22050*0.80,atempo=1.20,aresample=16000" \
    -ac 1 -c:a pcm_s16le "$out"
}

make_hi_gk() {
  local text="$1"
  local out="$2"
  say -v "Lekha" -r 155 -o "$TMP_DIR/turn.aiff" "$text"
  "$FFMPEG" -y -v error -i "$TMP_DIR/turn.aiff" -ar 16000 -ac 1 -c:a pcm_s16le "$out"
}

concat_with_gap() {
  local out="$1"
  shift
  local list="$TMP_DIR/list.txt"
  : > "$list"
  "$FFMPEG" -y -v error -f lavfi -i anullsrc=r=16000:cl=mono -t 0.8 -c:a pcm_s16le "$TMP_DIR/gap.wav"
  local first=1
  for f in "$@"; do
    if [[ "$first" -eq 0 ]]; then
      echo "file '$TMP_DIR/gap.wav'" >> "$list"
    fi
    echo "file '$f'" >> "$list"
    first=0
  done
  "$FFMPEG" -y -v error -f concat -safe 0 -i "$list" -c:a pcm_s16le "$out"
}

# Pure Hindi conversation (no English, no explicit "SM/GK speaking")
make_hi_sm "गेट नंबर 12 बंद कर दीजिए। अप ट्रेन नंबर 1883 आ रही है। मास्टर पीएन 4567।" "$TMP_DIR/h1.wav"
make_hi_gk "गेट नंबर 12 बंद कर दिया गया है और लॉक कर दिया है। गेट पीएन 7890।" "$TMP_DIR/h2.wav"
make_hi_sm "ठीक है। अप ट्रेन नंबर 1883 स्टेशन से छूट गई है।" "$TMP_DIR/h3.wav"

concat_with_gap "$OUT_DIR/H1_pure_hindi_normal_closure.wav" "$TMP_DIR/h1.wav" "$TMP_DIR/h2.wav" "$TMP_DIR/h3.wav"

echo "Generated pure Hindi demo WAV file:"
ls -lh "$OUT_DIR/H1_pure_hindi_normal_closure.wav"
