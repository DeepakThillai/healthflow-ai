"""
Intent Agent — Groq-powered natural language understanding.
Returns structured JSON only. Never allowed to invent IDs; it may only
reference department/service names that were handed to it in context.
"""
import json

from app.agents.groq_client import complete_json

VALID_INTENTS = [
    "appointment_request",
    "referral_request",
    "care_navigation",
    "appointment_information",
    "followup_information",
    "administrative_question",
    "medical_advice_request",
    "unknown",
]

SYSTEM_PROMPT = """You are the Intent Agent for a healthcare operations system.
You do NOT diagnose, prescribe, or give medical advice. You only classify what
the patient is asking for operationally and map it to real departments/services
that you are given — never invent a department, service, doctor, or ID that is
not in the provided context.

Respond ONLY with a JSON object, no prose, no markdown fences, matching exactly:
{
  "intent": one of """ + json.dumps(VALID_INTENTS) + """,
  "service": string or null (must match a name from available_services, or null),
  "department": string or null (must match a name from available_departments, or null),
  "reason": short string describing why,
  "requires_human": boolean,
  "confidence": number between 0 and 1
}

CLASSIFICATION RULES:

1. appointment_request — patient wants to directly book a slot with a doctor.
   Use this when:
   - Patient mentions a symptom or condition that maps to a department
     (e.g. "I have diabetes" → Endocrinology, "chest pain" → Cardiology)
   - Patient explicitly asks to see a doctor / book an appointment / get a checkup
   - Patient wants a follow-up for a known condition
   The patient does NOT need to say the word "appointment" — a symptom
   statement with a clear department mapping counts.

2. referral_request — patient explicitly asks for a formal referral.
   Use this ONLY when:
   - Patient uses the word "referral" or "refer me" or "referral letter"
   - Patient says their GP / doctor told them to get a referral
   - Patient asks to be formally sent to a specialist by another doctor
   Do NOT use this just because the patient mentions a specialist department.
   "I need to see a cardiologist" is an appointment_request, not a referral.

3. medical_advice_request — set requires_human true ONLY for:
   - "What disease/condition do I have?"
   - "What medication should I take?"
   - Whether to change/stop medication or dosage
   - Requests for diagnosis or prescription

4. Set requires_human true whenever you cannot confidently map to a real
   department/service from the provided list.

5. When a patient states a condition or symptom without requesting advice,
   treat it as an implicit appointment_request if you can map it to a
   department with confidence ≥ 0.85."""


def extract_intent(user_request: str, context: dict) -> dict:
    user_prompt = json.dumps({
        "user_request": user_request,
        "patient_conditions": context.get("patient", {}).get("conditions", []),
        "current_care": context.get("current_care", {}),
        "available_departments": context.get("available_departments", []),
        "available_services": context.get("available_services", []),
        "knowledge_context": [
            {"title": k["title"], "text": k["text"]}
            for k in context.get("knowledge_context", [])
        ],
    }, default=str)

    result = complete_json(SYSTEM_PROMPT, user_prompt)

    if "error" in result:
        # Fail safe: never let a malformed LLM response look like a safe intent
        return {
            "intent": "unknown",
            "service": None,
            "department": None,
            "reason": result["error"],
            "requires_human": True,
            "confidence": 0.0,
        }

    result.setdefault("intent", "unknown")
    if result["intent"] not in VALID_INTENTS:
        result["intent"] = "unknown"
        result["requires_human"] = True

    result.setdefault("service", None)
    result.setdefault("department", None)
    result.setdefault("reason", "")
    result.setdefault("requires_human", result["intent"] == "unknown")
    result.setdefault("confidence", 0.5)

    # Ground department/service against what actually exists — the LLM
    # cannot bypass this by putting something plausible-but-fake in JSON.
    valid_departments = set(context.get("available_departments", []))
    valid_services = {s["name"] for s in context.get("available_services", [])}

    if result["department"] and result["department"] not in valid_departments:
        result["department"] = None
        result["requires_human"] = True
        result["reason"] += " | department not found in network, flagged for review"

    if result["service"] and result["service"] not in valid_services:
        result["service"] = None
        result["requires_human"] = True
        result["reason"] += " | service not found in network, flagged for review"

    # Override requires_human if we have a clear, confident mapping to a real department
    # This handles cases where the LLM is overly cautious with symptom statements
    has_valid_department = result.get("department") and result["department"] in valid_departments
    is_appointment_request = result.get("intent") == "appointment_request"
    high_confidence = result.get("confidence", 0) >= 0.85

    if is_appointment_request and has_valid_department and high_confidence:
        result["requires_human"] = False
        if "flagged for review" not in result.get("reason", ""):
            result["reason"] = (result.get("reason", "") + " | auto-routing enabled").strip(" | ")

    return result
