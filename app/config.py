"""Configuration settings for the Image Captioning AI service."""

from __future__ import annotations

import os
from dataclasses import dataclass


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_int(name: str, default: int, minimum: int, maximum: int) -> int:
    raw = os.getenv(name)
    if raw is None:
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    return max(minimum, min(maximum, value))


@dataclass(frozen=True)
class Settings:
    """Runtime configuration for BLIP inference and FastAPI server."""

    model_id: str = os.getenv("CAPTION_MODEL_ID", "Salesforce/blip-image-captioning-base")
    device: str = os.getenv("CAPTION_DEVICE", "auto")
    preload_model: bool = _env_bool("CAPTION_PRELOAD_MODEL", False)
    default_num_beams: int = _env_int("CAPTION_DEFAULT_BEAMS", 4, 1, 8)
    default_max_length: int = _env_int("CAPTION_DEFAULT_MAX_LENGTH", 50, 10, 100)
    default_min_length: int = _env_int("CAPTION_DEFAULT_MIN_LENGTH", 5, 1, 30)
    repetition_penalty: float = 1.2
    max_upload_bytes: int = _env_int("CAPTION_MAX_UPLOAD_BYTES", 15 * 1024 * 1024, 1024, 50 * 1024 * 1024)
    url_fetch_timeout_seconds: float = 15.0
    allowed_mime_types: tuple[str, ...] = (
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
        "image/bmp",
    )


def get_settings() -> Settings:
    """Return a Settings instance constructed from environment variables."""
    return Settings()
