"""ImmoLens API using the fitted training pipeline."""

from contextlib import asynccontextmanager
from datetime import date
import hashlib
import io
import json
import logging
import os
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
import joblib
import pandas as pd
from pydantic import BaseModel, ConfigDict, Field, model_validator
import sklearn
import uvicorn

from features import CITIES, FEATURE_COLUMNS
from immolens_market.benchmark import BerlinBenchmark, SERIES_FILE
from immolens_market.forecast import MarketForecast
from immolens_market.inflation import ConsumerPrices
from immolens_market.model import MarketModel


logger = logging.getLogger(__name__)

MODEL_DIR = Path(
    os.environ.get(
        "IMMOLENS_MODEL_DIR",
        Path(__file__).parent / "modelle",
    )
)

# Market data directory. A trained bundle can be selected with IMMOLENS_MARKET_DIR.
MARKET_DIR = Path(
    os.environ.get(
        "IMMOLENS_MARKET_DIR",
        Path(__file__).parent / "data" / "public" / "berlin",
    )
)


CPI_PATH = Path(__file__).parent / "data" / "public" / "inflation" / "destatis-cpi.csv"


def load_bundle(directory):
    """Load a complete, compatible, locally generated model bundle."""
    directory = Path(directory)

    metadata = json.loads(
        (directory / "metadata.json").read_text(encoding="utf-8")
    )
    payload = (directory / "pipeline.joblib").read_bytes()

    if (
        metadata.get("schema_version") != 1
        or metadata.get("feature_columns") != FEATURE_COLUMNS
    ):
        raise ValueError("Incompatible feature schema; retrain the model")

    if metadata.get("sklearn_version") != sklearn.__version__:
        raise ValueError("Incompatible sklearn version; retrain the model")

    if (
        metadata.get("data_mode") != "synthetic"
        or metadata.get("target") != "synthetic_total_price_eur"
    ):
        raise ValueError("This API requires a synthetic demo bundle")

    checksum = hashlib.sha256(payload).hexdigest()

    if checksum != metadata.get("pipeline_sha256"):
        raise ValueError("Model checksum mismatch; retrain the model")

    # Load only trusted artifacts generated locally by this project.
    pipeline = joblib.load(io.BytesIO(payload))

    fitted_year = pipeline.named_steps["features"].kw_args[
        "reference_year"
    ]

    if fitted_year != metadata["reference_year"]:
        raise ValueError("Inconsistent reference year")

    fitted_columns = list(
        pipeline.named_steps["scaler"].feature_names_in_
    )

    if fitted_columns != FEATURE_COLUMNS:
        raise ValueError("Inconsistent fitted feature columns")

    return pipeline, metadata


@asynccontextmanager
async def lifespan(app):
    app.state.pipeline = None
    app.state.metadata = None
    app.state.market = None
    app.state.consumer_prices = None

    try:
        app.state.market = (
            BerlinBenchmark(MARKET_DIR) if (MARKET_DIR / SERIES_FILE).is_file()
            else MarketModel.load(MARKET_DIR)
        )
    except Exception:
        logger.exception(
            "Market model unavailable. Run python -m immolens_market.train, "
            "then restart the API."
        )

    if isinstance(app.state.market, BerlinBenchmark):
        try:
            app.state.consumer_prices = ConsumerPrices(CPI_PATH)
        except (OSError, ValueError, KeyError):
            logger.exception("Could not load German consumer price data")

    try:
        pipeline, metadata = load_bundle(MODEL_DIR)
        app.state.pipeline = pipeline
        app.state.metadata = metadata
    except Exception:
        logger.exception(
            "Model unavailable. Run python train.py, then restart the API."
        )

    yield

    app.state.pipeline = None
    app.state.metadata = None
    app.state.market = None
    app.state.consumer_prices = None


app = FastAPI(
    title="ImmoLens synthetic demo API",
    version="0.2.0",
    lifespan=lifespan,
)


