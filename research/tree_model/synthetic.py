"""Synthetic listings in the contract layout (stand-in until a public dataset).

Region parameters are in synthetic-regions.json. The website shows
them only on the page #/ml-demo (see demo.py), labelled as invented.

    python -m research.tree_model.synthetic --rows 6000 --output data/synthetic/listings.csv
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd


REGIONS_FILE = Path(__file__).resolve().parent / "synthetic-regions.json"

START = pd.Timestamp("2020-01-01")
MONTHS = 83  # Jan 2020 .. Nov 2026
NATIONAL_ANCHORS = [(0, 0.84), (12, 0.9), (24, 0.98), (30, 1.02), (38, 0.96), (48, 0.94), (60, 0.97), (72, 1.0), (83, 1.05)]
CONDITION_FACTOR = {"neuwertig": 1.08, "gepflegt": 1.0, "renovierung": 0.83}
NOISE_SIGMA = 0.13


def load_regions() -> list[dict]:
    return json.loads(REGIONS_FILE.read_text(encoding="utf-8"))


def _national(month: np.ndarray) -> np.ndarray:
    xs, ys = zip(*NATIONAL_ANCHORS)
    return np.interp(month, xs, ys)


def _region_index(region: dict, rng: np.random.Generator) -> np.ndarray:
    months = np.arange(MONTHS)
    wiggle = np.zeros(MONTHS)
    w = 0.0
    for m in months:
        w = 0.75 * w + 0.25 * rng.normal() * 0.012
        wiggle[m] = w
    tilt = (1 + region["growth"] - 0.025) ** ((months - 72) / 12)
    return _national(months) * tilt * (1 + wiggle)


def generate(rows: int = 6000, seed: int = 20260101) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    regions = load_regions()
    weights = np.array([r["weight"] for r in regions], dtype=float)
    indices = [_region_index(r, rng) for r in regions]

    pick = rng.choice(len(regions), size=rows, p=weights / weights.sum())
    is_haus = rng.random(rows) >= 0.72
    area = np.where(
        is_haus,
        np.exp(4.85 + 0.25 * rng.normal(size=rows)).round().clip(70, 320),
        np.exp(4.25 + 0.33 * rng.normal(size=rows)).round().clip(25, 220),
    )
    rooms = (area / 28 + 0.7 * rng.normal(size=rows)).round().clip(1, 9).astype(int)
    year = (1985 + 25 * rng.normal(size=rows)).round().clip(1900, 2025).astype(int)
    u = rng.random(rows)
    condition = np.where(u < 0.22, "neuwertig", np.where(u < 0.82, "gepflegt", "renovierung"))
    floor = np.where(is_haus, 0, rng.integers(0, 7, size=rows))
    balcony = (rng.random(rows) < 0.65).astype(int)
    garden = np.where(is_haus, rng.random(rows) < 0.85, rng.random(rows) < 0.15).astype(int)
    station = (rng.random(rows) * 80).round() / 10
    month = rng.integers(0, MONTHS, size=rows)
    # Own generator: the features above keep the values they had before these were added.
    extra = np.random.default_rng([seed, 1])
    bathrooms = (area / 90 + 0.35 * extra.normal(size=rows)).round().clip(1, 4).astype(int)
    kitchen = (extra.random(rows) < np.where(is_haus, 0.75, 0.6)).astype(int)
    garage = (extra.random(rows) < np.where(is_haus, 0.7, 0.3)).astype(int)

    floor_factor = np.where(is_haus, 1.0, np.where(floor == 0, 0.97, 1 + 0.008 * np.minimum(floor, 8)))
    factors = (
        (area / 85) ** -0.07
        * np.where(is_haus, 1.1, 1.0)
        * (0.82 + 0.3 / (1 + np.exp(-(year - 1985) / 12)))
        * np.vectorize(CONDITION_FACTOR.get)(condition)
        * np.clip(1 + 0.02 * (rooms - area / 28), 0.92, 1.06)
        * floor_factor
        * np.where(balcony == 1, 1.03, 1.0)
        * np.where(garden == 1, 1.04, 1.0)
        * (1 - 0.012 * np.minimum(station, 10))
        * (1 + 0.05 * (bathrooms - 1))
        * np.where(kitchen == 1, 1.03, 1.0)
        * np.where(garage == 1, 1.05, 1.0)
    )
    base_m2 = np.array([regions[i]["pricePerM2"] for i in pick])
    index = np.array([indices[i][m] for i, m in zip(pick, month)])
    price = base_m2 * area * factors * index * np.exp(NOISE_SIGMA * rng.normal(size=rows))

    postcodes = []
    for i in pick:
        prefix = str(rng.choice(regions[i]["plz"]))
        postcodes.append(prefix + "".join(str(d) for d in rng.integers(0, 10, size=5 - len(prefix))))

    dates = [(START + pd.DateOffset(months=int(m), days=int(d))).strftime("%Y-%m-%d") for m, d in zip(month, rng.integers(0, 28, size=rows))]

    return pd.DataFrame({
        "listing_date": dates,
        "postcode": postcodes,
        "city": [regions[i]["name"] for i in pick],
        "state": [regions[i]["state"] for i in pick],
        "property_type": np.where(is_haus, "haus", "wohnung"),
        "area_m2": area.astype(int),
        "rooms": rooms,
        "year_built": year,
        "condition": condition,
        "floor": floor,
        "balcony": balcony,
        "garden": garden,
        "station_km": station,
        "bathrooms": bathrooms,
        "kitchen": kitchen,
        "garage": garage,
        "price_eur": price.round(-2).astype(int),
    })


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--rows", type=int, default=6000)
    parser.add_argument("--seed", type=int, default=20260101)
    parser.add_argument("--output", default="data/synthetic/listings.csv")
    args = parser.parse_args()

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    generate(args.rows, args.seed).to_csv(output, index=False)
    print(f"{args.rows} synthetic listings written to {output}")


if __name__ == "__main__":
    main()
