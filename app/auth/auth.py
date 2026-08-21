"""
Authentication helpers for both the patient portal and the ops console.

Two separate identity stores in MongoDB:
  users  — one document per patient account, linked 1-to-1 with patients collection
  staff  — one document per ops/staff account, protected by a registration code

Passwords are stored as bcrypt hashes. No plain-text passwords ever touch the DB.
No JWT is issued here — auth is session-local (valid only for the current process).
JWT issuance is reserved for the future FastAPI layer.

Collections
-----------
users:
  user_id       str   "USR-<8hex>"
  email         str   unique, lowercase
  password_hash str   bcrypt hash
  patient_id    str   FK → patients.patient_id
  name          str
  created_at    str   ISO datetime

staff:
  staff_id      str   "STF-<8hex>"
  email         str   unique, lowercase
  password_hash str   bcrypt hash
  name          str
  role          str   "ops"  (extensible)
  org_id        str | None   organisation this person belongs to
  created_at    str   ISO datetime
"""
import re
import uuid
from datetime import datetime, timezone
from getpass import getpass

import bcrypt

from app.config.settings import settings


# ── password utilities ─────────────────────────────────────────────────────

def _hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode(), bcrypt.gensalt(rounds=12)).decode()


def _verify_password(plain: str, hashed: str) -> bool:
    return bcrypt.checkpw(plain.encode(), hashed.encode())


# ── input helpers ──────────────────────────────────────────────────────────

def _prompt(label: str, secret: bool = False, optional: bool = False) -> str:
    """Read a string from stdin. Uses getpass for secrets, supports optional fields."""
    while True:
        if secret:
            value = getpass(f"  {label}: ").strip()
        else:
            suffix = " (press Enter to skip)" if optional else ""
            value = input(f"  {label}{suffix}: ").strip()
        if value or optional:
            return value
        print("  This field cannot be empty.")


def _prompt_email() -> str:
    while True:
        email = input("  Email: ").strip().lower()
        if re.fullmatch(r"[^@]+@[^@]+\.[^@]+", email):
            return email
        print("  Please enter a valid email address.")


def _prompt_int(label: str) -> int:
    while True:
        raw = input(f"  {label}: ").strip()
        if raw.isdigit() and int(raw) > 0:
            return int(raw)
        print("  Please enter a valid positive number.")


def _prompt_choice(label: str, choices: list[str]) -> str:
    opts = " / ".join(choices)
    while True:
        val = input(f"  {label} ({opts}): ").strip().lower()
        if val in choices:
            return val
        print(f"  Please enter one of: {opts}")


def _prompt_password(confirm: bool = False) -> str:
    while True:
        pw = getpass("  Password (min 8 chars): ").strip()
        if len(pw) < 8:
            print("  Password must be at least 8 characters.")
            continue
        if confirm:
            pw2 = getpass("  Confirm password: ").strip()
            if pw != pw2:
                print("  Passwords do not match, try again.")
                continue
        return pw


# ── patient auth ───────────────────────────────────────────────────────────

async def patient_signup(db) -> dict:
    """
    Interactive patient registration.
    Creates a new patient record AND a linked user account.
    Returns the user document (password_hash stripped) on success, {} on failure.
    """
    print("\n  --- Patient Sign Up ---")
    name   = _prompt("Full name")
    email  = _prompt_email()

    if await db.users.find_one({"email": email}):
        print(f"\n  An account with '{email}' already exists. Please sign in instead.")
        return {}

    password_hash = _hash_password(_prompt_password(confirm=True))
    age    = _prompt_int("Age")
    gender = _prompt_choice("Gender", ["male", "female", "other"])

    # Auto-assign the next available PAT-xxx ID
    count = await db.patients.count_documents({})
    patient_id = f"PAT-{count + 1:03d}"
    while await db.patients.find_one({"patient_id": patient_id}):
        count += 1
        patient_id = f"PAT-{count + 1:03d}"

    user_id = f"USR-{uuid.uuid4().hex[:8].upper()}"
    now     = datetime.now(timezone.utc).isoformat()

    patient_doc = {
        "patient_id":   patient_id,
        "name":         name,
        "age":          age,
        "gender":       gender,
        "conditions":   [],
        "current_care": {},
        "appointments": [],
    }
    user_doc = {
        "user_id":       user_id,
        "email":         email,
        "password_hash": password_hash,
        "patient_id":    patient_id,
        "name":          name,
        "created_at":    now,
    }

    await db.patients.insert_one(patient_doc)
    await db.users.insert_one(user_doc)

    print(f"\n  Account created! Welcome, {name}.")
    print(f"  Your patient ID is {patient_id} — you won't need it to log in,")
    print(f"  but keep it for reference.")

    user_doc.pop("password_hash")
    user_doc.pop("_id", None)
    return user_doc


async def patient_signin(db) -> dict:
    """
    Interactive patient login.
    Returns the user document (password_hash stripped) on success, {} on failure.
    """
    print("\n  --- Patient Sign In ---")
    email = _prompt_email()
    pw    = getpass("  Password: ").strip()

    user = await db.users.find_one({"email": email})
    if not user or not _verify_password(pw, user["password_hash"]):
        print("\n  Incorrect email or password.")
        return {}

    print(f"\n  Welcome back, {user['name']}!")
    user.pop("password_hash")
    user.pop("_id", None)
    return user


# ── ops / staff auth ───────────────────────────────────────────────────────

async def staff_signup(db) -> dict:
    """
    Interactive staff registration. Requires OPS_REGISTRATION_CODE from .env
    to prevent patients from self-registering as staff.
    Returns the staff document (password_hash stripped) on success, {} on failure.
    """
    print("\n  --- Ops Staff Sign Up ---")

    code = getpass("  Registration code: ").strip()
    if code != settings.OPS_REGISTRATION_CODE:
        print("\n  Invalid registration code. Contact your administrator.")
        return {}

    name  = _prompt("Full name")
    email = _prompt_email()

    if await db.staff.find_one({"email": email}):
        print(f"\n  A staff account with '{email}' already exists. Please sign in instead.")
        return {}

    password_hash = _hash_password(_prompt_password(confirm=True))
    org_id        = _prompt("Organisation ID", optional=True) or None

    staff_id = f"STF-{uuid.uuid4().hex[:8].upper()}"
    now      = datetime.now(timezone.utc).isoformat()

    staff_doc = {
        "staff_id":      staff_id,
        "email":         email,
        "password_hash": password_hash,
        "name":          name,
        "role":          "ops",
        "org_id":        org_id,
        "created_at":    now,
    }

    await db.staff.insert_one(staff_doc)
    print(f"\n  Staff account created. Welcome, {name}!")

    staff_doc.pop("password_hash")
    staff_doc.pop("_id", None)
    return staff_doc


async def staff_signin(db) -> dict:
    """
    Interactive staff login.
    Returns the staff document (password_hash stripped) on success, {} on failure.
    """
    print("\n  --- Ops Staff Sign In ---")
    email = _prompt_email()
    pw    = getpass("  Password: ").strip()

    staff = await db.staff.find_one({"email": email})
    if not staff or not _verify_password(pw, staff["password_hash"]):
        print("\n  Incorrect email or password.")
        return {}

    print(f"\n  Welcome back, {staff['name']} ({staff['role']})!")
    staff.pop("password_hash")
    staff.pop("_id", None)
    return staff
