"""Express euro prices in the purchasing power of a fixed reference year."""

import csv
from datetime import date
import math
from pathlib import Path
from statistics import mean

REFERENCE_YEAR = 2025
ASSUMED_ANNUAL_INFLATION = 0.02
SOURCE_URL = (
    "https://www.destatis.de/DE/Themen/Wirtschaft/"
    "Konjunkturindikatoren/Basisdaten/vpi001a.html"
)


def _ordinal(day: date) -> int:
    return day.year * 12 + day.month - 1


class ConsumerPrices:
    def __init__(self, path: Path):
        with path.open(encoding="utf-8", newline="") as stream:
            rows = [
                (date.fromisoformat(row["month"] + "-01"), float(row["cpi"]))
                for row in csv.DictReader(stream)
            ]
        months = [_ordinal(month) for month, _ in rows]
        if not rows or any(b != a + 1 for a, b in zip(months, months[1:])):
            raise ValueError("CPI requires consecutive months in order")
        if any(not math.isfinite(index) or index <= 0 for _, index in rows):
            raise ValueError("CPI index levels must be finite and positive")
        reference = [index for month, index in rows if month.year == REFERENCE_YEAR]
        if len(reference) != 12:
            raise ValueError(f"CPI requires all months of {REFERENCE_YEAR}")

        self.start = months[0]
        self.end = months[-1]
        self.values = [index for _, index in rows]
        self.reference_index = mean(reference)
        self.info = {
            "reference_year": REFERENCE_YEAR,
            "observed_until": rows[-1][0],
            "assumed_annual_rate": ASSUMED_ANNUAL_INFLATION,
            "source_name": "Statistisches Bundesamt (Destatis)",
            "source_url": SOURCE_URL,
        }

    def adjust(self, month: date, amounts: dict) -> dict | None:
        ordinal = _ordinal(month)
        if ordinal < self.start:
            return None
        beyond = ordinal > self.end
        if beyond:
            years = (ordinal - self.end) / 12
            index = self.values[-1] * (1 + ASSUMED_ANNUAL_INFLATION) ** years
        else:
            index = self.values[ordinal - self.start]
        factor = self.reference_index / index
        values = {key: None if amount is None else round(amount * factor, 2)
                  for key, amount in amounts.items()}
        return {**values, "source": "assumption" if beyond else "observed"}

    def add_to_forecast(self, result: dict) -> None:
        estimate = result["estimate"]
        forecast = result["forecast"]
        for point in (forecast["anchor"], *forecast["history"], *forecast["points"]):
            point["real"] = self.adjust(point["month"], {
                key: point[key] for key in ("price", "low", "high")
            })
        estimate["real"] = self.adjust(estimate["valuation_date"], {
            key: estimate[key] for key in ("price", "price_per_m2", "low", "high")
        })
        result["inflation"] = self.info
