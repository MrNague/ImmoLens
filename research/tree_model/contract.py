"""Listings data contract (v1): columns, defaults, validation and region helpers.

Any dataset, synthetic or public, is first converted into this CSV layout by
a small adapter. Everything after that (training, API, frontend) only knows
this contract.
"""

from __future__ import annotations

from dataclasses import dataclass, field
import re
import unicodedata

import numpy as np
import pandas as pd


PROPERTY_TYPES = ("wohnung", "haus")
CONDITIONS = ("neuwertig", "gepflegt", "renovierung")
DATA_MODES = ("synthetic", "public")
PRICE_KINDS = ("sale", "asking")

REQUIRED_COLUMNS = (
    "listing_date",  # YYYY-MM-DD or YYYY-MM
    "city",
    "property_type",  # wohnung | haus
    "area_m2",
    "rooms",
    "year_built",
    "price_eur",  # total price in EUR
)

# Optional columns and the neutral value used when a dataset lacks them.
OPTIONAL_DEFAULTS = {
    "postcode": "",
    "state": "",
    "condition": "gepflegt",
    "floor": 0,
    "balcony": 0,
    "garden": 0,
    "station_km": 1.0,
    "bathrooms": 1,
    "kitchen": 0,  # fitted kitchen
    "garage": 0,
}

# Plausibility bounds; rows outside are dropped (and counted in the report).
BOUNDS = {
    "area_m2": (15, 500),
    "rooms": (1, 12),
    "year_built": (1850, 2030),
    "floor": (0, 30),
    "station_km": (0, 50),
    "bathrooms": (1, 10),
    "price_eur": (20_000, 20_000_000),
}

# Price per m² outside this band is almost always a data error.
PRICE_PER_M2_BOUNDS = (300, 40_000)


@dataclass
class LoadReport:
    rows_read: int = 0
    rows_kept: int = 0
    dropped: dict[str, int] = field(default_factory=dict)
    defaulted_columns: list[str] = field(default_factory=list)

    def drop(self, reason: str, count: int) -> None:
        if count:
            self.dropped[reason] = self.dropped.get(reason, 0) + int(count)

    def as_dict(self) -> dict:
        return {
            "rows_read": self.rows_read,
            "rows_kept": self.rows_kept,
            "dropped": dict(self.dropped),
            "defaulted_columns": list(self.defaulted_columns),
        }


class ContractError(ValueError):
    """The input does not satisfy the listings contract."""


def _to_bool_int(series: pd.Series) -> pd.Series:
    mapping = {
        "1": 1, "0": 0, "true": 1, "false": 0, "ja": 1, "nein": 0,
        "yes": 1, "no": 0, "y": 1, "n": 0, "": 0,
    }
    text = series.astype(str).str.strip().str.lower()
    return text.map(mapping)


