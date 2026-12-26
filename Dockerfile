# ImmoLens: API and frontend in one container (server.py).
#   docker build -t immolens .
#   docker run -p 8000:8000 immolens        -> http://localhost:8000

# 1. Build the frontend (static files in frontend/dist).
FROM node:26-alpine AS frontend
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

# The app runs as an unprivileged user, and its files belong to root: the
# running process can read its code and data but not change them. If a bug
# ever let someone control the process, they could not rewrite the app.
RUN useradd --create-home immolens
COPY api.py server.py ratelimit.py ./
COPY immolens_market/ immolens_market/
COPY data/public/berlin/apartment-prices.csv data/public/berlin/
COPY data/public/inflation/destatis-cpi.csv data/public/inflation/
COPY --from=frontend /frontend/dist frontend/dist

USER immolens

EXPOSE 8000
# Render (and most hosts) pass the port in $PORT.
# No access log: it would record visitors' IP addresses. Errors are still logged.
CMD ["sh", "-c", "uvicorn server:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*' --no-access-log"]
