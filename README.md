# ImmoLens

ImmoLens is a machine-learning project for estimating residential property prices in Germany.

It combines a reproducible ML pipeline, a FastAPI backend, and a React/Vite frontend.

## Current status

The default app displays a **reference price for Berlin apartments**. It uses
the official yearly averages for 2019 to 2025 (€5,511 per m² in 2025) from the
market reports of the Berlin valuation board (Gutachterausschuss) to show how
that reference price changes over time. The dwelling's floor area is the only individual valuation input.

For private data, see the [local PowerShell training guide](docs/data/local-training.md).

## Tech stack

### Machine Learning (research, not deployed)

- Python
- pandas
- scikit-learn

The tree model for single properties is in `research/tree_model`. The valuation
page shows official reference prices and does not use it. The page `#/ml-demo`
replays its training on synthetic data and runs its exported trees in the
browser. All prices there are invented; the server does not load scikit-learn.

### Backend

- FastAPI
- Pydantic

### Frontend

- React
- TypeScript
- Vite

## Run locally

### Backend

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-api.txt
.\.venv\Scripts\python.exe api.py
```

API documentation:

```text
http://localhost:8000/docs
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Frontend:

```text
http://localhost:5173
```

## API

The frontend uses `GET /v2/market` and `POST /v3/estimate`. See the
[market contract](docs/data/market-contract.md) for request and response fields.

## Important

The Berlin reference price represents the citywide market, and the forecast
extends its historical trend as a scenario. The source data is aggregated and
does not support a property-level prediction interval.

## License

Code: [MIT](LICENSE). Data, fonts and other third-party content keep their own licenses.

## Author

**Pascal Nague**  
Computer Science student at RPTU Kaiserslautern-Landau.

GitHub: https://github.com/MrNague  
Portfolio: https://portfolio.naguepc.de
