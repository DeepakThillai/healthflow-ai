"""
Operations-staff endpoints.  All routes require a valid staff Bearer token
with role "ops".

GET  /ops/dashboard               — live counts across all collections
GET  /ops/queue                   — referral queue counts + Groq summary
GET  /ops/reviews                 — pending human-review tasks
POST /ops/reviews/{task_id}/resolve — mark a review resolved
GET  /ops/patients                — full patient list
GET  /ops/patients/{patient_id}   — one patient's clinical record
GET  /ops/doctors                 — doctor roster, optional ?dept= filter
GET  /ops/appointments            — appointment list, optional ?status= filter
GET  /ops/slots/{department}      — available slots for a department
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.api.deps import get_current_staff, get_db
from app.agents.operations_agent import summarize_referral_queue

router = APIRouter(prefix="/ops", tags=["ops"])


# ── request models ─────────────────────────────────────────────────────────────

class ResolveTaskRequest(BaseModel):
    outcome: str = Field(..., min_length=3, max_length=2000)


# ── helpers ────────────────────────────────────────────────────────────────────

def _strip_ids(docs: list[dict]) -> list[dict]:
    for d in docs:
        d.pop("_id", None)
    return docs


# ── routes ─────────────────────────────────────────────────────────────────────

@router.get(
    "/dashboard",
    summary="Live counts across all collections",
)
async def get_dashboard(
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    """
    Returns a single object with counts used by the ops dashboard tiles.
    All numbers come directly from MongoDB — no LLM involved.
    """
    PENDING_STATUSES = [
        "pending_specialist_assignment",
        "awaiting_documentation",
        "awaiting_patient_confirmation",
        "ready_for_scheduling",
    ]

    total_patients = await db.patients.count_documents({})
    total_appointments = await db.appointments.count_documents({})
    confirmed_appointments = await db.appointments.count_documents({"status": "confirmed"})
    available_slots = await db.appointments.count_documents({"status": "available"})
    total_referrals = await db.referrals.count_documents({})
    pending_referrals = await db.referrals.count_documents(
        {"status": {"$in": PENDING_STATUSES}}
    )
    pending_reviews = await db.human_review_tasks.count_documents({"status": "pending"})

    return {
        "total_patients": total_patients,
        "total_appointments": total_appointments,
        "confirmed_appointments": confirmed_appointments,
        "available_slots": available_slots,
        "total_referrals": total_referrals,
        "pending_referrals": pending_referrals,
        "pending_reviews": pending_reviews,
    }


@router.get(
    "/queue",
    summary="Referral queue status counts + AI-generated plain-text summary",
)
async def get_queue(
    org_id: str | None = Query(default=None, alias="org_id"),
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    """
    Counts referrals per status from MongoDB, then passes the real numbers
    to the Operations Agent (Groq) which phrases them in plain English.
    The LLM may only phrase — it cannot change or invent any number.
    """
    result = await summarize_referral_queue(db, organization_id=org_id)
    return result


@router.get(
    "/reviews",
    summary="List all human-review escalation tasks",
)
async def get_reviews(
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    cursor = db.human_review_tasks.find({}, {"_id": 0}).sort("_id", -1).limit(100)
    return [t async for t in cursor]


@router.post(
    "/reviews/{task_id}/resolve",
    summary="Resolve a human-review task with an outcome note",
)
async def resolve_review(
    task_id: str,
    body: ResolveTaskRequest,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    task = await db.human_review_tasks.find_one({"task_id": task_id})
    if not task:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Review task '{task_id}' not found.",
        )
    if task.get("status") == "resolved":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Task is already resolved.",
        )

    await db.human_review_tasks.update_one(
        {"task_id": task_id},
        {"$set": {
            "status": "resolved",
            "outcome": body.outcome,
            "resolved_at": datetime.now(timezone.utc).isoformat(),
        }},
    )
    return {"success": True, "task_id": task_id, "outcome": body.outcome}


@router.get(
    "/patients",
    summary="List all registered patients",
)
async def list_patients(
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    cursor = db.patients.find({}, {"_id": 0}).sort("patient_id", 1).limit(200)
    return [p async for p in cursor]


@router.get(
    "/patients/{patient_id}",
    summary="Get one patient's full clinical record",
)
async def get_patient(
    patient_id: str,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    patient = await db.patients.find_one({"patient_id": patient_id}, {"_id": 0})
    if not patient:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Patient '{patient_id}' not found.",
        )
    return patient


@router.get(
    "/doctors",
    summary="Doctor roster, optionally filtered by department",
)
async def list_doctors(
    dept: str | None = Query(default=None, description="Filter by department name"),
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    query: dict = {}
    if dept:
        query["department"] = dept
    cursor = db.doctors.find(query, {"_id": 0}).sort("doctor_id", 1)
    return [d async for d in cursor]


@router.get(
    "/appointments",
    summary="Appointment list, optionally filtered by status",
)
async def list_appointments(
    appt_status: str | None = Query(
        default=None,
        alias="status",
        description="Filter: available | confirmed | completed | cancelled",
    ),
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    query: dict = {}
    if appt_status:
        query["status"] = appt_status
    cursor = (
        db.appointments.find(query, {"_id": 0})
        .sort("date", 1)
        .limit(50)
    )
    return [a async for a in cursor]


@router.post(
    "/appointments/{slot_id}/complete",
    summary="Mark a confirmed appointment as completed (patient attended)",
)
async def complete_appointment(
    slot_id: str,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    """
    Transitions an appointment from 'confirmed' → 'completed'.
    Only confirmed appointments can be completed.
    """
    appt = await db.appointments.find_one({"slot_id": slot_id})
    if not appt:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Appointment slot '{slot_id}' not found.",
        )
    if appt.get("status") != "confirmed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Appointment is '{appt.get('status')}', must be 'confirmed' to complete.",
        )

    result = await db.appointments.find_one_and_update(
        {"slot_id": slot_id, "status": "confirmed"},
        {"$set": {"status": "completed"}},
        return_document=True,
    )
    if not result:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Appointment could not be updated — it may have already changed.",
        )
    result.pop("_id", None)
    return {"success": True, "appointment": result}


@router.get(
    "/slots/{department}",
    summary="Available appointment slots for a given department",
)
async def get_slots(
    department: str,
    _staff: dict = Depends(get_current_staff),
    db=Depends(get_db),
):
    cursor = (
        db.appointments.find(
            {"department": department, "status": "available"},
            {"_id": 0},
        )
        .sort("date", 1)
        .limit(20)
    )
    return [s async for s in cursor]
