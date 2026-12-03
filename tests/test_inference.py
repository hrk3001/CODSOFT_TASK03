"""Unit tests for caption post-processing and BLIP service behavior."""

from __future__ import annotations

from app.inference import postprocess_caption


def test_postprocess_caption_normalizes_spacing_and_punctuation():
    assert postprocess_caption("  a dog   running across a grassy field  ") == "A dog running across a grassy field."
    assert postprocess_caption("two cats sitting on a couch .") == "Two cats sitting on a couch."
    assert postprocess_caption("what a sunny beach!") == "What a sunny beach!"
    assert postprocess_caption("   ") == ""
