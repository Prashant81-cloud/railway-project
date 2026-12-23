#!/usr/bin/env bash
set -euo pipefail

OUT_DIR="$(cd "$(dirname "$0")" && pwd)"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

FFMPEG="/opt/homebrew/bin/ffmpeg"
if [[ ! -x "$FFMPEG" ]]; then
  FFMPEG="$(command -v ffmpeg)"
fi

# Strongly contrasting voices so pyannote.audio cleanly separates SM vs GK:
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

# F1: Missing Gate PN (SR-16.03 requires both Master PN and Gate PN)
make_turn "$SM_VOICE" "Station Master speaking. Close gate number 12 for UP train number 1883. Master PN 4567." "$TMP_DIR/f1_1.wav"
make_turn "$GK_VOICE" "Gate keeper speaking. Gate number 12 is closed and locked." "$TMP_DIR/f1_2.wav"
make_turn "$SM_VOICE" "Okay, UP train number 1883 is coming." "$TMP_DIR/f1_3.wav"
concat_with_gap "$OUT_DIR/F1_missing_gate_pn_violation.wav" "$TMP_DIR/f1_1.wav" "$TMP_DIR/f1_2.wav" "$TMP_DIR/f1_3.wav"

# F2: Missing UP/DN direction AND missing Master PN
make_turn "$SM_VOICE" "Station Master speaking. Close gate number 12 for train number 1883 right away." "$TMP_DIR/f2_1.wav"
make_turn "$GK_VOICE" "Gate keeper speaking. Gate number 12 is closed. Gate PN 7788." "$TMP_DIR/f2_2.wav"
concat_with_gap "$OUT_DIR/F2_missing_direction_and_master_pn_violation.wav" "$TMP_DIR/f2_1.wav" "$TMP_DIR/f2_2.wav"

# F3: Missing GK closure confirmation & Gate PN (one-sided SM instruction only)
make_turn "$SM_VOICE" "Station Master speaking. Close gate number 12 for DN train number 2045. Master PN 5511." "$TMP_DIR/f3_1.wav"
make_turn "$SM_VOICE" "DN train number 2045 has departed from the station." "$TMP_DIR/f3_2.wav"
concat_with_gap "$OUT_DIR/F3_missing_closure_confirmation_violation.wav" "$TMP_DIR/f3_1.wav" "$TMP_DIR/f3_2.wav"

# F4: Reversed sequence (GK sends Gate PN before SM gives Master PN / closure instruction)
make_turn "$GK_VOICE" "Gate keeper speaking. Gate number 12 is closed and locked. Gate PN 9900." "$TMP_DIR/f4_1.wav"
make_turn "$SM_VOICE" "Station Master speaking. Close gate number 12 for UP train number 1883. Master PN 1122." "$TMP_DIR/f4_2.wav"
concat_with_gap "$OUT_DIR/F4_reversed_sequence_pn_violation.wav" "$TMP_DIR/f4_1.wav" "$TMP_DIR/f4_2.wav"

echo "Generated FALSE / violation demo WAV files in $OUT_DIR:"
ls -lh "$OUT_DIR"/F*.wav
