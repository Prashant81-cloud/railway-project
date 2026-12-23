from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Railway Compliance AI Processing Service"
    service_name: str = "ai-service"
    port: int = 8000
    host: str = "0.0.0.0"
    log_level: str = "INFO"
    max_audio_file_size_mb: int = 100
    ffmpeg_timeout_seconds: int = 120
    asr_model: str = "small"
    asr_device: str = "cpu"
    asr_compute_type: str = "int8"
    asr_vad_filter: bool = True
    asr_task: str = "transcribe"
    asr_provider: str = "bhashini"
    bhashini_api_key: str = ""
    bhashini_api_url: str = "https://dhruva-api.bhashini.gov.in/services/inference/pipeline"
    bhashini_source_language: str = "en"
    bhashini_asr_service_id: str = "ai4bharat/whisper-medium-en--gpu--t4"
    bhashini_timeout_seconds: int = 60
    bhashini_diarization_service_id: str = "bhashini/speaker-diarization"
    diarization_engine: str = "bhashini"
    diarization_model: str = "pyannote/speaker-diarization-community-1"
    diarization_device: str = "cpu"
    hf_token: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def max_audio_file_size_bytes(self) -> int:
        return self.max_audio_file_size_mb * 1024 * 1024


settings = Settings()
