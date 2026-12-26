"""Request limits: the limiter itself, and how server.py applies it."""

from fastapi.testclient import TestClient

from ratelimit import Rule, SlidingWindowLimiter, client_id, retry_after


BERLIN_APARTMENT = {
    "address": "Berlin", "property_type": "wohnung", "area_m2": 80,
    "rooms": 3, "year_built": 2000, "condition": "gepflegt", "floor": 0,
    "balcony": False, "garden": False, "station_km": 1,
    "valuation_date": "2025-07-01",
}


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_allows_the_limit_then_refuses_until_the_window_slides():
    clock = FakeClock()
    limiter = SlidingWindowLimiter(Rule(3, 60), clock=clock)
    assert [limiter.hit("a") for _ in range(3)] == [0, 0, 0]
    assert limiter.hit("a") == 60          # oldest request leaves the window in 60 s
    clock.now += 30
    assert limiter.hit("a") == 30
    assert limiter.hit("b") == 0           # other clients are counted separately
    clock.now += 30
    assert limiter.hit("a") == 0           # the first three have expired


def test_refused_requests_do_not_extend_the_wait():
    clock = FakeClock()
    limiter = SlidingWindowLimiter(Rule(1, 10), clock=clock)
    limiter.hit("a")
    for _ in range(100):
        limiter.hit("a")                   # hammering does not push the window
    clock.now += 10
    assert limiter.hit("a") == 0


def test_memory_stays_bounded_under_many_fake_clients():
    limiter = SlidingWindowLimiter(Rule(5, 60), max_clients=100, clock=FakeClock())
    for i in range(10_000):
        limiter.hit(f"10.0.{i // 256}.{i % 256}")
    assert len(limiter._hits) == 100


def test_purge_forgets_clients_once_the_window_has_passed():
    clock = FakeClock()
    limiter = SlidingWindowLimiter(Rule(2, 60), clock=clock)
    limiter.hit("old")
    clock.now += 30
    limiter.hit("recent")
    clock.now += 30
    limiter.purge()
    assert list(limiter._hits) == ["recent"]
    limiter.hit("recent")
    assert limiter.hit("recent") > 0       # a purge does not reset a running count


def test_server_purges_addresses_without_new_requests(monkeypatch):
    import time
    import server

    limiter = SlidingWindowLimiter(Rule(5, 0.05))
    monkeypatch.setattr(server, "api_limiter", limiter)
    monkeypatch.setattr(server, "PURGE_SECONDS", 0.01)
    with TestClient(server.app) as client:
        client.get("/api/v2/market")
        deadline = time.monotonic() + 5
        while limiter._hits and time.monotonic() < deadline:
            time.sleep(0.01)
        assert not limiter._hits


def test_client_id_uses_only_the_configured_header():
    scope = {
        "client": ("10.0.0.7", 5000),
        "headers": [(b"x-forwarded-for", b"1.2.3.4"), (b"true-client-ip", b"203.0.113.9")],
    }
    assert client_id(scope, "True-Client-IP") == "203.0.113.9"
    # Without a configured header, forged forwarding headers are ignored.
    assert client_id(scope, None) == "10.0.0.7"
    assert client_id({"client": ("10.0.0.7", 1), "headers": []}, "True-Client-IP") == "10.0.0.7"


def test_retry_after_is_whole_seconds_at_least_one():
    assert retry_after(0.01) == "1"
    assert retry_after(12.2) == "13"


def test_server_answers_429_with_retry_after_and_security_headers(monkeypatch):
    import server

    monkeypatch.setattr(server, "estimate_limiter", SlidingWindowLimiter(Rule(2, 60)))
    with TestClient(server.app) as client:
        for _ in range(2):
            assert client.post("/api/v3/estimate", json=BERLIN_APARTMENT).status_code == 200
        refused = client.post("/api/v3/estimate", json=BERLIN_APARTMENT)
        assert refused.status_code == 429
        assert int(refused.headers["retry-after"]) >= 1
        assert refused.json() == {"detail": "Too many requests, please slow down"}
        assert "content-security-policy" in refused.headers
        # Reading market data has its own, separate budget.
        assert client.get("/api/v2/market").status_code == 200


def test_forged_forwarded_for_does_not_reset_the_count(monkeypatch):
    import server

    monkeypatch.setattr(server, "estimate_limiter", SlidingWindowLimiter(Rule(1, 60)))
    monkeypatch.setattr(server, "CLIENT_IP_HEADER", "True-Client-IP")
    with TestClient(server.app) as client:
        real = {"True-Client-IP": "203.0.113.9"}
        assert client.post("/api/v3/estimate", json=BERLIN_APARTMENT, headers=real).status_code == 200
        for fake in ("1.1.1.1", "2.2.2.2", "3.3.3.3"):
            response = client.post(
                "/api/v3/estimate", json=BERLIN_APARTMENT,
                headers={**real, "X-Forwarded-For": fake},
            )
            assert response.status_code == 429


def test_frontend_and_health_check_are_not_limited(monkeypatch):
    import server

    monkeypatch.setattr(server, "api_limiter", SlidingWindowLimiter(Rule(1, 60)))
    with TestClient(server.app) as client:
        for _ in range(5):
            assert client.get("/healthz").status_code == 200
