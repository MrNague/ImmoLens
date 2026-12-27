# Market data contract (v1)

Sections 1 and 2 describe the research tree model in `research/tree_model`.
It is not deployed: the API serves official reference prices only (section 3).
Research needs `pip install -r requirements.txt`; the app itself runs with the
smaller `requirements-api.txt`.

```
research:  dataset ──adapter──▶ listings CSV ──train──▶ bundle
website:   official Berlin averages ──▶ API ──▶ frontend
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
| `bathrooms`     | no       | 1–10                                  | 1                  |
| `kitchen`       | no       | fitted kitchen: 0/1, ja/nein, true/false | 0               |
| `garage`        | no       | 0/1, ja/nein, true/false              | 0                  |

Invalid rows are dropped. These include implausible prices per m² (below 300 or
above 40,000). The training output reports how many rows were dropped and for
what reason (`load_report`).

## 2. Training

```powershell
# synthetic (reproducible stand-in)
python -m research.tree_model.synthetic
python -m research.tree_model.train

# public dataset
python -m research.tree_model.train --csv data/public/listings.csv --data-mode public `
  --source-name "..." --license "..." --source-url "..." --price-kind sale
```

The model uses gradient boosting on log prices, with region and month as
features. The hold-out set is the most recent 20 % of listings (a random split
is used when the data covers less than a year). From the fitted model the
script derives a monthly index per region, a reference price per m² and
median prices per m² by property type.

A bundle is three files written to `modelle/market/`:

- `model.joblib`
- `market.json`: snapshot in the format of `GET /v2/market`
- `metadata.json`: checksum, sklearn version and source

A public bundle without a source name and licence is refused, both when it is
trained and when it is loaded.

Generated training data under `data/synthetic/` and trained bundles under
`modelle/` are local. The Berlin pilot uses the public annual input under `data/public/berlin`.
See `data/public/README.md` for the sources and reuse terms.

## 3. API

- `GET /v2/market` returns the Berlin snapshot: source, regions, monthly index
  and `benchmark` metadata.
- `POST /v3/estimate` takes the snake_case form of the frontend
  `PropertyInput` plus an optional `valuation_date`. It returns `currency`,
  `estimate` (the value at the requested date), and `forecast`. The latter
  contains the `anchor` at the last data month, `history` for the preceding
  months, and `points` for every subsequent month through December 2050.
  Point prices and ranges match `estimate` at the corresponding month.
  The date defaults to today and must be within the series. All points use
  the first calendar day to identify their month.
- Each point reports its source as `market_data`, `observed_index`,
  `interpolated_index`, or `scenario`. In Berlin, each yearly
  report price is placed in July and the other historical months are interpolated.

The data are read from `data/public/berlin`. The market response includes `benchmark` metadata and
sets `metrics` to null. The estimate accepts apartments in Berlin, with floor
area as the only individual price input. Annual citywide EUR/m² from the Berlin
market reports is placed in July of each reference year. Monthly values between
those observations use log-linear interpolation. The price multiplies the
monthly reference level by the floor area. Beyond the latest annual point the
API applies the damped trend. The limits `low` and `high` are null because the
published averages do not supply a property-level prediction interval.

When the response includes `inflation`, `real` on the estimate and monthly
points expresses the price and any bounds in euros of the stated reference
year. The calculation multiplies by the mean CPI in that year and divides by
the target month's CPI. Beyond the last Destatis value, the denominator
compounds at the stated annual assumption of 2%. Each real price identifies its
CPI source as `observed` or `assumption`, independently of the property price
source.

## 4. Frontend

The frontend always reads from the backend (`frontend/src/data/sources/api.ts`).
It refuses snapshots with `data_mode: synthetic`, so generated numbers never
look like real prices. The page `#/ml-demo` is the only exception: it replays a
recorded training run on synthetic listings under a permanent notice
(`frontend/src/data/ml-demo.json`) and runs the trees of that model in the
browser (`ml-demo-trees.json`). Record it again with
`python -m research.tree_model.demo`.

Pages only use `MarketSnapshot` and `DataSource.estimate()`, defined in
`data/contract.ts`. A snapshot without `benchmark` is refused.

The Vite proxy target can be overridden with `IMMOLENS_API_URL`.

The form asks for the living area only. The other property inputs of the API
contract have one fixed value for Berlin, listed in the market's
`fixed_inputs`, and the frontend sends those.

### Today's value and forecast to 2050

The API anchors the curve at the value at the last data month. It projects
forward from the last known index point to the requested valuation month and
through December 2050 (`immolens_market/forecast.py`):

    growth(t) = longRun + (recent − longRun) · 0.85^t     (t = years after the data)

- **recent:** the region's compound annual growth over the whole years of data
  (year over year, so seasonal swings cancel out), blended with the national
  trend by listing count (a region with 300 listings gets half of each).
- **Observed index first:** with `--price-index`, research training adds each region's
  monthly price level from a house price index after the sales data
  (`observed`, relative to the last data month) and long-run statistics
  (`price_index`). Values follow the index up to its last month, and the trend
  model starts from there.
- **longRun:** measured from the index when available, with a 3 % default for markets
  without an index.
- **Range:** the model's 10–90 % range, widened by 5 % annual volatility, by the
  spread of the regional trends and by ±1 % a year of uncertainty on the
  long-run rate.

It is a scenario from past prices. Interest rates, the economy and supply are
not modelled.
