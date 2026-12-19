# ImmoLens: API and frontend in one container (server.py).
#   docker build -t immolens .
#   docker run -p 8000:8000 immolens        -> http://localhost:8000

# 1. Build the frontend (static files in frontend/dist).
FROM node:25-alpine AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2. Python runtime with the Berlin benchmark data.
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    LOKY_MAX_CPU_COUNT=1
WORKDIR /app

COPY requirements-api.txt .
RUN pip install --no-cache-dir -r requirements-api.txt

RUN useradd --create-home immolens
COPY --chown=immolens:immolens api.py server.py ratelimit.py ./
COPY --chown=immolens:immolens immolens_market/ immolens_market/
COPY --chown=immolens:immolens data/public/berlin/apartment-prices.csv data/public/berlin/
COPY --chown=immolens:immolens data/public/inflation/destatis-cpi.csv data/public/inflation/
COPY --from=frontend --chown=immolens:immolens /frontend/dist frontend/dist

USER immolens

EXPOSE 8000
# Render (and most hosts) pass the port in $PORT.
CMD ["sh", "-c", "uvicorn server:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
