"""Bhashini Dhruva ASR integration with energy-based turn chunking for timestamps.

Bhashini's pipeline endpoint returns a single transcript string per audio clip
(without native segment timestamps). To preserve accurate timestamps for Phase 4
speaker diarization alignment and Phase 5 event extraction, we split the
prepared 16 kHz mono 16-bit PCM WAV on silence gaps using Python stdlib only.
"""

import base64
import io
import json
import math
import struct
import urllib.error
import urllib.request
import wave
from pathlib import Path
from typing import Optional

from app.core.config import settings
from app.schemas.transcription import (
    AsrModelConfiguration,
    TranscriptSegment,
    TranscriptionResponse,
)


class BhashiniAsrError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _chunk_wav_on_silence(
    file_path: Path,
    frame_ms: int = 30,
    silence_threshold: int = 300,
    min_silence_ms: int = 450,
    min_speech_ms: int = 250,
    pad_ms: int = 120,
) -> list[tuple[float, float, bytes]]:
    """Splits a 16 kHz mono 16-bit PCM WAV into (start_s, end_s, wav_bytes) chunks."""
    with wave.open(str(file_path), "rb") as wf:
        n_channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        framerate = wf.getframerate()
        n_frames = wf.getnframes()
        raw = wf.readframes(n_frames)

    if n_channels != 1 or sampwidth != 2 or n_frames == 0:
        duration = round(n_frames / float(framerate), 3) if framerate else 0.0
        return [(0.0, duration, file_path.read_bytes())]

    total_duration = n_frames / float(framerate)
    frame_samples = max(1, int(framerate * frame_ms / 1000))
    total_samples = len(raw) // 2
    samples = struct.unpack(f"<{total_samples}h", raw)

    # Compute per-frame RMS energy
    is_speech: list[bool] = []
    for start_idx in range(0, total_samples, frame_samples):
        window = samples[start_idx : start_idx + frame_samples]
        if not window:
            break
        rms = math.sqrt(sum(s * s for s in window) / len(window))
        is_speech.append(rms >= silence_threshold)

    min_silence_frames = max(1, min_silence_ms // frame_ms)
    min_speech_frames = max(1, min_speech_ms // frame_ms)
    pad_frames = max(0, pad_ms // frame_ms)

    # Find contiguous speech spans separated by >= min_silence_frames
    spans: list[tuple[int, int]] = []
    in_speech = False
    span_start = 0
    silent_run = 0

    for i, active in enumerate(is_speech):
        if active:
            if not in_speech:
                in_speech = True
                span_start = i
            silent_run = 0
        elif in_speech:
            silent_run += 1
            if silent_run >= min_silence_frames:
                span_end = i - silent_run + 1
                if span_end - span_start >= min_speech_frames:
                    spans.append((span_start, span_end))
                in_speech = False
                silent_run = 0

    if in_speech:
        span_end = len(is_speech)
        if span_end - span_start >= min_speech_frames:
            spans.append((span_start, span_end))

    if not spans:
        return [(0.0, round(total_duration, 3), file_path.read_bytes())]

    chunks: list[tuple[float, float, bytes]] = []
    for s_frame, e_frame in spans:
        ps = max(0, s_frame - pad_frames)
        pe = min(len(is_speech), e_frame + pad_frames)
        sample_start = ps * frame_samples
        sample_end = min(total_samples, pe * frame_samples)
        chunk_raw = raw[sample_start * 2 : sample_end * 2]

        buf = io.BytesIO()
        with wave.open(buf, "wb") as out_wf:
            out_wf.setnchannels(1)
            out_wf.setsampwidth(2)
            out_wf.setframerate(framerate)
            out_wf.writeframes(chunk_raw)

        start_s = round(sample_start / float(framerate), 2)
        end_s = round(sample_end / float(framerate), 2)
        chunks.append((start_s, end_s, buf.getvalue()))

    return chunks


_SERVICE_BY_LANGUAGE: dict[str, str] = {
    "en": "ai4bharat/whisper-medium-en--gpu--t4",
    "hi": "ai4bharat/conformer-hi-gpu--t4",
}


def _resolve_language_and_service(
    source_language: Optional[str],
) -> tuple[str, str]:
    lang = (source_language or settings.bhashini_source_language or "en").strip().lower()
    if lang not in _SERVICE_BY_LANGUAGE:
        lang = settings.bhashini_source_language.strip().lower() or "en"
    if source_language and lang in _SERVICE_BY_LANGUAGE:
        return lang, _SERVICE_BY_LANGUAGE[lang]
    service_id = settings.bhashini_asr_service_id or _SERVICE_BY_LANGUAGE.get(
        lang, _SERVICE_BY_LANGUAGE["en"]
    )
    return lang, service_id


def _call_bhashini_asr(
    wav_bytes: bytes,
    source_language: str,
    service_id: str,
) -> str:
    b64_audio = base64.b64encode(wav_bytes).decode("utf-8")
    payload = json.dumps(
        {
            "pipelineTasks": [
                {
                    "taskType": "asr",
                    "config": {
                        "language": {"sourceLanguage": source_language},
                        "serviceId": service_id,
                        "audioFormat": "wav",
                        "samplingRate": 16000,
                    },
                }
            ],
            "inputData": {"audio": [{"audioContent": b64_audio}]},
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        settings.bhashini_api_url,
        data=payload,
        headers={
            "Accept": "*/*",
            "Authorization": settings.bhashini_api_key.strip(),
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(
            req, timeout=settings.bhashini_timeout_seconds
        ) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")[:300]
        raise BhashiniAsrError(
            f"Bhashini ASR returned HTTP {exc.code}: {body}",
            status_code=502,
        ) from exc
    except Exception as exc:
        raise BhashiniAsrError(
            f"Bhashini ASR request failed: {exc}",
            status_code=502,
        ) from exc

    try:
        return (
            data["pipelineResponse"][0]["output"][0].get("source") or ""
        ).strip()
    except (KeyError, IndexError, TypeError) as exc:
        raise BhashiniAsrError(
            "Unexpected response format from Bhashini ASR API.",
            status_code=502,
        ) from exc


def transcribe_with_bhashini(
    file_path: Path,
    duration_seconds: Optional[float] = None,
    source_language: Optional[str] = None,
) -> TranscriptionResponse:
    api_key = settings.bhashini_api_key.strip()
    if not api_key:
        raise BhashiniAsrError(
            "BHASHINI_API_KEY is not configured in apps/ai-service/.env.",
            status_code=503,
        )

    lang, service_id = _resolve_language_and_service(source_language)
    chunks = _chunk_wav_on_silence(file_path)
    segments: list[TranscriptSegment] = []
    text_parts: list[str] = []

    for start_s, end_s, wav_bytes in chunks:
        text = _call_bhashini_asr(wav_bytes, lang, service_id)
        if not text:
            continue
        segments.append(
            TranscriptSegment(
                start=start_s,
                end=end_s,
                text=text,
                confidence=None,
            )
        )
        text_parts.append(text)

    final_duration = duration_seconds
    if final_duration is None and chunks:
        final_duration = chunks[-1][1]

    return TranscriptionResponse(
        success=True,
        language=lang,
        language_probability=None,
        duration_seconds=final_duration,
        full_text=" ".join(text_parts),
        segments=segments,
        model=service_id,
        model_configuration=AsrModelConfiguration(
            engine="bhashini",
            model=service_id,
            device="cloud-api",
            compute_type="inference",
            task="transcribe",
            vad_filter=True,
        ),
        status="COMPLETED",
    )
