"""Berlin apartment reference values from annual official market reports."""

from __future__ import annotations

from datetime import date
import csv
import hashlib
import io
import math
from pathlib import Path
from statistics import mean, stdev

import pandas as pd

from . import CONTRACT_VERSION
from .price_index import _month_label, _monthly, _ordinal


SERIES_FILE = "apartment-prices.csv"
REPORTS_URL = "https://www.berlin.de/gutachterausschuss/marktinformationen/marktanalyse/artikel.175633.php"


class BerlinBenchmark:
    def __init__(self, directory: Path):
        series = (directory / SERIES_FILE).read_bytes()
        rows = list(csv.DictReader(io.StringIO(series.decode("utf-8"))))
        years = [int(row["year"]) for row in rows]
        prices = [float(row["price_per_m2"]) for row in rows]
        if len(years) < 3 or any(b != a + 1 for a, b in zip(years, years[1:])):
            raise ValueError("Berlin reference prices must cover consecutive years")
        if any(not math.isfinite(price) or price <= 0 for price in prices):
            raise ValueError("Berlin reference prices must be finite and positive")

        positions = [_ordinal(year, 7) for year in years]
        anchor_year = years[-1]
        anchor_price = prices[-1]
        monthly = _monthly(pd.Series(prices, index=positions)) / anchor_price
        region = {
            "id": "berlin", "name": "Berlin", "state": "Berlin",
            "aliases": ["berlin"], "plz": [],
            "listings": 0, "price_per_m2": anchor_price,
            "median_per_m2": {"wohnung": None, "haus": None},
            "index": monthly.tolist(),
        }

        growth_steps = [math.log(b / a) for a, b in zip(prices, prices[1:])]
        volatility = stdev(growth_steps)
        source = {
            "name": "Gutachterausschuss für Grundstückswerte in Berlin",
            "url": REPORTS_URL,
            "license": "Datenlizenz Deutschland – Namensnennung 2.0 / Zero 2.0",
            "price_kind": "sale",
        }
        self.start = positions[0]
        self.end = positions[-1]
        self.market = {
            "contract_version": CONTRACT_VERSION,
            "model_id": "berlin-reports-" + hashlib.sha256(series).hexdigest()[:12],
            "data_mode": "public",
            "source": source,
            "currency": "EUR",
            "dataset": {"size": len(years), "cities": 1,
                        "period_start": _month_label(self.start), "period_end": _month_label(self.end)},
            "index_start": _month_label(self.start),
            "reference_month": _ordinal(anchor_year, 7) - self.start,
            "national": region,
            "regions": [region],
            "metrics": None,
            "benchmark": {
                "anchor_year": anchor_year,
                "anchor_price_per_m2": anchor_price,
                "anchor_source_url": rows[-1]["report_url"],
                "observation_interval_months": 12,
            },
            "fixed_inputs": {"property_type": "wohnung", "condition": "gepflegt",
                             "floor": 0, "balcony": 0, "garden": 0, "station_km": 1.0},
            "price_index": {
                "source": {key: source[key] for key in ("name", "url", "license")},
                "observed_until": _month_label(self.end),
                "long_run": {
                    "growth": math.expm1(mean(growth_steps)),
                    "growth_sd": volatility / math.sqrt(len(growth_steps)),
                    "volatility": volatility,
                    "from_year": years[0],
                    "to_year": years[-1],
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