def validate_listings(raw: pd.DataFrame, min_rows: int = 200) -> tuple[pd.DataFrame, LoadReport]:
    """Coerce and validate a listings frame. Returns clean rows and a report."""
    report = LoadReport(rows_read=len(raw))
    df = raw.copy()
    df.columns = [str(c).strip().lower() for c in df.columns]

    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise ContractError(f"Missing required columns: {missing}")

    for column, default in OPTIONAL_DEFAULTS.items():
        if column not in df.columns:
            df[column] = default
            report.defaulted_columns.append(column)

    # Text columns
    df["city"] = df["city"].astype(str).str.strip()
    df["state"] = df["state"].fillna("").astype(str).str.strip()
    df["postcode"] = (
        df["postcode"].fillna("").astype(str).str.strip().str.replace(r"\.0$", "", regex=True)
    )
    df["postcode"] = df["postcode"].where(~df["postcode"].str.fullmatch(r"\d{4}"), "0" + df["postcode"])
    df["property_type"] = df["property_type"].astype(str).str.strip().str.lower()
    df["condition"] = (
        df["condition"].fillna(OPTIONAL_DEFAULTS["condition"]).astype(str).str.strip().str.lower()
    )
    df.loc[df["condition"] == "", "condition"] = OPTIONAL_DEFAULTS["condition"]

    # Numbers (accept decimal commas)
    for column in ("area_m2", "rooms", "year_built", "floor", "station_km", "bathrooms", "price_eur"):
        values = df[column]
        if values.dtype == object:
            values = values.astype(str).str.strip().str.replace(",", ".", regex=False)
        df[column] = pd.to_numeric(values, errors="coerce")
    df["station_km"] = df["station_km"].fillna(OPTIONAL_DEFAULTS["station_km"])
    df["floor"] = df["floor"].fillna(OPTIONAL_DEFAULTS["floor"])
    df["bathrooms"] = df["bathrooms"].fillna(OPTIONAL_DEFAULTS["bathrooms"])
    flags = ["balcony", "garden", "kitchen", "garage"]
    for column in flags:
        df[column] = _to_bool_int(df[column].fillna(0))

    df["listing_date"] = pd.to_datetime(df["listing_date"].astype(str).str.strip(), errors="coerce", format="mixed")

    def keep(mask: pd.Series, reason: str) -> None:
        nonlocal df
        report.drop(reason, int((~mask).sum()))
        df = df[mask]

    keep(df["listing_date"].notna(), "invalid_date")
    keep(df["city"].str.len() > 0, "missing_city")
    keep(df["property_type"].isin(PROPERTY_TYPES), "unknown_property_type")
    keep(df["condition"].isin(CONDITIONS), "unknown_condition")
    keep(df[flags].notna().all(axis=1), "invalid_flag")
    numeric = ["area_m2", "rooms", "year_built", "floor", "station_km", "bathrooms", "price_eur"]
    keep(df[numeric].notna().all(axis=1) & np.isfinite(df[numeric]).all(axis=1), "missing_number")
    for column, (low, high) in BOUNDS.items():
        keep(df[column].between(low, high), f"out_of_range_{column}")
    per_m2 = df["price_eur"] / df["area_m2"]
    keep(per_m2.between(*PRICE_PER_M2_BOUNDS), "implausible_price_per_m2")

    df = df.astype({
        "rooms": int, "year_built": int, "floor": int,
        "balcony": int, "garden": int, "bathrooms": int, "kitchen": int, "garage": int,
        "area_m2": float, "station_km": float, "price_eur": float,
    })
    df = df.sort_values("listing_date", kind="stable").reset_index(drop=True)
    report.rows_kept = len(df)

    if len(df) < min_rows:
        raise ContractError(f"Only {len(df)} valid rows; at least {min_rows} are required")

    columns = list(REQUIRED_COLUMNS) + list(OPTIONAL_DEFAULTS)
    return df.loc[:, columns], report


def load_listings(path, separator: str = ",", encoding: str = "utf-8", min_rows: int = 200):
    raw = pd.read_csv(path, sep=separator, encoding=encoding, dtype={"postcode": str})
    return validate_listings(raw, min_rows=min_rows)


# ---------------------------------------------------------------------------
# Region helpers (shared by training and the API)
# ---------------------------------------------------------------------------

_UMLAUTS = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"})


def fold(text: str) -> str:
    """Lower-case ASCII form: 'München' -> 'muenchen'."""
    text = text.lower().translate(_UMLAUTS)
    text = unicodedata.normalize("NFKD", text)
    return "".join(c for c in text if not unicodedata.combining(c))


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", fold(name)).strip("-") or "region"


def city_aliases(name: str) -> list[str]:
    lower = name.lower().strip()
    candidates = [lower, fold(lower)]
    # 'Frankfurt am Main' should also match 'Frankfurt'.
    short = re.split(r"\s+(?:am|an der|an|im|in der|ob der|\()\s*", lower)[0].strip()
    if short and short != lower and len(short) >= 4:
        candidates += [short, fold(short)]
    seen: list[str] = []
    for c in candidates:
        if c and c not in seen:
            seen.append(c)
    return seen


def match_region(address: str, regions: list[dict]) -> tuple[dict | None, bool]:
    """Same rule as the frontend: alias first, then the longest postcode prefix."""
    text = address.lower()
    folded = fold(address)
    for region in regions:
        if any(alias in text or alias in folded for alias in region.get("aliases", [])):
            return region, True
    found = re.search(r"\b(\d{5})\b", text)
    if found:
        plz = found.group(1)
        best, best_length = None, 0
        for region in regions:
            for prefix in region.get("plz", []):
                if plz.startswith(prefix) and len(prefix) > best_length:
                    best, best_length = region, len(prefix)
        if best is not None:
            return best, True
    return None, False
