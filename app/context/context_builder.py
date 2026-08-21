"""
Builds the structured context object passed to the Intent Agent.
Pulls real data from MongoDB (never invents it) and relevant RAG chunks.
"""
from app.rag.retriever import get_retriever


async def build_patient_context(db, patient_id: str, user_request: str) -> dict:
    patient = await db.patients.find_one({"patient_id": patient_id}, {"_id": 0})
    if not patient:
        return {"error": f"Unknown patient_id: {patient_id}"}

    # Recent history (bounded, most relevant first)
    appointments_cursor = db.appointments.find(
        {"patient_id": patient_id}, {"_id": 0}
    ).sort("date", -1).limit(5)
    appointments = [a async for a in appointments_cursor]

    referrals_cursor = db.referrals.find(
        {"patient_id": patient_id}, {"_id": 0}
    ).sort("created_at", -1).limit(5)
    referrals = [r async for r in referrals_cursor]

    followups_cursor = db.followups.find(
        {"patient_id": patient_id}, {"_id": 0}
    ).sort("due_date", 1).limit(5)
    followups = [f async for f in followups_cursor]

    # Departments/services actually available in the network — grounds the
    # LLM so it can only choose from what really exists.
    services = [s async for s in db.services.find({}, {"_id": 0})]
    departments = sorted({s["department"] for s in services if s.get("department")})

    # Providers relevant to the patient's existing conditions, if any
    current_care = patient.get("current_care", {})
    relevant_providers = []
    if current_care.get("department"):
        providers_cursor = db.doctors.find(
            {"department": current_care["department"]}, {"_id": 0}
        ).limit(5)
        relevant_providers = [p async for p in providers_cursor]

    # RAG: retrieve policy/pathway knowledge relevant to this request
    retriever = get_retriever()
    knowledge_context = retriever.retrieve(user_request, top_k=4)

    return {
        "patient": {
            "patient_id": patient.get("patient_id"),
            "name": patient.get("name"),
            "age": patient.get("age"),
            "gender": patient.get("gender"),
            "conditions": patient.get("conditions", []),
        },
        "current_care": current_care,
        "history": {
            "recent_appointments": appointments,
            "recent_referrals": referrals,
            "pending_followups": followups,
        },
        "available_departments": departments,
        "available_services": [
            {"name": s["name"], "department": s["department"]} for s in services
        ],
        "relevant_providers": relevant_providers,
        "knowledge_context": knowledge_context,
    }
