from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.api.audio import router as audio_router
from app.api.diarize import router as diarize_router
from app.api.extract import router as extract_router
from app.api.health import router as health_router
from app.api.transcribe import router as transcribe_router
from app.core.config import settings

app = FastAPI(
    title=settings.app_name,
    version="0.5.0",
    description=(
        "Independent FastAPI service for railway voice logger audio preparation "
        "(Phase 2), speech-to-text transcription (Phase 3), speaker diarization (Phase 4), "
        "and operational information & event extraction (Phase 5)."
    ),
)

app.include_router(health_router)
app.include_router(audio_router)
app.include_router(transcribe_router)
app.include_router(diarize_router)
app.include_router(extract_router)


@app.exception_handler(Exception)
async def unhandled_exception_handler(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={
            "success": False,
            "message": "Internal AI service error",
            "service": settings.service_name,
        },
    )
