from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


class Base(DeclarativeBase):
    pass


_settings = get_settings()
_is_sqlite = _settings.database_url.startswith("sqlite")
_connect_args = {"check_same_thread": False} if _is_sqlite else {"connect_timeout": 20}  # serverless Postgres may be waking up

# pool_pre_ping + pool_recycle: managed/serverless Postgres drops idle connections; reconnect transparently.
# Small pool: free database tiers allow only a handful of connections.
_pool = {} if _is_sqlite else {"pool_size": 5, "max_overflow": 5, "pool_recycle": 280}
engine = create_engine(_settings.database_url, pool_pre_ping=True, connect_args=_connect_args, **_pool)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
