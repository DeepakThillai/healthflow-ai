"""
Agent Orchestrator.

Request -> Context Builder -> Intent Agent -> Safety Engine
        -> Decision Engine -> (Workflow Engine on explicit follow-up action)
        -> structured result

This function alone does NOT book appointments or create referrals — per
Stage 16 of the spec, the patient-request endpoint only *recommends* a
pathway. Booking/referral creation happen via separate explicit calls
(mirrored here by `book_appointment` / `create_referral_for_patient`),
same as the real API would require a separate confirm step.
"""
from app.context.context_builder import build_patient_context
from app.agents.intent_agent import extract_intent
from app.engine import safety_engine, decision_engine, scheduling_engine, referral_engine


async def handle_patient_request(db, patient_id: str, user_request: str) -> dict:
    context = await build_patient_context(db, patient_id, user_request)
    if "error" in context:
        return {
            "success": False,
            "message": context["error"],
        }

    intent_result = extract_intent(user_request, context)
    safety_result = safety_engine.evaluate(user_request, context, intent_result)

    if safety_result["status"] in ("human_review", "blocked"):
        await db.human_review_tasks.insert_one({
            "task_id": f"HR-{patient_id}-{abs(hash(user_request)) % 100000}",
            "type": "agent_escalation",
            "patient_id": patient_id,
            "request": user_request,
            "reason": safety_result["reason"],
            "status": "pending",
            "assigned_to": None,
        })
        return {
            "success": True,
            "intent": {"type": intent_result.get("intent"), "confidence": intent_result.get("confidence")},
            "safety": safety_result,
            "pathway": None,
            "action": {"type": "escalate_to_human", "status": "pending_human_review"},
            "message": "This request needs review from a human care team member "
                       "before it can proceed. It has been queued.",
        }

    if safety_result["status"] == "clarification_required":
        return {
            "success": True,
            "intent": {"type": intent_result.get("intent"), "confidence": intent_result.get("confidence")},
            "safety": safety_result,
            "pathway": None,
            "action": {"type": "request_clarification", "status": "needs_input"},
            "message": "Could you say a bit more about what you need — "
                       "e.g. which symptom, condition, or type of appointment?",
        }

    decision = await decision_engine.decide(db, intent_result, context)

    action_type = decision["recommended_action"]
    message = _message_for_action(action_type, decision)

    result = {
        "success": True,
        "intent": {"type": intent_result.get("intent"), "confidence": intent_result.get("confidence")},
        "safety": safety_result,
        "pathway": decision.get("pathway"),
        "action": {"type": action_type, "status": "ready"},
        "message": message,
    }

    if "existing_appointment" in decision:
        result["existing_appointment"] = decision["existing_appointment"]

    # For lookup_appointments, fetch and return the actual appointments
    if action_type == "lookup_appointments":
        appointments = await db.appointments.find(
            {"patient_id": patient_id}
        ).sort("date", 1).to_list(length=100)
        result["appointments"] = [
            {
                "appointment_id": a["appointment_id"],
                "date": a["date"],
                "time": a["time"],
                "doctor_id": a["doctor_id"],
                "service": a.get("service"),
                "status": a["status"],
                "organization_id": a["organization_id"],
            }
            for a in appointments
        ]

    # For lookup_followups, fetch and return the actual follow-ups
    if action_type == "lookup_followups":
        followups = await db.followups.find(
            {"patient_id": patient_id}
        ).sort("due_date", 1).to_list(length=100)
        result["followups"] = [
            {
                "followup_id": f["followup_id"],
                "type": f["type"],
                "due_date": f["due_date"],
                "status": f["status"],
                "notes": f.get("notes"),
                "related_appointment_id": f.get("related_appointment_id"),
            }
            for f in followups
        ]

    # For find_appointment, go ahead and surface real available slots so
    # the CLI flow doesn't need a second manual round-trip.
    if action_type == "find_appointment" and decision["pathway"].get("department"):
        slots = await scheduling_engine.find_available_slots(
            db, decision["pathway"]["department"]
        )
        result["available_slots"] = slots

    return result


def _message_for_action(action_type: str, decision: dict) -> str:
    pathway = decision.get("pathway", {}) or {}
    dept = pathway.get("department")
    if action_type == "find_appointment":
        return f"The appropriate operational pathway is a {dept} appointment. Here are real available slots."
    if action_type == "show_existing_appointment":
        return f"You already have a confirmed {dept} appointment — no need to book another."
    if action_type == "create_referral":
        return (f"A formal referral to {dept} has been queued. "
                f"Staff will assign a specialist and contact you once documentation is ready. "
                f"This is not an appointment — use 'refer {dept} | <reason>' to confirm.")
    if action_type == "lookup_appointments":
        return "Here is your appointment information."
    if action_type == "lookup_followups":
        return "Here is your follow-up information."
    if action_type == "provide_navigation_guidance":
        return pathway.get("reason") or "Here is guidance on where to go next."
    if action_type == "answer_administrative_question":
        return "This is an administrative question — routing to the relevant lookup."
    if action_type == "request_clarification":
        return "Could you clarify what you need?"
    if action_type == "escalate_to_human":
        return "This needs to be reviewed by a human team member."
    return "Request processed."


async def book_appointment(db, patient_id: str, slot_id: str) -> dict:
    """Explicit confirm step, separate from the recommendation above."""
    return await scheduling_engine.book_slot(db, patient_id, slot_id)


async def create_referral_for_patient(db, patient_id: str, department: str, reason: str) -> dict:
    return await referral_engine.create_referral(db, patient_id, department, reason)
