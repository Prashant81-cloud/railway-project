import shutil
import tempfile
from pathlib import Path

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.schemas.diarization import (
    DiarizationResponse,
    RoleIdentificationRequest,
    RoleIdentificationResponse,
)
from app.services.diarization_service import (
    DiarizationServiceError,
    diarize_prepared_audio,
)
from app.services.role_identification import identify_speaker_roles

router = APIRouter(tags=["Diarization"])


@router.post("/identify-roles", response_model=RoleIdentificationResponse)
async def identify_roles(payload: RoleIdentificationRequest):
    speakers = identify_speaker_roles(payload.speaker_ids, payload.speaker_texts)
    return RoleIdentificationResponse(success=True, speakers=speakers)


@router.post("/diarize", response_model=DiarizationResponse)
async def diarize_audio(file: UploadFile = File(...)):
    filename = file.filename or ""
    extension = Path(filename).suffix.lower()

    if extension != ".wav":
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "message": "Speaker diarization requires a prepared 16 kHz mono WAV file.",
                "service": settings.service_name,
            },
        )

    temp_dir = Path(tempfile.mkdtemp(prefix="railway_diarize_"))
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

        return diarize_prepared_audio(input_path)
    except DiarizationServiceError as exc:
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
