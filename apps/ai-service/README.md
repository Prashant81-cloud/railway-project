---
title: Railway Compliance AI Service
emoji: 🚆
colorFrom: blue
colorTo: green
sdk: docker
app_port: 7860
pinned: false
---

FastAPI AI processing service for **Railway Compliance Monitor**:
- Audio preparation (FFmpeg → 16 kHz mono 16-bit PCM WAV)
- Speech-to-text transcription (Bhashini ASR with local faster-whisper fallback)
- Speaker diarization (`pyannote.audio`) & SM/GK role identification
- Multilingual operational event extraction
