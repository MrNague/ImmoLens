# Deploying ImmoLens

The app runs as one container: `server.py` serves the API under `/api` and the
built frontend at `/`. Berlin apartment reference prices are served from the
the bundled annual Berlin reports data. The build includes the German consumer
price index for inflation-adjusted values. The image needs no training step.

```powershell
docker build -t immolens .
docker run -p 8000:8000 immolens      # http://localhost:8000
```

Without Docker: `cd frontend; npm run build`, then `python server.py`.

## Render

1. Sign in at https://render.com with GitHub.
2. **New → Blueprint**, pick `MrNague/ImmoLens`. Render reads `render.yaml`
   (Docker, free plan, health check `/healthz`) and deploys `main`; every push
   to `main` deploys again.
3. The app is then at `https://immolens.onrender.com` (or the name Render gives).

The free plan sleeps after a while without visits; the first visit then takes
up to a minute. The frontend waits up to 90 s for that first request and says
the server is starting. A paid instance stays awake.

## Own domain

In Render: service → **Settings → Custom Domains → Add**, e.g.
`immolens.naguepc.de`. At the DNS provider of `naguepc.de`, add the record
Render shows (a `CNAME` from `immolens` to the `onrender.com` address). Render
issues the HTTPS certificate itself.

## Files

- `Dockerfile`: builds the frontend with Node, then a slim Python image with
  `requirements-api.txt` (no Streamlit or MLflow).
- `.dockerignore`: includes the Berlin benchmark inputs and excludes raw downloads, research and tests.
- `Dockerfile.legacy`: the older Streamlit/training image used by `docker-compose.yml`.
