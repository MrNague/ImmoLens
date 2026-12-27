"""Training, market snapshot and estimation on contract listings.

Model: gradient-boosted trees on log(price) with property features, region
and month. From the fitted model we derive, per region,

* a monthly price index (partial dependence on the month, 1.0 = reference month),
* a reference price per m² (reference flat at the reference month),
* median observed price per m² by property type (index-adjusted),

and every estimate is decomposed as
    base (reference price/m² × area) × feature factors × market factor
so the frontend can show exactly where a value comes from.
"""

from __future__ import annotations

from datetime import date, datetime, timezone
import hashlib
import io
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from immolens_market import CONTRACT_VERSION

from .contract import CONDITIONS, DATA_MODES, PRICE_KINDS, city_aliases, match_region, slugify


NATIONAL_ID = "de"
OTHER_ID = "__other__"
FEATURES = ["area_m2", "rooms", "year_built", "condition", "floor", "balcony", "garden", "station_km", "bathrooms", "kitchen", "garage", "is_haus", "month", "region"]
CATEGORICAL = [FEATURES.index("condition"), FEATURES.index("region")]
FACTOR_KEYS = ["size", "type", "age", "condition", "rooms", "floor", "balcony", "garden", "station", "bathrooms", "kitchen", "garage"]

# Reference flat that the price per m² and the factors are relative to.
REFERENCE = {
    "property_type": "wohnung", "area_m2": 85.0, "rooms": 3, "year_built": 1990,
    "condition": "gepflegt", "floor": 1, "balcony": 0, "garden": 0, "station_km": 1.0,
    "bathrooms": 1, "kitchen": 0, "garage": 0,
}

# Inputs the form asks for. One that never varies in the training data has no
# effect on the model; the market lists it under fixed_inputs so the frontend
# can hide it, and estimates use the one value the model has seen.
FORM_INPUTS = ["property_type", "condition", "floor", "balcony", "garden", "station_km", "bathrooms", "kitchen", "garage"]

BUNDLE_MODEL = "model.joblib"
BUNDLE_MARKET = "market.json"
BUNDLE_METADATA = "metadata.json"


class BundleError(ValueError):
    """The model bundle is missing, incompatible or tampered with."""


def _month_number(dates: pd.Series, start: pd.Timestamp) -> np.ndarray:
    return ((dates.dt.year - start.year) * 12 + (dates.dt.month - start.month)).to_numpy()


def _matrix(rows: pd.DataFrame, region_code: np.ndarray, month: np.ndarray) -> np.ndarray:
    condition = rows["condition"].map({c: i for i, c in enumerate(CONDITIONS)}).to_numpy(dtype=float)
    return np.column_stack([
        rows["area_m2"].to_numpy(dtype=float),
        rows["rooms"].to_numpy(dtype=float),
        rows["year_built"].to_numpy(dtype=float),
        condition,
        rows["floor"].to_numpy(dtype=float),
        rows["balcony"].to_numpy(dtype=float),
        rows["garden"].to_numpy(dtype=float),
        rows["station_km"].to_numpy(dtype=float),
        rows["bathrooms"].to_numpy(dtype=float),
        rows["kitchen"].to_numpy(dtype=float),
        rows["garage"].to_numpy(dtype=float),
        (rows["property_type"] == "haus").to_numpy(dtype=float),
        np.asarray(month, dtype=float),
        np.asarray(region_code, dtype=float),
    ])


def _new_regressor(seed: int) -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(
        max_iter=400,
        learning_rate=0.08,
        early_stopping=True,
        validation_fraction=0.1,
        n_iter_no_change=20,
        max_leaf_nodes=31,
        min_samples_leaf=20,
        l2_regularization=1.0,
        categorical_features=CATEGORICAL,
        random_state=seed,
    )


class _Fitted:
    """Regressor on log price plus the smearing factor to undo the log."""

    def __init__(self, regressor, smearing: float):
        self.regressor = regressor
        self.smearing = smearing

    @classmethod
    def fit(cls, X: np.ndarray, y: np.ndarray, seed: int) -> "_Fitted":
        regressor = _new_regressor(seed).fit(X, np.log(y))
        residual = np.log(y) - regressor.predict(X)
        return cls(regressor, float(np.mean(np.exp(residual))))

    def predict(self, X: np.ndarray) -> np.ndarray:
        return np.exp(self.regressor.predict(X)) * self.smearing


# ---------------------------------------------------------------------------
# Training
# ---------------------------------------------------------------------------

