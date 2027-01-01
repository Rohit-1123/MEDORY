import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def normalize_database_url(url: str) -> str:
    """Render/Heroku style URLs use `postgres://`; SQLAlchemy needs a driver name."""
    if url.startswith("postgres://"):
        return "postgresql+psycopg2://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


@dataclass(frozen=True)
class Settings:
    app_env: str
    database_url: str
    # Optional S3-compatible object storage (Cloudflare R2). Without it, files are stored in PostgreSQL.
    r2_endpoint: str
    r2_access_key_id: str
    r2_secret_access_key: str
    r2_bucket_name: str
    max_upload_size_mb: int
    signed_url_ttl_seconds: int
    timezone: str
    frontend_dist: Path
    auto_migrate: bool
    # Auth / sessions
    admin_email: str
    admin_password: str
    staff_idle_minutes: int
    patient_idle_minutes: int
    session_absolute_hours: int
    cookie_secure: bool
    max_failed_logins: int
    lockout_minutes: int
    demo_mode: bool
    registration_open: bool
    keep_awake_url: str
    client_ip_header: str
    # Privacy core
    data_encryption_key: str
    require_mfa: bool
    care_team_required: bool
    care_assignment_days: int
    break_glass_minutes: int
    privacy_notice_version: str
    share_max_hours: int
    retention_years: int

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024

    @property
    def r2_configured(self) -> bool:
        return all(
            [self.r2_endpoint, self.r2_access_key_id, self.r2_secret_access_key, self.r2_bucket_name]
        )

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def cookie_name(self) -> str:
        # The __Host- prefix forces Secure + Path=/ + no Domain: the cookie can't be set by sibling subdomains.
        return "__Host-medory_session" if self.cookie_secure else "medory_session"


@lru_cache
def get_settings() -> Settings:
    default_dist = REPO_DIR / "frontend" / "dist"
    env = os.environ.get("APP_ENV", "development")
    return Settings(
        app_env=env,
        database_url=normalize_database_url(
            os.environ.get("DATABASE_URL") or f"sqlite:///{BACKEND_DIR / 'medory.db'}"
        ),
        r2_endpoint=os.environ.get("R2_ENDPOINT", ""),
        r2_access_key_id=os.environ.get("R2_ACCESS_KEY_ID", ""),
        r2_secret_access_key=os.environ.get("R2_SECRET_ACCESS_KEY", ""),
        r2_bucket_name=os.environ.get("R2_BUCKET_NAME", ""),
        max_upload_size_mb=_int("MAX_UPLOAD_SIZE_MB", 20),
        signed_url_ttl_seconds=_int("SIGNED_URL_TTL_SECONDS", 120),
        timezone=os.environ.get("APP_TIMEZONE", "Asia/Kolkata"),
        frontend_dist=Path(os.environ.get("FRONTEND_DIST") or default_dist),
        auto_migrate=_bool("AUTO_MIGRATE", True),
        admin_email=os.environ.get("ADMIN_EMAIL", "").strip().lower(),
        admin_password=os.environ.get("ADMIN_PASSWORD", ""),
        staff_idle_minutes=_int("STAFF_IDLE_MINUTES", 30),
        patient_idle_minutes=_int("PATIENT_IDLE_MINUTES", 10),
        session_absolute_hours=_int("SESSION_ABSOLUTE_HOURS", 12),
        cookie_secure=_bool("COOKIE_SECURE", env == "production"),
        max_failed_logins=_int("MAX_FAILED_LOGINS", 5),
        lockout_minutes=_int("LOCKOUT_MINUTES", 15),
        # Demo mode = a one-click sign-in as a sample account. On for local development, OFF in production
        # unless DEMO_MODE=true is set deliberately. Never enable it with real patient data.
        demo_mode=_bool("DEMO_MODE", env != "production"),
        registration_open=_bool("ALLOW_REGISTRATION", True),
        # Free hosts sleep when idle. On Render RENDER_EXTERNAL_URL is the public address; ping it while KEEP_AWAKE is on.
        keep_awake_url=(os.environ.get("RENDER_EXTERNAL_URL", "").rstrip("/") if _bool("KEEP_AWAKE", True) else ""),
        # Render sits behind Cloudflare, so the last X-Forwarded-For entry there is a shared proxy, not the visitor.
        # Cloudflare overwrites this header with the real address. Elsewhere clients could forge it: leave it unset.
        client_ip_header="cf-connecting-ip" if os.environ.get("RENDER") else "",
        # Encrypts clinical fields and files at the application layer, and keys the audit hash chain.
        # Required in production. Losing it makes encrypted data unreadable: back it up apart from the database.
        data_encryption_key=os.environ.get("DATA_ENCRYPTION_KEY", ""),
        require_mfa=_bool("REQUIRE_MFA", env == "production"),
        # Staff see clinical data only for patients they are assigned to (or via audited emergency access).
        care_team_required=_bool("CARE_TEAM_REQUIRED", True),
        care_assignment_days=_int("CARE_ASSIGNMENT_DAYS", 30),
        break_glass_minutes=_int("BREAK_GLASS_MINUTES", 60),
        # Bump when the privacy notice changes: consents record which version the patient saw.
        privacy_notice_version=os.environ.get("PRIVACY_NOTICE_VERSION", "2026-10"),
        share_max_hours=_int("SHARE_MAX_HOURS", 168),
        # How long a patient's record must be kept after their last activity before it may be erased. Laws differ
        # (India: 3+ years under MCI rules, often longer by state or for medico-legal cases; US: by state). Ask counsel.
        retention_years=_int("RETENTION_YEARS", 10),
    )
