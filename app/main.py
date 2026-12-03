"""FastAPI application and HTTP endpoints for Image Captioning AI."""

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import Settings, get_settings
from app.inference import CaptioningService
from app.preprocessing import ImageValidationError, decode_and_prepare_image, fetch_image_from_url
from app.schemas import (
    ArchitectureInfo,
    CaptionResponse,
    ConfigResponse,
    GenerationParameters,
    HealthResponse,
    TimingBreakdown,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"


def get_app_settings(request: Request) -> Settings:
    """Retrieve application settings from FastAPI app state."""
    return request.app.state.settings


def get_caption_service(request: Request) -> CaptioningService:
    """Retrieve the singleton CaptioningService from FastAPI app state."""
    return request.app.state.caption_service


def create_app(
    settings: Settings | None = None,
    service: CaptioningService | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application."""
    app_settings = settings or get_settings()
    caption_service = service or CaptioningService(app_settings)

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI):
        app_instance.state.settings = app_settings
        app_instance.state.caption_service = caption_service
        if app_settings.preload_model:
            await asyncio.to_thread(caption_service.ensure_loaded)
        yield

    app = FastAPI(
        title="Image Captioning AI",
        description="BLIP Vision Encoder + Transformer Decoder image captioning service.",
        version="1.0.0",
        lifespan=lifespan,
    )

    @app.exception_handler(ImageValidationError)
    async def handle_image_validation_error(_request: Request, exc: ImageValidationError) -> JSONResponse:
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})

    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

    @app.get("/", include_in_schema=False)
    async def serve_index() -> FileResponse:
        index_path = STATIC_DIR / "index.html"
        if not index_path.exists():
            raise HTTPException(status_code=404, detail="Web UI assets are not available.")
        return FileResponse(index_path)

    @app.get("/api/health", response_model=HealthResponse)
    async def health(
        cfg: Annotated[Settings, Depends(get_app_settings)],
        svc: Annotated[CaptioningService, Depends(get_caption_service)],
    ) -> HealthResponse:
        return HealthResponse(
            status="ok",
            model_loaded=svc.is_loaded,
            model_id=cfg.model_id,
            device=svc.device,
        )

    @app.get("/api/config", response_model=ConfigResponse)
    async def config(cfg: Annotated[Settings, Depends(get_app_settings)]) -> ConfigResponse:
        return ConfigResponse(
            model_id=cfg.model_id,
            default_num_beams=cfg.default_num_beams,
            default_max_length=cfg.default_max_length,
            default_min_length=cfg.default_min_length,
            max_upload_bytes=cfg.max_upload_bytes,
            allowed_mime_types=list(cfg.allowed_mime_types),
        )

    @app.post("/api/warmup", response_model=HealthResponse)
    async def warmup(
        cfg: Annotated[Settings, Depends(get_app_settings)],
        svc: Annotated[CaptioningService, Depends(get_caption_service)],
    ) -> HealthResponse:
        await asyncio.to_thread(svc.ensure_loaded)
        return HealthResponse(
            status="ok",
            model_loaded=svc.is_loaded,
            model_id=cfg.model_id,
            device=svc.device,
        )

    @app.post("/api/caption", response_model=CaptionResponse)
    async def create_caption(
        cfg: Annotated[Settings, Depends(get_app_settings)],
        svc: Annotated[CaptioningService, Depends(get_caption_service)],
        file: Annotated[UploadFile | None, File()] = None,
        image_url: Annotated[str | None, Form()] = None,
        prompt: Annotated[str | None, Form(max_length=120)] = None,
        num_beams: Annotated[int | None, Form(ge=1, le=8)] = None,
        max_length: Annotated[int | None, Form(ge=10, le=100)] = None,
    ) -> CaptionResponse:
        has_file = file is not None and bool(file.filename)
        cleaned_url = image_url.strip() if image_url and image_url.strip() else None

        if has_file and cleaned_url:
            raise HTTPException(status_code=400, detail="Provide either an uploaded file or an image URL, not both.")
        if not has_file and not cleaned_url:
            raise HTTPException(status_code=400, detail="Please upload an image file or provide an image URL.")

        if has_file and file is not None:
            if file.content_type and file.content_type not in cfg.allowed_mime_types and not file.content_type.startswith("image/"):
                raise HTTPException(status_code=415, detail=f"Unsupported file type '{file.content_type}'.")
            raw_bytes = await file.read(cfg.max_upload_bytes + 1)
            source = "upload"
        else:
            assert cleaned_url is not None
            raw_bytes = await fetch_image_from_url(
                cleaned_url,
                max_bytes=cfg.max_upload_bytes,
                timeout_seconds=cfg.url_fetch_timeout_seconds,
            )
            source = "url"

        rgb_image, metadata = decode_and_prepare_image(raw_bytes, source=source, max_bytes=cfg.max_upload_bytes)

        effective_beams = num_beams if num_beams is not None else cfg.default_num_beams
        effective_max_length = max_length if max_length is not None else cfg.default_max_length
        clean_prompt = prompt.strip() if prompt and prompt.strip() else None

        caption, raw_caption, timings = await asyncio.to_thread(
            svc.generate_caption,
            rgb_image,
            prompt=clean_prompt,
            num_beams=effective_beams,
            max_length=effective_max_length,
        )

        return CaptionResponse(
            caption=caption,
            raw_caption=raw_caption,
            image=metadata,
            parameters=GenerationParameters(
                prompt=clean_prompt,
                num_beams=effective_beams,
                max_length=effective_max_length,
                min_length=min(cfg.default_min_length, effective_max_length),
                repetition_penalty=cfg.repetition_penalty,
            ),
            timings=TimingBreakdown(**timings),
            architecture=ArchitectureInfo(
                model_id=cfg.model_id,
                device=svc.device,
            ),
        )

    return app


app = create_app()
