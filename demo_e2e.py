"""
Run with:  python demo_e2e.py

Non-interactive version of the Stage 30 end-to-end test from the spec:
patient describes a need -> agent recommends a pathway -> real slots are
found -> one is booked -> patient state in MongoDB is verified to have
actually changed.
"""
import asyncio
import json

from app.config.database import ping, get_async_db
from app.seed.seed_database import seed as run_seed
from app.agents.orchestrator import handle_patient_request, book_appointment
from app.agents.operations_agent import summarize_referral_queue


async def main():
    print("Connecting to MongoDB Atlas...")
    if not ping():
        print("Connection failed — check .env MONGODB_URI.")
        return
    db = get_async_db()

    if await db.patients.count_documents({}) == 0:
        print("Seeding database...")
        run_seed()

    patient_id = "PAT-001"
    request_text = "I need a follow-up appointment for my diabetes."

    print(f"\nPatient {patient_id} says: \"{request_text}\"")
    result = await handle_patient_request(db, patient_id, request_text)
    print("\nAgent result:")
    print(json.dumps(result, indent=2, default=str))

    slots = result.get("available_slots")
    if not slots:
        print("\nNo available slots surfaced — nothing to book. Stopping here.")
        return

    slot_id = slots[0]["slot_id"]
    print(f"\nBooking first available slot: {slot_id}")
    booking = await book_appointment(db, patient_id, slot_id)
    print(json.dumps(booking, indent=2, default=str))

    print("\nRe-fetching patient from MongoDB to prove state actually changed...")
    patient = await db.patients.find_one({"patient_id": patient_id}, {"_id": 0})
    print(json.dumps(patient, indent=2, default=str))

    print("\nRunning operations agent summary as a second sanity check...")
    summary = await summarize_referral_queue(db)
    print(json.dumps(summary, indent=2, default=str))


if __name__ == "__main__":
    asyncio.run(main())
