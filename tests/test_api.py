"""API integration tests for FastAPI endpoints using a stubbed BLIP service."""

from __future__ import annotations

import io
from PIL import Image
from fastapi.testclient import TestClient

from app.config import Settings
from app.inference import CaptioningService
from app.main import create_app


class StubCaptioningService(CaptioningService):
    """Lightweight deterministic stub implementing the CaptioningService contract."""

    def __init__(self, settings: Settings) -> None:
        super().__init__(settings)
        self._loaded = False

    @property
    def is_loaded(self) -> bool:
        return self._loaded

    def ensure_loaded(self) -> None:
        self._loaded = True

    def generate_caption(
        self,
        image: Image.Image,
        *,
        prompt: str | None = None,
        num_beams: int | None = None,
        max_length: int | None = None,
    ) -> tuple[str, str, dict[str, float]]:
        self.ensure_loaded()
        prefix = f"{prompt.strip()} " if prompt and prompt.strip() else ""
        raw = f"{prefix}a vibrant {image.width}x{image.height} test scene"
        caption = raw[0].upper() + raw[1:] + "."
        timings = {
            "preprocess_ms": 1.2,
            "inference_ms": 14.5,
            "postprocess_ms": 0.3,
            "total_ms": 16.0,
        }
        return caption, raw, timings


def _png_bytes(width: int = 120, height: int = 90) -> bytes:
    img = Image.new("RGB", (width, height), (25, 130, 210))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_client() -> TestClient:
    settings = Settings(preload_model=False, device="cpu")
    service = StubCaptioningService(settings)
    app = create_app(settings=settings, service=service)
    return TestClient(app)


def test_serves_web_ui_and_config_and_health():
    with _make_client() as client:
        index_res = client.get("/")
        assert index_res.status_code == 200
        assert "Image Captioning AI" in index_res.text

        health_res = client.get("/api/health")
        assert health_res.status_code == 200
        assert health_res.json()["model_loaded"] is False

        cfg_res = client.get("/api/config")
        assert cfg_res.status_code == 200
        assert cfg_res.json()["default_num_beams"] == 4

        warmup_res = client.post("/api/warmup")
        assert warmup_res.status_code == 200
        assert warmup_res.json()["model_loaded"] is True


def test_caption_upload_returns_structured_response():
    with _make_client() as client:
        res = client.post(
            "/api/caption",
            files={"file": ("sample.png", _png_bytes(100, 80), "image/png")},
            data={"prompt": "a photography of", "num_beams": "3", "max_length": "40"},
        )
        assert res.status_code == 200
        body = res.json()
        assert body["caption"] == "A photography of a vibrant 100x80 test scene."
        assert body["image"]["width"] == 100
        assert body["image"]["height"] == 80
        assert body["image"]["source"] == "upload"
        assert body["parameters"]["num_beams"] == 3
        assert body["parameters"]["max_length"] == 40
        assert body["architecture"]["model_id"] == "Salesforce/blip-image-captioning-base"


def test_caption_rejects_missing_or_conflicting_inputs():
    with _make_client() as client:
        missing = client.post("/api/caption", data={"num_beams": "4"})
        assert missing.status_code == 400

        both = client.post(
            "/api/caption",
            files={"file": ("sample.png", _png_bytes(), "image/png")},
            data={"image_url": "https://example.com/a.jpg"},
        )
        assert both.status_code == 400


def test_caption_rejects_non_image_file_type():
    with _make_client() as client:
        res = client.post(
            "/api/caption",
            files={"file": ("notes.txt", b"hello", "text/plain")},
        )
        assert res.status_code == 415
