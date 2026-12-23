import shutil
import tempfile
from pathlib import Path

from typing import Optional

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.schemas.transcription import TranscriptionResponse
from app.services.asr_service import AsrServiceError, transcribe_prepared_audio

router = APIRouter(tags=["Transcription"])


@router.post("/transcribe", response_model=TranscriptionResponse)
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
):
    filename = file.filename or ""
    extension = Path(filename).suffix.lower()

    if extension != ".wav":
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "message": "Transcription requires a prepared 16 kHz mono WAV file.",
                "service": settings.service_name,
            },
        )

    temp_dir = Path(tempfile.mkdtemp(prefix="railway_asr_"))
    input_path = temp_dir / "prepared.wav"

    try:
        total_bytes = 0
        with input_path.open("wb") as out_file:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > settings.max_audio_file_size_bytes:
                    return JSONResponse(
                        status_code=413,
                        content={
                            "success": False,
                            "message": (
                                f"Prepared audio exceeds the maximum allowed size of "
                                f"{settings.max_audio_file_size_mb} MB."
                            ),
                            "service": settings.service_name,
                        },
                    )
                out_file.write(chunk)

        if total_bytes == 0:
            return JSONResponse(
                status_code=400,
                content={
                    "success": False,
                    "message": "Prepared audio file is empty.",
                    "service": settings.service_name,
                },
            )

        return transcribe_prepared_audio(input_path, language=language)
    except AsrServiceError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "success": False,
                "message": exc.message,
                "service": settings.service_name,
            },
        )
    finally:
        await file.close()
        shutil.rmtree(temp_dir, ignore_errors=True)
