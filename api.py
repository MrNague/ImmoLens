"""ImmoLens market and valuation API."""

from contextlib import asynccontextmanager
from datetime import date
import json
from functools import lru_cache
import logging
import os
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator
import uvicorn

from immolens_market.atlas import BUNDLE, scale
from immolens_market.benchmark import BerlinBenchmark, SERIES_FILE
from immolens_market.forecast import MarketForecast
from immolens_market.inflation import ConsumerPrices
from immolens_market.model import MarketModel


logger = logging.getLogger(__name__)

# Market data directory. A trained bundle can be selected with IMMOLENS_MARKET_DIR.
MARKET_DIR = Path(
    os.environ.get(
        "IMMOLENS_MARKET_DIR",
        Path(__file__).parent / "data" / "public" / "berlin",
    )
)


CPI_PATH = Path(__file__).parent / "data" / "public" / "inflation" / "destatis-cpi.csv"


@asynccontextmanager
async def lifespan(app):
    app.state.market = None
    app.state.consumer_prices = None
    try:
        app.state.market = (
            BerlinBenchmark(MARKET_DIR) if (MARKET_DIR / SERIES_FILE).is_file()
            else MarketModel.load(MARKET_DIR)
        )
    except Exception:
        logger.exception("Could not load market data from %s", MARKET_DIR)

    if isinstance(app.state.market, BerlinBenchmark):
        try:
            app.state.consumer_prices = ConsumerPrices(CPI_PATH)
        except (OSError, ValueError, KeyError):
            logger.exception("Could not load German consumer price data")

    try:
        yield
    finally:
        app.state.market = None
        app.state.consumer_prices = None


# Interactive documentation (/docs, /redoc, /openapi.json): on for local
# development (python api.py), off in production, where server.py sets
# IMMOLENS_API_DOCS=0 so nobody gets a ready-made map of the API.
_DOCS = os.environ.get("IMMOLENS_API_DOCS", "1") == "1"

app = FastAPI(
    title="ImmoLens API",
    version="0.3.0",
    lifespan=lifespan,
    docs_url="/docs" if _DOCS else None,
    redoc_url="/redoc" if _DOCS else None,
    openapi_url="/openapi.json" if _DOCS else None,
)


@lru_cache(maxsize=1)
def _atlas():
    return json.loads(BUNDLE.read_text(encoding="utf-8"))


@app.get("/v3/germany")
def germany_map():
    """Regional classes and projected SVG paths, independent of Berlin."""
    return FileResponse(BUNDLE, media_type="application/json",
                        headers={"Cache-Control": "public, max-age=3600"})


@app.get("/v3/germany/{region_id}")
def germany_reference(
    region_id: str,
    kind: Literal["existing", "new", "detached"],
    area_m2: float = Query(gt=0, le=500, allow_inf_nan=False),
):
    """Both years. Bounds are [inclusive, exclusive], with null for an open end."""
    atlas = _atlas()
    region = atlas["regions"].get(region_id)
    if region is None:
        raise HTTPException(status_code=404, detail="Unknown AK OGA region")
    return {
        "source": atlas["source"], "region_id": region_id, "name": region["name"],
        "kind": kind, "area_m2": area_m2,
        "years": {
            year: {"eur_m2": bands[kind], "eur": scale(bands[kind], area_m2)}
            for year, bands in region["years"].items()
        },
    }


@app.get("/")
def root():
    market = getattr(app.state, "market", None)
    return {
        "name": "ImmoLens",
        "version": app.version,
        "model_loaded": market is not None,
        "data_mode": market.market["data_mode"] if market else None,
    }


@app.get("/health")
def health():
    snapshot = _market().market
    return {"status": "ok", "data_mode": snapshot["data_mode"], "model_id": snapshot["model_id"]}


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
        # The how-to-fix hint goes to the server log, not to visitors: an
        # error message should not describe the server's internals.
        logger.error(
            "Market model unavailable. Run python -m immolens_market.train and restart the API."
        )
        raise HTTPException(status_code=503, detail="Service temporarily unavailable")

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
