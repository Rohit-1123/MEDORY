import asyncio
import logging
import urllib.request
from contextlib import asynccontextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import BACKEND_DIR, get_settings
from app.errors import AppError
from app.routers import (
    admin, auth, care, consents, dashboard, documents, health, me, nfc, patients, prescriptions, records, share,
)
from app.security.bootstrap import ensure_first_admin
from app.security.crypto import check_key

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("medory")


def run_migrations() -> None:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    command.upgrade(cfg, "head")


def _ping(url: str) -> None:
    with urllib.request.urlopen(url, timeout=15):  # noqa: S310 - our own public URL
        pass


async def _keep_awake(base_url: str) -> None:
    """Free hosting sleeps after ~15 idle minutes; requesting our own public URL counts as traffic."""
    while True:
        await asyncio.sleep(600)
        try:
            await asyncio.to_thread(_ping, f"{base_url}/api/health")
        except Exception:  # noqa: BLE001 - best effort only
            log.warning("keep-awake ping failed")


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings = get_settings()
    check_key()  # fail fast in production without DATA_ENCRYPTION_KEY (before any data is touched)
    if settings.auto_migrate:
        run_migrations()
    ensure_first_admin()
    keeper = asyncio.create_task(_keep_awake(settings.keep_awake_url)) if settings.keep_awake_url else None
    log.info("MEDORY started (env=%s, keep_awake=%s)", settings.app_env, bool(keeper))
    try:
        yield
    finally:
        if keeper:
            keeper.cancel()


_settings = get_settings()
app = FastAPI(
    title="MEDORY", version="2.0.0", lifespan=lifespan,
    # Interactive API docs are a development aid only.
    docs_url=None if _settings.is_production else "/api/docs",
    redoc_url=None,
    openapi_url=None if _settings.is_production else "/api/openapi.json",
)

# ---- API ---------------------------------------------------------------------------------------
api = APIRouter(prefix="/api")
for module in (
    health, auth, patients, care, consents, records, prescriptions, documents, dashboard, me, share, admin, nfc,
):
    api.include_router(module.router)
app.include_router(api)

# ---- Security headers / transport -------------------------------------------------------------------
_CSP = "; ".join([
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",  # React inline style attributes
    "img-src 'self' data: blob: https://*.r2.cloudflarestorage.com",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-src 'self' https://*.r2.cloudflarestorage.com",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
])


def _max_body() -> int:
    return get_settings().max_upload_bytes + 1024 * 1024  # room for the other form fields


def _too_large() -> str:
    return f"File is larger than the {get_settings().max_upload_size_mb} MB limit."


class BodyLimit:
    """Counts bytes as they arrive: a chunked request has no Content-Length to check up front."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        seen = 0

        async def limited():
            nonlocal seen
            message = await receive()
            seen += len(message.get("body", b""))
            if seen > _max_body():
                raise HTTPException(413, _too_large())
            return message

        await self.app(scope, limited if scope["type"] == "http" else receive, send)


app.add_middleware(BodyLimit)


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    s = get_settings()
    if s.is_production and request.headers.get("x-forwarded-proto", "https") == "http" and request.url.path != "/api/health":
        return RedirectResponse(str(request.url.replace(scheme="https")), status_code=308)
    # The body is parsed before sign-in is checked, so cap it here or anyone could fill the disk with one request.
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > _max_body():
        return JSONResponse({"error": "FILE_TOO_LARGE", "message": _too_large()}, 413)
    response = await call_next(request)
    h = response.headers
    h["Content-Security-Policy"] = _CSP
    h["X-Content-Type-Options"] = "nosniff"
    h["X-Frame-Options"] = "SAMEORIGIN"
    h["Referrer-Policy"] = "no-referrer"
    h["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=(), payment=(), usb=()"
    h["Cross-Origin-Opener-Policy"] = "same-origin"
    h["Cross-Origin-Resource-Policy"] = "same-origin"
    if s.is_production:
        h["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if request.url.path.startswith("/api/") and "cache-control" not in h:
        h["Cache-Control"] = "no-store"  # API responses hold personal data: never cache them
    return response


# ---- Error format: {"error": CODE, "message": "..."} --------------------------------------------
@app.exception_handler(AppError)
async def app_error_handler(_: Request, exc: AppError):
    body = {"error": exc.error, "message": exc.message}
    if exc.details:
        body["details"] = exc.details
    return JSONResponse(body, status_code=exc.status_code)


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError):
    details = [
        {"field": ".".join(str(p) for p in e["loc"] if p not in ("body", "query", "path")), "message": e["msg"].removeprefix("Value error, ")}
        for e in exc.errors()
    ]
    first = details[0] if details else {"field": "", "message": "Invalid request."}
    message = f'{first["field"]}: {first["message"]}' if first["field"] else first["message"]
    return JSONResponse({"error": "VALIDATION_ERROR", "message": message, "details": details}, status_code=422)


_STATUS_CODES = {404: "NOT_FOUND", 405: "METHOD_NOT_ALLOWED", 413: "FILE_TOO_LARGE"}


@app.exception_handler(StarletteHTTPException)
async def http_error_handler(_: Request, exc: StarletteHTTPException):
    code = _STATUS_CODES.get(exc.status_code, "HTTP_ERROR")
    return JSONResponse({"error": code, "message": str(exc.detail)}, status_code=exc.status_code)


@app.exception_handler(Exception)
async def unhandled_handler(_: Request, exc: Exception):
    log.exception("Unhandled error", exc_info=exc)
    return JSONResponse({"error": "INTERNAL_ERROR", "message": "Something went wrong on our side."}, status_code=500)


# ---- Frontend (built React app) served from the same origin ---------------------------------------
def _mount_frontend() -> None:
    dist: Path = get_settings().frontend_dist
    index = dist / "index.html"
    if not index.is_file():
        log.warning("Frontend build not found at %s - only the API is available.", dist)
        return

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    async def spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            return JSONResponse({"error": "NOT_FOUND", "message": "Unknown API endpoint."}, status_code=404)
        candidate = (dist / full_path).resolve()
        if full_path and dist.resolve() in candidate.parents and candidate.is_file():
            headers = {"Cache-Control": "public, max-age=31536000, immutable"} if full_path.startswith("assets/") else {}
            return FileResponse(candidate, headers=headers)
        # Client-side routes (/patient/MED-...) fall back to the SPA shell so refresh works.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})


_mount_frontend()
