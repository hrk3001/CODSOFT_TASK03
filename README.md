# Image Captioning AI (BLIP)

A full-stack image-captioning web application built with **FastAPI**, **PyTorch**, **Hugging Face Transformers (`Salesforce/blip-image-captioning-base`)**, and a modern accessible HTML/CSS/JS frontend.

## Architecture

1. **Web UI (`app/static/`)**: Bento-style dark-teal studio supporting live webcam/camera capture (`getUserMedia`), file upload/drag-and-drop, clipboard paste (`Ctrl+V`), and public image URLs, plus beam width, max tokens, optional conditional prompts, and session history.
2. **FastAPI Backend (`app/main.py`)**: Serves the UI and provides `/api/caption`, `/api/health`, `/api/config`, and `/api/warmup`.
3. **Preprocessing (`app/preprocessing.py`)**: SSRF-safe remote URL fetching, MIME/size checks, EXIF orientation correction, and alpha-safe RGB conversion.
4. **Inference Service (`app/inference.py`)**: Loads the BLIP Vision Encoder (`ViT`) and cross-attention Transformer text decoder once and runs beam-search decoding with stage-level latency telemetry.

## Quickstart

```powershell
# Run the web server (default http://127.0.0.1:8010)
uv run python -m app

# Or using uvicorn directly
uv run uvicorn app.main:app --host 127.0.0.1 --port 8010
```

> **Note:** On the first caption request (or when clicking **Load Model**), Hugging Face `transformers` downloads `Salesforce/blip-image-captioning-base` weights into your local Hugging Face cache. Set `CAPTION_PRELOAD_MODEL=true` to load weights eagerly at startup.

## Environment Variables

- `CAPTION_MODEL_ID` (default: `Salesforce/blip-image-captioning-base`)
- `CAPTION_DEVICE` (default: `auto` — selects `cuda`, `mps`, or `cpu`)
- `CAPTION_PRELOAD_MODEL` (default: `false`)
- `CAPTION_DEFAULT_BEAMS` (default: `4`)
- `CAPTION_DEFAULT_MAX_LENGTH` (default: `50`)
- `CAPTION_MAX_UPLOAD_BYTES` (default: `15728640`, 15 MB)
- `CAPTION_HOST` (default: `127.0.0.1`)
- `CAPTION_PORT` (default: `8010`)

## Running Tests

```powershell
uv run pytest -v
```
