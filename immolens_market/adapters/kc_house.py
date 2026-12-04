"""Adapter: King County house sales (kc_house_data.csv) -> listings contract v1.

PIPELINE TEST ONLY. Houses sold near Seattle (USA), May 2014 - May 2015,
prices in USD. This is not German market data; the resulting bundle proves
that a public dataset flows through training, API and frontend unchanged.

Source: "House Sales in King County, USA", Kaggle (harlfoxem/housesalesprediction),
listed there as CC0 1.0 Public Domain - verify before any publication.

    python -m immolens_market.adapters.kc_house --input data/public/kc_house_data.csv
    python -m immolens_market.train --csv data/public/kc_house_listings.csv \
        --data-mode public --currency USD --market-name "King County" \
        --source-name "House Sales in King County, USA (Kaggle)" \
        --license "CC0 1.0 (as listed on Kaggle)" --price-kind sale \
        --source-url https://www.kaggle.com/datasets/harlfoxem/housesalesprediction \
        --output-dir modelle/market-kc
"""

from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import pandas as pd


SQFT_TO_M2 = 0.09290304
# King County condition 1-5 -> contract condition
CONDITION = {1: "renovierung", 2: "renovierung", 3: "gepflegt", 4: "neuwertig", 5: "neuwertig"}


def convert(raw: pd.DataFrame) -> pd.DataFrame:
    zipcode = raw["zipcode"].astype(str).str.zfill(5)
    return pd.DataFrame({
        "listing_date": pd.to_datetime(raw["date"].astype(str).str[:8], format="%Y%m%d").dt.strftime("%Y-%m-%d"),
        "postcode": zipcode,
        # No city column: each ZIP code becomes its own region.
        "city": "ZIP " + zipcode,
        "state": "Washington",
        "property_type": "haus",
        "area_m2": (raw["sqft_living"] * SQFT_TO_M2).round(1),
        # Bedrooms + one living room approximates the German room count.
        "rooms": (raw["bedrooms"].clip(lower=0) + 1).clip(upper=12),
        "year_built": raw["yr_built"],
        "condition": raw["condition"].map(CONDITION),
        "floor": 0,
        "balcony": 0,
        "garden": (raw["sqft_lot"] > raw["sqft_living"]).astype(int),
        "price_eur": raw["price"].round().astype(np.int64),  # values are USD; see --currency
    })


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", default="data/public/kc_house_data.csv")
    parser.add_argument("--output", default="data/public/kc_house_listings.csv")
    args = parser.parse_args()

    listings = convert(pd.read_csv(args.input, dtype={"zipcode": str, "date": str}))
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    listings.to_csv(args.output, index=False)
    print(f"{len(listings)} listings written to {args.output}")


if __name__ == "__main__":
    main()
