"""server.py: API under /api, health check, built frontend at /."""

from fastapi import FastAPI
from fastapi.testclient import TestClient


def test_server_mounts_api_and_reports_health():
    import server

    # The committed King County bundle is the default market.
    with TestClient(server.app) as client:
        assert client.get("/healthz").status_code == 200
        market = client.get("/api/v2/market")
        assert market.status_code == 200
        assert market.json()["contract_version"] == 1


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
