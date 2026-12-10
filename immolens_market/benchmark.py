"""Berlin apartment reference values from quarterly GREIX aggregates."""

from __future__ import annotations

from datetime import date
import csv
import hashlib
import io
import json
import math
from pathlib import Path
from statistics import mean, stdev

import pandas as pd

from . import CONTRACT_VERSION
from .price_index import _month_label, _monthly, _ordinal


SERIES_FILE = "berlin-apartments-quarterly.csv"
METADATA_FILE = "berlin-apartments-quarterly.metadata.json"


class BerlinBenchmark:
    def __init__(self, directory: Path):
        series = (directory / SERIES_FILE).read_bytes()
        metadata_bytes = (directory / METADATA_FILE).read_bytes()
        metadata = json.loads(metadata_bytes)
        rows = list(csv.DictReader(io.StringIO(series.decode("utf-8"))))
        quarters = [
            (int(row["year"]), int(row["quarter"]), float(row["greix_index"]))
            for row in rows
        ]
        if len(quarters) < 8 or any(
            row["city"] != "Berlin" or row["property_type"] != "wohnung" for row in rows
        ):
            raise ValueError("Berlin benchmark requires a Berlin apartment series")
        if any(not (1 <= q <= 4 and math.isfinite(level) and level > 0) for _, q, level in quarters):
            raise ValueError("Invalid GREIX quarter or index value")
        positions = [_ordinal(year, quarter * 3 - 1) for year, quarter, _ in quarters]
        if any(b - a != 3 for a, b in zip(positions, positions[1:])):
            raise ValueError("GREIX quarters must be contiguous and in time order")

        anchor_year = int(metadata["anchor_year"])
        anchor_price = float(metadata["anchor_eur_per_m2"])
        anchor_levels = [level for year, _, level in quarters if year == anchor_year]
        if len(anchor_levels) != 4 or not math.isfinite(anchor_price) or anchor_price <= 0:
            raise ValueError("Berlin reference price requires a complete anchor year")
        anchor_index = mean(anchor_levels)
        monthly = _monthly(pd.Series([level for _, _, level in quarters], index=positions)) / anchor_index
        region = {
            "id": "berlin", "name": "Berlin", "state": "Berlin",
            "aliases": ["berlin"], "plz": [],
            "listings": 0, "price_per_m2": anchor_price,
            "median_per_m2": {"wohnung": None, "haus": None},
            "index": monthly.tolist(),
        }

        # Compare the same quarter across complete years to avoid seasonality.
        annual_levels = [level for _, quarter, level in quarters if quarter == 4]
        growth_steps = [math.log(b / a) for a, b in zip(annual_levels, annual_levels[1:])]
        volatility = stdev(growth_steps) if len(growth_steps) > 1 else 0.0
        source = {
            "name": "GREIX · Gutachterausschuss Berlin",
            "url": metadata["index_source"],
            "license": "Publicly accessible series; reuse terms not verified",
            "price_kind": "sale",
        }
        self.start = positions[0]
        self.end = positions[-1]
        self.market = {
            "contract_version": CONTRACT_VERSION,
            "model_id": "berlin-greix-" + hashlib.sha256(series + metadata_bytes).hexdigest()[:12],
            "data_mode": "public",
            "source": source,
            "currency": "EUR",
            "dataset": {"size": len(quarters), "cities": 1,
                        "period_start": _month_label(self.start), "period_end": _month_label(self.end)},
            "index_start": _month_label(self.start),
            "reference_month": _ordinal(anchor_year, 7) - self.start,
            "national": region,
            "regions": [region],
            "metrics": None,
            "benchmark": {
                "anchor_year": anchor_year,
                "anchor_price_per_m2": anchor_price,
                "anchor_source_url": metadata["price_anchor_source"],
            },
            "fixed_inputs": {"property_type": "wohnung", "condition": "gepflegt",
                             "floor": 0, "balcony": 0, "garden": 0, "station_km": 1.0},
            "price_index": {
                "source": {"name": "GREIX", "url": metadata["index_source"], "license": None},
                "observed_until": _month_label(self.end),
                "long_run": {
                    "growth": math.expm1(mean(growth_steps)),
                    "growth_sd": volatility / math.sqrt(len(growth_steps)),
                    "volatility": volatility,
                    "from_year": next(year for year, q, _ in quarters if q == 4),
                    "to_year": next(year for year, q, _ in reversed(quarters) if q == 4),
                },
            },
        }

    def estimate(self, prop: dict, valuation_date: date) -> dict:
        if prop["property_type"] != "wohnung" or prop["address"].strip().casefold() != "berlin":
            raise ValueError("Benchmark available for apartments in Berlin")
        offset = _ordinal(valuation_date.year, valuation_date.month) - self.start
        region = self.market["national"]
        index = region["index"][min(max(0, offset), self.end - self.start)]
        base_price = region["price_per_m2"] * prop["area_m2"]
        return {
            "price": round(base_price * index, 2),
            "price_per_m2": round(region["price_per_m2"] * index, 2),
            "low": None,
            "high": None,
            "region_id": "berlin",
            "region_matched": True,
            "valuation_date": valuation_date.isoformat(),
            "base_price": round(base_price, 2),
            "factors": [],
            "market_factor": index,
            "model_id": self.market["model_id"],
            "data_mode": "public",
            "warnings": ["VALUATION_AFTER_DATA_PERIOD"] if offset > self.end - self.start else [],
        }
