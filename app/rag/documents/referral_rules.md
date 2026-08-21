# Referral Policy

A specialist referral record requires:
- a referring context (patient's existing provider/department, or self-request)
- the patient
- a target department
- a reason for referral
- supporting documentation where the target department requires it

Referral status must move through this sequence and cannot skip steps:
pending_specialist_assignment -> awaiting_documentation ->
awaiting_patient_confirmation -> ready_for_scheduling -> scheduled ->
completed. A referral may move to `cancelled` from any non-terminal state.

The agent may create a referral in `pending_specialist_assignment` status.
It must not set a referral directly to `scheduled` or `completed` — those
transitions require an actual booking or visit record to exist first.
