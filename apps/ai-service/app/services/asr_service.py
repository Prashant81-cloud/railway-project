import math
import threading
from pathlib import Path
from typing import Any, Optional

from app.core.config import settings
from app.schemas.transcription import (
    AsrModelConfiguration,
    TranscriptSegment,
    TranscriptionResponse,
)
from app.services.audio_processor import AudioProcessingError, probe_audio
from app.services.bhashini_asr import BhashiniAsrError, transcribe_with_bhashini

_model_lock = threading.Lock()
_whisper_model: Any = None


class AsrServiceError(Exception):
    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def is_asr_model_loaded() -> bool:
    if (
        settings.asr_provider.lower() == "bhashini"
        and settings.bhashini_api_key.strip()
    ):
        return True
    return _whisper_model is not None


def _get_whisper_model() -> Any:
    global _whisper_model
    if _whisper_model is not None:
        return _whisper_model

    with _model_lock:
        if _whisper_model is not None:
            return _whisper_model

        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise AsrServiceError(
                "faster-whisper is not installed in the AI service environment.",
                status_code=503,
            ) from exc

        try:
            _whisper_model = WhisperModel(
                settings.asr_model,
                device=settings.asr_device,
                compute_type=settings.asr_compute_type,
            )
            return _whisper_model
        except Exception as exc:
            raise AsrServiceError(
                f"Failed to load ASR model '{settings.asr_model}': {exc}",
                status_code=503,
            ) from exc


def validate_prepared_wav(file_path: Path) -> Optional[float]:
    try:
        meta = probe_audio(file_path)
    except AudioProcessingError as exc:
        raise AsrServiceError(exc.message, status_code=exc.status_code) from exc

    if meta.format_name and "wav" not in meta.format_name.lower():
        raise AsrServiceError(
            "Prepared audio must be in WAV format. Please run audio preparation first.",
            status_code=400,
        )
    if meta.channels != 1:
        raise AsrServiceError(
            f"Prepared audio must be mono (1 channel), found {meta.channels}. Please re-prepare audio.",
            status_code=400,
        )
    if meta.sample_rate != 16000:
        raise AsrServiceError(
            f"Prepared audio must have a 16 kHz sample rate, found {meta.sample_rate} Hz. Please re-prepare audio.",
            status_code=400,
        )
    if meta.codec_name and meta.codec_name.lower() != "pcm_s16le":
        raise AsrServiceError(
            f"Prepared audio must be 16-bit PCM (pcm_s16le), found {meta.codec_name}. Please re-prepare audio.",
            status_code=400,
        )

    return meta.duration_seconds


def _logprob_to_confidence(avg_logprob: Optional[float]) -> Optional[float]:
    if avg_logprob is None:
        return None
    try:
        value = math.exp(float(avg_logprob))
        return round(max(0.0, min(1.0, value)), 3)
    except (OverflowError, ValueError, TypeError):
        return None


def transcribe_prepared_audio(
    file_path: Path,
    language: Optional[str] = None,
) -> TranscriptionResponse:
    if not file_path.exists() or file_path.stat().st_size == 0:
        raise AsrServiceError("Prepared audio file is empty or missing.", status_code=400)

    duration_seconds = validate_prepared_wav(file_path)

    # Prefer Bhashini ASR when configured as provider with a valid API key.
    if (
        settings.asr_provider.lower() == "bhashini"
        and settings.bhashini_api_key.strip()
    ):
        try:
            return transcribe_with_bhashini(
                file_path, duration_seconds, source_language=language
            )
        except BhashiniAsrError as exc:
            raise AsrServiceError(exc.message, status_code=exc.status_code) from exc

    model = _get_whisper_model()

    # Always transcribe in the original spoken language; never translate automatically.
    task = settings.asr_task if settings.asr_task == "transcribe" else "transcribe"

    try:
        raw_segments, info = model.transcribe(
            str(file_path),
            task=task,
            beam_size=5,
            vad_filter=settings.asr_vad_filter,
        )

        segments: list[TranscriptSegment] = []
        text_parts: list[str] = []

        for seg in raw_segments:
            cleaned = (seg.text or "").strip()
            if not cleaned:
                continue
            segments.append(
                TranscriptSegment(
                    start=round(max(0.0, float(seg.start)), 2),
                    end=round(max(0.0, float(seg.end)), 2),
                    text=cleaned,
                    confidence=_logprob_to_confidence(getattr(seg, "avg_logprob", None)),
                )
            )
            text_parts.append(cleaned)

        language = getattr(info, "language", None)
        lang_prob_raw = getattr(info, "language_probability", None)
        lang_prob = (
            round(max(0.0, min(1.0, float(lang_prob_raw))), 3)
            if lang_prob_raw is not None
            else None
        )
        info_duration = getattr(info, "duration", None)
        final_duration = (
            round(float(info_duration), 3)
            if info_duration is not None
            else duration_seconds
        )

        return TranscriptionResponse(
            success=True,
            language=language,
            language_probability=lang_prob,
            duration_seconds=final_duration,
            full_text=" ".join(text_parts),
            segments=segments,
            model=settings.asr_model,
            model_configuration=AsrModelConfiguration(
                engine="faster-whisper",
                model=settings.asr_model,
                device=settings.asr_device,
                compute_type=settings.asr_compute_type,
                task=task,
                vad_filter=settings.asr_vad_filter,
            ),
            status="COMPLETED",
        )
    except AsrServiceError:
        raise
    except Exception as exc:
        raise AsrServiceError(
            f"ASR inference failed: {exc}",
            status_code=500,
        ) from exc
