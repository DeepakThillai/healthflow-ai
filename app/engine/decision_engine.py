"""
Decision Engine. Deterministic Python logic that verifies what the LLM
recommended actually exists in the database, and decides the next
operational action. The LLM proposes; this engine disposes.
"""


async def decide(db, intent_result: dict, context: dict) -> dict:
    intent = intent_result.get("intent")
    department = intent_result.get("department")
    service = intent_result.get("service")

    if intent_result.get("requires_human"):
        return {
            "recommended_action": "escalate_to_human",
            "pathway": {"department": department, "service": service,
                        "reason": intent_result.get("reason")},
        }

    if intent == "appointment_request":
        if not department:
            return {
                "recommended_action": "request_clarification",
                "pathway": {"department": None, "service": service,
                            "reason": "No matching department identified."},
            }

        # Verify the department actually exists and has an active doctor
        doctor_exists = await db.doctors.find_one({"department": department})
        if not doctor_exists:
            return {
                "recommended_action": "escalate_to_human",
                "pathway": {"department": department, "service": service,
                            "reason": f"No provider found for {department} in the network."},
            }

        # Does the patient already have an active appointment in this dept?
        existing = await db.appointments.find_one({
            "patient_id": context["patient"]["patient_id"],
            "department": department,
            "status": "confirmed",
        })
        if existing:
            return {
                "recommended_action": "show_existing_appointment",
                "pathway": {"department": department, "service": service,
                            "reason": "Patient already has an active appointment in this department."},
                "existing_appointment": {
                    "appointment_id": existing.get("appointment_id"),
                    "date": existing.get("date"),
                    "time": existing.get("time"),
                    "doctor_id": existing.get("doctor_id"),
                },
            }

        return {
            "recommended_action": "find_appointment",
            "pathway": {
                "department": department,
                "service": service,
                "reason": intent_result.get("reason", "Existing condition follow-up"),
            },
        }

    if intent == "referral_request":
        # A referral_request means the patient explicitly asked for a formal
        # referral (used the word "referral", or their GP told them to get one).
        # This is NOT the same as wanting to book an appointment — the referral
        # goes through a 6-step staff workflow before any slot is booked.
        if not department:
            return {
                "recommended_action": "request_clarification",
                "pathway": {"department": None, "service": service,
                            "reason": "No target department identified for referral."},
            }
        doctor_exists = await db.doctors.find_one({"department": department})
        if not doctor_exists:
            return {
                "recommended_action": "escalate_to_human",
                "pathway": {"department": department, "service": service,
                            "reason": f"No specialist found for {department} in the network."},
            }
        return {
            "recommended_action": "create_referral",
            "pathway": {"department": department, "service": service,
                        "reason": intent_result.get("reason", "Specialist referral requested")},
        }

    if intent == "appointment_information":
        return {
            "recommended_action": "lookup_appointments",
            "pathway": {"department": department, "service": service, "reason": None},
        }

    if intent == "followup_information":
        return {
            "recommended_action": "lookup_followups",
            "pathway": {"department": department, "service": service, "reason": None},
        }

    if intent == "care_navigation":
        return {
            "recommended_action": "provide_navigation_guidance",
            "pathway": {"department": department, "service": service,
                        "reason": intent_result.get("reason")},
        }

    if intent == "administrative_question":
        return {
            "recommended_action": "answer_administrative_question",
            "pathway": {"department": department, "service": service, "reason": None},
        }

    return {
        "recommended_action": "request_clarification",
        "pathway": {"department": department, "service": service,
                    "reason": "Unclassified request."},
    }
