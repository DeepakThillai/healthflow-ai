"""
Quick database verification script - shows what's actually in MongoDB Atlas.
Run with: python verify_db.py
"""
import asyncio
from app.config.database import get_async_db, ping


async def main():
    print("Connecting to MongoDB Atlas...")
    if not ping():
        print("❌ Cannot connect to MongoDB Atlas")
        return

    print("✅ Connected\n")
    
    db = get_async_db()
    
    # Check collections
    collections = {
        "organizations": db.organizations,
        "doctors": db.doctors,
        "services": db.services,
        "patients": db.patients,
        "appointments": db.appointments,
        "referrals": db.referrals,
        "followups": db.followups,
        "human_review_tasks": db.human_review_tasks,
    }
    
    print("=" * 60)
    print("DATABASE CONTENTS")
    print("=" * 60)
    
    for name, collection in collections.items():
        count = await collection.count_documents({})
        print(f"{name:25s}: {count:4d} documents")
    
    print("\n" + "=" * 60)
    print("DEMO PATIENT (PAT-001) DETAILS")
    print("=" * 60)
    
    patient = await db.patients.find_one({"patient_id": "PAT-001"})
    if patient:
        print(f"Name: {patient['name']}")
        print(f"Age: {patient['age']}")
        print(f"Conditions: {patient.get('conditions', [])}")
        print(f"Appointments: {patient.get('appointments', [])}")
        print(f"Current Care: {patient.get('current_care', {})}")
    else:
        print("❌ PAT-001 not found")
    
    print("\n" + "=" * 60)
    print("PAT-001 APPOINTMENTS")
    print("=" * 60)
    
    appts = await db.appointments.find({"patient_id": "PAT-001"}).to_list(length=100)
    if appts:
        for a in appts:
            print(f"• {a.get('appointment_id')}: {a['date']} {a['time']} - "
                  f"{a['department']} ({a['status']})")
    else:
        print("No appointments booked yet")
    
    print("\n" + "=" * 60)
    print("PAT-001 REFERRALS")
    print("=" * 60)
    
    refs = await db.referrals.find({"patient_id": "PAT-001"}).to_list(length=100)
    if refs:
        for r in refs:
            print(f"• {r['referral_id']}: {r['target_department']} - "
                  f"{r['reason']} ({r['status']})")
    else:
        print("No referrals created yet")
    
    print("\n" + "=" * 60)
    print("AVAILABLE ENDOCRINOLOGY SLOTS")
    print("=" * 60)
    
    slots = await db.appointments.find({
        "department": "Endocrinology",
        "status": "available"
    }).sort("date", 1).limit(5).to_list(length=5)
    
    for s in slots:
        print(f"• {s['slot_id']}: {s['date']} {s['time']} - "
              f"{s['doctor_name']} @ {s['organization_name']}")
    
    print("\n✅ Database verification complete")


if __name__ == "__main__":
    asyncio.run(main())
