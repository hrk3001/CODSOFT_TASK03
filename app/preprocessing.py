"""Image validation, SSRF-safe URL fetching, and RGB preprocessing."""

from __future__ import annotations

import io
import ipaddress
import socket
from urllib.parse import urlparse

import httpx
from PIL import Image, ImageOps, UnidentifiedImageError

from app.schemas import ImageMetadata


class ImageValidationError(Exception):
    """Raised when an uploaded image or URL fails validation or decoding."""

    def __init__(self, detail: str, status_code: int = 400) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _is_disallowed_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_public_url(url: str) -> str:
    """Validate that a URL uses HTTP(S) and resolves only to public IP addresses."""
    cleaned = url.strip()
    parsed = urlparse(cleaned)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc or not parsed.hostname:
        raise ImageValidationError("Image URL must use http:// or https:// with a valid host.", status_code=400)

    hostname = parsed.hostname
    try:
        addr_info = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ImageValidationError(f"Could not resolve image URL host '{hostname}'.", status_code=400) from exc

    if not addr_info:
        raise ImageValidationError(f"Could not resolve image URL host '{hostname}'.", status_code=400)

    for entry in addr_info:
        sockaddr = entry[4]
        ip_str = sockaddr[0]
        if _is_disallowed_ip(ip_str):
            raise ImageValidationError("Image URLs pointing to local or private network addresses are not allowed.", status_code=400)

    return cleaned


async def fetch_image_from_url(url: str, max_bytes: int, timeout_seconds: float) -> bytes:
    """Fetch image bytes safely from a public HTTP(S) URL with size enforcement."""
    validated_url = validate_public_url(url)

    try:
        async with httpx.AsyncClient(follow_redirects=False, timeout=timeout_seconds) as client:
            current_url = validated_url
            for _ in range(4):
                async with client.stream("GET", current_url, headers={"Accept": "image/*"}) as response:
                    if response.status_code in {301, 302, 303, 307, 308}:
                        location = response.headers.get("location")
                        if not location:
                            raise ImageValidationError("Image URL returned an empty redirect.", status_code=502)
                        current_url = validate_public_url(str(response.url.join(location)))
                        continue

                    if response.status_code >= 400:
                        raise ImageValidationError(
                            f"Remote server returned HTTP {response.status_code} while fetching the image.",
                            status_code=502,
                        )

                    content_length = response.headers.get("content-length")
                    if content_length and content_length.isdigit() and int(content_length) > max_bytes:
                        raise ImageValidationError(
                            f"Remote image exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
                            status_code=413,
                        )

                    chunks: list[bytes] = []
                    total = 0
                    async for chunk in response.aiter_bytes():
                        total += len(chunk)
                        if total > max_bytes:
                            raise ImageValidationError(
                                f"Remote image exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
                                status_code=413,
                            )
                        chunks.append(chunk)
                    return b"".join(chunks)

            raise ImageValidationError("Too many redirects while fetching image URL.", status_code=502)
    except ImageValidationError:
        raise
    except httpx.TimeoutException as exc:
        raise ImageValidationError("Timed out while fetching image URL.", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise ImageValidationError(f"Failed to fetch image URL: {exc}", status_code=502) from exc


def _to_rgb(image: Image.Image) -> Image.Image:
    """Convert any Pillow image mode to RGB, compositing alpha over white."""
    if image.mode == "RGB":
        return image
    if image.mode in {"RGBA", "LA"} or (image.mode == "P" and "transparency" in image.info):
        rgba = image.convert("RGBA")
        background = Image.new("RGB", rgba.size, (255, 255, 255))
        background.paste(rgba, mask=rgba.split()[3])
        return background
    return image.convert("RGB")


def decode_and_prepare_image(raw_bytes: bytes, source: str, max_bytes: int) -> tuple[Image.Image, ImageMetadata]:
    """Validate raw bytes, transpose EXIF orientation, and convert to RGB."""
    if not raw_bytes:
        raise ImageValidationError("Uploaded image file is empty.", status_code=400)
    if len(raw_bytes) > max_bytes:
        raise ImageValidationError(
            f"Image exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
            status_code=413,
        )

    try:
        with Image.open(io.BytesIO(raw_bytes)) as opened:
            opened.load()
            img_format = (opened.format or "UNKNOWN").upper()
            original_mode = opened.mode
            transposed = ImageOps.exif_transpose(opened)
            rgb_image = _to_rgb(transposed)
    except Image.DecompressionBombError as exc:
        raise ImageValidationError("Image dimensions are too large to process safely.", status_code=413) from exc
    except (UnidentifiedImageError, OSError) as exc:
        raise ImageValidationError("Could not decode image. Please provide a valid JPEG, PNG, WebP, GIF, or BMP file.", status_code=415) from exc

    metadata = ImageMetadata(
        width=rgb_image.width,
        height=rgb_image.height,
        format=img_format,
        original_mode=original_mode,
        processed_mode=rgb_image.mode,
        source=source,
        size_bytes=len(raw_bytes),
    )
    return rgb_image, metadata
