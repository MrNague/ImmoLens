"""Security protections of the production app (server.py).

These tests fail if a header, the closed API documentation or the generic
error message disappears by accident.
"""

import os
from pathlib import Path
import subprocess
import sys

from fastapi.testclient import TestClient


ROOT = Path(__file__).resolve().parents[1]


def test_every_response_carries_security_headers():
    import server

    with TestClient(server.app) as client:
        for path in ("/healthz", "/api/v2/market"):
            headers = client.get(path).headers
            csp = headers["content-security-policy"]
            assert "default-src 'self'" in csp
            assert "script-src 'self'" in csp
            assert "frame-ancestors 'none'" in csp
            assert "object-src 'none'" in csp
            assert headers["x-frame-options"] == "DENY"
            assert headers["x-content-type-options"] == "nosniff"
            assert headers["referrer-policy"] == "strict-origin-when-cross-origin"
            assert "camera=()" in headers["permissions-policy"]
            assert headers["cross-origin-opener-policy"] == "same-origin"


def test_scripts_may_not_run_inline():
    import server

    script_src = next(
        part for part in server.CONTENT_SECURITY_POLICY.split("; ")
        if part.startswith("script-src")
    )
    assert "unsafe-inline" not in script_src and "unsafe-eval" not in script_src
    # index.html must therefore load its theme script from a file.
    html = (ROOT / "frontend" / "index.html").read_text(encoding="utf-8")
    assert "<script>" not in html
    assert '<script src="/theme-init.js"></script>' in html
    assert (ROOT / "frontend" / "public" / "theme-init.js").is_file()


def test_hsts_only_over_https():
    import server

    with TestClient(server.app) as client:
        assert "strict-transport-security" not in client.get("/healthz").headers
    with TestClient(server.app, base_url="https://testserver") as client:
        assert client.get("/healthz").headers["strict-transport-security"].startswith("max-age=31536000")


def _docs_status(env):
    """Status codes of the API docs in a fresh process (FastAPI fixes them at import)."""
    code = (
        "from fastapi.testclient import TestClient\n"
        "import server\n"
        "with TestClient(server.app) as c:\n"
        "    print(*(c.get(p).status_code for p in ('/api/docs', '/api/redoc', '/api/openapi.json')))\n"
    )
    clean = {k: v for k, v in os.environ.items() if k != "IMMOLENS_API_DOCS"}
    result = subprocess.run(
        [sys.executable, "-c", code], cwd=ROOT, env={**clean, **env},
        capture_output=True, text=True, check=True,
    )
    return result.stdout.split()


def test_api_docs_are_closed_in_production():
    assert _docs_status({}) == ["404", "404", "404"]


def test_api_docs_can_be_opened_for_debugging():
    assert _docs_status({"IMMOLENS_API_DOCS": "1"}) == ["200", "200", "200"]


def test_unavailable_model_does_not_reveal_internals():
    import api

    with TestClient(api.app) as client:
        market = api.app.state.market
        api.app.state.market = None
        try:
            response = client.get("/v2/market")
        finally:
            api.app.state.market = market
    assert response.status_code == 503
    assert response.json() == {"detail": "Service temporarily unavailable"}
