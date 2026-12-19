"""Production entry point: the API under /api and the built frontend at /.

One process, one address: the frontend calls /api/v2/* (as in development, where
Vite proxies /api to api.py), so no CORS setup or API URL is needed.

    cd frontend && npm run build      # writes frontend/dist
    uvicorn server:app --host 0.0.0.0 --port 8000

FRONTEND_DIST overrides the directory of the built frontend.

Every response carries security headers (SECURITY_HEADERS below), and the API's
interactive documentation (/api/docs, /api/openapi.json) is off in production.
Set IMMOLENS_API_DOCS=1 to turn it back on, e.g. for local debugging.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles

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


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # A mounted app's own lifespan does not run; this one loads the models for it.
    async with api.app.router.lifespan_context(api.app):
        yield


app = FastAPI(title="ImmoLens", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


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
