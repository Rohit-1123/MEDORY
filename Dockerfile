# syntax=docker/dockerfile:1

# ---- Stage 1: build the React app -----------------------------------------------------------------
FROM node:22-alpine AS frontend
WORKDIR /frontend
# Optional: names shown on the privacy policy page (set as env vars on the service to customise).
ARG VITE_ORG_NAME=""
ARG VITE_PRIVACY_EMAIL=""
ENV VITE_ORG_NAME=$VITE_ORG_NAME VITE_PRIVACY_EMAIL=$VITE_PRIVACY_EMAIL
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: FastAPI runtime that also serves the built frontend ---------------------------------
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    APP_ENV=production \
    FRONTEND_DIST=/app/frontend/dist

WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt

COPY backend/ ./
COPY --from=frontend /frontend/dist /app/frontend/dist

# Run as an unprivileged user
RUN useradd --create-home --uid 10001 medory && chown -R medory /app
USER medory

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD python -c "import os,urllib.request as u; u.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('PORT','8000'), timeout=4)" || exit 1

# Render (and most PaaS) inject $PORT; default to 8000 locally. --proxy-headers: trust the platform's TLS terminator.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
