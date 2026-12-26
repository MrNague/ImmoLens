"""Production entry point: the API under /api and the built frontend at /.

One process, one address: the frontend calls /api/v2/* (as in development, where
Vite proxies /api to api.py), so no CORS setup or API URL is needed.

    cd frontend && npm run build      # writes frontend/dist
    uvicorn server:app --host 0.0.0.0 --port 8000

FRONTEND_DIST overrides the directory of the built frontend.

Every response carries security headers (SECURITY_HEADERS below), and the API's
interactive documentation (/api/docs, /api/openapi.json) is off in production.
Set IMMOLENS_API_DOCS=1 to turn it back on, e.g. for local debugging.
Requests to /api are limited per visitor (ratelimit.py): HTTP 429 when exceeded.
"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager, suppress
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from ratelimit import Rule, SlidingWindowLimiter, client_id, retry_after

# Production default: no public API documentation. Must be set before api is
# imported, because FastAPI registers the /docs routes when the app is created.
os.environ.setdefault("IMMOLENS_API_DOCS", "0")

import api  # noqa: E402

FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST", Path(__file__).parent / "frontend" / "dist"))


class FrontendFiles(StaticFiles):
    """The built frontend, with cache headers that keep deploys visible.

    Files under assets/ carry a content hash in their name, so browsers may keep
    them for a year. Everything else (index.html above all) is revalidated on
    every visit; otherwise a browser can keep showing the previous version.
    """

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code in (200, 304):
            # Starlette gives an OS path here (assets\x.js on Windows).
            if path.replace("\\", "/").startswith("assets/"):
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            else:
                response.headers["Cache-Control"] = "no-cache"
        return response


async def forget_old_clients():
    """Drop visitors' addresses from memory soon after their last request."""
    while True:
        await asyncio.sleep(PURGE_SECONDS)
        estimate_limiter.purge()
        api_limiter.purge()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # A mounted app's own lifespan does not run; this one loads the models for it.
    async with api.app.router.lifespan_context(api.app):
        purging = asyncio.create_task(forget_old_clients())
        try:
            yield
        finally:
            purging.cancel()
            with suppress(asyncio.CancelledError):
                await purging


app = FastAPI(title="ImmoLens", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


# Request limits per client (see ratelimit.py). A valuation computes a whole
# monthly curve, so it gets the tighter limit. Measured: browsing every page,
# typing an area and switching scenarios sends about 10 valuations in 20 s, so
# 60 a minute leaves room for a busy visitor, or a few sharing one address
# (a university network), while a flooding script is stopped within a second.
# Overridable for tests or a bigger server.
ESTIMATE_RULE = Rule(int(os.environ.get("IMMOLENS_RATE_ESTIMATE", "60")), 60)
API_RULE = Rule(int(os.environ.get("IMMOLENS_RATE_API", "120")), 60)
# Header with the visitor's real address, set by the host's proxy (Render:
# True-Client-IP). Unset: the connection's address (local runs, tests).
CLIENT_IP_HEADER = os.environ.get("IMMOLENS_CLIENT_IP_HEADER") or None

estimate_limiter = SlidingWindowLimiter(ESTIMATE_RULE)
api_limiter = SlidingWindowLimiter(API_RULE)
PURGE_SECONDS = 10  # how often expired addresses are removed from memory


@app.middleware("http")
async def limit_api_requests(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/"):
        limiter = (
            estimate_limiter
            if request.method == "POST" and path.endswith("/estimate")
            else api_limiter
        )
        wait = limiter.hit(client_id(request.scope, CLIENT_IP_HEADER))
        if wait:
            return JSONResponse(
                {"detail": "Too many requests, please slow down"},
                status_code=429,
                headers={"Retry-After": retry_after(wait)},
            )
    return await call_next(request)


# Content-Security-Policy: the browser only runs scripts, styles, fonts, images
# and requests from this site itself. Inline scripts are refused (the theme
# script lives in /theme-init.js for that reason); inline style *attributes*
# stay allowed because React components set positions and colours with them.
CONTENT_SECURITY_POLICY = "; ".join([
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
])

SECURITY_HEADERS = {
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
    # Older browsers that ignore frame-ancestors: no embedding in frames (clickjacking).
    "X-Frame-Options": "DENY",
    # Never guess a file's type from its content (MIME sniffing).
    "X-Content-Type-Options": "nosniff",
    # Other sites only learn the origin, never the full page address.
    "Referrer-Policy": "strict-origin-when-cross-origin",
    # The app needs none of these browser features.
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    # Pages opened from here cannot reach back into this window.
    "Cross-Origin-Opener-Policy": "same-origin",
}

# HSTS: once a browser has seen the site over HTTPS, it refuses plain HTTP for a year.
HSTS = "max-age=31536000; includeSubDomains"


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    for name, value in SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    # Only over HTTPS (Render's proxy sets the scheme through X-Forwarded-Proto);
    # sending it on http://localhost would be ignored and only confuse.
    if request.url.scheme == "https":
        response.headers.setdefault("Strict-Transport-Security", HSTS)
    return response


@app.get("/healthz")
def healthz():
    """Ready once the market bundle is loaded (used by the host's health check)."""
    if getattr(api.app.state, "market", None) is None:
        raise HTTPException(status_code=503, detail="Market model not loaded")
    return {"status": "ok"}


app.mount("/api", api.app)

if FRONTEND_DIST.is_dir():
    # Routes are hash-based (#/schaetzung), so index.html at / is the only page.
    app.mount("/", FrontendFiles(directory=FRONTEND_DIST, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8000")))