def _regions(df: pd.DataFrame, min_listings: int, max_regions: int = 200) -> tuple[list[dict], pd.Series]:
    """Group listings by city; small cities are pooled into OTHER_ID."""
    slug = df["city"].map(slugify)
    counts = slug.value_counts()
    named = [s for s in counts.index if counts[s] >= min_listings][:max_regions]
    region_id = slug.where(slug.isin(named), OTHER_ID)

    # Each 3-digit postcode prefix goes to the region with most listings there.
    def ownership(prefix: pd.Series) -> pd.DataFrame:
        counts = (
            pd.DataFrame({"prefix": prefix, "region": region_id})
            .dropna()
            .query("region != @OTHER_ID")
            .value_counts()
            .reset_index()
        )
        shared = counts["prefix"].duplicated(keep=False)
        return counts.drop_duplicates("prefix"), set(counts.loc[shared, "prefix"])

    owners, shared = ownership(df["postcode"].str.extract(r"^(\d{3})", expand=False))
    full = df["postcode"].where(df["postcode"].str.fullmatch(r"\d{5}"))
    # Where several regions share a 3-digit prefix, full postcodes disambiguate.
    full_owners, _ = ownership(full.where(full.str[:3].isin(shared)))
    owners = pd.concat([owners[~owners["prefix"].isin(shared)], full_owners])

    regions = []
    for rid in named:
        rows = df[region_id == rid]
        name = rows["city"].mode().iat[0]
        states = rows["state"][rows["state"] != ""]
        aliases: list[str] = []
        for spelling in rows["city"].unique():
            for alias in city_aliases(spelling):
                if alias not in aliases:
                    aliases.append(alias)
        regions.append({
            "id": rid,
            "name": name,
            "state": states.mode().iat[0] if len(states) else "",
            "aliases": aliases,
            "plz": sorted(owners.loc[owners["region"] == rid, "prefix"].tolist()),
            "listings": int(len(rows)),
        })
    return regions, region_id


def _metrics(actual: np.ndarray, predicted: np.ndarray) -> dict:
    ratio = actual / predicted
    return {
        "r2": float(r2_score(actual, predicted)),
        "mae": float(mean_absolute_error(actual, predicted)),
        "rmse": float(np.sqrt(mean_squared_error(actual, predicted))),
        "mape": float(np.mean(np.abs(actual - predicted) / actual)),
        "ratio_low": float(np.quantile(ratio, 0.1)),
        "ratio_high": float(np.quantile(ratio, 0.9)),
    }


