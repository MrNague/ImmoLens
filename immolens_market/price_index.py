"""Observed price movement after the sales data, from a house price index.

The sales data trains and evaluates the price model. A repeat-sales index (FHFA)
then says how prices moved after the last month of sales, region by region, and
how fast they grew over the long run. Both go into market.json:

- ``price_index``: source, the last observed month and long-run statistics.
- ``observed`` on every region: monthly price level relative to the last month
  of sales data (1.0), from the month after it to ``observed_until``.

Annual values are placed at July, quarterly values at the middle month of the
quarter, and months in between are interpolated on the log scale. A ZIP code's
annual series continues with the metro area's quarterly movement after its last
year, so every region reaches the same last observed month.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from .adapters.fhfa_hpi import SOURCE_NAME, SOURCE_URL

# Long-run growth is measured over the last this many years of the county index.
LONG_RUN_YEARS = 30


def _ordinal(year: int, month: int) -> int:
    """Months since year 0; month is 1-12."""
    return year * 12 + month - 1


def _month_label(ordinal: int) -> str:
    return f"{ordinal // 12:04d}-{ordinal % 12 + 1:02d}"


def _points(rows: pd.DataFrame) -> pd.Series:
    """HPI values keyed by month ordinal (annual -> July, quarterly -> mid-quarter month)."""
    month = np.where(rows["quarter"] == 0, 7, rows["quarter"] * 3 - 1)
    ordinals = [_ordinal(y, m) for y, m in zip(rows["year"], month)]
    return pd.Series(rows["hpi"].to_numpy(float), index=ordinals).sort_index()


def _monthly(points: pd.Series) -> pd.Series:
    """Log-linear interpolation between points, one value per month."""
    months = np.arange(points.index.min(), points.index.max() + 1)
    return pd.Series(np.exp(np.interp(months, points.index, np.log(points.to_numpy()))), index=months)


def _extend(base: pd.Series, metro: pd.Series) -> pd.Series:
    """Continue `base` past its last month with the metro area's movement."""
    last = base.index.max()
    tail = metro[metro.index > last]
    if tail.empty or last not in metro.index:
        return base
    return pd.concat([base, base[last] * tail / metro[last]])


def load_index(path: str | Path) -> pd.DataFrame:
    table = pd.read_csv(path, dtype={"kind": str, "series": str})
    missing = {"kind", "series", "year", "quarter", "hpi"} - set(table.columns)
    if missing:
        raise ValueError(f"Price index CSV lacks columns: {sorted(missing)}")
    return table


def attach(market: dict, table: pd.DataFrame, *, license_name: str | None = None) -> dict:
    """Adds ``price_index`` and per-region ``observed`` levels to a market snapshot (in place)."""
    metro_rows = table[table["kind"] == "msa"]
    county_rows = table[table["kind"] == "county"]
    if metro_rows.empty or county_rows.empty:
        raise ValueError("Price index needs a county series and a metro (msa) series")
    metro = _monthly(_points(metro_rows))
    county = _extend(_monthly(_points(county_rows)), metro)

    start_year, start_month = (int(x) for x in market["index_start"].split("-"))
    data_end = _ordinal(start_year, start_month) + len(market["national"]["index"]) - 1
    until = int(metro.index.max())

    def observed(series: pd.Series) -> list[float]:
        if data_end not in series.index or until not in series.index:
            series = county
        months = np.arange(data_end + 1, until + 1)
        return [round(float(v), 5) for v in series.loc[months] / series[data_end]]

    zips = {code: _extend(_monthly(_points(rows)), metro) for code, rows in table[table["kind"] == "zip"].groupby("series")}
    national = observed(county)
    market["national"]["observed"] = national
    covered = 0
    for region in market["regions"]:
        codes = [code for code in region.get("plz", []) if len(code) == 5 and code in zips]
        if codes:
            region["observed"] = observed(zips[codes[0]])
            covered += 1
        else:
            region["observed"] = national

    annual = _points(county_rows)
    annual = annual[annual.index >= annual.index.max() - 12 * LONG_RUN_YEARS]
    steps = np.diff(np.log(annual.to_numpy()))
    volatility = float(np.std(steps, ddof=1))
    first_year, last_year = annual.index.min() // 12, annual.index.max() // 12
    market["price_index"] = {
        "source": {"name": SOURCE_NAME, "url": SOURCE_URL, "license": license_name},
        "observed_until": _month_label(until),
        "regions_covered": covered,
        "long_run": {
            "growth": round(float(np.expm1(steps.mean())), 5),
            "growth_sd": round(volatility / np.sqrt(len(steps)), 5),
            "volatility": round(volatility, 5),
            "from_year": int(first_year),
            "to_year": int(last_year),
        },
    }
    return market
