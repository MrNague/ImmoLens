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
  `requirements-api.txt`.
- `.dockerignore`: includes the Berlin benchmark inputs and excludes raw downloads, research and tests.

## Security

`server.py` adds security headers to every response: a Content-Security-Policy
(scripts, styles, fonts, images and requests from this site only, no inline
scripts, no embedding in frames), `X-Frame-Options`, `X-Content-Type-Options`,
`Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and HSTS
over HTTPS. `tests/test_security.py` checks them.

- **No inline `<script>`** in `frontend/index.html`: the CSP blocks it. Put
  code in a file under `frontend/public/` (see `theme-init.js`) or in `src/`.
- **New external resource** (font CDN, analytics, image host): add its
  address to the matching directive of `CONTENT_SECURITY_POLICY` in
  `server.py`, otherwise the browser refuses it.
- **API documentation** (`/api/docs`) is off in production. For local
  debugging: `IMMOLENS_API_DOCS=1 python server.py`. `python api.py` keeps it on.

## Request limits

`/api` requests are limited per visitor (`ratelimit.py`): 60 valuations
(`POST .../estimate`) and 120 other API requests per minute. Above that the
API answers `429 Too Many Requests` with a `Retry-After` header, and the app
asks the visitor to wait a moment. The frontend files and `/healthz` are not
limited.

- **Who is a visitor:** `IMMOLENS_CLIENT_IP_HEADER` names the header with the
  real address. `render.yaml` sets `True-Client-IP` (Cloudflare, in front of
  Render). Never use `X-Forwarded-For` for this: Render only appends to it, so
  a visitor can write any address into it and dodge the limit.
- **Changing the limits:** `IMMOLENS_RATE_ESTIMATE` and `IMMOLENS_RATE_API`
  (requests per minute).
- **Limits of this design:** counters live in the process memory. They reset
  on each deploy or restart, and with several instances each counts on its
  own. For that, move them to a shared store such as Redis. Against large
  distributed attacks, use the host's or Cloudflare's protection instead.
