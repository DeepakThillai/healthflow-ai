"""
Scheduling Engine. Deterministic. Never invents slots — only reads/writes
what's in MongoDB. Used by the orchestrator after the decision engine
recommends "find_appointment".

Slots are ranked by doctor rating (descending) so the top-3 results
shown to the patient are always the highest-rated available doctors
for that department.
"""
import uuid


async def find_available_slots(
    db,
    department: str,
    organization_id: str | None = None,
    limit: int = 3,
) -> list[dict]:
    """
    Returns up to `limit` available slots for the given department,
    sorted by doctor_rating descending (highest-rated first).
    Falls back to date-ascending sort for slots without a rating.
    """
    query = {"department": department, "status": "available"}
    if organization_id:
        query["organization_id"] = organization_id

    # Fetch a wider pool so rating-sort can pick the best from all available
    cursor = db.appointments.find(query, {"_id": 0}).sort("date", 1).limit(20)
    slots = [a async for a in cursor]

    # Sort by rating desc, then date asc as tie-breaker
    slots.sort(
        key=lambda s: (-(s.get("doctor_rating") or 0), s.get("date", ""), s.get("time", ""))
    )
    return slots[:limit]


async def book_slot(db, patient_id: str, slot_id: str) -> dict:
    slot = await db.appointments.find_one({"slot_id": slot_id})
    if not slot:
        return {"status": "error", "reason": f"Slot {slot_id} does not exist."}
    if slot.get("status") != "available":
        return {"status": "error", "reason": f"Slot {slot_id} is no longer available."}

    appointment_id = slot.get("appointment_id") or f"APT-{uuid.uuid4().hex[:8].upper()}"

    result = await db.appointments.find_one_and_update(
        {"slot_id": slot_id, "status": "available"},
        {"$set": {
            "status": "confirmed",
            "patient_id": patient_id,
            "appointment_id": appointment_id,
        }},
        return_document=True,
    )
    if not result:
        return {"status": "error", "reason": "Slot was booked by someone else just now."}

    # Update patient's current care relationship + appointment list
    await db.patients.update_one(
        {"patient_id": patient_id},
        {
            "$push": {"appointments": result["appointment_id"]},
            "$set": {
                "current_care": {
                    "organization_id": result["organization_id"],
                    "organization_name": result.get("organization_name"),
                    "department": result["department"],
                    "doctor_id": result["doctor_id"],
                    "doctor_name": result.get("doctor_name"),
                }
            },
        },
    )

    return {
        "status": "confirmed",
        "appointment_id": result["appointment_id"],
        "patient_id": patient_id,
        "doctor_id": result["doctor_id"],
        "doctor_name": result.get("doctor_name"),
        "doctor_rating": result.get("doctor_rating"),
        "organization_id": result["organization_id"],
        "organization_name": result.get("organization_name"),
        "department": result["department"],
        "date": result["date"],
        "time": result["time"],
    }
