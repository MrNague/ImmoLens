import csv
import json
from pathlib import Path
import subprocess
import sys

import joblib
import pandas as pd

from scripts.train_local import main, split_rows


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "train_local.py"


def test_local_cli_uses_only_selected_columns_and_prints_no_records(tmp_path, monkeypatch, capsys):
    source = tmp_path / "input.csv"
    output = tmp_path / "run"
    with source.open("w", newline="", encoding="utf-8-sig") as file:
        writer = csv.writer(file, delimiter=";")
        writer.writerow(["prix", "surface utile", "ville", "private_note", "date"])
        for i in range(60):
            writer.writerow([
                100_000 + i * 2_500, f"{40 + i},5",
                "TRAIN_ONLY_VALUE" if i < 48 else "TEST_ONLY_VALUE",
                "PRIVATE_ROW", f"2025-{1 + i // 15:02d}-{1 + i % 15:02d}",
            ])

    command = [sys.executable, str(SCRIPT), "--csv", str(source), "--separator", ";"]
    with monkeypatch.context() as patch:
        patch.setattr(sys, "argv", command[1:] + ["--columns"])
        main()
    header = capsys.readouterr()
    assert json.loads(header.out) == ["prix", "surface utile", "ville", "private_note", "date"]

    result = subprocess.run(command + [
        "--decimal", ",", "--target", "prix", "--price-kind", "sale",
        "--numeric", "surface utile", "--categorical", "ville",
        "--date-column", "date", "--output", str(output),
    ], capture_output=True, text=True, check=True)
    report = json.loads(result.stdout)
    assert report == json.loads((output / "metrics.json").read_text())
    assert report["rows"] == {"train": 36, "validation": 12, "test": 12}
    assert report["price_kind"] == "sale"
    assert report["test_model"]["mae_eur"] > 0
    assert "PRIVATE_ROW" not in result.stdout + result.stderr + header.out + header.err

    pipeline = joblib.load(output / "model.joblib")
    encoder = pipeline.named_steps["columntransformer"].named_transformers_[
        "categorical"
    ].named_steps["onehotencoder"]
    assert encoder.categories_[0].tolist() == ["TRAIN_ONLY_VALUE"]
    assert list(pipeline.feature_names_in_) == ["surface utile", "ville"]


def test_group_split_keeps_each_property_in_one_partition():
    from argparse import Namespace

    data = pd.DataFrame({"id": [str(i // 3) for i in range(60)]})
    args = Namespace(date_column=None, group_column="id", seed=42)
    partitions = split_rows(data, args)
    train, validation, test = [set(data.iloc[rows]["id"]) for rows in partitions]
    assert train.isdisjoint(validation | test)
    assert validation.isdisjoint(test)
    assert train | validation | test == set(data["id"])
