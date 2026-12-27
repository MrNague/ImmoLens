"""The recorded training on the page #/ml-demo can be repeated."""

import json

import numpy as np
import pytest

from research.tree_model.contract import CONDITIONS
from research.tree_model.demo import AREAS, OUTPUT, lowest_possible_error, record
from research.tree_model.model import FEATURES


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

    asked = {q["feature"]: q for q in saved["questions"]}
    assert set(asked) == set(FEATURES)
    # Plausible values prove that every question carries the right feature name.
    assert 25 < asked["area_m2"]["example"] < 320
    assert 1900 < asked["year_built"]["example"] < 2026
    assert 0 < asked["station_km"]["example"] < 8
    assert set(asked["condition"]["example"]) < set(CONDITIONS)
    assert set(asked["region"]["example"]) < set(saved["calculator"]["prices"])
    total = sum(q["count"] for q in again["questions"])
    assert total == pytest.approx(sum(q["count"] for q in saved["questions"]), rel=0.3)

    prices = saved["calculator"]["prices"]
    assert len(prices) == saved["regions"]
    assert again["calculator"]["prices"].keys() == prices.keys()
    for region, values in prices.items():
        assert len(values) == len(AREAS)
        assert np.median(again["calculator"]["prices"][region]) == pytest.approx(np.median(values), rel=0.05)
