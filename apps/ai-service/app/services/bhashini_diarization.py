"""Bhashini Dhruva Speaker Diarization client.

Uses taskType='speaker-diarization' with serviceId='bhashini/speaker-diarization'
on the existing Bhashini API key. Zero local PyTorch/GPU memory required.
"""

import base64
import json
import urllib.error
import urllib.request
from pathlib import Path

from app.core.config import settings
from app.schemas.diarization import (
    DiarizationModelConfiguration,
    DiarizationResponse,
    DiarizationSegment,
)
from app.services.role_identification import identify_speaker_roles


class BhashiniDiarizationError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _annotate_overlaps(segments: list[DiarizationSegment]) -> None:
    for i, seg_a in enumerate(segments):
        overlaps: set[str] = set()
        for j, seg_b in enumerate(segments):
            if i == j or seg_a.speaker_id == seg_b.speaker_id:
                continue
            if seg_a.start < seg_b.end and seg_b.start < seg_a.end:
                overlaps.add(seg_b.speaker_id)
        seg_a.overlaps_with = sorted(overlaps)


def diarize_with_bhashini(file_path: Path) -> DiarizationResponse:
    api_key = settings.bhashini_api_key.strip()
    if not api_key:
        raise BhashiniDiarizationError(
            "BHASHINI_API_KEY is not configured.", status_code=503
        )

    b64_audio = base64.b64encode(file_path.read_bytes()).decode("utf-8")
    payload = json.dumps(
        {
            "pipelineTasks": [
                {
                    "taskType": "speaker-diarization",
                    "config": {
                        "serviceId": settings.bhashini_diarization_service_id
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
            "Authorization": api_key,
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
        raise BhashiniDiarizationError(
            f"Bhashini speaker diarization returned HTTP {exc.code}: {body}",
            status_code=502,
        ) from exc
    except Exception as exc:
        raise BhashiniDiarizationError(
            f"Bhashini speaker diarization failed: {exc}",
            status_code=502,
        ) from exc

    try:
        speaker_labels = data["pipelineResponse"][0]["output"][0]["speaker_labels"]
    except (KeyError, IndexError, TypeError) as exc:
        raise BhashiniDiarizationError(
            "Unexpected response format from Bhashini speaker diarization API.",
            status_code=502,
        ) from exc

    raw_turns: list[tuple[float, float, str]] = []
    for item in speaker_labels:
        if not isinstance(item, dict):
            continue
        for raw_label, entries in item.items():
            if not isinstance(entries, list):
                continue
            for entry in entries:
                if not isinstance(entry, dict):
                    continue
                # Live API returns 'start_Time' (capital T); docs show 'start_time'
                start_raw = entry.get("start_Time")
                if start_raw is None:
                    start_raw = entry.get("start_time", 0.0)
                dur_raw = entry.get("duration", 0.0)
                start = round(max(0.0, float(start_raw)), 2)
                end = round(max(start, start + float(dur_raw)), 2)
                raw_turns.append((start, end, str(raw_label)))

    raw_turns.sort(key=lambda t: (t[0], t[1]))

    label_map: dict[str, str] = {}
    segments: list[DiarizationSegment] = []
    for start, end, raw_label in raw_turns:
        if raw_label not in label_map:
            label_map[raw_label] = f"SPEAKER_{len(label_map) + 1:02d}"
        segments.append(
            DiarizationSegment(
                speaker_id=label_map[raw_label],
                start=start,
                end=end,
                confidence=None,
            )
        )

    _annotate_overlaps(segments)
    speakers = identify_speaker_roles(list(label_map.values()))

    return DiarizationResponse(
        success=True,
        speakers=speakers,
        segments=segments,
        model=settings.bhashini_diarization_service_id,
        model_configuration=DiarizationModelConfiguration(
            engine="bhashini",
            model=settings.bhashini_diarization_service_id,
            device="cloud-api",
        ),
        status="COMPLETED",
    )
