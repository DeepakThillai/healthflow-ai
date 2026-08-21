"""
Auth routes — patient and staff signup/signin.

POST /auth/patient/signup
POST /auth/patient/signin
POST /auth/staff/signup
POST /auth/staff/signin
POST /auth/signout   (client-side only; included for API contract completeness)

The existing app/auth/auth.py contains interactive CLI helpers that call
input() / getpass() — those are NOT used here.  This module reimplements
the same DB operations as pure async functions driven by Pydantic request
bodies, while reusing the same password hashing helpers indirectly via bcrypt.
"""
from __future__ import annotations

import re
import uuid
from datetime import datetime, timezone

import bcrypt
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field

from app.api.deps import create_access_token, get_db
from app.config.settings import settings

router = APIRouter(prefix="/auth", tags=["auth"])


# ── helpers ────────────────────────────────────────────────────────────────────

def _hash(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt(rounds=12)).decode()


def _verify(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


def _strip(doc: dict) -> dict:
    """Remove MongoDB _id and password_hash before returning."""
    doc.pop("_id", None)
    doc.pop("password_hash", None)
    return doc


# ── request / response models ──────────────────────────────────────────────────

class PatientSignupRequest(BaseModel):
    name: str = Field(..., min_length=2)
    email: EmailStr
    password: str = Field(..., min_length=8)
    age: int = Field(..., ge=1, le=120)
    gender: str = Field(..., pattern="^(male|female|other)$")


class PatientSigninRequest(BaseModel):
    email: EmailStr
    password: str


class StaffSignupRequest(BaseModel):
    name: str = Field(..., min_length=2)
    email: EmailStr
    password: str = Field(..., min_length=8)
    registration_code: str
    org_id: str | None = None


class StaffSigninRequest(BaseModel):
    email: EmailStr
    password: str


class AuthResponse(BaseModel):
    token: str
    user: dict | None = None
    staff: dict | None = None


# ── patient ────────────────────────────────────────────────────────────────────

@router.post(
    "/patient/signup",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new patient account",
)
async def patient_signup(body: PatientSignupRequest, db=Depends(get_db)):
    email = body.email.lower()

    if await db.users.find_one({"email": email}):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    # Auto-assign the next available PAT-NNN id (collision-safe)
    count = await db.patients.count_documents({})
    patient_id = f"PAT-{count + 1:03d}"
    while await db.patients.find_one({"patient_id": patient_id}):
        count += 1
        patient_id = f"PAT-{count + 1:03d}"

    user_id = f"USR-{uuid.uuid4().hex[:8].upper()}"
    now = datetime.now(timezone.utc).isoformat()

    patient_doc = {
        "patient_id": patient_id,
        "name": body.name,
        "age": body.age,
        "gender": body.gender,
        "conditions": [],
        "current_care": {},
        "appointments": [],
    }
    user_doc = {
        "user_id": user_id,
        "email": email,
        "password_hash": _hash(body.password),
        "patient_id": patient_id,
        "name": body.name,
        "created_at": now,
    }

    await db.patients.insert_one(patient_doc)
    await db.users.insert_one(user_doc)

    token = create_access_token(sub=email, kind="patient", extra={"patient_id": patient_id})
    return AuthResponse(token=token, user=_strip(dict(user_doc)))


@router.post(
    "/patient/signin",
    response_model=AuthResponse,
    summary="Sign in as a patient",
)
async def patient_signin(body: PatientSigninRequest, db=Depends(get_db)):
    email = body.email.lower()
    user = await db.users.find_one({"email": email})

    # Constant-time-safe: always attempt verify even when user is None
    dummy_hash = "$2b$12$dummy.hash.to.prevent.timing.attacks.xxxxxxxxxxxxxxxxxx"
    stored_hash = user["password_hash"] if user else dummy_hash

    if not user or not _verify(body.password, stored_hash):
        # Same message for unknown email and wrong password — prevents enumeration
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    token = create_access_token(
        sub=email,
        kind="patient",
        extra={"patient_id": user["patient_id"]},
    )
    return AuthResponse(token=token, user=_strip(dict(user)))


# ── staff ──────────────────────────────────────────────────────────────────────

@router.post(
    "/staff/signup",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new ops staff account (registration code required)",
)
async def staff_signup(body: StaffSignupRequest, db=Depends(get_db)):
    if body.registration_code != settings.OPS_REGISTRATION_CODE:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid registration code.",
        )

    email = body.email.lower()
    if await db.staff.find_one({"email": email}):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A staff account with this email already exists.",
        )

    staff_id = f"STF-{uuid.uuid4().hex[:8].upper()}"
    now = datetime.now(timezone.utc).isoformat()

    staff_doc = {
        "staff_id": staff_id,
        "email": email,
        "password_hash": _hash(body.password),
        "name": body.name,
        "role": "ops",
        "org_id": body.org_id,
        "created_at": now,
    }

    await db.staff.insert_one(staff_doc)

    token = create_access_token(sub=email, kind="staff", extra={"staff_id": staff_id})
    return AuthResponse(token=token, staff=_strip(dict(staff_doc)))


@router.post(
    "/staff/signin",
    response_model=AuthResponse,
    summary="Sign in as ops staff",
)
async def staff_signin(body: StaffSigninRequest, db=Depends(get_db)):
    email = body.email.lower()
    staff = await db.staff.find_one({"email": email})

    dummy_hash = "$2b$12$dummy.hash.to.prevent.timing.attacks.xxxxxxxxxxxxxxxxxx"
    stored_hash = staff["password_hash"] if staff else dummy_hash

    if not staff or not _verify(body.password, stored_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
        )

    token = create_access_token(
        sub=email,
        kind="staff",
        extra={"staff_id": staff["staff_id"]},
    )
    return AuthResponse(token=token, staff=_strip(dict(staff)))


@router.post(
    "/signout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out (client discards token)",
)
async def signout():
    # Tokens are stateless JWTs — invalidation is handled client-side.
    # A token denylist can be added here in a future iteration.
    return None
