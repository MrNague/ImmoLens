"""server.py: API under /api, health check, built frontend at /."""

import subprocess
import sys

import pytest

from fastapi import FastAPI
from fastapi.testclient import TestClient


BERLIN_APARTMENT = {
    "address": "Berlin", "property_type": "wohnung", "area_m2": 80,
    "rooms": 3, "year_built": 2000, "condition": "gepflegt", "floor": 0,
    "balcony": False, "garden": False, "station_km": 1,
    "valuation_date": "2025-07-01",
}

def test_server_mounts_api_and_reports_health():
    import server

    with TestClient(server.app) as client:
        assert client.get("/healthz").status_code == 200
        market = client.get("/api/v2/market")
        assert market.status_code == 200
        snapshot = market.json()
        assert snapshot["contract_version"] == 1
        assert snapshot["currency"] == "EUR"
        assert snapshot["benchmark"]["anchor_price_per_m2"] == 5511
        assert snapshot["metrics"] is None

        response = client.post("/api/v3/estimate", json=BERLIN_APARTMENT)
        assert response.status_code == 200
        estimate = response.json()["estimate"]
        assert estimate["region_id"] == "berlin"
        assert estimate["price"] == pytest.approx(440880.00)
        assert estimate["low"] is None and estimate["high"] is None
        response = client.post("/api/v3/estimate", json={**BERLIN_APARTMENT, "rooms": 5, "year_built": 2018})
        assert response.json()["estimate"]["price"] == estimate["price"]
        for invalid in ({"property_type": "haus"}, {"address": "Hamburg"}, {"area_m2": 5}, {"extra": 1}):
            assert client.post("/api/v3/estimate", json={**BERLIN_APARTMENT, **invalid}).status_code == 422


def test_v2_estimate_is_gone():
    import server

    with TestClient(server.app) as client:
        assert client.post("/api/v2/estimate", json=BERLIN_APARTMENT).status_code in (404, 405)


def test_app_does_not_load_the_training_libraries():
    """requirements-api.txt has no scikit-learn, so the app must start without it."""
    code = "import server, sys; print(sorted({'sklearn', 'scipy', 'joblib', 'research'} & set(sys.modules)))"
    result = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=True)
    assert result.stdout.strip() == "[]"


def test_berlin_estimate_uses_same_month_as_forecast():
    import server

    with TestClient(server.app) as client:
        for day, expected_source in (
            ("2025-06-10", "interpolated_index"),
            ("2025-07-03", "observed_index"),
            ("2026-12-10", "scenario"),
        ):
            response = client.post("/api/v3/estimate", json={**BERLIN_APARTMENT, "valuation_date": day})
            assert response.status_code == 200
            body = response.json()
            forecast = body["forecast"]
            estimate = body["estimate"]
            curve = [*forecast["history"], forecast["anchor"], *forecast["points"]]
            monthly = next(point for point in curve if point["month"] == day[:7] + "-01")
            assert forecast["points"][-1]["month"] == "2050-12-01"
            assert body["currency"] == "EUR"
            assert estimate["source"] == monthly["source"] == expected_source
            assert estimate["price"] == monthly["price"]
            assert estimate["low"] is monthly["low"] is None
            assert estimate["high"] is monthly["high"] is None

        for day in ("2019-06-01", "2051-01-01"):
            response = client.post("/api/v3/estimate", json={**BERLIN_APARTMENT, "valuation_date": day})
            assert response.status_code == 422


def test_berlin_reports_inflation_adjusted_prices():
    import server

    with TestClient(server.app) as client:
        for day, expected_source, cpi in (
            ("2025-07-01", "observed", 122.2),
            ("2026-11-18", "observed", 125.9),
            ("2027-11-01", "assumption", 125.9 * 1.02),
        ):
            response = client.post("/api/v3/estimate", json={**BERLIN_APARTMENT, "valuation_date": day})
            assert response.status_code == 200
            body = response.json()
            assert body["inflation"]["reference_year"] == 2025
            assert body["inflation"]["observed_until"] == "2026-11-01"
            estimate = body["estimate"]
            forecast = body["forecast"]
            point = next(point for point in (forecast["anchor"], *forecast["points"])
                         if point["month"] == day[:7] + "-01")
            assert estimate["real"]["price"] == point["real"]["price"]
            assert estimate["real"]["price"] == round(estimate["price"] * 121.925 / cpi, 2)
            assert estimate["real"]["price_per_m2"] == round(estimate["price_per_m2"] * 121.925 / cpi, 2)
            assert estimate["real"]["source"] == point["real"]["source"] == expected_source
            assert estimate["real"]["low"] is estimate["real"]["high"] is None


def test_inflation_since_the_regional_report_year():
    import api
    import server

    with TestClient(server.app) as client:
        response = client.get("/api/v3/inflation")
        assert response.status_code == 200
        body = response.json()
        assert body["base_year"] == 2024
        assert body["assumed_annual_rate"] == 0.02
        latest, *later = body["points"]
        assert latest["month"] == body["observed_until"] == "2026-11-01"
        assert latest["source"] == "observed"
        assert latest["factor"] == pytest.approx(125.9 / 119.3333, abs=1e-5)
        assert [point["month"] for point in later] == ["2030-07-01", "2040-07-01", "2050-07-01"]
        assert {point["source"] for point in later} == {"assumption"}
        assert later[0]["factor"] == pytest.approx(latest["factor"] * 1.02 ** (44 / 12), abs=1e-5)
        assert later[2]["factor"] == pytest.approx(later[1]["factor"] * 1.02 ** 10, abs=1e-4)

        api.app.state.consumer_prices = None
        assert client.get("/api/v3/inflation").status_code == 503


def test_berlin_example_on_the_germany_page():
    """The page says that Berlin prices fell 2.4 % from 2022 to 2025 while consumer prices rose 10.7 %."""
    import csv
    import api

    with (api.MARKET_DIR / "apartment-prices.csv").open(encoding="utf-8") as stream:
        berlin = {row["year"]: float(row["price_per_m2"]) for row in csv.DictReader(stream)}
    cpi = {}
    with api.CPI_PATH.open(encoding="utf-8") as stream:
        for row in csv.DictReader(stream):
            cpi.setdefault(row["month"][:4], []).append(float(row["cpi"]))
    assert round((berlin["2025"] / berlin["2022"] - 1) * 100, 1) == -2.4
    assert round((sum(cpi["2025"]) / sum(cpi["2022"]) - 1) * 100, 1) == 10.7


def test_health_fails_without_market(tmp_path, monkeypatch):
    import api
    import server

    monkeypatch.setattr(api, "MARKET_DIR", tmp_path)
    with TestClient(server.app) as client:
        assert client.get("/healthz").status_code == 503
        assert client.get("/api/v2/market").status_code == 503


def test_frontend_cache_headers(tmp_path):
    from server import FrontendFiles

    (tmp_path / "index.html").write_text("<!doctype html>", encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "index-abc123.js").write_text("", encoding="utf-8")
    app = FastAPI()
    app.mount("/", FrontendFiles(directory=tmp_path, html=True))
    client = TestClient(app)

    assert client.get("/").headers["cache-control"] == "no-cache"
    assert client.get("/index.html").headers["cache-control"] == "no-cache"
    assert "immutable" in client.get("/assets/index-abc123.js").headers["cache-control"]
    assert "cache-control" not in client.get("/missing.js").headers
