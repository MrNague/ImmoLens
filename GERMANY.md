# Regional price atlas

The regional API is independent of the Berlin benchmark and trained models. The frontend shows it on the page `#/deutschland`.

## Data

AK OGA, Immobilienmarktbericht Deutschland 2025, figures 4-55 and 4-86. [Publisher and attribution](https://redaktion-akoga.niedersachsen.de/startseite/download/daten_der_immobilienmarktberichte/download-daten-des-immobilienmarktberichtes-201850.html).

Each of the 505 reporting areas has 2023 and 2024 classes for existing detached one- or two-family houses and new apartments. The report year is 2025. Each pair represents the inclusive lower and exclusive upper bound in EUR per square metre. A null endpoint is open. Multiplying both endpoints by floor area gives a regional comparison only. An unchanged class can conceal a price change. Avoid inferring individual sale prices, confidence levels or forecasts.

Where valuation boards reported no prices, the report publishes statistically estimated values (section on data quality). For 2024, reported prices cover 71 % of Germany's area for new apartments (figure 4-85) and 85 % for detached houses (figure 4-54). The CSV does not say which areas are estimated; the report maps the areas that supplied data in figures 4-84 and 4-53.

### Resale apartments are left out

The CSV column `Abb_4_92` (resale apartments, figure 4-92) contradicts the printed report, so it is not published here:

- The report gives a 2024 median of 2,300 EUR per square metre. The middle area of the CSV is in the class 2,750 to 3,250.
- The report counts Magdeburg and Chemnitz among the low-price areas. The CSV puts them in 2,750 to 3,250 and in 3,250 and more.

The columns for new apartments and detached houses were checked the same way. The median for new apartments (4,300) and the areas the report names agree, with one exception: the report says that Aichach-Friedberg left the top class for detached houses, the CSV keeps it there. `tests/test_atlas.py` repeats these checks.

The SVG draws the source UTM grid directly, with north up and coordinates rounded to 100 metres. Small rings may disappear. Use the original geometry for spatial analysis. Never interpret these screen paths as longitude and latitude.

## Refresh from the repository root

Use the audited files if already present. Otherwise download the [CSV](https://redaktion-akoga.niedersachsen.de/download/224079) and [GeoJSON](https://redaktion-akoga.niedersachsen.de/download/224081) into data/public/germany as market_data_2025.csv and regions_2025.geojson. Only the derived atlas.json ships in the Python package.

```sh
python -m immolens_market.atlas
python -m unittest discover -s tests -p test_atlas.py
```

Review the generated diff before committing. Older editions require a new check of figure definitions, category thresholds and geographic boundaries before adding years.

## API

- GET /api/v3/germany returns source, SVG viewBox and regions indexed by normalized ID.
- GET /api/v3/germany/73120000?kind=new&area_m2=80 returns both reference years. Supported kinds are new and detached. Area must be positive and at most 500 square metres.
- GET /api/v3/inflation returns the consumer price level against the 2024 average (Destatis): the latest month, then July 2030, 2040 and 2050 with an assumed 2 % a year. The page applies it to both ends of the 2024 class. This is an inflation scenario, not a forecast of property prices.
- For standalone api.py omit /api. No private RWI data is required.
