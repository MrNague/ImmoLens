# ImmoLens

ImmoLens estimates a market reference price for **condominiums in Berlin**.
The app combines a FastAPI backend with a React and TypeScript frontend.

## Data and method

- **Sale prices.** Citywide annual mean prices per square metre from the
  [Berlin property market reports](https://www.berlin.de/gutachterausschuss/marktinformationen/marktanalyse/artikel.175633.php),
  covering 2019–2025. The benchmark places each annual value in July and
  interpolates the intervening months. The estimate multiplies the reference
  price per square metre by the dwelling's floor area.
- **Future prices.** After the final annual value, the backend projects the
  historical trend through December 2050. The forecast is a scenario based on
  past market prices. Market averages also reflect changes in which apartments sell.
- **Purchasing power.** The app also shows values in 2025 euros, using the
  German consumer price index from Destatis. After the latest CPI observation,
  it uses a labelled assumption of 2% annual inflation.

The annual data is aggregated. The app cannot estimate the effect of individual
features such as condition or year of construction, and it has no property-level
prediction interval for Berlin. See [data sources and licences](data/public/README.md)
and the [market contract](docs/data/market-contract.md).

## Run locally

Use Python 3.11 or 3.12 and a Node.js release supported by Vite.

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-api.txt
npm --prefix frontend ci
npm --prefix frontend run build
python server.py
```

Open `http://localhost:8000`. The built app and API share the same port.
On Windows PowerShell, activate the environment with
`.\.venv\Scripts\Activate.ps1`.

## API

| Route | Result |
| --- | --- |
| `GET /healthz` | Readiness status |
| `GET /api/v2/market` | Market metadata and data sources |
| `POST /api/v3/estimate` | Nominal and inflation-adjusted values at the requested date and by month through 2050 |
| `GET /api/docs` | Interactive API documentation |

For local tests, install `requirements-dev.txt` and run `python -m pytest -q`.
See [deployment](docs/deploy.md) for the Docker workflow and
[local training](docs/data/local-training.md) for the private CSV pipeline.

## Author

**Pascal Nague** · [GitHub](https://github.com/MrNague) · [Portfolio](https://portfolio.naguepc.de)
