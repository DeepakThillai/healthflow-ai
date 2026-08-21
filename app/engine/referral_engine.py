"""
Referral Engine. Deterministic creation/lookup and status-transition logic.
Status transitions follow referral_rules.md — each step must come in order.

Lifecycle:
  pending_specialist_assignment
      → assign()         specialist assigned, docs requested
  awaiting_documentation
      → approve()        docs received, waiting patient confirmation
  awaiting_patient_confirmation
      → confirm()        patient confirmed, ready to schedule
  ready_for_scheduling
      → schedule()       slot booked for the referral appointment
  scheduled
      → complete()       referral visit done
  completed              terminal state
"""
from datetime import datetime, timezone
import uuid


# ── valid forward transitions ──────────────────────────────────────────────
_TRANSITIONS = {
    "pending_specialist_assignment": "awaiting_documentation",
    "awaiting_documentation":        "awaiting_patient_confirmation",
    "awaiting_patient_confirmation":  "ready_for_scheduling",
    "ready_for_scheduling":          "scheduled",
    "scheduled":                     "completed",
}


async def create_referral(db, patient_id: str, department: str, reason: str) -> dict:
    referral_id = f"REF-{uuid.uuid4().hex[:8].upper()}"
    doc = {
        "referral_id":       referral_id,
        "patient_id":        patient_id,
        "target_department": department,
        "reason":            reason,
        "status":            "pending_specialist_assignment",
        "specialist_id":     None,
        "slot_id":           None,
        "created_at":        datetime.now(timezone.utc).isoformat(),
        "updated_at":        datetime.now(timezone.utc).isoformat(),
    }
    await db.referrals.insert_one(doc)
    doc.pop("_id", None)
    return doc


async def list_patient_referrals(db, patient_id: str) -> list[dict]:
    cursor = db.referrals.find({"patient_id": patient_id}, {"_id": 0})
    return [r async for r in cursor]


# ── internal transition helper ─────────────────────────────────────────────

async def _transition(db, referral_id: str, expected_status: str, extra_fields: dict) -> dict:
    """
    Move a referral from expected_status to the next status.
    Returns the updated doc on success, or an error dict.
    """
    referral = await db.referrals.find_one({"referral_id": referral_id})
    if not referral:
        return {"error": f"Referral {referral_id!r} not found."}

    current = referral.get("status")
    if current != expected_status:
        return {
            "error": f"Referral is '{current}', expected '{expected_status}'. "
                     f"Cannot perform this action at this stage."
        }

    next_status = _TRANSITIONS[current]
    updates = {
        "status":     next_status,
        "updated_at": datetime.now(timezone.utc).isoformat(),
        **extra_fields,
    }

    result = await db.referrals.find_one_and_update(
        {"referral_id": referral_id},
        {"$set": updates},
        return_document=True,
    )
    result.pop("_id", None)
    return result


# ── step 1 → 2 : assign specialist ────────────────────────────────────────

async def assign_specialist(db, referral_id: str, doctor_id: str) -> dict:
    """
    Assign a specialist to the referral and request documentation.
    Moves: pending_specialist_assignment → awaiting_documentation
    """
    # Verify doctor exists in the network
    doctor = await db.doctors.find_one({"doctor_id": doctor_id})
    if not doctor:
        return {"error": f"Doctor {doctor_id!r} not found in the network."}

    return await _transition(
        db, referral_id,
        expected_status="pending_specialist_assignment",
        extra_fields={"specialist_id": doctor_id, "specialist_name": doctor.get("name")},
    )


# ── step 2 → 3 : approve documentation ────────────────────────────────────

async def approve_documentation(db, referral_id: str, notes: str = "") -> dict:
    """
    Mark documentation as received and move to patient confirmation.
    Moves: awaiting_documentation → awaiting_patient_confirmation
    """
    return await _transition(
        db, referral_id,
        expected_status="awaiting_documentation",
        extra_fields={"documentation_notes": notes or "Documentation received."},
    )


# ── step 3 → 4 : confirm patient ──────────────────────────────────────────

async def confirm_patient(db, referral_id: str) -> dict:
    """
    Record patient confirmation and mark as ready for scheduling.
    Moves: awaiting_patient_confirmation → ready_for_scheduling
    """
    return await _transition(
        db, referral_id,
        expected_status="awaiting_patient_confirmation",
        extra_fields={"patient_confirmed_at": datetime.now(timezone.utc).isoformat()},
    )


# ── step 4 → 5 : schedule slot ────────────────────────────────────────────

async def schedule_referral(db, referral_id: str, slot_id: str) -> dict:
    """
    Book a specific slot for the referral appointment.
    Moves: ready_for_scheduling → scheduled
    Also updates the appointments collection (marks slot confirmed).
    """
    referral = await db.referrals.find_one({"referral_id": referral_id})
    if not referral:
        return {"error": f"Referral {referral_id!r} not found."}
    if referral.get("status") != "ready_for_scheduling":
        return {
            "error": f"Referral is '{referral['status']}', must be "
                     f"'ready_for_scheduling' to schedule a slot."
        }

    slot = await db.appointments.find_one({"slot_id": slot_id})
    if not slot:
        return {"error": f"Slot {slot_id!r} not found."}
    if slot.get("status") != "available":
        return {"error": f"Slot {slot_id!r} is not available (status: {slot['status']})."}

    # Book the slot
    appointment_id = f"APT-REF-{uuid.uuid4().hex[:6].upper()}"
    await db.appointments.update_one(
        {"slot_id": slot_id},
        {"$set": {
            "status":         "confirmed",
            "patient_id":     referral["patient_id"],
            "appointment_id": appointment_id,
            "referral_id":    referral_id,
        }},
    )

    # Update patient's appointment list
    await db.patients.update_one(
        {"patient_id": referral["patient_id"]},
        {"$push": {"appointments": appointment_id}},
    )

    return await _transition(
        db, referral_id,
        expected_status="ready_for_scheduling",
        extra_fields={"slot_id": slot_id, "appointment_id": appointment_id},
    )


# ── step 5 → 6 : complete ─────────────────────────────────────────────────

async def complete_referral(db, referral_id: str, outcome_notes: str = "") -> dict:
    """
    Mark the referral as completed after the visit is done.
    Moves: scheduled → completed
    """
    return await _transition(
        db, referral_id,
        expected_status="scheduled",
        extra_fields={"outcome_notes": outcome_notes or "Referral visit completed."},
    )
