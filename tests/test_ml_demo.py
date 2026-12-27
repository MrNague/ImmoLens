"""The recorded training on the page #/ml-demo can be repeated."""

import json

import numpy as np
import pytest

from research.tree_model.demo import OUTPUT, lowest_possible_error, record


def test_lowest_possible_error_matches_a_simulation():
    noise = np.exp(0.13 * np.random.default_rng(1).normal(size=1_000_000))
    assert lowest_possible_error(0.13) == pytest.approx(np.mean(np.abs(noise - 1) / noise) * 100, abs=0.05)


def test_recorded_run_can_be_repeated():
    saved = json.loads(OUTPUT.read_text(encoding="utf-8"))
    again = record()
    assert saved["data_mode"] == "synthetic"
    for key in ("rows", "train_rows", "test_rows", "regions", "test_from", "noise", "simple_error", "lowest_error"):
        assert again[key] == saved[key]
    # Rounding differs slightly between systems, so the trees may too.
    for key in ("train_error", "test_error"):
        assert again[key][-1] == pytest.approx(saved[key][-1], abs=0.3)