def train(
    df: pd.DataFrame,
    *,
    data_mode: str,
    source: dict,
    seed: int = 42,
    min_region_listings: int = 30,
    test_share: float = 0.2,
    load_report: dict | None = None,
    market_name: str = "Deutschland",
    currency: str = "EUR",
) -> tuple[_Fitted, dict, dict]:
    """Fit the model on contract listings; return (model, market, metadata)."""
    if data_mode not in DATA_MODES:
        raise ValueError(f"data_mode must be one of {DATA_MODES}")
    if source.get("price_kind") not in PRICE_KINDS:
        raise ValueError(f"price_kind must be one of {PRICE_KINDS}")
    if data_mode == "public" and not (source.get("name") and source.get("license")):
        raise ValueError("Public data needs a source name and a license")
    if not (len(currency) == 3 and currency.isalpha() and currency.isupper()):
        raise ValueError("currency must be an ISO 4217 code such as EUR")

    df = df.sort_values("listing_date", kind="stable").reset_index(drop=True)
    start = df["listing_date"].min().to_period("M").to_timestamp()
    month = _month_number(df["listing_date"], start)
    months = int(month.max()) + 1
    ref_month = months - 1

    regions, region_id = _regions(df, min_region_listings)
    codes = [r["id"] for r in regions] + [OTHER_ID]
    region_code = region_id.map({rid: i for i, rid in enumerate(codes)}).to_numpy()
    X = _matrix(df, region_code, month)
    y = df["price_eur"].to_numpy(dtype=float)

    # Hold-out: the most recent listings (chronological) when the data spans a
    # year or more, otherwise a seeded random split.
    n_test = max(1, int(round(len(df) * test_share)))
    if months >= 12:
        split = "chronological"
        test_idx = np.arange(len(df) - n_test, len(df))
    else:
        split = "random"
        test_idx = np.random.default_rng(seed).choice(len(df), n_test, replace=False)
    train_mask = np.ones(len(df), dtype=bool)
    train_mask[test_idx] = False

    holdout = _Fitted.fit(X[train_mask], y[train_mask], seed)
    metrics = _metrics(y[~train_mask], holdout.predict(X[~train_mask]))

    # Naive baseline: median price/m² of the region in the training rows × area.
    train_rows = df[train_mask].assign(region=region_id[train_mask].to_numpy())
    per_m2 = (train_rows["price_eur"] / train_rows["area_m2"]).groupby(train_rows["region"]).median()
    overall = float((train_rows["price_eur"] / train_rows["area_m2"]).median())
    baseline = region_id[~train_mask].map(per_m2).fillna(overall).to_numpy() * df.loc[~train_mask, "area_m2"].to_numpy()
    metrics["baseline_mae"] = float(mean_absolute_error(y[~train_mask], baseline))
    metrics["train_size"] = int(train_mask.sum())
    metrics["test_size"] = int((~train_mask).sum())
    metrics["split"] = split

    model = _Fitted.fit(X, y, seed)

    # Monthly index per region: partial dependence on the month.
    rng = np.random.default_rng(seed)
    indices: dict[str, np.ndarray] = {}
    for code, rid in enumerate(codes):
        members = np.flatnonzero(region_code == code)
        if len(members) == 0:
            continue
        sample = df.iloc[rng.choice(members, min(len(members), 80), replace=False)]
        grid = np.repeat(np.arange(months), len(sample))
        tiled = sample.iloc[np.tile(np.arange(len(sample)), months)]
        pred = model.predict(_matrix(tiled, np.full(len(grid), code), grid)).reshape(months, len(sample))
        curve = np.median(np.log(pred / pred[ref_month]), axis=1)
        curve = pd.Series(curve).rolling(3, center=True, min_periods=1).mean().to_numpy()
        indices[rid] = np.exp(curve - curve[ref_month])

    weights = {rid: int((region_id == rid).sum()) for rid in indices}
    total = sum(weights.values())
    national_index = sum(indices[rid] * w for rid, w in weights.items()) / total

    reference = pd.DataFrame([REFERENCE])

    def reference_per_m2(code: int) -> float:
        return float(model.predict(_matrix(reference, [code], [ref_month]))[0]) / REFERENCE["area_m2"]

    def medians(mask: np.ndarray, index_of_row: np.ndarray) -> dict:
        out = {}
        rows = df[mask]
        adjusted = rows["price_eur"].to_numpy() / rows["area_m2"].to_numpy() / index_of_row[mask]
        for ptype in ("wohnung", "haus"):
            values = adjusted[(rows["property_type"] == "haus").to_numpy() == (ptype == "haus")]
            out[ptype] = float(np.median(values)) if len(values) >= 5 else None
        return out

    row_index = np.array([indices[rid][m] for rid, m in zip(region_id, month)])

    market_regions = []
    for code, region in enumerate(regions):
        market_regions.append({
            **region,
            "price_per_m2": round(reference_per_m2(code), 2),
            "median_per_m2": medians((region_id == region["id"]).to_numpy(), row_index),
            "index": [round(float(v), 5) for v in indices[region["id"]]],
        })
    national_per_m2 = sum(reference_per_m2(code) * weights.get(rid, 0) for code, rid in enumerate(codes)) / total

    period_end = start + pd.DateOffset(months=ref_month)
    # .tolist() turns numpy scalars into plain Python values for JSON.
    fixed_inputs = {column: df[column].head(1).tolist()[0] for column in FORM_INPUTS if df[column].nunique() == 1}
    market = {
        "contract_version": CONTRACT_VERSION,
        "model_id": "",  # filled in by save_bundle
        "data_mode": data_mode,
        "source": source,
        "currency": currency,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "dataset": {
            "size": int(len(df)),
            "cities": int(df["city"].map(slugify).nunique()),
            "period_start": start.strftime("%Y-%m"),
            "period_end": period_end.strftime("%Y-%m"),
        },
        "metrics": metrics,
        "index_start": start.strftime("%Y-%m"),
        "reference_month": ref_month,
        "reference_property": REFERENCE,
        "coverage": {
            "area_m2": [float(df["area_m2"].quantile(0.01)), float(df["area_m2"].quantile(0.99))],
            "year_built": [int(df["year_built"].quantile(0.01)), int(df["year_built"].quantile(0.99))],
        },
        "fixed_inputs": fixed_inputs,
        "national": {
            "id": NATIONAL_ID,
            "name": market_name,
            "state": "",
            "aliases": [],
            "plz": [],
            "listings": int(len(df)),
            "price_per_m2": round(float(national_per_m2), 2),
            "median_per_m2": medians(np.ones(len(df), dtype=bool), row_index),
            "index": [round(float(v), 5) for v in national_index],
        },
        "regions": market_regions,
    }
    metadata = {
        "contract_version": CONTRACT_VERSION,
        "data_mode": data_mode,
        "source": source,
        "seed": seed,
        "min_region_listings": min_region_listings,
        "region_codes": codes,
        "region_weights": weights,
        "load_report": load_report or {},
    }
    return model, market, metadata


