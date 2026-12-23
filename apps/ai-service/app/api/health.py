import shutil
from fastapi import APIRouter

from app.core.config import settings
from app.schemas.health import HealthResponse
from app.services.asr_service import is_asr_model_loaded
from app.services.diarization_service import is_diarization_model_loaded

router = APIRouter()


@router.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check() -> HealthResponse:
    ffmpeg_ready = (
        shutil.which("ffmpeg") is not None
        and shutil.which("ffprobe") is not None
    )
    return HealthResponse(
        success=True,
        message="Railway AI Processing Service is running",
        service=settings.service_name,
        ffmpeg_available=ffmpeg_ready,
        asr_model=settings.asr_model,
        asr_loaded=is_asr_model_loaded(),
        diarization_model=settings.diarization_model,
        diarization_loaded=is_diarization_model_loaded(),
        diarization_token_configured=bool(settings.hf_token.strip()),
    )
