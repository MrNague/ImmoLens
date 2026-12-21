# Regional price atlas

Open /atlas.html or /atlas.html?lang=en on the ImmoLens server. The overview links to both languages. The public atlas is independent of the Berlin benchmark and trained models.

## Data

AK OGA, Immobilienmarktbericht Deutschland 2025, figures 4-55, 4-86 and 4-92. [Publisher and attribution](https://redaktion-akoga.niedersachsen.de/startseite/download/daten_der_immobilienmarktberichte/download-daten-des-immobilienmarktberichtes-201850.html).

Each of the 505 reporting areas has 2023 and 2024 classes for detached one- or two-family houses, new apartments and resale apartments. The report year is 2025. Each pair represents the inclusive lower and exclusive upper bound in EUR per square metre. A null endpoint is open. Multiplying both endpoints by floor area gives a regional comparison only. An unchanged class can conceal a price change. Avoid inferring individual sale prices, confidence levels or forecasts.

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
- GET /api/v3/germany/73120000?kind=existing&area_m2=80 returns both reference years. Supported kinds are existing, new and detached. Area must be positive and at most 500 square metres.
- For standalone api.py omit /api. No private RWI data is required.
