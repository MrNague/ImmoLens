"""Train the ImmoLens market model from a contract CSV and write a bundle.

Synthetic (default, reproducible):
    python -m research.tree_model.synthetic
    python -m research.tree_model.train

Public dataset, once converted to the contract layout:
    python -m research.tree_model.train --csv data/public/listings.csv \
        --data-mode public --source-name "..." --license "..." \
        --source-url "..." --price-kind asking

The bundle is for evaluation. The API serves official reference prices only.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .contract import DATA_MODES, PRICE_KINDS, load_listings
from .model import save_bundle, train
from .price_index import attach, load_index


DEFAULT_CSV = "data/synthetic/listings.csv"
DEFAULT_OUTPUT = "modelle/market"


def run(
    csv,
    output_dir=DEFAULT_OUTPUT,
    *,
    data_mode="synthetic",
    source_name="ImmoLens synthetic generator",
    license_name="Synthetic – no real market data",
    source_url=None,
    price_kind="asking",
    separator=",",
    encoding="utf-8",
    seed=42,
    min_rows=200,
    min_region_listings=30,
    market_name="Deutschland",
    currency="EUR",
    price_index=None,
    price_index_license=None,
) -> dict:
    listings, report = load_listings(csv, separator=separator, encoding=encoding, min_rows=min_rows)
    source = {"name": source_name, "license": license_name, "url": source_url, "price_kind": price_kind}
    model, market, metadata = train(
        listings,
        data_mode=data_mode,
        source=source,
        seed=seed,
        min_region_listings=min_region_listings,
        load_report=report.as_dict(),
        market_name=market_name,
        currency=currency,
    )
    if price_index:
        attach(market, load_index(price_index), license_name=price_index_license)
    metadata = save_bundle(model, market, metadata, output_dir)
    summary = {"model_id": metadata["model_id"], "load_report": report.as_dict(), "metrics": market["metrics"], "regions": len(market["regions"])}
    if "price_index" in market:
        summary["price_index"] = {k: v for k, v in market["price_index"].items() if k != "source"}
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", default=DEFAULT_CSV)
    parser.add_argument("--output-dir", default=DEFAULT_OUTPUT)
    parser.add_argument("--data-mode", choices=DATA_MODES, default="synthetic")
    parser.add_argument("--source-name", default=None)
    parser.add_argument("--license", dest="license_name", default=None)
    parser.add_argument("--source-url", default=None)
    parser.add_argument("--price-kind", choices=PRICE_KINDS, default="asking")
    parser.add_argument("--separator", default=",")
    parser.add_argument("--encoding", default="utf-8")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--min-rows", type=int, default=200)
    parser.add_argument("--min-region-listings", type=int, default=30)
    parser.add_argument("--market-name", default="Deutschland", help="Label of the fallback (whole market) region")
    parser.add_argument("--currency", default="EUR", help="ISO 4217 code of price_eur values (EUR for German data)")
    parser.add_argument("--price-index", default=None, help="price-index CSV (adapters/fhfa_hpi.py): observed movement after the data")
    parser.add_argument("--price-index-license", default=None)
    args = parser.parse_args()

    if args.data_mode == "public" and not (args.source_name and args.license_name):
        parser.error("--data-mode public requires --source-name and --license")

    defaults = {} if args.data_mode == "public" else {
        "source_name": "ImmoLens synthetic generator",
        "license_name": "Synthetic – no real market data",
    }
    summary = run(
        Path(args.csv),
        args.output_dir,
        data_mode=args.data_mode,
        source_name=args.source_name or defaults.get("source_name"),
        license_name=args.license_name or defaults.get("license_name"),
        source_url=args.source_url,
        price_kind=args.price_kind,
        separator=args.separator,
        encoding=args.encoding,
        seed=args.seed,
        min_rows=args.min_rows,
        min_region_listings=args.min_region_listings,
        market_name=args.market_name,
        currency=args.currency.upper(),
        price_index=args.price_index,
        price_index_license=args.price_index_license,
    )
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    print(f"Bundle saved in: {Path(args.output_dir).resolve()}")


if __name__ == "__main__":
    main()