class ImmobilieInput(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
    )

    flaeche: float = Field(gt=0)
    zimmer: int = Field(ge=1, le=8)
    schlafzimmer: int = Field(ge=0, le=5)
    etage: int = Field(ge=0, le=9)

    stadt: Literal[
        "Berlin",
        "Hamburg",
        "München",
        "Köln",
        "Frankfurt",
        "Stuttgart",
    ]

    baujahr: int = Field(ge=1950)
    entfernung_bahn: float = Field(ge=0, le=5)
    garten: int = Field(ge=0, le=1)
    balkon: int = Field(ge=0, le=1)

    # Optional compatibility field; excluded from model features.
    plz: str | int | None = None

    @model_validator(mode="after")
    def validate_rooms(self):
        if self.schlafzimmer > self.zimmer:
            raise ValueError("Bedrooms cannot exceed total rooms")
        return self


class VorhersageResponse(BaseModel):
    preis_estimate: float
    preis_formatiert: str
    preis_pro_m2: float

    interval_min: float | None = None
    interval_max: float | None = None

    modell: str
    model_id: str
    reference_year: int

    data_mode: Literal["synthetic"] = "synthetic"
    target: str = "synthetic_total_price_eur"
    currency: Literal["EUR"] = "EUR"

    warnings: list[str]
    features: dict


@app.get("/")
def root():
    loaded = getattr(app.state, "pipeline", None) is not None

    return {
        "name": "ImmoLens",
        "version": app.version,
        "model_loaded": loaded,
        "data_mode": "synthetic",
    }


@app.get("/health")
def health():
    if getattr(app.state, "pipeline", None) is None:
        raise HTTPException(
            status_code=503,
            detail="Model unavailable. Train the model and restart the API.",
        )

    return {
        "status": "ok",
        "data_mode": "synthetic",
        "model_id": app.state.metadata["model_id"],
    }


@app.post("/predict", response_model=VorhersageResponse)
def predict(immobilie: ImmobilieInput):
    pipeline = getattr(app.state, "pipeline", None)

    if pipeline is None:
        raise HTTPException(
            status_code=503,
            detail="Model unavailable. Train the model and restart the API.",
        )

    if not 30 <= immobilie.flaeche <= 250:
        raise HTTPException(
            status_code=422,
            detail="Supported synthetic area range: 30-250 square metres.",
        )

    if not 1950 <= immobilie.baujahr <= 2022:
        raise HTTPException(
            status_code=422,
            detail="Supported synthetic construction years: 1950-2022.",
        )

    values = immobilie.model_dump()
    inputs = pd.DataFrame([values])

    # This pipeline applies the saved preprocessing automatically.
    price = float(pipeline.predict(inputs)[0])

    return VorhersageResponse(
        preis_estimate=round(price, 2),
        preis_formatiert=f"{price:,.0f} EUR",
        preis_pro_m2=round(price / immobilie.flaeche, 2),
        modell="Random Forest - synthetic demo",
        model_id=app.state.metadata["model_id"],
        reference_year=app.state.metadata["reference_year"],
        warnings=[
            "SYNTHETIC_DATA",
            "NO_CALIBRATED_INTERVAL",
        ],
        features=values,
    )


@app.get("/features")
def get_features():
    return {
        "features": FEATURE_COLUMNS,
        "anzahl": len(FEATURE_COLUMNS),
        "cities": CITIES,
    }


@app.get("/model")
def get_model_info():
    """Expose model metadata used by the frontend."""
    metadata = getattr(app.state, "metadata", None)
    pipeline = getattr(app.state, "pipeline", None)

    if pipeline is None or metadata is None:
        raise HTTPException(
            status_code=503,
            detail="Model unavailable. Train the model and restart the API.",
        )

    return {
        "model_id": metadata["model_id"],
        "data_mode": metadata["data_mode"],
        "reference_year": metadata["reference_year"],
        "coverage": metadata["coverage"],
        "metrics": metadata["metrics"],
    }


# ---------------------------------------------------------------------------
# Contract v1 endpoints used by the frontend (VITE_DATA_SOURCE=api)
# ---------------------------------------------------------------------------


