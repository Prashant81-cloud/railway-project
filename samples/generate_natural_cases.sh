#!/usr/bin/env bash
set -euo pipefail

OUT_DIR="$(cd "$(dirname "$0")" && pwd)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

FFMPEG="/opt/homebrew/bin/ffmpeg"
if [[ ! -x "$FFMPEG" ]]; then
  FFMPEG="$(command -v ffmpeg)"
fi

# Strongly contrasting voices:
# SM = Daniel (en_GB male), GK = Samantha (en_US female)
SM_VOICE="Daniel"
GK_VOICE="Samantha"

make_turn() {
  local voice="$1"
  local text="$2"
  local out="$3"
  say -v "$voice" -r 160 -o "$TMP_DIR/turn.aiff" "$text"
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

# N1: Natural SM->GK normal closure WITHOUT explicit "SM/GK speaking"
make_turn "$SM_VOICE" "Close gate number 12 for UP train number 1883. Master PN 4567." "$TMP_DIR/n1_1.wav"
make_turn "$GK_VOICE" "Gate number 12 is closed and locked. Gate PN 7890." "$TMP_DIR/n1_2.wav"
make_turn "$SM_VOICE" "Acknowledged. UP train number 1883 has departed from the station." "$TMP_DIR/n1_3.wav"
concat_with_gap "$OUT_DIR/N1_natural_no_role_id_normal_closure.wav" "$TMP_DIR/n1_1.wav" "$TMP_DIR/n1_2.wav" "$TMP_DIR/n1_3.wav"

# N2: Natural SM->GK opening permission + re-closure WITHOUT explicit "SM/GK speaking"
make_turn "$SM_VOICE" "You have permission to open gate number 12." "$TMP_DIR/n2_1.wav"
make_turn "$GK_VOICE" "Gate number 12 is opened." "$TMP_DIR/n2_2.wav"
make_turn "$SM_VOICE" "Re-close gate number 12 for DN train number 2045. Master PN 6123." "$TMP_DIR/n2_3.wav"
make_turn "$GK_VOICE" "Gate number 12 is closed again. Gate PN 6456." "$TMP_DIR/n2_4.wav"
concat_with_gap "$OUT_DIR/N2_natural_no_role_id_open_and_reclose.wav" "$TMP_DIR/n2_1.wav" "$TMP_DIR/n2_2.wav" "$TMP_DIR/n2_3.wav" "$TMP_DIR/n2_4.wav"

# N3: GK->SM initiated call (GK speaks FIRST, no explicit role names!)
# Proves the system never blindly assumes SPEAKER_01 = SM.
make_turn "$GK_VOICE" "Hello, previous train has not passed gate number 12 yet. Gate number 12 is still closed. Gate PN 3210." "$TMP_DIR/n3_1.wav"
make_turn "$SM_VOICE" "Understood. Wait before opening. Train number 1905 is approaching for gate number 12. Master PN 6543." "$TMP_DIR/n3_2.wav"
make_turn "$GK_VOICE" "Gate number 12 is closed and secured." "$TMP_DIR/n3_3.wav"
concat_with_gap "$OUT_DIR/N3_gk_to_sm_initiated_call.wav" "$TMP_DIR/n3_1.wav" "$TMP_DIR/n3_2.wav" "$TMP_DIR/n3_3.wav"

echo "Generated natural / GK->SM demo WAV files in $OUT_DIR:"
ls -lh "$OUT_DIR"/N*.wav
