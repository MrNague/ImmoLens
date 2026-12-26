"""Adapter: FHFA House Price Index files -> compact price-index CSV for one market.

The FHFA all-transactions indexes track how prices of the same houses change over
time. ImmoLens uses them to carry an estimate from the end of the sales data to
today (observed movement), and to measure the long-run growth rate the forecast
fades towards. They never enter the price model itself.

Inputs (https://www.fhfa.gov/data/hpi/datasets):
    hpi_at_zip5.xlsx    annual, five-digit ZIP codes
    hpi_at_county.xlsx  annual, counties (FIPS code)
    hpi_master.csv      quarterly, metro areas (all-transactions flavour)

Output columns: kind (zip | county | msa), series, year, quarter (0 = annual), hpi.

    python -m research.tree_model.adapters.fhfa_hpi --fips 53033 --msa 42644 --zip-prefix 980 981
"""

from __future__ import annotations

import argparse
from pathlib import Path

import pandas as pd

SOURCE_NAME = "FHFA House Price Index (all-transactions)"
SOURCE_URL = "https://www.fhfa.gov/data/hpi/datasets"


def _excel_table(path: str | Path, first_column: str) -> pd.DataFrame:
    """FHFA workbooks start with a few lines of notes; the table starts at `first_column`."""
    head = pd.read_excel(path, header=None, nrows=30, dtype=str)
    row = head.index[head[0].astype(str).str.strip() == first_column][0]
    return pd.read_excel(path, header=row, dtype=str)


def read_zip5(path: str | Path, prefixes: list[str]) -> pd.DataFrame:
    table = _excel_table(path, "Five-Digit ZIP Code")
    table["zip"] = table["Five-Digit ZIP Code"].str.strip().str.zfill(5)
    table = table[table["zip"].str.startswith(tuple(prefixes))]
    return pd.DataFrame({
        "kind": "zip",
        "series": table["zip"],
        "year": table["Year"].astype(int),
        "quarter": 0,
        "hpi": pd.to_numeric(table["HPI"], errors="coerce"),
    })


def read_county(path: str | Path, fips: str) -> pd.DataFrame:
    table = _excel_table(path, "State")
    table = table[table["FIPS code"].str.strip().str.zfill(5) == fips]
    return pd.DataFrame({
        "kind": "county",
        "series": fips,
        "year": table["Year"].astype(int),
        "quarter": 0,
        "hpi": pd.to_numeric(table["HPI"], errors="coerce"),
    })


def read_msa(path: str | Path, msa: str) -> pd.DataFrame:
    table = pd.read_csv(path, dtype=str)
    table = table[
        (table["place_id"] == msa)
        & (table["hpi_flavor"] == "all-transactions")
        & (table["frequency"] == "quarterly")
    ]
    return pd.DataFrame({
        "kind": "msa",
        "series": msa,
        "year": table["yr"].astype(int),
        "quarter": table["period"].astype(int),
        "hpi": pd.to_numeric(table["index_nsa"], errors="coerce"),
    })


def extract(zip5: str, county: str, master: str, fips: str, msa: str, prefixes: list[str]) -> pd.DataFrame:
    frames = [read_zip5(zip5, prefixes), read_county(county, fips), read_msa(master, msa)]
    out = pd.concat(frames, ignore_index=True).dropna(subset=["hpi"])
    return out.sort_values(["kind", "series", "year", "quarter"]).reset_index(drop=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--zip5", default="data/public/fhfa/hpi_at_zip5.xlsx")
    parser.add_argument("--county", default="data/public/fhfa/hpi_at_county.xlsx")
    parser.add_argument("--master", default="data/public/fhfa/hpi_master.csv")
    parser.add_argument("--fips", default="53033", help="county FIPS code (53033 = King County, WA)")
    parser.add_argument("--msa", default="42644", help="metro area id (42644 = Seattle-Bellevue-Kent, WA)")
    parser.add_argument("--zip-prefix", nargs="+", default=["980", "981"])
    parser.add_argument("--output", default="data/public/fhfa_king_county.csv")
    args = parser.parse_args()

    table = extract(args.zip5, args.county, args.master, args.fips, args.msa, args.zip_prefix)
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    table.to_csv(args.output, index=False)
    summary = table.groupby("kind").agg(series=("series", "nunique"), first=("year", "min"), last=("year", "max"))
    print(f"{len(table)} rows written to {args.output}\n{summary}")


if __name__ == "__main__":
    main()
