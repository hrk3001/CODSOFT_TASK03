"""BLIP Vision Encoder + Transformer Decoder inference service."""

from __future__ import annotations

import re
import threading
import time
from typing import Any

import torch
from PIL import Image
from transformers import BlipForConditionalGeneration, BlipProcessor

from app.config import Settings

_WHITESPACE_RE = re.compile(r"\s+")
_SPACE_BEFORE_PUNCT_RE = re.compile(r"\s+([.,!?;:])")


def resolve_device(requested: str) -> str:
    """Resolve 'auto' to the best available compute device."""
    normalized = requested.strip().lower()
    if normalized != "auto":
        return normalized
    if torch.cuda.is_available():
        return "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "mps"
    return "cpu"


def postprocess_caption(raw_text: str) -> str:
    """Normalize spacing, capitalization, and terminal punctuation of generated captions."""
    cleaned = _WHITESPACE_RE.sub(" ", raw_text).strip()
    cleaned = _SPACE_BEFORE_PUNCT_RE.sub(r"\1", cleaned)
    if not cleaned:
        return ""
    cleaned = cleaned[0].upper() + cleaned[1:]
    if cleaned[-1] not in {".", "!", "?"}:
        cleaned += "."
    return cleaned


class CaptioningService:
    """Singleton-friendly BLIP captioning service that loads model weights once."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.device = resolve_device(settings.device)
        self._lock = threading.Lock()
        self._processor: Any = None
        self._model: Any = None

    @property
    def is_loaded(self) -> bool:
        """Return True once both processor and model weights are initialized."""
        return self._processor is not None and self._model is not None

    def ensure_loaded(self) -> None:
        """Load BLIP processor and conditional generation model once in a thread-safe manner."""
        if self.is_loaded:
            return
        with self._lock:
            if self.is_loaded:
                return
            processor = BlipProcessor.from_pretrained(self.settings.model_id)
            model = BlipForConditionalGeneration.from_pretrained(self.settings.model_id)
            model.to(self.device)
            model.eval()
            self._processor = processor
            self._model = model

    def generate_caption(
        self,
        image: Image.Image,
        *,
        prompt: str | None = None,
        num_beams: int | None = None,
        max_length: int | None = None,
    ) -> tuple[str, str, dict[str, float]]:
        """Run preprocessing, BLIP vision-language decoding, and postprocessing."""
        total_start = time.perf_counter()
        self.ensure_loaded()

        beams = max(1, min(8, num_beams if num_beams is not None else self.settings.default_num_beams))
        max_tokens = max(10, min(100, max_length if max_length is not None else self.settings.default_max_length))
        min_tokens = min(self.settings.default_min_length, max_tokens)
        clean_prompt = prompt.strip() if prompt and prompt.strip() else None

        preprocess_start = time.perf_counter()
        if clean_prompt is not None:
            inputs = self._processor(images=image, text=clean_prompt, return_tensors="pt")
        else:
            inputs = self._processor(images=image, return_tensors="pt")
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        preprocess_ms = (time.perf_counter() - preprocess_start) * 1000.0

        inference_start = time.perf_counter()
        with torch.inference_mode():
            output_ids = self._model.generate(
                **inputs,
                max_new_tokens=max_tokens,
                min_length=min_tokens,
                num_beams=beams,
                repetition_penalty=self.settings.repetition_penalty,
            )
        inference_ms = (time.perf_counter() - inference_start) * 1000.0

        postprocess_start = time.perf_counter()
        raw_caption = self._processor.decode(output_ids[0], skip_special_tokens=True)
        caption = postprocess_caption(raw_caption)
        postprocess_ms = (time.perf_counter() - postprocess_start) * 1000.0
        total_ms = (time.perf_counter() - total_start) * 1000.0

        timings = {
            "preprocess_ms": round(preprocess_ms, 2),
            "inference_ms": round(inference_ms, 2),
            "postprocess_ms": round(postprocess_ms, 2),
            "total_ms": round(total_ms, 2),
        }
        return caption, raw_caption, timings
