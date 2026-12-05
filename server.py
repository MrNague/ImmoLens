"""Production entry point: the API under /api and the built frontend at /.

One process, one address: the frontend calls /api/v2/* (as in development, where
Vite proxies /api to api.py), so no CORS setup or API URL is needed.

    cd frontend && npm run build      # writes frontend/dist
    uvicorn server:app --host 0.0.0.0 --port 8000

FRONTEND_DIST overrides the directory of the built frontend.
"""

from __future__ import annotations

from contextlib import asynccontextmanager
import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles

import api

FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST", Path(__file__).parent / "frontend" / "dist"))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # A mounted app's own lifespan does not run; this one loads the models for it.
    async with api.app.router.lifespan_context(api.app):
        yield


app = FastAPI(title="ImmoLens", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/healthz")
def healthz():
    """Ready once the market bundle is loaded (used by the host's health check)."""
    if getattr(api.app.state, "market", None) is None:
        raise HTTPException(status_code=503, detail="Market model not loaded")
    return {"status": "ok"}


app.mount("/api", api.app)

if FRONTEND_DIST.is_dir():
    # Routes are hash-based (#/schaetzung), so index.html at / is the only page.
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=os.environ.get("HOST", "127.0.0.1"), port=int(os.environ.get("PORT", "8000")))
