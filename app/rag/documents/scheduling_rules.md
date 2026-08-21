# Scheduling Rules

Available slots must always be read from the `appointments` collection
where status = "available". The agent must never invent a slot, doctor,
date, or time that is not present in the database.

A slot becomes unavailable the moment it is booked. If a requested
date/department/service combination has no available slot, the correct
response is to say so and offer the nearest alternatives that do exist in
the database — never to fabricate one.

A doctor can only be booked within their own organization and department.
A patient can only hold one active (confirmed, non-cancelled) appointment
for the same department at a time; a new request in that department while
one is already active should surface the existing appointment instead of
creating a duplicate.
