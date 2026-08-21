"""
Run with:  python -m app.seed.seed_database

Clears development collections and reloads reproducible synthetic data
into MongoDB Atlas. Uses the sync pymongo client since this is a one-shot
script, not part of the async request path.
"""
import uuid
from datetime import datetime, timezone

import bcrypt

from app.config.database import get_sync_db, ping
from app.seed.generate_data import generate_all

COLLECTIONS = [
    "organizations", "doctors", "services", "patients",
    "appointments", "referrals", "followups", "human_review_tasks", "documents",
    "users", "staff",
]

# Demo password used for all seeded patient accounts.
# Printed at the end of seeding so developers know what to type.
_DEMO_PASSWORD = "demo1234"


def _generate_users(patients: list[dict]) -> list[dict]:
    """
    Create a user account for every seeded patient.
    Email pattern:  pat001@demo.healthcare  (zero-padded to match patient_id)
    Password:       _DEMO_PASSWORD  (same for all, printed after seeding)
    """
    pw_hash = bcrypt.hashpw(_DEMO_PASSWORD.encode(), bcrypt.gensalt(rounds=12)).decode()
    now     = datetime.now(timezone.utc).isoformat()
    users   = []
    for p in patients:
        # Extract the numeric suffix from PAT-001 → "001"
        suffix = p["patient_id"].split("-", 1)[1].lower()
        users.append({
            "user_id":       f"USR-{uuid.uuid4().hex[:8].upper()}",
            "email":         f"pat{suffix}@demo.healthcare",
            "password_hash": pw_hash,
            "patient_id":    p["patient_id"],
            "name":          p["name"],
            "created_at":    now,
        })
    return users


def seed():
    print("Connecting to MongoDB Atlas...")
    if not ping():
        print("Aborting: could not connect. Check MONGODB_URI in .env "
              "(username/password, IP allowlist, cluster name).")
        return False

    db = get_sync_db()
    print(f"Connected. Seeding database: {db.name}")

    data = generate_all()

    for coll_name in COLLECTIONS:
        db[coll_name].delete_many({})

    if data["organizations"]:
        db.organizations.insert_many(data["organizations"])
    if data["doctors"]:
        db.doctors.insert_many(data["doctors"])
    if data["services"]:
        db.services.insert_many(data["services"])
    if data["patients"]:
        db.patients.insert_many(data["patients"])
    if data["appointments"]:
        db.appointments.insert_many(data["appointments"])
    if data["referrals"]:
        db.referrals.insert_many(data["referrals"])
    if data["followups"]:
        db.followups.insert_many(data["followups"])

    # Seed user accounts for all patients so they can log in immediately
    users = _generate_users(data["patients"])
    db.users.insert_many(users)

    # Helpful indexes for the lookups the agent does most often
    db.patients.create_index("patient_id", unique=True)
    db.appointments.create_index("slot_id", unique=True)
    db.appointments.create_index([("department", 1), ("status", 1)])
    db.referrals.create_index("patient_id")
    db.doctors.create_index("department")

    # Auth indexes — enforce unique emails and fast login lookups
    db.users.create_index("email", unique=True)
    db.users.create_index("patient_id")          # reverse-lookup: patient → user
    db.staff.create_index("email", unique=True)

    print("\nHealthcare database seeded successfully.\n")
    print(f"Organizations: {len(data['organizations'])}")
    print(f"Doctors:       {len(data['doctors'])}")
    print(f"Services:      {len(data['services'])}")
    print(f"Patients:      {len(data['patients'])}")
    print(f"User accounts: {len(users)}")
    print(f"Appointments:  {len(data['appointments'])}")
    print(f"Referrals:     {len(data['referrals'])}")
    print(f"Follow-ups:    {len(data['followups'])}")
    print("\nDemo patient:  PAT-001 — John Carter, Type 2 Diabetes")
    print(f"  Email:       pat001@demo.healthcare")
    print(f"  Password:    {_DEMO_PASSWORD}")
    print("\nAll seeded patients follow the same pattern:")
    print("  Email:       pat<NNN>@demo.healthcare  (e.g. pat002@demo.healthcare)")
    print(f"  Password:    {_DEMO_PASSWORD}  (same for all seeded accounts)")
    return True


if __name__ == "__main__":
    seed()
