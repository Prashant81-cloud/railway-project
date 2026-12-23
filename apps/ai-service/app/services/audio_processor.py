import json
import os
import shutil
import subprocess
from pathlib import Path
from typing import Optional

from app.core.config import settings
from app.schemas.audio import AudioMetadata, PreparedAudioResponseMetadata

ALLOWED_EXTENSIONS = {".wav", ".mp3", ".m4a", ".flac", ".ogg"}
TARGET_SAMPLE_RATE = 16000
TARGET_CHANNELS = 1
TARGET_CODEC = "pcm_s16le"


class AudioProcessingError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def ensure_ffmpeg_available() -> None:
    if shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None:
        raise AudioProcessingError(
            "FFmpeg/FFprobe is not available on the AI service host.",
            status_code=503,
        )


def _parse_int(value: object) -> Optional[int]:
    try:
        parsed = int(str(value))
        return parsed if parsed > 0 else None
    except (TypeError, ValueError):
        return None


def _parse_float(value: object) -> Optional[float]:
    try:
        parsed = float(str(value))
        return round(parsed, 3) if parsed >= 0 else None
    except (TypeError, ValueError):
        return None


def probe_audio(file_path: Path) -> AudioMetadata:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        str(file_path),
    ]
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=settings.ffmpeg_timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise AudioProcessingError(
            "Audio inspection timed out.", status_code=504
        ) from exc
    except OSError as exc:
        raise AudioProcessingError(
            f"FFprobe could not be executed on this host: {exc.strerror or exc}. "
            "Ensure a compatible FFmpeg/FFprobe binary is installed for this CPU architecture.",
            status_code=503,
        ) from exc

    if result.returncode != 0:
        raise AudioProcessingError(
            "Unable to inspect audio file. The file may be corrupted or unsupported.",
            status_code=400,
        )

    try:
        payload = json.loads(result.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise AudioProcessingError(
            "Invalid metadata returned while inspecting audio.",
            status_code=500,
        ) from exc

    streams = payload.get("streams") or []
    audio_stream = next(
        (stream for stream in streams if stream.get("codec_type") == "audio"),
        None,
    )
    if audio_stream is None:
        raise AudioProcessingError(
            "No valid audio stream found in the uploaded file.",
            status_code=400,
        )

    fmt = payload.get("format") or {}
    duration = _parse_float(audio_stream.get("duration") or fmt.get("duration"))
    sample_rate = _parse_int(audio_stream.get("sample_rate"))
    channels = _parse_int(audio_stream.get("channels"))

    return AudioMetadata(
        duration_seconds=duration,
        sample_rate=sample_rate,
        channels=channels,
        codec_name=audio_stream.get("codec_name"),
        format_name=fmt.get("format_name"),
    )


def convert_to_prepared_wav(
    input_path: Path,
    output_path: Path,
) -> PreparedAudioResponseMetadata:
    ensure_ffmpeg_available()

    if not input_path.exists() or input_path.stat().st_size == 0:
        raise AudioProcessingError("Audio file is empty or missing.", status_code=400)

    original_meta = probe_audio(input_path)

    cmd = [
        "ffmpeg",
        "-y",
        "-v",
        "error",
        "-i",
        str(input_path),
        "-vn",
        "-ac",
        str(TARGET_CHANNELS),
        "-ar",
        str(TARGET_SAMPLE_RATE),
        "-c:a",
        TARGET_CODEC,
        "-f",
        "wav",
        str(output_path),
    ]

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=settings.ffmpeg_timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise AudioProcessingError(
            "Audio conversion timed out.", status_code=504
        ) from exc
    except OSError as exc:
        raise AudioProcessingError(
            f"FFmpeg could not be executed on this host: {exc.strerror or exc}. "
            "Ensure a compatible FFmpeg/FFprobe binary is installed for this CPU architecture.",
            status_code=503,
        ) from exc

    if result.returncode != 0 or not output_path.exists() or os.path.getsize(output_path) == 0:
        raise AudioProcessingError(
            "Failed to convert audio file to 16 kHz mono PCM WAV.",
            status_code=422,
        )

    prepared_meta = probe_audio(output_path)
    prepared_size = os.path.getsize(output_path)

    return PreparedAudioResponseMetadata(
        original=original_meta,
        prepared=prepared_meta,
        prepared_format="wav",
        prepared_codec=TARGET_CODEC,
        prepared_size_bytes=prepared_size,
    )
