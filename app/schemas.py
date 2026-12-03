"""Pydantic schemas for the Image Captioning API."""

from __future__ import annotations

from pydantic import BaseModel, Field


class ImageMetadata(BaseModel):
    """Metadata describing the preprocessed input image."""

    width: int
    height: int
    format: str
    original_mode: str
    processed_mode: str = "RGB"
    source: str
    size_bytes: int


class GenerationParameters(BaseModel):
    """Decoding hyperparameters used during caption generation."""

    prompt: str | None = None
    num_beams: int = Field(ge=1, le=8)
    max_length: int = Field(ge=10, le=100)
    min_length: int = Field(ge=1, le=30)
    repetition_penalty: float


class TimingBreakdown(BaseModel):
    """Stage-by-stage latency measurements in milliseconds."""

    preprocess_ms: float
    inference_ms: float
    postprocess_ms: float
    total_ms: float


class ArchitectureInfo(BaseModel):
    """Summary of the vision-language model components."""

    encoder: str = "ViT Vision Encoder (BLIP)"
    decoder: str = "Causal Transformer Text Decoder with Cross-Attention"
    fusion: str = "Image-grounded Cross-Attention"
    model_id: str
    device: str


class CaptionResponse(BaseModel):
    """Response payload returned by POST /api/caption."""

    caption: str
    raw_caption: str
    image: ImageMetadata
    parameters: GenerationParameters
    timings: TimingBreakdown
    architecture: ArchitectureInfo


class HealthResponse(BaseModel):
    """Service readiness and model load status."""

    status: str
    model_loaded: bool
    model_id: str
    device: str


class ConfigResponse(BaseModel):
    """Public inference defaults and input constraints for the UI."""

    model_id: str
    default_num_beams: int
    default_max_length: int
    default_min_length: int
    max_upload_bytes: int
    allowed_mime_types: list[str]
