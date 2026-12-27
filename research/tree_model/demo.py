"""Record one training run on synthetic listings for the page #/ml-demo.

The page replays the run and evaluates the exported trees in the browser; the
website never loads scikit-learn. All homes and prices are invented, so the
errors say nothing about the German market.

    python -m research.tree_model.demo
"""

from __future__ import annotations

import json
from collections import Counter
import math
from pathlib import Path

import numpy as np
import pandas as pd

from .contract import CONDITIONS, validate_listings
from .model import CATEGORICAL, FEATURES, OTHER_ID, _matrix, _month_number, _new_regressor, _regions
from .synthetic import NOISE_SIGMA, generate

FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
OUTPUT = FRONTEND / "src" / "data" / "ml-demo.json"
# The trees are a separate file because only the calculator needs them.
TREES = FRONTEND / "src" / "data" / "ml-demo-trees.json"
# Homes with the price from Python, to test the calculator against.
CHECKS = FRONTEND / "tests" / "unit" / "ml-demo-checks.json"
ROWS = 6000
TEST_SHARE = 0.2
SEED = 42
EXAMPLES = 6
# Without this rule the trees learn from noise that, say, a garage makes some homes cheaper.
NEVER_CHEAPER = ("balcony", "garden", "bathrooms", "kitchen", "garage")


def _mean_error(actual: np.ndarray, predicted: np.ndarray) -> float:
    """Mean absolute error in percent of the price, as in model._metrics."""
    return round(float(np.mean(np.abs(actual - predicted) / actual)) * 100, 2)


def lowest_possible_error(sigma: float = NOISE_SIGMA) -> float:
    """Mean error of someone who knows the price formula but not the noise.

    Prices are formula × exp(sigma × z), so this is E|1 - exp(-sigma × z)| in percent.
    """
    return round(math.exp(sigma ** 2 / 2) * math.erf(sigma / math.sqrt(2)) * 100, 2)


def _node_features() -> list[str]:
    """Names behind the feature indices of the nodes: scikit-learn puts categorical features first."""
    return [FEATURES[i] for i in CATEGORICAL] + [name for i, name in enumerate(FEATURES) if i not in CATEGORICAL]


def export_trees(model, smearing: float) -> dict:
    """The fitted model as plain numbers.

    price = exp(baseline + the leaf value of every tree) × smearing. A tree is a
    list of nodes: a number is a leaf, [feature, threshold, left, right] a question.
    A home goes left if its value is <= threshold; for a categorical feature the
    threshold is a bit mask of the codes that go left.
    """
    order = _node_features()
    trees = []
    for (tree,) in model._predictors:
        nodes = []
        for node in tree.nodes:
            if node["is_leaf"]:
                nodes.append(round(float(node["value"]), 6))
                continue
            if node["is_categorical"]:
                bits = tree.raw_left_cat_bitsets[node["bitset_idx"]]
                if bits[1:].any() or bits[0] >> 31:
                    raise RuntimeError("Too many categories for a 31-bit mask")
                threshold = int(bits[0])
            else:
                threshold = round(float(node["num_threshold"]), 4)
            nodes.append([FEATURES.index(order[node["feature_idx"]]), threshold, int(node["left"]), int(node["right"])])
        trees.append(nodes)
    return {
        "features": FEATURES,
        "categorical": CATEGORICAL,
        "baseline": float(model._baseline_prediction.ravel()[0]),
        "smearing": smearing,
        "trees": trees,
    }


def questions(model, region_names: list[str], start: pd.Timestamp) -> list[dict]:
    """The questions in the fitted trees: how many per feature, and the most common one."""
    order = _node_features()
    choices = {"condition": CONDITIONS, "region": region_names}
    found: dict[str, Counter] = {name: Counter() for name in FEATURES}
    for (tree,) in model._predictors:
        for node in tree.nodes:
            if node["is_leaf"]:
                continue
            name = order[node["feature_idx"]]
            if bool(node["is_categorical"]) != (name in choices):
                raise RuntimeError("scikit-learn changed its feature order")
            if name in choices:
                bits = tree.raw_left_cat_bitsets[node["bitset_idx"]]
                key = tuple(v for i, v in enumerate(choices[name]) if bits[i // 32] >> (i % 32) & 1)
            else:
                key = round(float(node["num_threshold"]), 2)
            found[name][key] += 1

    result = []
    for name, keys in sorted(found.items(), key=lambda item: -item[1].total()):
        if not keys:
            continue
        example = keys.most_common(1)[0][0]
        if name == "month":  # last month that answers "no"
            example = (start + pd.DateOffset(months=math.floor(example))).strftime("%Y-%m")
        result.append({"feature": name, "count": keys.total(), "example": list(example) if name in choices else example})
    return result


def record(rows: int = ROWS) -> tuple[dict, dict, list[dict]]:
    """Split, features and settings of model.train plus NEVER_CHEAPER: the run, its trees and test cases."""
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

    model = _new_regressor(SEED)
    model.set_params(monotonic_cst=[int(name in NEVER_CHEAPER) for name in FEATURES])
    model.fit(X_train, np.log(y_train))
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

    smearing = float(np.mean(np.exp(np.log(y_train) - stages[-1][0])))
    checks = [
        {"values": values.tolist(), "price": round(float(price), 2)}
        for values, price in zip(X_test[::40], np.exp(stages[-1][1][::40]) * smearing)
    ]
    # Ranges in the data; the calculator accepts nothing outside them.
    limits = {
        kind: {
            column: [float(rows[column].min()), float(rows[column].max())]
            for column in ("area_m2", "rooms", "year_built", "floor", "station_km", "bathrooms")
        }
        for kind, rows in df.groupby("property_type")
    }

    homes = df.iloc[cut + picks]
    month = df["listing_date"].dt.strftime("%Y-%m")
    run = {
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
        "questions": questions(model, [r["name"] for r in regions], start),
        "calculator": {
            # Position in the list = code in the trees.
            "regions": [r["name"] for r in regions],
            "conditions": list(CONDITIONS),
            "month": int(X[-1, FEATURES.index("month")]),
            "limits": limits,
        },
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
    return run, export_trees(model, smearing), checks


def main() -> None:
    result, trees, checks = record()
    for path, content in ((OUTPUT, result), (TREES, trees), (CHECKS, checks)):
        text = json.dumps(content, ensure_ascii=False, separators=(",", ":"))
        path.write_text(text + "\n", encoding="utf-8", newline="\n")
    print(f"{result['trees']} trees, test error {result['test_error'][-1]} %, "
          f"simple calculation {result['simple_error']} %, lowest possible {result['lowest_error']} %")


if __name__ == "__main__":
    main()
