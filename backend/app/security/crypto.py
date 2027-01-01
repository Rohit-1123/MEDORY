"""Application-layer encryption (AES-256-GCM) for clinical fields and files, plus the audit-chain HMAC key.

Both keys are derived from DATA_ENCRYPTION_KEY, so a stolen database dump or bucket is unreadable without it.
Values written before encryption was enabled have no prefix and are returned as-is (they are re-encrypted by
migration 0004 or on their next save).
"""
import base64
import hashlib
import hmac
import json
import logging
import os
from functools import lru_cache

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy import Text
from sqlalchemy.types import TypeDecorator

from app.config import get_settings

log = logging.getLogger("medory.crypto")

_TEXT_PREFIX = "enc1:"
_BYTES_PREFIX = b"MEDENC1"
_DEV_SECRET = "medory-development-only-key-do-not-use-in-production"


@lru_cache
def _secret() -> bytes:
    s = get_settings()
    if s.data_encryption_key:
        if len(s.data_encryption_key) < 32:
            raise RuntimeError("DATA_ENCRYPTION_KEY must be at least 32 characters.")
        return s.data_encryption_key.encode()
    if s.is_production:
        raise RuntimeError("DATA_ENCRYPTION_KEY is required in production (32+ random characters; back it up).")
    log.warning("DEV ONLY: DATA_ENCRYPTION_KEY not set, using a built-in development key.")
    return _DEV_SECRET.encode()


def _derive(label: bytes) -> bytes:
    return hashlib.sha256(b"medory|" + label + b"|" + _secret()).digest()


@lru_cache
def _aead() -> AESGCM:
    return AESGCM(_derive(b"data-encryption-v1"))


def audit_key() -> bytes:
    return _derive(b"audit-chain-v1")


def lookup_hash(label: str, value: str) -> str:
    """Keyed hash for secrets we must find again but never store (share codes): a DB dump can't brute-force them."""
    return hmac.new(_derive(b"lookup|" + label.encode()), value.encode(), hashlib.sha256).hexdigest()


def check_key() -> None:
    """Called at startup so a missing production key fails fast, not on the first write."""
    _secret()


def encrypt_bytes(data: bytes) -> bytes:
    nonce = os.urandom(12)
    return _BYTES_PREFIX + nonce + _aead().encrypt(nonce, data, None)


def decrypt_bytes(blob: bytes) -> bytes:
    if not blob.startswith(_BYTES_PREFIX):
        return blob  # stored before encryption was enabled
    body = blob[len(_BYTES_PREFIX):]
    return _aead().decrypt(body[:12], body[12:], None)


def encrypt_text(value: str | None) -> str | None:
    # Never skip text that merely starts with the prefix: someone can type "enc1:", and it must decrypt like the rest.
    if not value:
        return value  # empty strings stay comparable (`column != ""` filters)
    nonce = os.urandom(12)
    return _TEXT_PREFIX + base64.urlsafe_b64encode(nonce + _aead().encrypt(nonce, value.encode(), None)).decode()


def decrypt_text(value: str | None) -> str | None:
    if not value or not value.startswith(_TEXT_PREFIX):
        return value
    raw = base64.urlsafe_b64decode(value[len(_TEXT_PREFIX):])
    return _aead().decrypt(raw[:12], raw[12:], None).decode()


class EncryptedText(TypeDecorator):
    """Text column encrypted at rest. Not searchable with LIKE: only use for fields nobody filters by content."""

    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return encrypt_text(value)

    def process_result_value(self, value, dialect):
        return decrypt_text(value)


class EncryptedJSON(TypeDecorator):
    impl = Text
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return None if value is None else encrypt_text(json.dumps(value, ensure_ascii=False))

    def process_result_value(self, value, dialect):
        return None if value is None else json.loads(decrypt_text(value))