# ---------------------------------------------------------------------------
# Bundle
# ---------------------------------------------------------------------------

def save_bundle(model: _Fitted, market: dict, metadata: dict, output_dir) -> dict:
    output = Path(output_dir)
    output.mkdir(parents=True, exist_ok=True)

    buffer = io.BytesIO()
    joblib.dump({"regressor": model.regressor, "smearing": model.smearing}, buffer)
    payload = buffer.getvalue()
    checksum = hashlib.sha256(payload).hexdigest()
    model_id = f"{metadata['data_mode']}-hgb-{checksum[:12]}"

    market = {**market, "model_id": model_id}
    metadata = {
        **metadata,
        "model_id": model_id,
        "model_sha256": checksum,
        "sklearn_version": sklearn.__version__,
        "features": FEATURES,
    }

    for name, content in (
        (BUNDLE_MODEL, payload),
        (BUNDLE_MARKET, json.dumps(market, ensure_ascii=False, indent=1).encode("utf-8")),
        (BUNDLE_METADATA, json.dumps(metadata, ensure_ascii=False, indent=2).encode("utf-8")),
    ):
        temporary = output / f"{name}.tmp"
        temporary.write_bytes(content)
        temporary.replace(output / name)
    return metadata


class MarketModel:
    """A loaded bundle that answers estimates in the contract format."""

    def __init__(self, model: _Fitted, market: dict, metadata: dict):
        self.model = model
        self.market = market
        self.metadata = metadata
        self.codes: list[str] = metadata["region_codes"]
        self.weights: dict[str, int] = metadata["region_weights"]

    @classmethod
    def load(cls, directory) -> "MarketModel":
        directory = Path(directory)
        try:
            metadata = json.loads((directory / BUNDLE_METADATA).read_text(encoding="utf-8"))
            market = json.loads((directory / BUNDLE_MARKET).read_text(encoding="utf-8"))
            payload = (directory / BUNDLE_MODEL).read_bytes()
        except FileNotFoundError as error:
            raise BundleError(f"Incomplete bundle: {error.filename}") from error

        if metadata.get("contract_version") != CONTRACT_VERSION or market.get("contract_version") != CONTRACT_VERSION:
            raise BundleError("Incompatible contract version; retrain the model")
        if metadata.get("sklearn_version") != sklearn.__version__:
            raise BundleError("Incompatible sklearn version; retrain the model")
        if metadata.get("data_mode") not in DATA_MODES or market.get("data_mode") != metadata.get("data_mode"):
            raise BundleError("Unknown or inconsistent data mode")
        if metadata["data_mode"] == "public" and not (metadata["source"].get("name") and metadata["source"].get("license")):
            raise BundleError("Public bundle without source attribution")
        if hashlib.sha256(payload).hexdigest() != metadata.get("model_sha256"):
            raise BundleError("Model checksum mismatch; retrain the model")
        if market.get("model_id") != metadata.get("model_id"):
            raise BundleError("Market snapshot does not belong to this model")

        # Only artifacts produced locally by train.py are loaded (checksum above).
        stored = joblib.load(io.BytesIO(payload))
        return cls(_Fitted(stored["regressor"], stored["smearing"]), market, metadata)

    # -- helpers -----------------------------------------------------------

    def month_index(self, when: date) -> int:
        start = pd.Timestamp(self.market["index_start"] + "-01")
        months = (when.year - start.year) * 12 + (when.month - start.month)
        return int(np.clip(months, 0, len(self.market["national"]["index"]) - 1))

    def _predict(self, rows: pd.DataFrame, region_id: str) -> np.ndarray:
        """Price at the reference month; the national value is a listing-weighted mean."""
        ref = self.market["reference_month"]
        month = np.full(len(rows), ref)
        if region_id != NATIONAL_ID:
            code = self.codes.index(region_id)
            return self.model.predict(_matrix(rows, np.full(len(rows), code), month))
        # One batched prediction over all regions, then a listing-weighted mean.
        codes = [code for code, rid in enumerate(self.codes) if self.weights.get(rid, 0)]
        weights = np.array([self.weights[self.codes[code]] for code in codes], dtype=float)
        tiled = rows.iloc[np.tile(np.arange(len(rows)), len(codes))]
        X = _matrix(tiled, np.repeat(codes, len(rows)), np.tile(month, len(codes)))
        values = self.model.predict(X).reshape(len(codes), len(rows))
        return weights @ values / weights.sum()

    def estimate(self, prop: dict, valuation_date: date) -> dict:
        prop = {**prop, **self.market.get("fixed_inputs", {})}
        region, matched = match_region(prop.get("address", ""), self.market["regions"])
        if region is None:
            region = self.market["national"]

        # States from the reference flat to the input, one feature at a time,
        # so base × factors reproduces the model value exactly.
        state = dict(REFERENCE)
        steps = []
        state.update(area_m2=float(prop["area_m2"]), rooms=max(1, round(prop["area_m2"] / 28)))
        steps.append(("size", dict(state)))
        state.update(property_type=prop["property_type"], floor=0 if prop["property_type"] == "haus" else state["floor"])
        steps.append(("type", dict(state)))
        state.update(year_built=int(prop["year_built"]))
        steps.append(("age", dict(state)))
        state.update(condition=prop["condition"])
        steps.append(("condition", dict(state)))
        state.update(rooms=int(prop["rooms"]))
        steps.append(("rooms", dict(state)))
        state.update(floor=int(prop["floor"]) if prop["property_type"] != "haus" else 0)
        steps.append(("floor", dict(state)))
        state.update(balcony=int(bool(prop["balcony"])))
        steps.append(("balcony", dict(state)))
        state.update(garden=int(bool(prop["garden"])))
        steps.append(("garden", dict(state)))
        state.update(station_km=float(prop["station_km"]))
        steps.append(("station", dict(state)))
        # Added later than the other inputs, so callers may leave them out.
        state.update(bathrooms=int(prop.get("bathrooms", REFERENCE["bathrooms"])))
        steps.append(("bathrooms", dict(state)))
        state.update(kitchen=int(bool(prop.get("kitchen", REFERENCE["kitchen"]))))
        steps.append(("kitchen", dict(state)))
        state.update(garage=int(bool(prop.get("garage", REFERENCE["garage"]))))
        steps.append(("garage", dict(state)))

        values = self._predict(pd.DataFrame([s for _, s in steps]), region["id"])
        base = region["price_per_m2"] * float(prop["area_m2"])
        factors = []
        previous = base
        for (key, _), value in zip(steps, values):
            factors.append({"key": key, "factor": float(value / previous)})
            previous = value
        hedonic = float(values[-1])

        month = self.month_index(valuation_date)
        market_factor = float(region["index"][month])
        price = hedonic * market_factor
        metrics = self.market["metrics"]

        warnings = []
        if self.market["data_mode"] == "synthetic":
            warnings.append("SYNTHETIC_DATA")
        if not matched:
            warnings.append("REGION_NOT_RECOGNIZED")
        area_low, area_high = self.market["coverage"]["area_m2"]
        year_low, year_high = self.market["coverage"]["year_built"]
        if not (area_low <= prop["area_m2"] <= area_high and year_low <= prop["year_built"] <= year_high):
            warnings.append("OUTSIDE_TRAINING_RANGE")
        start = pd.Timestamp(self.market["index_start"] + "-01")
        last = start + pd.DateOffset(months=len(region["index"]) - 1)
        if (valuation_date.year, valuation_date.month) > (last.year, last.month):
            warnings.append("VALUATION_AFTER_DATA_PERIOD")

        return {
            "price": round(price, 2),
            "price_per_m2": round(price / float(prop["area_m2"]), 2),
            "low": round(price * metrics["ratio_low"], 2),
            "high": round(price * metrics["ratio_high"], 2),
            "region_id": region["id"],
            "region_matched": matched,
            "valuation_date": valuation_date.isoformat(),
            "base_price": round(base, 2),
            "factors": factors,
            "market_factor": market_factor,
            "model_id": self.market["model_id"],
            "data_mode": self.market["data_mode"],
            "warnings": warnings,
        }
