"""
FastAPI dependency injection helpers.

Provides:
  - get_db()            async Motor DB handle, one per request
  - get_current_user()  verifies Bearer JWT, returns patient user dict
  - get_current_staff() verifies Bearer JWT, returns staff dict (role must be "ops")

Token shape:
  { "sub": <email>, "kind": "patient" | "staff", "exp": <unix ts> }
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from jose import JWTError, jwt

from app.config.database import get_async_db
from app.config.settings import settings

# ── constants ──────────────────────────────────────────────────────────────────
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 12  # 12 hours

_bearer = HTTPBearer(auto_error=False)

# ── token helpers ──────────────────────────────────────────────────────────────

def create_access_token(sub: str, kind: str, extra: dict | None = None) -> str:
    """Sign a JWT with the given subject (email) and kind (patient|staff)."""
    expire = datetime.now(timezone.utc) + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    payload: dict = {"sub": sub, "kind": kind, "exp": expire}
    if extra:
        payload.update(extra)
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=ALGORITHM)


def _decode_token(token: str) -> dict:
    try:
        return jwt.decode(token, settings.JWT_SECRET, algorithms=[ALGORITHM])
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token invalid or expired.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc


# ── DB dependency ──────────────────────────────────────────────────────────────

def get_db():
    """Yield the async Motor database handle."""
    return get_async_db()


# ── auth dependencies ──────────────────────────────────────────────────────────

async def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db=Depends(get_db),
) -> dict:
    """Verify Bearer token and return the patient user document (no password_hash)."""
    if not creds:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = _decode_token(creds.credentials)
    if payload.get("kind") != "patient":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Patient token required.")

    user = await db.users.find_one({"email": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found.")
    return user


async def get_current_staff(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db=Depends(get_db),
) -> dict:
    """Verify Bearer token and return the staff document (no password_hash). Role must be 'ops'."""
    if not creds:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    payload = _decode_token(creds.credentials)
    if payload.get("kind") != "staff":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Staff token required.")

    staff = await db.staff.find_one({"email": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not staff:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Staff not found.")
    if staff.get("role") != "ops":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Ops role required.")
    return staff
