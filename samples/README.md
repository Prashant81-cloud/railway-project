# Synthetic Demo Test Cases (Hackathon Judges)

All clips in this folder are **synthetic two-speaker WAV recordings** (16 kHz, mono, 16-bit PCM) generated via macOS `say` + FFmpeg with **strongly contrasting voices** so `pyannote.audio` cleanly separates speakers:

- **Station Master (SM):** `Daniel` (`en_GB` male voice)
- **Gate Keeper (GK):** `Samantha` (`en_US` female voice), or `Lekha` (`hi_IN` female voice) for the Hindi/Hinglish clip

> **Note:** These are synthetic demonstration recordings only — not real railway voice logger data.

| File | Scenario / Feature Demonstrated | Recommended Station |
|---|---|---|
| `01_normal_closure_demo.wav` | Scenario 1 — Normal closure at normally-open gate (`LC-12`, UP `1883`, Master PN `4567`, Gate PN `7890`, departure notice) | `DEC` |
| `02_previous_train_not_passed_demo.wav` | Scenario 2 — Previous train has not passed (`LC-12`, train `1905`) | `DEC` |
| `03_train_cancelled_demo.wav` | Scenario 3 — Train movement cancelled (`LC-12`, train `1883`) | `DEC` |
| `04_normally_closed_confirmation_demo.wav` | Scenario 4 — Closure confirmation at normally-closed gate (`LC-14`, DN `2104`, Master PN `3344`, Gate PN `5566`) | `DEC` |
| `05_open_permission_and_reclosure_demo.wav` | Scenarios 6 & 5 — Permission to open gate, then re-closure for DN `2045` (`LC-12`, PNs `6123`/`6456`) | `DEC` |
| `06_multi_train_two_gates_demo.wav` | Multi-train & Multi-gate — UP `1883` (`LC-12`) + DN `3051` (`LC-18`) reconstructed as 2 separate transactions | `DEC` / `BPL` |
| `07_hindi_hinglish_closure_demo.wav` | Multilingual — Hinglish + Hindi Devanagari (`LC-12`, UP `1883`, Master PN `9012`, Gate PN `3456`) | `DEC` |

Regenerate anytime with:
```bash
bash samples/generate_demo_audio.sh
```

## False / Non-Compliant Test Cases (`F1`–`F4`)

Synthetic 2-speaker clips (`Daniel` = SM, `Samantha` = GK) designed to **violate specific conditions** in `SR-16.03-NI-TEL-PN-NO` (`DEC / LC-12`):

| File | Rule Condition Violated |
|---|---|
| `F1_missing_gate_pn_violation.wav` | GK confirms closure but **omits Gate PN** (`requireGatePN`) |
| `F2_missing_direction_and_master_pn_violation.wav` | SM **omits UP/DN direction** and **omits Master PN** (`direction` + `requireMasterPN`) |
| `F3_missing_closure_confirmation_violation.wav` | **No GK closure confirmation or Gate PN** (one-sided SM call) |
| `F4_reversed_sequence_pn_violation.wav` | **Reversed sequence** — GK gives Gate PN *before* SM gives closure instruction & Master PN |

Regenerate false cases anytime with:
```bash
bash samples/generate_false_cases.sh
```

## Natural (No Self-ID) & GK-to-SM Test Cases (`N1`–`N3`)

Realistic 2-speaker clips (`Daniel` = SM, `Samantha` = GK) **without saying "SM speaking" or "GK speaking"**:

| File | What It Proves for Judges |
|---|---|
| `N1_natural_no_role_id_normal_closure.wav` | No explicit self-ID — auto-detects SM & GK from **conversational evidence** (`CONVERSATIONAL_EVIDENCE`) |
| `N2_natural_no_role_id_open_and_reclose.wav` | No explicit self-ID — open permission → opened confirmation → re-closure (`LC-12`, DN `2045`) |
| `N3_gk_to_sm_initiated_call.wav` | **GK speaks FIRST (GK → SM)** — proves the system never blindly assumes `SPEAKER_01 = SM` (`SPEAKER_01 → GK`, `SPEAKER_02 → SM`) |

Regenerate natural cases anytime with:
```bash
bash samples/generate_natural_cases.sh
```

## Pure Hindi Test Case (`H1`)

- `H1_pure_hindi_normal_closure.wav` — **100% Hindi** (`LC-12`, UP `1883`, Master PN `4567`, Gate PN `7890`, departure notice), **no explicit "SM/GK speaking"**, two contrasting Hindi voices (`Lekha` pitched lower for SM, natural `Lekha` for GK).
  - For Bhashini ASR in Hindi, set `BHASHINI_SOURCE_LANGUAGE=hi` and `BHASHINI_ASR_SERVICE_ID=ai4bharat/conformer-hi-gpu--t4` in `apps/ai-service/.env` (then restart `npm run dev:ai`).
