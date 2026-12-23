import threading
from pathlib import Path
from typing import Any

from app.core.config import settings
from app.schemas.diarization import (
    DiarizationModelConfiguration,
    DiarizationResponse,
    DiarizationSegment,
)
from app.services.asr_service import AsrServiceError, validate_prepared_wav
from app.services.role_identification import identify_speaker_roles

_pipeline_lock = threading.Lock()
_diarization_pipeline: Any = None


class DiarizationServiceError(Exception):
    def __init__(self, message: str, status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _pyannote_available() -> bool:
    try:
        import pyannote.audio  # noqa: F401
        return True
    except ImportError:
        return False


def is_diarization_model_loaded() -> bool:
    engine = settings.diarization_engine.lower()
    if engine in ("bhashini", "lightweight"):
        return True
    if not _pyannote_available():
        return True  # Automatic cloud/lightweight fallback is ready
    return _diarization_pipeline is not None


def _get_diarization_pipeline() -> Any:
    global _diarization_pipeline
    if _diarization_pipeline is not None:
        return _diarization_pipeline

    with _pipeline_lock:
        if _diarization_pipeline is not None:
            return _diarization_pipeline

        try:
            from pyannote.audio import Pipeline
        except ImportError as exc:
            raise DiarizationServiceError(
                "pyannote.audio is not installed in the AI service environment. "
                "Install pyannote.audio and torch (note: recent pyannote.audio releases may require Python 3.10+) "
                "and configure HF_TOKEN in apps/ai-service/.env.",
                status_code=503,
            ) from exc

        token = settings.hf_token.strip()
        if not token:
            raise DiarizationServiceError(
                f"HF_TOKEN is not configured in apps/ai-service/.env. "
                f"Model '{settings.diarization_model}' requires a valid Hugging Face token with accepted licence terms.",
                status_code=503,
            )

        try:
            import torch

            if hasattr(torch.backends, "mkldnn"):
                torch.backends.mkldnn.enabled = False

            try:
                pipeline = Pipeline.from_pretrained(
                    settings.diarization_model,
                    token=token,
                )
            except TypeError:
                # Older pyannote.audio versions use use_auth_token
                pipeline = Pipeline.from_pretrained(
                    settings.diarization_model,
                    use_auth_token=token,
                )

            if settings.diarization_device and settings.diarization_device != "cpu":
                pipeline.to(torch.device(settings.diarization_device))

            _diarization_pipeline = pipeline
            return _diarization_pipeline
        except Exception as exc:
            raise DiarizationServiceError(
                f"Failed to load diarization model '{settings.diarization_model}': {exc}",
                status_code=503,
            ) from exc


def _normalize_speaker_label(raw_label: str, mapping: dict[str, str]) -> str:
    if raw_label not in mapping:
        idx = len(mapping) + 1
        mapping[raw_label] = f"SPEAKER_{idx:02d}"
    return mapping[raw_label]


def _annotate_overlaps(segments: list[DiarizationSegment]) -> None:
    for i, seg_a in enumerate(segments):
        overlaps: set[str] = set()
        for j, seg_b in enumerate(segments):
            if i == j or seg_a.speaker_id == seg_b.speaker_id:
                continue
            if seg_a.start < seg_b.end and seg_b.start < seg_a.end:
                overlaps.add(seg_b.speaker_id)
        seg_a.overlaps_with = sorted(overlaps)


def diarize_prepared_audio(file_path: Path) -> DiarizationResponse:
    if not file_path.exists() or file_path.stat().st_size == 0:
        raise DiarizationServiceError(
            "Prepared audio file is empty or missing.", status_code=400
        )

    try:
        validate_prepared_wav(file_path)
    except AsrServiceError as exc:
        raise DiarizationServiceError(exc.message, status_code=exc.status_code) from exc

    engine = settings.diarization_engine.lower()

    if engine == "bhashini" or (engine != "lightweight" and not _pyannote_available()):
        if settings.bhashini_api_key.strip():
            from app.services.bhashini_diarization import (
                BhashiniDiarizationError,
                diarize_with_bhashini,
            )

            try:
                return diarize_with_bhashini(file_path)
            except BhashiniDiarizationError:
                # Fall back to local lightweight acoustic diarization if Bhashini times out
                from app.services.lightweight_diarization import diarize_lightweight

                return diarize_lightweight(file_path)
        from app.services.lightweight_diarization import diarize_lightweight

        return diarize_lightweight(file_path)

    if engine == "lightweight" or not _pyannote_available():
        from app.services.lightweight_diarization import diarize_lightweight

        return diarize_lightweight(file_path)

    pipeline = _get_diarization_pipeline()

    try:
        output = pipeline(str(file_path))
        annotation = getattr(output, "speaker_diarization", output)

        label_map: dict[str, str] = {}
        segments: list[DiarizationSegment] = []

        for turn, _track, raw_label in annotation.itertracks(yield_label=True):
            speaker_id = _normalize_speaker_label(str(raw_label), label_map)
            start = round(max(0.0, float(turn.start)), 2)
            end = round(max(start, float(turn.end)), 2)
            segments.append(
                DiarizationSegment(
                    speaker_id=speaker_id,
                    start=start,
                    end=end,
                    confidence=None,
                )
            )

        segments.sort(key=lambda s: (s.start, s.end))
        _annotate_overlaps(segments)

        ordered_speaker_ids = list(label_map.values())
        speakers = identify_speaker_roles(ordered_speaker_ids)

        return DiarizationResponse(
            success=True,
            speakers=speakers,
            segments=segments,
            model=settings.diarization_model,
            model_configuration=DiarizationModelConfiguration(
                engine="pyannote.audio",
                model=settings.diarization_model,
                device=settings.diarization_device,
            ),
            status="COMPLETED",
        )
    except DiarizationServiceError:
        raise
    except Exception as exc:
        raise DiarizationServiceError(
            f"Speaker diarization inference failed: {exc}",
            status_code=500,
        ) from exc
