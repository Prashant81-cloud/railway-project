from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.core.config import settings
from app.schemas.extraction import ExtractionRequest, ExtractionResponse
from app.services.extraction_service import extract_operational_information

router = APIRouter(tags=["Extraction"])


@router.post("/extract", response_model=ExtractionResponse)
def extract_events(payload: ExtractionRequest):
    if not payload.segments:
        return JSONResponse(
            status_code=400,
            content={
                "success": False,
                "message": "No transcript segments provided for extraction.",
                "service": settings.service_name,
            },
        )

    return extract_operational_information(payload)
