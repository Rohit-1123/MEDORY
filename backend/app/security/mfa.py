"""TOTP (RFC 6238) two-step sign-in for staff, plus a short-lived signed ticket between the two steps."""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from app.security.crypto import audit_key

_STEP = 30
_TICKET_SECONDS = 300


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode()


def otpauth_uri(secret: str, email: str, issuer: str = "MEDORY") -> str:
    return f"otpauth://totp/{quote(issuer)}:{quote(email)}?secret={secret}&issuer={quote(issuer)}&digits=6&period={_STEP}"


def _code(secret: str, step: int) -> str:
    digest = hmac.new(base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    return f"{(struct.unpack('>I', digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 1_000_000:06d}"


def current_code(secret: str) -> str:
    """For tests and the setup screen preview."""
    return _code(secret, int(time.time()) // _STEP)


def verify(secret: str, code: str, last_step: int | None) -> int | None:
    """Returns the matched time step (store it to block replay), or None. Accepts one step of clock drift."""
    code = "".join(ch for ch in code if ch.isascii() and ch.isdigit())
    if len(code) != 6:
        return None
    now = int(time.time()) // _STEP
    for step in (now - 1, now, now + 1):
        if (last_step is None or step > last_step) and hmac.compare_digest(_code(secret, step), code):
            return step
    return None


# ---- Ticket proving the password step succeeded (no session exists until the code is checked) ----
def _sign(payload: str) -> str:
    return hmac.new(audit_key() + b"|mfa-ticket", payload.encode(), hashlib.sha256).hexdigest()


def issue_ticket(user_id: int) -> str:
    payload = f"{user_id}.{int(time.time()) + _TICKET_SECONDS}.{secrets.token_hex(8)}"
    return f"{payload}.{_sign(payload)}"


def read_ticket(ticket: str) -> int | None:
    payload, _, sig = ticket.rpartition(".")
    if not payload or not hmac.compare_digest(_sign(payload).encode(), sig.encode()):
        return None
    user_id, expires, _nonce = payload.split(".")
    return int(user_id) if int(expires) >= time.time() else None
