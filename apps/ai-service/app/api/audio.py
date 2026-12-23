import json
import shutil
import tempfile
from pathlib import Path

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import JSONResponse, Response

from app.core.config import settings
from app.services.audio_processor import (
    ALLOWED_EXTENSIONS,
    AudioProcessingError,
    convert_to_prepared_wav,
)

router = APIRouter(prefix="/audio", tags=["Audio"])


@router.post("/prepare")
async def prepare_audio(file: UploadFile = File(...)) -> Response:
    filename = file.filename or ""
    extension = Path(filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "message": (
                    f"Unsupported audio format '{extension or 'unknown'}'. "
                    f"Allowed formats: {', '.join(sorted(ALLOWED_EXTENSIONS))}"
                ),
                "service": settings.service_name,
            },
        )

    temp_dir = Path(tempfile.mkdtemp(prefix="railway_audio_"))
    input_path = temp_dir / f"source{extension}"
    output_path = temp_dir / "prepared.wav"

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
                                f"File exceeds the maximum allowed size of "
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
                    "message": "Uploaded audio file is empty.",
                    "service": settings.service_name,
                },
            )

        metadata = convert_to_prepared_wav(input_path, output_path)
        wav_bytes = output_path.read_bytes()

        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={
                "X-Audio-Metadata": json.dumps(metadata.model_dump()),
                "X-Prepared-Format": metadata.prepared_format,
            },
        )
    except AudioProcessingError as exc:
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
