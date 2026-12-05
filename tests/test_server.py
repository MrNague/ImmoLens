"""server.py: API under /api, health check, built frontend at /."""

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
