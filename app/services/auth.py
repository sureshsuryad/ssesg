"""Passwords and sign-in tokens. Uses the standard library's scrypt for passwords and HS256 JWTs."""
import base64
import hashlib
import hmac
import secrets
import time

import jwt

from app import config

ROLES = ("auditor", "viewer", "data_entry", "approver", "admin")
# An auditor (or BRSR assessor) reads like a viewer; the label tells the team who they are.
ROLE_RANK = {"auditor": 0, "viewer": 0, "data_entry": 1, "approver": 2, "admin": 3}
TOKEN_HOURS = 12
_N, _R, _P = 2**14, 8, 1


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=_N, r=_R, p=_P)
    return "scrypt$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(digest).decode()


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt_b64, digest_b64 = stored.split("$")
    except ValueError:
        return False
    if scheme != "scrypt":
        return False
    digest = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt_b64), n=_N, r=_R, p=_P)
    return hmac.compare_digest(digest, base64.b64decode(digest_b64))


def create_token(user_id: int) -> str:
    now = int(time.time())
    return jwt.encode({"sub": str(user_id), "iat": now, "exp": now + TOKEN_HOURS * 3600},
                      config.JWT_SECRET, algorithm="HS256")


def read_token(token: str) -> int | None:
    try:
        payload = jwt.decode(token, config.JWT_SECRET, algorithms=["HS256"])
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


class LoginLimiter:
    """Slows down password guessing: at most MAX failures per email in WINDOW seconds."""
    MAX, WINDOW = 8, 15 * 60

    def __init__(self):
        self._fails: dict[str, list[float]] = {}

    def blocked(self, email: str) -> bool:
        now = time.time()
        recent = [t for t in self._fails.get(email, []) if now - t < self.WINDOW]
        self._fails[email] = recent
        return len(recent) >= self.MAX

    def fail(self, email: str) -> None:
        self._fails.setdefault(email, []).append(time.time())

    def reset(self, email: str | None = None) -> None:
        if email is None:
            self._fails.clear()
        else:
            self._fails.pop(email, None)


limiter = LoginLimiter()
