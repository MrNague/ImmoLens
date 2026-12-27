"""Record one training run on synthetic listings for the page #/ml-demo.

The page replays this file; the website never loads scikit-learn. All homes and
prices are invented, so the errors say nothing about the German market.

    python -m research.tree_model.demo
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np

from .contract import validate_listings
from .model import OTHER_ID, _matrix, _month_number, _new_regressor, _regions
from .synthetic import NOISE_SIGMA, generate

OUTPUT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "data" / "ml-demo.json"
ROWS = 6000
TEST_SHARE = 0.2
SEED = 42
EXAMPLES = 6


def _mean_error(actual: np.ndarray, predicted: np.ndarray) -> float:
    """Mean absolute error in percent of the price, as in model._metrics."""
    return round(float(np.mean(np.abs(actual - predicted) / actual)) * 100, 2)


def lowest_possible_error(sigma: float = NOISE_SIGMA) -> float:
    """Mean error of someone who knows the price formula but not the noise.

    Prices are formula × exp(sigma × z), so this is E|1 - exp(-sigma × z)| in percent.
    """
    return round(math.exp(sigma ** 2 / 2) * math.erf(sigma / math.sqrt(2)) * 100, 2)


def record(rows: int = ROWS) -> dict:
    """Same split, features and settings as model.train, with the error after every tree."""
    df, _ = validate_listings(generate(rows=rows))
    df = df.sort_values("listing_date", kind="stable").reset_index(drop=True)
    start = df["listing_date"].min().to_period("M").to_timestamp()
    n_test = round(len(df) * TEST_SHARE)
    cut = len(df) - n_test

    regions, region_id = _regions(df, 30)
    codes = {rid: i for i, rid in enumerate([r["id"] for r in regions] + [OTHER_ID])}
    X = _matrix(df, region_id.map(codes).to_numpy(), _month_number(df["listing_date"], start))
    y = df["price_eur"].to_numpy(dtype=float)
    X_train, X_test, y_train, y_test = X[:cut], X[cut:], y[:cut], y[cut:]

    model = _new_regressor(SEED).fit(X_train, np.log(y_train))
    # Zero trees: the same typical price for every home.
    stages = [(np.full(cut, np.log(y_train).mean()), np.full(n_test, np.log(y_train).mean()))]
    stages += zip(model.staged_predict(X_train), model.staged_predict(X_test))

    # Examples spread over the test period; every third one is a house.
    is_house = (df["property_type"].to_numpy()[cut:] == "haus")
    picks = np.array([
        position + np.argmax(is_house[position:] == (i % 3 == 1))
        for i, position in enumerate(np.linspace(0, n_test * 0.95, EXAMPLES).astype(int))
    ])
    train_error, test_error, example_prices = [], [], []
    for log_train, log_test in stages:
        # Undoes the bias of the logarithm, as in model._Fitted.
        smearing = float(np.mean(np.exp(np.log(y_train) - log_train)))
        predicted = np.exp(log_test) * smearing
        train_error.append(_mean_error(y_train, np.exp(log_train) * smearing))
        test_error.append(_mean_error(y_test, predicted))
        example_prices.append(predicted[picks])

    # The simple calculation: median price per m² of the region × floor area.
    per_m2 = df["price_eur"] / df["area_m2"]
    medians = per_m2[:cut].groupby(region_id[:cut]).median()
    simple = region_id[cut:].map(medians).fillna(per_m2[:cut].median()).to_numpy() * df["area_m2"].to_numpy()[cut:]

    homes = df.iloc[cut + picks]
    month = df["listing_date"].dt.strftime("%Y-%m")
    return {
        "data_mode": "synthetic",
        "rows": len(df),
        "train_rows": cut,
        "test_rows": n_test,
        "regions": len(regions),
        "first_month": month.iloc[0],
        "last_month": month.iloc[-1],
        "test_from": month.iloc[cut],
        "noise": NOISE_SIGMA,
        "trees": len(stages) - 1,
        "train_error": train_error,
        "test_error": test_error,
        "simple_error": _mean_error(y_test, simple),
        "lowest_error": lowest_possible_error(),
        "homes": [
            {
                "region": home.city,
                "type": home.property_type,
                "area": int(home.area_m2),
                "year": int(home.year_built),
                "condition": home.condition,
                "month": home.listing_date.strftime("%Y-%m"),
                "price": int(home.price_eur),
                "estimates": [int(round(prices[i], -2)) for prices in example_prices],
            }
            for i, home in enumerate(homes.itertuples())
        ],
    }


def main() -> None:
    result = record()
    text = json.dumps(result, ensure_ascii=False, separators=(",", ":"))
    OUTPUT.write_text(text + "\n", encoding="utf-8", newline="\n")
    print(f"{result['trees']} trees, test error {result['test_error'][-1]} %, "
          f"simple calculation {result['simple_error']} %, lowest possible {result['lowest_error']} %")


if __name__ == "__main__":
    main()
