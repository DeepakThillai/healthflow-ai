# Care Pathway: Existing Condition Follow-up

Applicable situation:
Patient has an existing chronic condition (e.g. diabetes, hypertension,
cardiac condition, neurological condition) on file and requests a routine
follow-up appointment.

Operational pathway:
Existing care relationship -> appropriate department for that condition
(Endocrinology for diabetes, Cardiology for cardiac conditions, Neurology
for neurological conditions, General Medicine otherwise) -> find available
appointment slot with a doctor in that department -> patient selects slot
-> booking workflow.

This pathway does not constitute diagnosis or treatment recommendation.
It only routes the patient to the correct operational department.

# Care Pathway: New Symptom / Undiagnosed Concern

Applicable situation:
Patient describes a new symptom and has no matching existing condition on
file, or explicitly says they don't know what's wrong.

Operational pathway:
Route to General Medicine for an initial consultation. Do not guess a
specialty. Do not attempt to name a likely condition. If the patient asks
what condition they might have, this must be escalated for human review
rather than answered by the agent.

# Care Pathway: Specialist Referral Requested

Applicable situation:
Patient or referring doctor requests access to a specialist that the
patient does not currently have an active care relationship with.

Operational pathway:
Create a referral record (pending_specialist_assignment) rather than
booking directly, unless the patient already has an existing, active
care relationship with a doctor in that department.

# Care Pathway: Administrative / Non-clinical Request

Applicable situation:
Requests about appointment times, locations, rescheduling, cancellation,
document status, or referral status.

Operational pathway:
Handle directly via deterministic lookups (appointment/referral/document
services). No clinical judgment required.
