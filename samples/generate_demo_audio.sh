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
# SM = Daniel (en_GB male), GK = Samantha (en_US female), Hindi GK = Lekha (hi_IN female)
SM_VOICE="Daniel"
GK_VOICE="Samantha"
HI_GK_VOICE="Lekha"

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

# Remove old clip 04 with previous naming to keep folder clean
rm -f "$OUT_DIR/04_open_permission_and_reclosure_demo.wav"

# 1. Scenario 1: Normal closure at normally-open gate (DEC / LC-12)
make_turn "$SM_VOICE" "This is Station Master speaking. Close gate number 12 for UP train number 1883. Master PN 4567." "$TMP_DIR/s1_1.wav"
make_turn "$GK_VOICE" "Gate keeper speaking. Gate number 12 is closed and locked. Gate PN 7890." "$TMP_DIR/s1_2.wav"
make_turn "$SM_VOICE" "Acknowledged. UP train number 1883 has departed from the station." "$TMP_DIR/s1_3.wav"
concat_with_gap "$OUT_DIR/01_normal_closure_demo.wav" "$TMP_DIR/s1_1.wav" "$TMP_DIR/s1_2.wav" "$TMP_DIR/s1_3.wav"

# 2. Scenario 2: Previous train has not passed (DEC / LC-12)
make_turn "$SM_VOICE" "This is Station Master. Please confirm status for gate number 12, train number 1905." "$TMP_DIR/s2_1.wav"
make_turn "$GK_VOICE" "Gate keeper here. Previous train has not passed gate number 12 yet." "$TMP_DIR/s2_2.wav"
make_turn "$SM_VOICE" "Understood. Keep gate number 12 closed until the previous train passes." "$TMP_DIR/s2_3.wav"
concat_with_gap "$OUT_DIR/02_previous_train_not_passed_demo.wav" "$TMP_DIR/s2_1.wav" "$TMP_DIR/s2_2.wav" "$TMP_DIR/s2_3.wav"

# 3. Scenario 3: Train movement cancelled (DEC / LC-12)
make_turn "$SM_VOICE" "Station Master speaking. Train number 1883 is cancelled for gate number 12." "$TMP_DIR/s3_1.wav"
make_turn "$GK_VOICE" "Gate keeper acknowledged. Train number 1883 cancelled noted at gate number 12." "$TMP_DIR/s3_2.wav"
concat_with_gap "$OUT_DIR/03_train_cancelled_demo.wav" "$TMP_DIR/s3_1.wav" "$TMP_DIR/s3_2.wav"

# 4. Scenario 4: Closure confirmation at normally-closed gate (DEC / LC-14)
make_turn "$SM_VOICE" "Station Master speaking. Confirm closure of gate number 14 for DN train number 2104. Master PN 3344." "$TMP_DIR/s4_1.wav"
make_turn "$GK_VOICE" "Gate keeper speaking. Gate number 14 is already closed and locked. Gate PN 5566." "$TMP_DIR/s4_2.wav"
concat_with_gap "$OUT_DIR/04_normally_closed_confirmation_demo.wav" "$TMP_DIR/s4_1.wav" "$TMP_DIR/s4_2.wav"

# 5. Scenarios 6 & 5: Opening permission followed by re-closure (DEC / LC-12)
make_turn "$SM_VOICE" "Station Master speaking. You have permission to open gate number 12." "$TMP_DIR/s5_1.wav"
make_turn "$GK_VOICE" "Gate keeper speaking. Gate number 12 is opened." "$TMP_DIR/s5_2.wav"
make_turn "$SM_VOICE" "Re-close gate number 12 for DN train number 2045. Master PN 6123." "$TMP_DIR/s5_3.wav"
make_turn "$GK_VOICE" "Gate number 12 is closed again. Gate PN 6456." "$TMP_DIR/s5_4.wav"
concat_with_gap "$OUT_DIR/05_open_permission_and_reclosure_demo.wav" "$TMP_DIR/s5_1.wav" "$TMP_DIR/s5_2.wav" "$TMP_DIR/s5_3.wav" "$TMP_DIR/s5_4.wav"

# 6. Multi-train / Multi-direction in one call (should reconstruct 2 separate transactions)
make_turn "$SM_VOICE" "Station Master speaking. Close gate number 12 for UP train number 1883. Master PN 1122." "$TMP_DIR/s6_1.wav"
make_turn "$GK_VOICE" "Gate number 12 is closed for UP train number 1883. Gate PN 2233." "$TMP_DIR/s6_2.wav"
make_turn "$SM_VOICE" "Now close gate number 18 for DN train number 3051. Master PN 4455." "$TMP_DIR/s6_3.wav"
make_turn "$GK_VOICE" "Gate number 18 is closed for DN train number 3051. Gate PN 5566." "$TMP_DIR/s6_4.wav"
concat_with_gap "$OUT_DIR/06_multi_train_two_gates_demo.wav" "$TMP_DIR/s6_1.wav" "$TMP_DIR/s6_2.wav" "$TMP_DIR/s6_3.wav" "$TMP_DIR/s6_4.wav"

# 7. Multilingual Hindi/Hinglish test (Daniel=SM, Lekha=GK)
make_turn "$SM_VOICE" "Station Master speaking. Gate number 12 band kar dijiye, UP train 1883 aa rahi hai. Master PN 9012." "$TMP_DIR/s7_1.wav"
make_turn "$HI_GK_VOICE" "गेट कीपर बोल रहा हूँ। गेट नंबर 12 बंद कर दिया गया है। गेट पीएन 3456।" "$TMP_DIR/s7_2.wav"
concat_with_gap "$OUT_DIR/07_hindi_hinglish_closure_demo.wav" "$TMP_DIR/s7_1.wav" "$TMP_DIR/s7_2.wav"

echo "Generated demo WAV files in $OUT_DIR:"
ls -lh "$OUT_DIR"/*.wav
