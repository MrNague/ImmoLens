# ImmoLens

ImmoLens is a machine-learning project for estimating residential property prices in Germany.

It combines a reproducible ML pipeline, a FastAPI backend, model tracking with MLflow, and a modern React/Vite frontend.

## Current status

The default app displays a **reference price for Berlin apartments**. It uses
the official 2025 Berlin average of €5,511 per m² and the quarterly GREIX
index to estimate how that reference price changes over time. The dwelling's
floor area is the only individual valuation input.

For private data, see the [local PowerShell training guide](docs/data/local-training.md).

## Tech stack

### Machine Learning

- Python
- pandas
- scikit-learn
- MLflow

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

## API example

`POST /predict` uses the legacy synthetic bundle. Prepare it with
`python train.py` after installing the training dependencies in `requirements.txt`.
The active frontend uses `GET /v2/market` and `POST /v3/estimate`. See the
[market contract](docs/data/market-contract.md).

```json
{
  "flaeche": 85,
  "zimmer": 4,
  "schlafzimmer": 2,
  "etage": 2,
  "stadt": "Berlin",
  "baujahr": 2010,
  "entfernung_bahn": 0.5,
  "garten": 1,
  "balkon": 1
}
```

## Important

The Berlin reference price represents the citywide market, and the forecast
extends its historical trend as a scenario. The source data is aggregated and
does not support a property-level prediction interval.

## Author

**Pascal Nague**  
Computer Science student at RPTU Kaiserslautern-Landau.

GitHub: https://github.com/MrNague  
Portfolio: https://portfolio.naguepc.de
