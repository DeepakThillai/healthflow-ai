"""
Operations Agent. Queries MongoDB for real counts first, then asks Groq
to phrase them into a short summary. The LLM only ever sees numbers we
already computed — it cannot invent statistics.
"""
from app.agents.groq_client import complete_text

SYSTEM_PROMPT = """You are the Operations Agent for a healthcare organization.
You will be given real, already-computed statistics. Summarize them clearly
in 3-5 short lines of plain text. Do not add, guess, or round any numbers
you were not given. Do not add clinical commentary."""


async def summarize_referral_queue(db, organization_id: str | None = None) -> dict:
    query = {}
    if organization_id:
        query["organization_id"] = organization_id

    statuses = [
        "pending_specialist_assignment",
        "awaiting_documentation",
        "awaiting_patient_confirmation",
        "ready_for_scheduling",
        "scheduled",
        "completed",
    ]
    counts = {}
    for status in statuses:
        counts[status] = await db.referrals.count_documents({**query, "status": status})
    total_pending = sum(
        counts[s] for s in ("pending_specialist_assignment", "awaiting_documentation",
                             "awaiting_patient_confirmation", "ready_for_scheduling")
    )

    user_prompt = (
        f"Total pending referrals: {total_pending}\n"
        f"Pending specialist assignment: {counts['pending_specialist_assignment']}\n"
        f"Awaiting documentation: {counts['awaiting_documentation']}\n"
        f"Awaiting patient confirmation: {counts['awaiting_patient_confirmation']}\n"
        f"Ready for scheduling: {counts['ready_for_scheduling']}\n"
        f"Scheduled: {counts['scheduled']}\n"
        f"Completed: {counts['completed']}"
    )
    summary_text = complete_text(SYSTEM_PROMPT, user_prompt)

    return {
        "counts": counts,
        "total_pending": total_pending,
        "summary": summary_text.strip(),
    }
