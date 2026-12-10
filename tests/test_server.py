"""server.py: API under /api, health check, built frontend at /."""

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

        response = client.post("/api/v2/estimate", json=BERLIN_APARTMENT)
        assert response.status_code == 200
        estimate = response.json()
        assert estimate["region_id"] == "berlin"
        assert estimate["price"] == pytest.approx(440880.00)
        assert estimate["low"] is None and estimate["high"] is None
        response = client.post("/api/v2/estimate", json={**BERLIN_APARTMENT, "rooms": 5, "year_built": 2018})
        assert response.json()["price"] == estimate["price"]
        assert client.post("/api/v2/estimate", json={**BERLIN_APARTMENT, "property_type": "haus"}).status_code == 422
        assert client.post("/api/v2/estimate", json={**BERLIN_APARTMENT, "address": "Hamburg"}).status_code == 422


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


def test_health_fails_without_market(tmp_path, monkeypatch):
    import api
    import server

    monkeypatch.setattr(api, "MARKET_DIR", tmp_path)
    with TestClient(server.app) as client:
        assert client.get("/healthz").status_code == 503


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
