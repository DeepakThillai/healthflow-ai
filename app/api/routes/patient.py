"""
Patient-facing endpoints.  All routes require a valid patient Bearer token.

POST /patient/request                   — run the full agent pipeline
POST /patient/book/{slot_id}            — explicitly confirm/book a slot
POST /patient/refer                     — create a referral directly
POST /patient/appointments/{slot_id}/rate — rate a completed appointment (1-5 stars)
GET  /patient/appointments              — list own appointments
GET  /patient/followups                 — list own follow-ups
GET  /patient/referrals                 — list own referrals
GET  /patient/profile                   — own patient record
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.api.deps import get_current_user, get_db
from app.agents.orchestrator import (
    handle_patient_request,
    book_appointment,
    create_referral_for_patient,
)
from app.engine import referral_engine

router = APIRouter(prefix="/patient", tags=["patient"])


# ── request / response models ──────────────────────────────────────────────────

class AgentRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)


class BookSlotRequest(BaseModel):
    pass  # slot_id comes from the path parameter


class CreateReferralRequest(BaseModel):
    department: str = Field(..., min_length=2)
    reason: str = Field(..., min_length=5, max_length=1000)


class RateAppointmentRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5, description="Star rating 1–5")


# ── helper ─────────────────────────────────────────────────────────────────────

def _clean(docs: list[dict]) -> list[dict]:
    """Strip MongoDB _id from a list of documents."""
    for d in docs:
        d.pop("_id", None)
    return docs


def _clean_one(doc: dict | None) -> dict:
    if doc is None:
        return {}
    doc.pop("_id", None)
    return doc


# ── routes ─────────────────────────────────────────────────────────────────────

@router.post(
    "/request",
    summary="Run the full AI agent pipeline for a patient natural-language request",
)
async def patient_request(
    body: AgentRequest,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Runs: context_builder → intent_agent → safety_engine →
          decision_engine → scheduling_engine (if find_appointment).

    Returns a structured response with intent classification, recommended
    action, optional available slots, and a human-readable message.
    """
    patient_id = user["patient_id"]
    result = await handle_patient_request(db, patient_id, body.message)
    # Clean any embedded slot/appointment _id fields
    if "available_slots" in result:
        _clean(result["available_slots"])
    if "appointments" in result:
        _clean(result["appointments"])
    if "followups" in result:
        _clean(result["followups"])
    return result


@router.post(
    "/book/{slot_id}",
    summary="Explicitly book an available appointment slot",
)
async def book_slot(
    slot_id: str,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Atomic booking: marks the slot confirmed and updates the patient record.
    Returns an error dict if the slot is already taken (race-condition safe).
    """
    patient_id = user["patient_id"]
    result = await book_appointment(db, patient_id, slot_id)

    if result.get("status") == "error":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=result.get("reason", "Could not book slot."),
        )
    return {"success": True, "appointment": result}


@router.post(
    "/refer",
    status_code=status.HTTP_201_CREATED,
    summary="Create a new referral directly (bypasses the agent pipeline)",
)
async def create_referral(
    body: CreateReferralRequest,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Creates a referral at status 'pending_specialist_assignment'.
    Validates that the department has at least one doctor in the network.
    """
    patient_id = user["patient_id"]

    # Validate department exists in the network
    doctor = await db.doctors.find_one({"department": body.department})
    if not doctor:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"No providers found for department '{body.department}'.",
        )

    result = await create_referral_for_patient(db, patient_id, body.department, body.reason)
    result.pop("_id", None)
    return result


@router.get(
    "/appointments",
    summary="List the authenticated patient's own appointments (confirmed / completed / cancelled)",
)
async def get_appointments(
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Returns only appointments that belong to this patient —
    i.e. slots they have already booked (confirmed, completed, cancelled).
    Available slots are NOT returned here; they surface through the
    agent pipeline on POST /patient/request.
    """
    patient_id = user["patient_id"]
    cursor = (
        db.appointments.find(
            {"patient_id": patient_id, "status": {"$in": ["confirmed", "completed", "cancelled"]}},
            {"_id": 0},
        ).sort("date", 1)
    )
    return [a async for a in cursor]


@router.get(
    "/followups",
    summary="List all follow-ups for the authenticated patient",
)
async def get_followups(
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    patient_id = user["patient_id"]
    cursor = (
        db.followups.find({"patient_id": patient_id}, {"_id": 0})
        .sort("due_date", 1)
    )
    return [f async for f in cursor]


@router.get(
    "/referrals",
    summary="List all referrals for the authenticated patient",
)
async def get_referrals(
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    patient_id = user["patient_id"]
    return await referral_engine.list_patient_referrals(db, patient_id)


@router.get(
    "/profile",
    summary="Return the authenticated patient's full clinical record",
)
async def get_profile(
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    patient_id = user["patient_id"]
    patient = await db.patients.find_one({"patient_id": patient_id}, {"_id": 0})
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Patient record for {patient_id} not found.",
        )
    return patient


@router.post(
    "/appointments/{slot_id}/rate",
    summary="Rate a completed appointment (1–5 stars)",
)
async def rate_appointment(
    slot_id: str,
    body: RateAppointmentRequest,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
):
    """
    Lets a patient submit a 1–5 star rating for a completed appointment.

    Rules:
    - Appointment must be 'completed' (ops must mark it done first).
    - Appointment must belong to this patient.
    - Each appointment can only be rated once (patient_rating field must be absent/null).

    Effect:
    - Stores patient_rating on the appointment document.
    - Updates the doctor's running average rating using Bayesian incremental average:
        new_avg = (old_avg * old_count + new_rating) / (old_count + 1)
    """
    patient_id = user["patient_id"]

    appt = await db.appointments.find_one({"slot_id": slot_id}, {"_id": 0})
    if not appt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Appointment '{slot_id}' not found.",
        )
    if appt.get("patient_id") != patient_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This appointment does not belong to you.",
        )
    if appt.get("status") != "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You can only rate completed appointments.",
        )
    if appt.get("patient_rating") is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already rated this appointment.",
        )

    # 1. Store rating on the appointment
    await db.appointments.update_one(
        {"slot_id": slot_id},
        {"$set": {"patient_rating": body.rating}},
    )

    # 2. Update the doctor's running average
    doctor_id = appt.get("doctor_id")
    if doctor_id:
        doctor = await db.doctors.find_one({"doctor_id": doctor_id})
        if doctor:
            old_avg = doctor.get("rating") or 4.0
            old_count = doctor.get("total_ratings") or 0
            new_count = old_count + 1
            new_avg = round((old_avg * old_count + body.rating) / new_count, 2)
            await db.doctors.update_one(
                {"doctor_id": doctor_id},
                {"$set": {"rating": new_avg, "total_ratings": new_count}},
            )
        else:
            new_avg = float(body.rating)
            new_count = 1
    else:
        new_avg = float(body.rating)
        new_count = 1

    return {
        "success": True,
        "slot_id": slot_id,
        "patient_rating": body.rating,
        "doctor_new_rating": new_avg,
        "doctor_total_ratings": new_count,
    }
