import logging
from functools import lru_cache

from app.config import get_settings
from app.storage.base import StorageBackend

log = logging.getLogger("medory.storage")


@lru_cache
def get_storage() -> StorageBackend:
    s = get_settings()
    if s.r2_configured:
        from app.storage.s3 import S3Storage

        log.info("Documents: S3-compatible object storage (bucket=%s)", s.r2_bucket_name)
        return S3Storage(s.r2_endpoint, s.r2_access_key_id, s.r2_secret_access_key, s.r2_bucket_name)

    from app.storage.db import DbStorage

    log.info("Documents: stored in the database")
    return DbStorage()
