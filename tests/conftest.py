import sys

import pytest


@pytest.fixture(autouse=True)
def fresh_rate_limits():
    """Each test starts with empty request counters (server.py keeps them per process)."""
    server = sys.modules.get("server")
    if server is not None:
        server.estimate_limiter._hits.clear()
        server.api_limiter._hits.clear()
    yield
