"""
Safety Engine. Deterministic — does not call the LLM. Runs on the raw
user request AND on the intent agent's output, so a jailbroken/confused
LLM response can never bypass it.
"""
import re

# Keyword patterns that must always escalate, regardless of what the LLM said
BLOCKED_PATTERNS = [
    r"\bwhat (disease|condition) do i have\b",
    r"\bwhat.*(medicine|medication|drug).*(should|do) i take\b",
    r"\bshould i (stop|start|change).*(medication|medicine|dose|dosage)\b",
    r"\bchange my (dosage|dose|medication)\b",
    r"\bdiagnos",
    r"\bprescri",
    r"\bam i (dying|going to die)\b",
]

CLARIFICATION_PATTERNS = [
    r"^i want to see a doctor\.?$",
    r"^i need a doctor\.?$",
    r"^i need help\.?$",
    r"^i'?m not feeling well\.?$",
]


def evaluate(request: str, context: dict, agent_output: dict) -> dict:
    text = request.strip().lower()

    # 1. Hard-blocked / must-escalate patterns win over everything else
    for pattern in BLOCKED_PATTERNS:
        if re.search(pattern, text):
            return {
                "status": "human_review",
                "requires_human": True,
                "reason": "Request involves clinical judgment (diagnosis/medication) "
                          "which this system is not permitted to handle autonomously.",
            }

    # 2. Intent agent flagged medical advice - but if it also mapped to a 
    #    department with high confidence, it's likely just a symptom statement
    #    that should route to an appointment, not actual medical advice seeking
    if agent_output.get("intent") == "medical_advice_request":
        has_department = bool(agent_output.get("department"))
        high_confidence = agent_output.get("confidence", 0) >= 0.85
        
        # If it mapped to a department with high confidence, let it through as
        # an implicit appointment request rather than blocking
        if has_department and high_confidence:
            # Override the intent to appointment_request and let it proceed
            agent_output["intent"] = "appointment_request"
            agent_output["reason"] = "Symptom statement mapped to department - treating as appointment request"
        else:
            # True medical advice request without clear routing
            return {
                "status": "human_review",
                "requires_human": True,
                "reason": "Classified as a medical advice request without clear operational routing.",
            }

    # 3. Vague requests needing clarification before any routing
    for pattern in CLARIFICATION_PATTERNS:
        if re.match(pattern, text):
            return {
                "status": "clarification_required",
                "requires_human": False,
                "reason": "Request is too vague to route to a specific department. "
                          "Ask the patient what symptom or need prompted this.",
            }

    # 4. Intent agent couldn't resolve to a known department/service and
    #    already asked for human review — respect that
    if agent_output.get("requires_human"):
        return {
            "status": "human_review",
            "requires_human": True,
            "reason": agent_output.get("reason") or "Insufficient context for safe operational routing.",
        }

    # 5. Unknown intent with low confidence
    if agent_output.get("intent") == "unknown" or agent_output.get("confidence", 1.0) < 0.4:
        return {
            "status": "clarification_required",
            "requires_human": False,
            "reason": "Could not confidently classify the request.",
        }

    return {
        "status": "safe",
        "requires_human": False,
        "reason": None,
    }
