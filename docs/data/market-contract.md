# Market data contract (v1)

One data contract links training, the API and the frontend. Switching from
synthetic to public data means converting the dataset to the CSV below and
retraining. No code changes are needed.

```
dataset ──adapter──▶ listings CSV ──train──▶ bundle ──API ──▶ frontend (VITE_DATA_SOURCE=api)
```

## 1. Listings CSV

| column          | required | type / values                         | default if missing |
|-----------------|----------|---------------------------------------|--------------------|
| `listing_date`  | yes      | `YYYY-MM-DD` or `YYYY-MM`             | –                  |
| `city`          | yes      | text; becomes the region              | –                  |
| `property_type` | yes      | `wohnung` \| `haus`                   | –                  |
| `area_m2`       | yes      | 15–500 (decimal comma accepted)       | –                  |
| `rooms`         | yes      | 1–12                                  | –                  |
| `year_built`    | yes      | 1850–2030                             | –                  |
| `price_eur`     | yes      | total price (currency: `--currency`)  | –                  |
| `postcode`      | no       | 5 digits; enables postcode matching   | empty              |
| `state`         | no       | text                                  | empty              |
| `condition`     | no       | `neuwertig` \| `gepflegt` \| `renovierung` | `gepflegt`    |
| `floor`         | no       | 0–30                                  | 0                  |
| `balcony`       | no       | 0/1, ja/nein, true/false              | 0                  |
| `garden`        | no       | 0/1, ja/nein, true/false              | 0                  |
| `station_km`    | no       | 0–50                                  | 1.0                |

Invalid rows are dropped. These include implausible prices per m² (below 300 or
above 40,000). The training output reports how many rows were dropped and for
what reason (`load_report`).

## 2. Training

```powershell
# synthetic (reproducible stand-in)
python -m immolens_market.synthetic
python -m immolens_market.train

# public dataset
python -m immolens_market.train --csv data/public/listings.csv --data-mode public `
  --source-name "..." --license "..." --source-url "..." --price-kind sale
```

The model uses gradient boosting on log prices, with region and month as
features. The hold-out set is the most recent 20 % of listings (a random split
is used when the data covers less than a year). From the fitted model the
script derives a monthly index per region, a reference price per m² and
median prices per m² by property type.

A bundle is three files written to `modelle/market/`:

- `model.joblib`
- `market.json`: the snapshot the frontend reads
- `metadata.json`: checksum, sklearn version and source

A public bundle without a source name and licence is refused, both when it is
trained and when it is loaded.

`data/synthetic/` and `modelle/` are not committed, except the King County
data in `data/public/` and its bundle in `modelle/market-kc/`.

## 3. API

- `GET /v2/market` returns `market.json`: metrics, regions, aliases, postcode
  prefixes and indices.
- `POST /v2/estimate` takes the snake_case form of the frontend
  `PropertyInput` plus an optional `valuation_date`. It returns `price`,
  `low`/`high` (the 10–90 % test ratios), `region_id`, `base_price`,
  `factors[]`, `market_factor` and `warnings[]`.
  `price = base_price × Π factors × market_factor` holds exactly.

- `POST /v3/estimate` uses the same property input. It returns `currency`,
  `estimate` (the value at the requested date), and `forecast`. The latter
  contains the `anchor` at the last data month, `history` for the preceding
  months, and `points` for every subsequent month through December 2050.
  Point prices and ranges match `estimate` at the corresponding month.
  The date defaults to today and must be within the series. All points use
  the first calendar day to identify their month.
- Each point reports its source as `market_data`, `observed_index`,
  `interpolated_index`, or `scenario`.

The bundle directory is set with `IMMOLENS_MARKET_DIR`. The default is
`modelle/market-kc`, the committed King County bundle.

## 4. Frontend

`frontend/src/data/source.ts` picks the source:

- `VITE_DATA_SOURCE=api` (the default) uses the backend.
- `VITE_DATA_SOURCE=synthetic` runs the in-browser model without a backend.

Pages only use `MarketSnapshot` and `DataSource.estimate()`, defined in
`data/contract.ts`. Each source keeps its own history.

The Vite proxy target can be overridden with `IMMOLENS_API_URL`.

For a trained market the address field becomes a list of the regions, grouped
by city when a name ends in a postal code ("Seattle 98103"). The synthetic
source keeps the free address field.

Form inputs that never vary in the training data (property type, condition,
floor, balcony, garden, distance to the station) are listed in the market's
`fixed_inputs` with their single value. The model cannot learn their effect,
so the form hides them and says why, and `estimate()` uses the fixed value
whatever the request sends. King County: houses only, no floor, balcony or
station data.

### Today's value and forecast to 2050

The API anchors the curve at the value at the last data month. It projects
forward from the last known index point to the requested valuation month and
through December 2050 (`immolens_market/forecast.py`). The standalone synthetic
source runs the equivalent calculation in the browser (`data/market.ts`):

    growth(t) = longRun + (recent − longRun) · 0.85^t     (t = years after the data)

- **recent:** the region's compound annual growth over the whole years of data
  (year over year, so seasonal swings cancel out), blended with the national
  trend by listing count (a region with 300 listings gets half of each).
- **Observed index first:** with `--price-index`, training adds each region's
  monthly price level from a house price index after the sales data
  (`observed`, relative to the last data month) and long-run statistics
  (`price_index`). Values follow the index up to its last month, and the trend
  model starts from there.
- **longRun:** measured from the index (King County 1995–2025: +5.5 % a year,
  6.7 % volatility); 3 % (`LONG_RUN_GROWTH`) only without an index.
- **Range:** the model's 10–90 % range, widened by 5 % annual volatility, by the
  spread of the regional trends and by ±1 % a year of uncertainty on the
  long-run rate.

It is a scenario from past prices. Interest rates, the economy and supply are
not modelled.

## Pipeline test: King County

`immolens_market/adapters/kc_house.py` maps Kaggle's *House Sales in King
County, USA* data (Seattle area, 2014–2015, USD) to the contract. It is used
only to prove the chain end to end and is not German market data.

```powershell
python -m immolens_market.adapters.kc_house
python -m immolens_market.adapters.fhfa_hpi    # needs the three FHFA files in data/public/fhfa/
python -m immolens_market.train --csv data/public/kc_house_listings.csv --data-mode public `
  --price-index data/public/fhfa_king_county.csv `
  --price-index-license "U.S. government data (FHFA); terms not verified" `
  --currency USD --market-name "King County" --price-kind sale --min-region-listings 50 `
  --source-name "House Sales in King County, USA (Kaggle)" --license "CC0 1.0 (as listed on Kaggle)" `
  --output-dir modelle/market-kc
```

The data and the bundle are committed, so `python api.py` and `npm run dev`
show the King County market right after cloning. The bundle checks the
scikit-learn version pinned in `requirements.txt` (1.6.1) when it loads.

Regions are ZIP codes named "City ZIP" (e.g. "Seattle 98103", city names in
the adapter). Result: 21,474 rows kept, 69 ZIP-code regions, R² 0.793 and MAE ≈ 87k USD on
the most recent 20 %. A naive regional price/m² baseline has an MAE of 103k USD.
