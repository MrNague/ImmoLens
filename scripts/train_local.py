"""Train and evaluate an ImmoLens candidate from a local CSV."""

import argparse
import csv
import json
from pathlib import Path
import tempfile

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.model_selection import GroupShuffleSplit, train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder


class InputError(Exception):
    """An error message that can be printed without revealing data values."""


def read_header(args):
    with args.csv.open(encoding=args.encoding, newline="") as stream:
        return next(csv.reader(stream, delimiter=args.separator, strict=True), [])


def split_rows(data, args):
    rows = np.arange(len(data))
    if args.date_column:
        dates = pd.to_datetime(
            data[args.date_column], format="%Y-%m-%d", errors="coerce"
        )
        if dates.isna().any():
            raise InputError("The date column must contain dates in YYYY-MM-DD format.")
        days = pd.Index(dates.unique()).sort_values()
        if len(days) < 3:
            raise InputError("A chronological split needs at least three distinct dates.")
        first = max(1, int(len(days) * 0.6))
        second = min(len(days) - 1, max(first + 1, int(len(days) * 0.8)))
        return (
            rows[dates < days[first]],
            rows[(dates >= days[first]) & (dates < days[second])],
            rows[dates >= days[second]],
        )

    if args.group_column:
        groups = data[args.group_column]
        if groups.isna().any() or groups.nunique() < 3:
            raise InputError("A grouped split needs at least three distinct non-empty identifiers.")
        keep, test = next(
            GroupShuffleSplit(test_size=0.2, random_state=args.seed).split(
                rows, groups=groups
            )
        )
        train, validation = next(
            GroupShuffleSplit(test_size=0.25, random_state=args.seed).split(
                keep, groups=groups.iloc[keep]
            )
        )
        return keep[train], keep[validation], test

    keep, test = train_test_split(rows, test_size=0.2, random_state=args.seed)
    train, validation = train_test_split(keep, test_size=0.25, random_state=args.seed)
    return train, validation, test


def read_data(args, header):
    features = args.numeric + args.categorical
    if not features or not args.target or not args.price_kind or not args.output:
        raise InputError("Specify --target, --price-kind, --output and at least one feature.")
    columns = features + [args.target]
    split_column = args.date_column or args.group_column
    if split_column:
        columns.append(split_column)
    if len(set(columns)) != len(columns):
        raise InputError("Each selected column must have a distinct role.")
    if any(header.count(column) != 1 for column in columns):
        raise InputError("A selected column is missing or repeated. Use --columns to check the header.")

    data = pd.read_csv(
        args.csv, sep=args.separator, encoding=args.encoding, usecols=columns,
        dtype=str, keep_default_na=False, na_values=[""],
    )
    for column in columns:
        data[column] = data[column].str.strip().replace("", np.nan)
    for position, column in enumerate(args.numeric + [args.target], start=1):
        values = data[column]
        if args.decimal == ",":
            values = values.str.replace(",", ".", regex=False)
        numeric = pd.to_numeric(values, errors="coerce")
        if (values.notna() & ~np.isfinite(numeric)).any():
            raise InputError(f"Numeric input {position} contains invalid values. Check the decimal separator.")
        data[column] = numeric
    if data[args.target].isna().any() or (data[args.target] <= 0).any():
        raise InputError("The target must contain a positive EUR amount on every row.")
    data = data.drop_duplicates().reset_index(drop=True)
    if len(data) < 10:
        raise InputError("At least ten distinct usable rows are required.")
    return data


def make_model(args, depth):
    preprocessing = ColumnTransformer([
        ("numeric", SimpleImputer(strategy="median", keep_empty_features=True), args.numeric),
        ("categorical", make_pipeline(
            SimpleImputer(strategy="constant", fill_value="", keep_empty_features=True),
            OneHotEncoder(handle_unknown="ignore"),
        ), args.categorical),
    ])
    forest = RandomForestRegressor(
        n_estimators=100, max_depth=depth, min_samples_leaf=2,
        random_state=args.seed, n_jobs=1,
    )
    return make_pipeline(preprocessing, forest)


