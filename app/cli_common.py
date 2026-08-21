"""
Shared startup utilities used by both patient_cli.py and ops_cli.py.
"""
import sys
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config.database import ping, get_async_db
from app.seed.seed_database import seed as run_seed


def print_header(title: str):
    print("\n" + "=" * 60)
    print(title)
    print("=" * 60)


async def get_db() -> AsyncIOMotorDatabase:
    """
    Connect to MongoDB Atlas, seed if empty, and return the async db handle.
    Exits the process with a clear message on any failure.
    """
    print_header("Healthcare AI Agent — startup")

    print("Checking MongoDB Atlas connection...")
    if not ping():
        print("\nCould not connect to MongoDB Atlas.")
        print("Check .env → MONGODB_URI (username/password, Atlas Network "
              "Access IP allowlist, cluster name) and try again.")
        sys.exit(1)
    print("Connected.")

    db = get_async_db()
    patient_count = await db.patients.count_documents({})
    if patient_count == 0:
        print("Database is empty — seeding synthetic healthcare data...")
        ok = run_seed()
        if not ok:
            sys.exit(1)
    else:
        print(f"Database already has {patient_count} patients — skipping seed.")

    return db
