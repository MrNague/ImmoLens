"""Contract v1: validation, training, decomposition and API endpoints."""

from datetime import date
import json
import math

import pandas as pd
import pytest
from fastapi.testclient import TestClient

import api
from immolens_market import CONTRACT_VERSION
from immolens_market.contract import ContractError, match_region, validate_listings
from immolens_market.model import BundleError, MarketModel, save_bundle, train
from immolens_market.synthetic import generate


PROPERTY = {
    "address": "Lauterer Straße 45, 67657 Kaiserslautern",
    "property_type": "wohnung",
    "area_m2": 85,
    "rooms": 3,
    "year_built": 2015,
    "condition": "gepflegt",
    "floor": 2,
    "balcony": True,
    "garden": False,
    "station_km": 1.2,
}

SOURCE = {"name": "test", "license": "test", "url": None, "price_kind": "asking"}


@pytest.fixture(scope="module")
def bundle_dir(tmp_path_factory):
    listings, report = validate_listings(generate(rows=1500, seed=7))
    model, market, metadata = train(
        listings, data_mode="synthetic", source=SOURCE,
        min_region_listings=20, load_report=report.as_dict(),
    )
    directory = tmp_path_factory.mktemp("market")
    save_bundle(model, market, metadata, directory)
    return directory


@pytest.fixture(scope="module")
def market(bundle_dir):
    return MarketModel.load(bundle_dir)


def test_validation_drops_and_defaults():
    raw = pd.DataFrame({
        "listing_date": ["2024-01-05", "2024-02", "not a date", "2024-03-01"],
        "city": ["Berlin", "Berlin", "Berlin", "Berlin"],
        "property_type": ["Wohnung", "haus", "wohnung", "boot"],
        "area_m2": ["80,5", 120, 70, 60],
        "rooms": [3, 4, 2, 2],
        "year_built": [2000, 1990, 1980, 1970],
        "price_eur": [400000, 600000, 300000, 250000],
    })
    clean, report = validate_listings(raw, min_rows=1)
    assert len(clean) == 2
    assert clean["area_m2"].iloc[0] == 80.5
    assert report.dropped == {"invalid_date": 1, "unknown_property_type": 1}
    assert "condition" in report.defaulted_columns
    assert set(clean["condition"]) == {"gepflegt"}


def test_validation_requires_columns():
    with pytest.raises(ContractError, match="price_eur"):
        validate_listings(pd.DataFrame({"city": ["Berlin"]}), min_rows=1)


def test_match_region_alias_and_postcode(market):
    regions = market.market["regions"]
    assert match_region("Hauptstraße 1, München", regions)[0]["id"] == "muenchen"
    assert match_region("Musterweg 3, 67657", regions)[0]["id"] == "kaiserslautern"
    assert match_region("Irgendwo", regions) == (None, False)


def test_market_snapshot_shape(market):
    snapshot = market.market
    assert snapshot["contract_version"] == CONTRACT_VERSION
    assert snapshot["data_mode"] == "synthetic"
    assert snapshot["model_id"].startswith("synthetic-hgb-")
    months = len(snapshot["national"]["index"])
    assert snapshot["national"]["index"][snapshot["reference_month"]] == pytest.approx(1.0)
    for region in snapshot["regions"]:
        assert len(region["index"]) == months
        assert region["price_per_m2"] > 0
    assert 0 < snapshot["metrics"]["ratio_low"] < 1 < snapshot["metrics"]["ratio_high"]
    assert snapshot["metrics"]["r2"] > 0.6


def test_estimate_decomposes_exactly(market):
    result = market.estimate(PROPERTY, date(2026, 6, 1))
    product = result["base_price"] * math.prod(f["factor"] for f in result["factors"]) * result["market_factor"]
    assert product == pytest.approx(result["price"], rel=1e-6)
    assert result["region_id"] == "kaiserslautern"
    assert result["low"] < result["price"] < result["high"]


def test_unknown_address_uses_national(market):
    result = market.estimate({**PROPERTY, "address": "Nirgendwo 1"}, date(2026, 6, 1))
    assert result["region_id"] == "de"
    assert "REGION_NOT_RECOGNIZED" in result["warnings"]


def test_synthetic_market_has_no_fixed_inputs(market):
    assert market.market["fixed_inputs"] == {}


def test_constant_inputs_are_fixed_and_ignored():
    listings, _ = validate_listings(generate(rows=600, seed=3), min_rows=1)
    houses = listings.assign(property_type="haus", floor=0, balcony=0, station_km=1.0)
    model, snapshot, metadata = train(houses, data_mode="synthetic", source=SOURCE, min_region_listings=20)
    assert snapshot["fixed_inputs"] == {"property_type": "haus", "floor": 0, "balcony": 0, "station_km": 1.0}
    json.dumps(snapshot["fixed_inputs"])  # plain values, not numpy scalars

    loaded = MarketModel(model, {**snapshot, "model_id": "x"}, metadata)
    asked = loaded.estimate({**PROPERTY, "balcony": True, "station_km": 9.0}, date(2026, 6, 1))
    plain = loaded.estimate({**PROPERTY, "property_type": "haus", "floor": 0, "balcony": False, "station_km": 1.0}, date(2026, 6, 1))
    assert asked["price"] == plain["price"]