def evaluate(model, features, target):
    prediction = model.predict(features)
    return {
        "mae_eur": round(float(mean_absolute_error(target, prediction)), 2),
        "rmse_eur": round(float(root_mean_squared_error(target, prediction)), 2),
    }


def train(args, header):
    if args.output and args.output.exists():
        raise InputError("Choose a new output directory for this run.")
    data = read_data(args, header)
    train_rows, validation_rows, test_rows = split_rows(data, args)
    if min(map(len, (train_rows, validation_rows, test_rows))) < 2:
        raise InputError("Each split needs at least two rows. Check the split column or use more data.")

    features = data[args.numeric + args.categorical]
    target = data[args.target]
    validation_scores = {}
    for depth in (6, 12):
        candidate = make_model(args, depth)
        candidate.fit(features.iloc[train_rows], target.iloc[train_rows])
        prediction = candidate.predict(features.iloc[validation_rows])
        validation_scores[depth] = float(
            mean_absolute_error(target.iloc[validation_rows], prediction)
        )
    best_depth = min(validation_scores, key=validation_scores.__getitem__)

    fit_rows = np.concatenate((train_rows, validation_rows))
    model = make_model(args, best_depth)
    model.fit(features.iloc[fit_rows], target.iloc[fit_rows])
    baseline = DummyRegressor(strategy="median")
    baseline.fit(features.iloc[fit_rows], target.iloc[fit_rows])
    report = {
        "price_kind": args.price_kind,
        "split": "chronological" if args.date_column else "grouped" if args.group_column else "random",
        "seed": args.seed,
        "rows": {
            "train": len(train_rows), "validation": len(validation_rows), "test": len(test_rows),
        },
        "validation_mae_eur_by_depth": {
            depth: round(mae, 2) for depth, mae in validation_scores.items()
        },
        "selected_max_depth": best_depth,
        "test_model": evaluate(model, features.iloc[test_rows], target.iloc[test_rows]),
        "test_median_baseline": evaluate(baseline, features.iloc[test_rows], target.iloc[test_rows]),
        "sklearn_version": sklearn.__version__,
    }
    encoded_report = json.dumps(report, indent=2)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output.parent) as stage:
        temporary = Path(stage)
        joblib.dump(model, temporary / "model.joblib")
        (temporary / "metrics.json").write_text(encoded_report + "\n", encoding="utf-8")
        args.output.mkdir()
        (temporary / "model.joblib").replace(args.output / "model.joblib")
        (temporary / "metrics.json").replace(args.output / "metrics.json")
    print(encoded_report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--csv", type=Path, required=True)
    parser.add_argument("--columns", action="store_true", help="Print column names only.")
    parser.add_argument("--separator", default=",")
    parser.add_argument("--decimal", choices=(".", ","), default=".")
    parser.add_argument("--encoding", default="utf-8-sig")
    parser.add_argument("--target")
    parser.add_argument("--price-kind", choices=("asking", "sale"))
    parser.add_argument("--numeric", nargs="+", default=[])
    parser.add_argument("--categorical", nargs="+", default=[])
    split = parser.add_mutually_exclusive_group()
    split.add_argument("--date-column", help="Split by dates in YYYY-MM-DD format.")
    split.add_argument("--group-column", help="Keep each property ID entirely in one split.")
    parser.add_argument("--output", type=Path)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    try:
        if len(args.separator) != 1:
            raise InputError("The CSV separator must be one character.")
        if not 0 <= args.seed < 2**32:
            raise InputError("The seed must be between 0 and 4294967295.")
        header = read_header(args)
        if not header:
            raise InputError("The CSV has no header.")
        if args.columns:
            print(json.dumps(header, ensure_ascii=True, indent=2))
        else:
            train(args, header)
    except InputError as error:
        parser.exit(2, f"{error}\n")
    except (OSError, UnicodeError, LookupError, csv.Error, ValueError):
        parser.exit(2, "Could not read the CSV, train, or save the model. Check the format and local paths.\n")


if __name__ == "__main__":
    main()
