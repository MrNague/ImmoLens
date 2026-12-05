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

# The data has ZIP codes only. Region names read "City ZIP" so people can pick
# a place they know; Seattle-area suburbs get their common city name.
_CITIES = {
    "Auburn": "98001 98002 98092",
    "Federal Way": "98003 98023",
    "Bellevue": "98004 98005 98006 98007 98008",
    "Black Diamond": "98010",
    "Bothell": "98011",
    "Carnation": "98014",
    "Duvall": "98019",
    "Enumclaw": "98022",
    "Fall City": "98024",
    "Issaquah": "98027 98029",
    "Kenmore": "98028",
    "Kent": "98030 98031 98032 98042",
    "Kirkland": "98033 98034",
    "Maple Valley": "98038",
    "Medina": "98039",
    "Mercer Island": "98040",
    "North Bend": "98045",
    "Redmond": "98052 98053",
    "Renton": "98055 98056 98058 98059",
    "Snoqualmie": "98065",
    "Vashon": "98070",
    "Woodinville": "98072 98077",
    "Sammamish": "98074 98075",
    "Burien": "98146 98148 98166",
    "Shoreline": "98155 98177",
    "Tukwila": "98168",
    "SeaTac": "98188",
    "Des Moines": "98198",
}
CITY_BY_ZIP = {zipcode: city for city, codes in _CITIES.items() for zipcode in codes.split()}


def city_name(zipcode: str) -> str:
    """'Seattle 98103'; other 981xx codes are Seattle, unknown codes keep 'ZIP'."""
    city = CITY_BY_ZIP.get(zipcode) or ("Seattle" if zipcode.startswith("981") else "ZIP")
    return f"{city} {zipcode}"


def convert(raw: pd.DataFrame) -> pd.DataFrame:
    zipcode = raw["zipcode"].astype(str).str.zfill(5)
    return pd.DataFrame({
        "listing_date": pd.to_datetime(raw["date"].astype(str).str[:8], format="%Y%m%d").dt.strftime("%Y-%m-%d"),
        "postcode": zipcode,
        # No city column: each ZIP code becomes its own region, named "City ZIP".
        "city": zipcode.map(city_name),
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