def test_public_mode_requires_attribution():
    listings, _ = validate_listings(generate(rows=300, seed=1), min_rows=1)
    with pytest.raises(ValueError, match="license"):
        train(listings, data_mode="public", source={**SOURCE, "license": ""})


def test_tampered_bundle_is_rejected(bundle_dir, tmp_path):
    for name in ("model.joblib", "market.json", "metadata.json"):
        (tmp_path / name).write_bytes((bundle_dir / name).read_bytes())
    metadata = json.loads((tmp_path / "metadata.json").read_text(encoding="utf-8"))
    metadata["model_sha256"] = "0" * 64
    (tmp_path / "metadata.json").write_text(json.dumps(metadata), encoding="utf-8")
    with pytest.raises(BundleError, match="checksum"):
        MarketModel.load(tmp_path)


@pytest.fixture
def client(bundle_dir, monkeypatch):
    monkeypatch.setattr(api, "MARKET_DIR", bundle_dir)
    with TestClient(api.app) as test_client:
        yield test_client


def test_api_market_and_estimate(client):
    snapshot = client.get("/v2/market").json()
    assert snapshot["data_mode"] == "synthetic"

    response = client.post("/v2/estimate", json={**PROPERTY, "valuation_date": "2026-06-01"})
    assert response.status_code == 200
    body = response.json()
    assert body["model_id"] == snapshot["model_id"]
    assert body["region_id"] == "kaiserslautern"
    assert "SYNTHETIC_DATA" in body["warnings"]


def test_forecast_keeps_calibrated_range_for_trained_bundle(client):
    response = client.post("/v3/estimate", json={**PROPERTY, "valuation_date": "2026-12-10"})
    assert response.status_code == 200
    body = response.json()
    estimate = body["estimate"]
    point = next(point for point in body["forecast"]["points"] if point["month"] == "2026-12-01")
    assert point["source"] == "scenario"
    for field in ("price", "low", "high"):
        assert estimate[field] == point[field]
    assert estimate["low"] < estimate["price"] < estimate["high"]
    assert estimate["projection"]["factor"] > 0


def test_api_rejects_invalid_input(client):
    assert client.post("/v2/estimate", json={**PROPERTY, "area_m2": 5}).status_code == 422
    assert client.post("/v2/estimate", json={**PROPERTY, "extra": 1}).status_code == 422


def test_api_without_bundle_returns_503(tmp_path, monkeypatch):
    monkeypatch.setattr(api, "MARKET_DIR", tmp_path)
    with TestClient(api.app) as test_client:
        assert test_client.get("/v2/market").status_code == 503


def test_kc_house_adapter_maps_to_contract():
    from immolens_market.adapters.kc_house import convert

    raw = pd.DataFrame({
        "date": ["20141013T000000"], "price": [221900.0], "bedrooms": [3],
        "sqft_living": [1180], "sqft_lot": [5650], "condition": [3],
        "yr_built": [1955], "zipcode": ["98178"],
    })
    clean, report = validate_listings(convert(raw), min_rows=1)
    row = clean.iloc[0]
    assert report.rows_kept == 1
    assert row["city"] == "Seattle 98178" and row["postcode"] == "98178"
    assert row["area_m2"] == pytest.approx(109.6, abs=0.1)
    assert row["rooms"] == 4 and row["condition"] == "gepflegt" and row["garden"] == 1


def test_price_index_attaches_observed_levels_and_long_run():
    from immolens_market.price_index import attach

    rows = []
    for year in range(1990, 2017):
        rows.append({"kind": "county", "series": "53033", "year": year, "quarter": 0, "hpi": 100 * 1.05 ** (year - 1990)})
        rows.append({"kind": "zip", "series": "98103", "year": year, "quarter": 0, "hpi": 100 * 1.10 ** (year - 1990)})
        for quarter in range(1, 5):
            rows.append({"kind": "msa", "series": "42644", "year": year, "quarter": quarter,
                         "hpi": 100 * 1.05 ** (year - 1990 + (quarter - 1) / 4)})
    rows.append({"kind": "msa", "series": "42644", "year": 2017, "quarter": 1, "hpi": 100 * 1.05 ** 27})
    market = {
        "index_start": "2014-05",
        "national": {"index": [1.0] * 13},
        "regions": [
            {"id": "a", "plz": ["98103"], "index": [1.0] * 13},
            {"id": "b", "plz": ["98999"], "index": [1.0] * 13},
        ],
    }
    attach(market, pd.DataFrame(rows))

    info = market["price_index"]
    assert info["observed_until"] == "2017-02"
    assert info["long_run"]["growth"] == pytest.approx(0.05, abs=1e-4)
    assert info["regions_covered"] == 1
    # Data ends May 2015; 21 observed months to Feb 2017.
    zip_levels = market["regions"][0]["observed"]
    assert len(zip_levels) == 21 == len(market["national"]["observed"])
    # The ZIP grows 10 % a year up to its last annual point (July 2016)...
    assert zip_levels[13] == pytest.approx(1.10 ** (14 / 12), rel=1e-3)
    # ...then follows the metro area; a region without its own series uses the county.
    assert zip_levels[-1] / zip_levels[13] == pytest.approx(1.05 ** (7 / 12), rel=1e-3)
    assert market["regions"][1]["observed"] == market["national"]["observed"]
