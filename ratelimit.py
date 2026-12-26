"""Per-client request limits for the public API (used by server.py).

Why: without a limit, one script can send thousands of valuation requests a
minute and keep the (single, small) server busy for everyone else.

How: a sliding window per client. Each client may make at most `limit`
requests per `window` seconds; the next one gets HTTP 429 with Retry-After.
Counts live in memory: fine for one server process, reset on restart.
server.py calls purge() regularly, so an address is forgotten about a minute
after its last counted request. With
several instances, move them to a shared store (e.g. Redis).

Who is "a client": by default the address of the TCP connection. Behind a
proxy that is the proxy's address, so IMMOLENS_CLIENT_IP_HEADER names a header
that the proxy sets and the visitor cannot forge. On Render that is
True-Client-IP (set by Cloudflare). Never X-Forwarded-For: Render only appends
to it, so its first entry is whatever the visitor wrote.
"""

from __future__ import annotations

from collections import OrderedDict, deque
from dataclasses import dataclass
import math
import time


@dataclass(frozen=True)
class Rule:
    limit: int      # requests allowed ...
    window: float   # ... per this many seconds


class SlidingWindowLimiter:
    def __init__(self, rule: Rule, max_clients: int = 10_000, clock=time.monotonic):
        self.rule = rule
        self.max_clients = max_clients
        self.clock = clock
        # client -> timestamps of its recent requests, least recently seen first
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()

    def hit(self, client: str) -> float:
        """Record a request. Returns 0 if allowed, else seconds until it would be."""
        now = self.clock()
        hits = self._hits.get(client)
        if hits is None:
            hits = self._hits[client] = deque()
            # Bounded memory: forget the client seen longest ago. A flood of
            # fake identities can only push out old entries, never grow RAM.
            while len(self._hits) > self.max_clients:
                self._hits.popitem(last=False)
        else:
            self._hits.move_to_end(client)

        while hits and hits[0] <= now - self.rule.window:
            hits.popleft()
        if len(hits) >= self.rule.limit:
            return max(hits[0] + self.rule.window - now, 0.001)
        hits.append(now)
        return 0.0

    def purge(self) -> None:
        """Forget every client whose requests have all left the window."""
        oldest = self.clock() - self.rule.window
        for client in [c for c, hits in self._hits.items() if not hits or hits[-1] <= oldest]:
            del self._hits[client]


def client_id(scope: dict, trusted_header: str | None) -> str:
    """Who sent this request, for counting purposes."""
    if trusted_header:
        wanted = trusted_header.lower().encode("latin-1")
        for name, value in scope.get("headers", []):
            if name == wanted:
                value = value.decode("latin-1").strip()
                if value:
                    return value
    client = scope.get("client")
    return client[0] if client else "unknown"


def retry_after(seconds: float) -> str:
    return str(max(1, math.ceil(seconds)))
