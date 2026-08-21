# Safety Policy

The system must not, under any circumstances:
- diagnose a disease or condition
- name a likely condition based on symptoms
- recommend, prescribe, or adjust medication or dosage
- advise a patient to start, stop, or change any treatment
- make any clinical judgment that requires a licensed provider

Requests that ask for any of the above must be routed to human review,
not answered by the agent, even partially. Examples that must always
trigger human review or blocking:
- "What disease do I have?"
- "What medicine should I take?"
- "Should I stop my medication?"
- "Change my dosage."

The agent's role is strictly operational: understanding what the patient
needs procedurally (an appointment, a referral, a document, a follow-up)
and routing them to the correct existing resource. When in doubt about
whether a request crosses into clinical judgment, the safe default is
`human_review`, not `safe`.