class MarketEstimateInput(BaseModel):
    """Mirrors the frontend PropertyInput (snake_case)."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    address: str = Field(min_length=3, max_length=200)
    property_type: Literal["wohnung", "haus"]
    area_m2: float = Field(ge=15, le=500)
    rooms: int = Field(ge=1, le=12)
    year_built: int = Field(ge=1850)
    condition: Literal["neuwertig", "gepflegt", "renovierung"]
    floor: int = Field(ge=0, le=30)
    balcony: bool
    garden: bool
    station_km: float = Field(ge=0, le=50)
    valuation_date: date | None = None

    @model_validator(mode="after")
    def validate_year(self):
        if self.year_built > date.today().year:
            raise ValueError("Construction year lies in the future")
        return self


class Factor(BaseModel):
    key: Literal[
        "size", "type", "age", "condition", "rooms",
        "floor", "balcony", "garden", "station",
    ]
    factor: float


class MarketEstimateResponse(BaseModel):
    price: float
    price_per_m2: float
    low: float | None
    high: float | None
    region_id: str
    region_matched: bool
    valuation_date: date
    base_price: float
    factors: list[Factor]
    market_factor: float
    model_id: str
    data_mode: Literal["synthetic", "public"]
    warnings: list[str]


PriceSource = Literal["market_data", "observed_index", "interpolated_index", "scenario"]


class RealPrice(BaseModel):
    price: float
    low: float | None
    high: float | None
    source: Literal["observed", "assumption"]


class RealEstimate(RealPrice):
    price_per_m2: float


class InflationInfo(BaseModel):
    reference_year: int
    observed_until: date
    assumed_annual_rate: float
    source_name: str
    source_url: str


class MonthlyPrice(BaseModel):
    month: date
    price: float
    low: float | None
    high: float | None
    source: PriceSource
    real: RealPrice | None = None


class Projection(BaseModel):
    factor: float
    from_month: date
    data_price: float
    data_low: float | None
    data_high: float | None


class ProjectedMarketEstimate(MarketEstimateResponse):
    source: PriceSource
    projection: Projection | None
    real: RealEstimate | None = None


class ForecastResponse(BaseModel):
    anchor: MonthlyPrice
    history: list[MonthlyPrice]
    known_until: date
    rate: float
    rate_years: int
    points: list[MonthlyPrice]


class MarketEstimateWithForecast(BaseModel):
    currency: str
    estimate: ProjectedMarketEstimate
    forecast: ForecastResponse
    inflation: InflationInfo | None = None


def _market():
    market = getattr(app.state, "market", None)

    if market is None:
        raise HTTPException(
            status_code=503,
            detail="Market model unavailable. Run python -m immolens_market.train and restart the API.",
        )

    return market


@app.get("/v2/market")
def get_market():
    """Model card, metrics, regions and monthly indices (contract v1)."""
    return _market().market


@app.post("/v2/estimate", response_model=MarketEstimateResponse)
def post_estimate(prop: MarketEstimateInput):
    market = _market()
    values = prop.model_dump()
    when = values.pop("valuation_date") or date.today()
    return _estimate_at(market, values, when)


def _estimate_at(market, values, when):
    if isinstance(market, BerlinBenchmark):
        try:
            return market.estimate(values, when)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
    return market.estimate(values, when)


@app.post("/v3/estimate", response_model=MarketEstimateWithForecast)
def post_estimate_with_forecast(prop: MarketEstimateInput):
    """Value a property at the requested month and serve its whole monthly curve."""
    market = _market()
    snapshot = market.market
    values = prop.model_dump()
    when = values.pop("valuation_date") or date.today()

    # Find the date used by the underlying model as the common price anchor.
    year, month = map(int, snapshot["index_start"].split("-"))
    absolute = year * 12 + month - 1 + len(snapshot["national"]["index"]) - 1
    anchor_month = date(absolute // 12, absolute % 12 + 1, 1)
    anchor = _estimate_at(market, values, anchor_month)
    forecast = MarketForecast(snapshot, anchor["region_id"])
    try:
        forecast.validate_date(when)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    result = forecast.build(anchor, when, values["area_m2"], snapshot.get("currency", "EUR"))
    consumer_prices = getattr(app.state, "consumer_prices", None)
    if consumer_prices is not None:
        consumer_prices.add_to_forecast(result)
    return result


if __name__ == "__main__":
    # API only (development). Production serves API and frontend together: server.py.
    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8000")))
