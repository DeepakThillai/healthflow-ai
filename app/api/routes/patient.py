"""
Patient-facing endpoints.  All routes require a valid patient Bearer token.

POST /patient/request          — run the full agent pipeline
POST /patient/book/{slot_id}   — explicitly confirm/book a slot
POST /patient/refer            — create a referral directly
GET  /patient/appointments     — list own appointments
GET  /patient/followups        — list own follow-ups
GET  /patient/referrals        — list own referrals
GET  /patient/profile          — own patient record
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
