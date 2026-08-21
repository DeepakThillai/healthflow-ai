"""
Referral lifecycle endpoints.  All routes require a valid staff Bearer token.

GET  /referrals                    — list referrals, optional ?status= filter
GET  /referrals/{ref_id}           — one referral detail
POST /referrals/{ref_id}/assign    — step 1→2: assign specialist
POST /referrals/{ref_id}/approve   — step 2→3: approve documentation
POST /referrals/{ref_id}/confirm   — step 3→4: confirm patient
POST /referrals/{ref_id}/schedule  — step 4→5: book slot → scheduled
POST /referrals/{ref_id}/complete  — step 5→6: mark completed

Each transition is enforced by referral_engine._transition() which checks
the current status before advancing — no skipping steps.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.api.deps import get_current_staff, get_db
from app.engine import referral_engine

router = APIRouter(prefix="/referrals", tags=["referrals"])


# ── request models ─────────────────────────────────────────────────────────────

class AssignRequest(BaseModel):
    doctor_id: str = Field(..., min_length=3)


class ApproveRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=2000)


class ScheduleRequest(BaseModel):
    slot_id: str = Field(..., min_length=3)


class CompleteRequest(BaseModel):
    notes: str | None = Field(default=None, max_length=2000)


# ── helpers ────────────────────────────────────────────────────────────────────

def _raise_if_error(result: dict, ref_id: str) -> dict:
    """If the engine returned an error dict, convert it to an HTTP error."""
    if "error" in result:
        detail = result["error"]
        # Wrong-stage errors are 409; not-found are 404
        if "not found" in detail.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=detail)
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)
    return result


# ── routes ─────────────────────────────────────────────────────────────────────

@router.get(
    "",
    summary="List referrals with optional status filter",
)
async def list_referrals(
    ref_status: str | None = Query(
        default=None,
        alias="status",
        description=(
            "pending_specialist_assignment | awaiting_documentation | "
            "awaiting_patient_confirmation | ready_for_scheduling | "
            "scheduled | completed"
        ),
    ),
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    query: dict = {}
    if ref_status:
        query["status"] = ref_status
    cursor = (
        db.referrals.find(query, {"_id": 0})
        .sort("updated_at", -1)
        .limit(50)
    )
    return [r async for r in cursor]


@router.get(
    "/{ref_id}",
    summary="Get full detail for one referral",
)
async def get_referral(
    ref_id: str,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    ref = await db.referrals.find_one({"referral_id": ref_id}, {"_id": 0})
    if not ref:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Referral '{ref_id}' not found.",
        )
    return ref


@router.post(
    "/{ref_id}/assign",
    summary="Assign a specialist — pending_specialist_assignment → awaiting_documentation",
)
async def assign_specialist(
    ref_id: str,
    body: AssignRequest,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    result = await referral_engine.assign_specialist(db, ref_id, body.doctor_id)
    return _raise_if_error(result, ref_id)


@router.post(
    "/{ref_id}/approve",
    summary="Approve documentation — awaiting_documentation → awaiting_patient_confirmation",
)
async def approve_documentation(
    ref_id: str,
    body: ApproveRequest,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    notes = body.notes or "Documentation received."
    result = await referral_engine.approve_documentation(db, ref_id, notes)
    return _raise_if_error(result, ref_id)


@router.post(
    "/{ref_id}/confirm",
    summary="Confirm patient — awaiting_patient_confirmation → ready_for_scheduling",
)
async def confirm_patient(
    ref_id: str,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    result = await referral_engine.confirm_patient(db, ref_id)
    return _raise_if_error(result, ref_id)


@router.post(
    "/{ref_id}/schedule",
    summary="Schedule a slot — ready_for_scheduling → scheduled",
)
async def schedule_referral(
    ref_id: str,
    body: ScheduleRequest,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    """
    Books the slot in the appointments collection and updates the patient
    record, then advances the referral to 'scheduled'.
    """
    result = await referral_engine.schedule_referral(db, ref_id, body.slot_id)
    return _raise_if_error(result, ref_id)


@router.post(
    "/{ref_id}/complete",
    summary="Complete referral — scheduled → completed",
)
async def complete_referral(
    ref_id: str,
    body: CompleteRequest,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    notes = body.notes or "Referral visit completed."
    result = await referral_engine.complete_referral(db, ref_id, notes)
    return _raise_if_error(result, ref_id)
