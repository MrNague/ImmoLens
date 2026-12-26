"""AK OGA, Immobilienmarktbericht Deutschland 2025, figures 4-55 and 4-86."""
import csv
import json
import re
from decimal import Decimal
from pathlib import Path

SOURCE = "AK OGA, Immobilienmarktbericht Deutschland 2025"
# Resale apartments (Abb_4_92) are left out: the published CSV contradicts the
# printed report. See GERMANY.md before adding the column back.
COLUMNS = {"new": "Abb_4_86", "detached": "Abb_4_55"}
ROOT = Path(__file__).resolve().parents[1]
BUNDLE = Path(__file__).with_name("atlas.json")


def region_id(raw):
    value = Decimal(str(raw).strip().replace(",", "."))
    if not value.is_finite() or not 0 < value < 10**9 or value != value.to_integral_value():
        raise ValueError(f"Invalid region ID {raw!r}")
    return str(int(value))


def band(label):
    """Inclusive minimum, exclusive maximum. None means unbounded."""
    label = " ".join(label.split())
    if m := re.fullmatch(r"(?:(\d+) )?bis unter (\d+)", label):
        low = int(m[1]) if m[1] else None
        high = int(m[2])
        if (low or 0) < high:
            return [low, high]
    if m := re.fullmatch(r"(\d+) und mehr", label):
        return [int(m[1]), None]
    raise ValueError(f"Unknown price class {label!r}")


def scale(bounds, area):
    return [None if x is None else float(Decimal(str(area)) * x) for x in bounds]


def build(folder):
    geo = json.loads((folder / "regions_2025.geojson").read_text(encoding="utf-8-sig"))
    if not geo["crs"]["properties"]["name"].endswith(":25832"):
        raise ValueError("Expected ETRS89 / UTM 32N")
    regions = {}
    points = []
    for feature in geo["features"]:
        props = feature["properties"]
        key = region_id(props["SUBKREIS_ID"])
        geometry = feature["geometry"]
        if key in regions or geometry["type"] != "MultiPolygon":
            raise ValueError(f"Unexpected feature {key}")
        # Standalone SVG uses projected metres, north up. Quantize to 100 m.
        paths = []
        for polygon in geometry["coordinates"]:
            for ring in polygon:
                xy = [(round(x / 100), -round(y / 100)) for x, y in ring]
                if len(set(xy)) < 3:
                    continue
                points.extend(xy)
                paths.append("M" + " ".join(f"{x},{y}" for x, y in xy) + "Z")
        if not paths:
            raise ValueError(f"Empty geometry {key}")
        regions[key] = dict(name=" ".join(props["SUBKREISNAME"].split()),
                            state=props["BUNDESLAND"].strip(), path="".join(paths), years={})

    with (folder / "market_data_2025.csv").open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, delimiter=";"):
            key = region_id(row["Subkr_ID"])
            region = regions[key]
            year = row["BERJ"]
            if year in region["years"] or row["B_Land_Name"] != region["state"]:
                raise ValueError(f"Inconsistent region {key} in {year}")
            region["years"][year] = {k: band(row[v]) for k, v in COLUMNS.items()}

    if len(regions) != 505 or any(set(r["years"]) != {"2023", "2024"} for r in regions.values()):
        raise ValueError("Expected 505 matched areas in both years")
    xs, ys = zip(*points)
    box = [min(xs)-20, min(ys)-20, max(xs)-min(xs)+40, max(ys)-min(ys)+40]
    return dict(source=SOURCE, viewBox=" ".join(map(str, box)), regions=regions)


if __name__ == "__main__":
    data = build(ROOT / "data/public/germany")
    BUNDLE.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
                      encoding="utf-8")
