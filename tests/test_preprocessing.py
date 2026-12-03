"""Unit tests for image preprocessing, validation, and SSRF URL guards."""

from __future__ import annotations

import io
import socket

import pytest
from PIL import Image

from app.preprocessing import ImageValidationError, decode_and_prepare_image, validate_public_url


def _make_image_bytes(fmt: str = "PNG", mode: str = "RGB", size: tuple[int, int] = (64, 48)) -> bytes:
    color = (40, 120, 200, 128) if "A" in mode else (40, 120, 200)
    img = Image.new(mode, size, color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def test_decode_rgb_png_succeeds():
    raw = _make_image_bytes("PNG", "RGB", (80, 60))
    image, meta = decode_and_prepare_image(raw, source="upload", max_bytes=1024 * 1024)
    assert image.mode == "RGB"
    assert (image.width, image.height) == (80, 60)
    assert meta.format == "PNG"
    assert meta.original_mode == "RGB"
    assert meta.processed_mode == "RGB"
    assert meta.size_bytes == len(raw)


def test_decode_rgba_png_composites_to_rgb():
    raw = _make_image_bytes("PNG", "RGBA", (32, 32))
    image, meta = decode_and_prepare_image(raw, source="upload", max_bytes=1024 * 1024)
    assert image.mode == "RGB"
    assert meta.original_mode == "RGBA"
    assert meta.processed_mode == "RGB"


def test_decode_empty_bytes_raises_400():
    with pytest.raises(ImageValidationError) as exc_info:
        decode_and_prepare_image(b"", source="upload", max_bytes=1024)
    assert exc_info.value.status_code == 400


def test_decode_oversized_bytes_raises_413():
    raw = _make_image_bytes("PNG", "RGB", (64, 64))
    with pytest.raises(ImageValidationError) as exc_info:
        decode_and_prepare_image(raw, source="upload", max_bytes=10)
    assert exc_info.value.status_code == 413


def test_decode_invalid_image_bytes_raises_415():
    with pytest.raises(ImageValidationError) as exc_info:
        decode_and_prepare_image(b"not an image at all", source="upload", max_bytes=1024)
    assert exc_info.value.status_code == 415


def test_validate_public_url_rejects_non_http_schemes():
    with pytest.raises(ImageValidationError):
        validate_public_url("file:///etc/passwd")
    with pytest.raises(ImageValidationError):
        validate_public_url("ftp://example.com/image.jpg")


def test_validate_public_url_rejects_private_ips(monkeypatch):
    def fake_getaddrinfo(_host, _port, type=None):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 80))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    with pytest.raises(ImageValidationError) as exc_info:
        validate_public_url("http://localhost/photo.jpg")
    assert exc_info.value.status_code == 400


def test_validate_public_url_accepts_public_ips(monkeypatch):
    def fake_getaddrinfo(_host, _port, type=None):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.216.34", 443))]

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)
    assert validate_public_url("  https://example.com/dog.jpg ") == "https://example.com/dog.jpg"
