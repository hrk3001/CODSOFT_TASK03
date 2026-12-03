"""CLI entrypoint for running the Image Captioning AI web server."""

from __future__ import annotations

import os

import uvicorn


def main() -> None:
    """Launch the FastAPI application with Uvicorn."""
    host = os.getenv("CAPTION_HOST", "127.0.0.1")
    port = int(os.getenv("CAPTION_PORT", "8010"))
    reload_enabled = os.getenv("CAPTION_RELOAD", "false").lower() in {"1", "true", "yes"}
    uvicorn.run("app.main:app", host=host, port=port, reload=reload_enabled)


if __name__ == "__main__":
    main()
