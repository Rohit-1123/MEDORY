"""Password hashing with scrypt (memory-hard, in the standard library: no extra dependency)."""
import base64
import hashlib
import hmac
import os
import re
from functools import lru_cache

from app.errors import AppError

_N, _R, _P = 2**14, 8, 1
_MAXMEM = 64 * 1024 * 1024
_COMMON = {
    "password", "password1", "password123", "passw0rd", "qwerty", "qwerty123", "letmein", "welcome",
    "admin", "administrator", "changeme", "iloveyou", "123456", "12345678", "123456789", "1234567890",
    "medory", "hospital", "doctor", "medical",
}


def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode()


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P, dklen=32, maxmem=_MAXMEM)
    return f"scrypt${_N}${_R}${_P}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, n, r, p, salt, expected = stored.split("$")
        if scheme != "scrypt":
            return False
        digest = hashlib.scrypt(
            password.encode(), salt=base64.b64decode(salt), n=int(n), r=int(r), p=int(p),
            dklen=32, maxmem=_MAXMEM,
        )
        return hmac.compare_digest(digest, base64.b64decode(expected))
    except (ValueError, TypeError):
        return False


@lru_cache
def dummy_hash() -> str:
    """Verified against when the account doesn't exist, so response time doesn't reveal valid emails."""
    return hash_password("not-a-real-password")


def validate_password_strength(password: str, email: str = "") -> None:
    problems = []
    if len(password) < 12:
        problems.append("be at least 12 characters")
    if len(password) > 128:
        problems.append("be at most 128 characters")
    lowered = password.lower()
    stem = re.sub(r"[\d!@#$%^&*._-]+$", "", lowered)  # "Password123!" -> "password"
    if (
        lowered in _COMMON or stem in _COMMON
        or re.fullmatch(r"(.)\1+", password) or re.fullmatch(r"\d+", password)
    ):
        problems.append("not be a common or trivial password")
    local = email.split("@")[0].lower()
    if len(local) >= 4 and local in lowered:
        problems.append("not contain your email name")
    if problems:
        raise AppError(422, "WEAK_PASSWORD", "Password must " + ", ".join(problems) + ".")
