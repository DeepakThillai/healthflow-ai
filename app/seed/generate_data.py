"""
Generates realistic synthetic healthcare data (no real patient info).
Pure Python, no external dataset dependency, deterministic given a seed.
"""
import random
from datetime import datetime, timedelta, timezone

random.seed(42)

FIRST_NAMES = [
    "Aarav", "Vikram", "Priya", "Ananya", "Rohan", "Kavya", "Arjun", "Meera",
    "Karthik", "Divya", "Sanjay", "Neha", "Rahul", "Pooja", "Vivek", "Shruti",
    "Aditya", "Lakshmi", "Manoj", "Sneha", "John", "Sarah", "Michael", "Emily",
    "David", "Anitha", "Suresh", "Kiran", "Ramesh", "Deepa",
]
LAST_NAMES = [
    "Sharma", "Kumar", "Patel", "Reddy", "Iyer", "Nair", "Menon", "Rao",
    "Gupta", "Singh", "Verma", "Pillai", "Das", "Chatterjee", "Carter",
    "Wilson", "Bose", "Krishnan", "Subramanian", "Joshi",
]

DEPARTMENTS = ["General Medicine", "Cardiology", "Endocrinology", "Neurology"]

CONDITIONS_BY_DEPT = {
    "Endocrinology": ["Type 2 Diabetes", "Hypothyroidism"],
    "Cardiology": ["Hypertension", "Coronary Artery Disease"],
    "Neurology": ["Chronic Migraine", "Epilepsy"],
    "General Medicine": [],
}

SERVICES = [
    {"name": "General Consultation", "department": "General Medicine"},
    {"name": "Routine Follow-up", "department": "General Medicine"},
    {"name": "Diabetes Follow-up", "department": "Endocrinology"},
    {"name": "Endocrinology Consultation", "department": "Endocrinology"},
    {"name": "Cardiology Consultation", "department": "Cardiology"},
    {"name": "Hypertension Follow-up", "department": "Cardiology"},
    {"name": "Neurology Consultation", "department": "Neurology"},
    {"name": "Migraine Follow-up", "department": "Neurology"},
]

ORG_TEMPLATES = [
    {"name": "CityCare Hospital", "type": "hospital"},
    {"name": "Sunrise Multispecialty Clinic", "type": "clinic"},
    {"name": "Metro Heart & Neuro Center", "type": "specialty_center"},
    {"name": "GreenLeaf Family Clinic", "type": "clinic"},
    {"name": "Lakeside General Hospital", "type": "hospital"},
]

SLOT_TIMES = ["09:30", "10:15", "11:00", "12:00", "14:30", "15:15", "16:00", "17:00"]

REFERRAL_STATUSES = [
    "pending_specialist_assignment", "awaiting_documentation",
    "awaiting_patient_confirmation", "ready_for_scheduling",
    "scheduled", "completed",
]


def _today():
    return datetime.now(timezone.utc).date()


def generate_organizations(n=5):
    orgs = []
    for i, tmpl in enumerate(ORG_TEMPLATES[:n], start=1):
        org_id = f"ORG-{i:03d}"
        depts = DEPARTMENTS if tmpl["type"] != "clinic" else random.sample(DEPARTMENTS, k=2)
        orgs.append({
            "organization_id": org_id,
            "name": tmpl["name"],
            "type": tmpl["type"],
            "departments": depts,
            "operating_hours": "08:00-18:00 Mon-Sat",
        })
    return orgs


def generate_doctors(orgs, n=15):
    doctors = []
    i = 1

    # First, guarantee at least 2 doctors per department so no department
    # is ever unroutable regardless of random seed.
    for dept in DEPARTMENTS:
        dept_orgs = [o for o in orgs if dept in o["departments"]]
        if not dept_orgs:
            dept_orgs = orgs  # fallback: any org
        for _ in range(2):
            org = dept_orgs[i % len(dept_orgs)]
            name = f"Dr. {random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}"
            doctors.append({
                "doctor_id": f"DOC-{i:03d}",
                "name": name,
                "specialization": dept,
                "organization_id": org["organization_id"],
                "organization_name": org["name"],
                "department": dept,
                "appointment_duration_minutes": 30,
                "rating": round(random.uniform(3.5, 5.0), 1),
                "total_ratings": random.randint(10, 120),
            })
            i += 1

    # Fill remaining slots randomly
    while len(doctors) < n:
        org = random.choice(orgs)
        dept = random.choice(org["departments"])
        name = f"Dr. {random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}"
        doctors.append({
            "doctor_id": f"DOC-{i:03d}",
            "name": name,
            "specialization": dept,
            "organization_id": org["organization_id"],
            "organization_name": org["name"],
            "department": dept,
            "appointment_duration_minutes": 30,
            "rating": round(random.uniform(3.5, 5.0), 1),
            "total_ratings": random.randint(10, 120),
        })
        i += 1
    return doctors


def generate_patients(n=30):
    patients = []
    for i in range(1, n + 1):
        name = f"{random.choice(FIRST_NAMES)} {random.choice(LAST_NAMES)}"
        has_condition = random.random() < 0.6
        conditions = []
        current_care = {}
        if has_condition:
            dept = random.choice(["Endocrinology", "Cardiology", "Neurology"])
            cond_name = random.choice(CONDITIONS_BY_DEPT[dept])
            conditions.append({
                "condition": cond_name,
                "department": dept,
                "status": random.choice(["active", "managed", "active"]),
            })
        patients.append({
            "patient_id": f"PAT-{i:03d}",
            "name": name,
            "age": random.randint(22, 78),
            "gender": random.choice(["male", "female"]),
            "conditions": conditions,
            "current_care": current_care,  # populated once they have a confirmed appointment
            "appointments": [],
        })

    # Guarantee a predictable demo patient matching the spec's walkthrough
    # example: "I need a follow-up appointment for my diabetes."
    patients[0] = {
        "patient_id": "PAT-001",
        "name": "John Carter",
        "age": 45,
        "gender": "male",
        "conditions": [
            {"condition": "Type 2 Diabetes", "department": "Endocrinology", "status": "active"}
        ],
        "current_care": {},
        "appointments": [],
    }
    return patients


def generate_appointments(orgs, doctors, patients, n=45):
    appointments = []
    booked_count = 0
    completed_count = 0
    for i in range(1, n + 1):
        doctor = random.choice(doctors)
        org = next(o for o in orgs if o["organization_id"] == doctor["organization_id"])
        day_offset = random.randint(-10, 20)
        date = (_today() + timedelta(days=day_offset)).isoformat()
        time = random.choice(SLOT_TIMES)

        if day_offset < 0:
            status = random.choice(["completed", "cancelled"])
        else:
            status = random.choice(["available", "available", "confirmed"])

        slot_id = f"SLOT-{i:04d}"
        appt = {
            "slot_id": slot_id,
            "appointment_id": f"APT-{i:04d}" if status != "available" else None,
            "doctor_id": doctor["doctor_id"],
            "doctor_name": doctor["name"],
            "doctor_rating": doctor.get("rating", 4.0),
            "organization_id": org["organization_id"],
            "organization_name": org["name"],
            "department": doctor["department"],
            "date": date,
            "time": time,
            "status": status,
            "patient_id": None,
        }

        if status in ("confirmed", "completed"):
            patient = random.choice(patients)
            appt["patient_id"] = patient["patient_id"]
            appt["appointment_id"] = appt["appointment_id"] or f"APT-{i:04d}"
            if status == "confirmed":
                booked_count += 1
            else:
                completed_count += 1

        appointments.append(appt)
    return appointments


def generate_referrals(patients, orgs, n=20):
    referrals = []
    for i in range(1, n + 1):
        patient = random.choice(patients)
        dept = random.choice(DEPARTMENTS)
        status = random.choice(REFERRAL_STATUSES)
        referrals.append({
            "referral_id": f"REF-{i:04d}",
            "patient_id": patient["patient_id"],
            "target_department": dept,
            "organization_id": random.choice(orgs)["organization_id"],
            "reason": f"Referral for {dept.lower()} evaluation",
            "status": status,
            "created_at": (datetime.now(timezone.utc) - timedelta(days=random.randint(1, 40))).isoformat(),
        })
    return referrals


def generate_followups(patients, appointments, n=14):
    completed_appts = [a for a in appointments if a["status"] == "completed"]
    followups = []
    pool = completed_appts if completed_appts else appointments
    for i in range(1, n + 1):
        appt = random.choice(pool)
        due_date = (_today() + timedelta(days=random.randint(5, 45))).isoformat()
        followups.append({
            "followup_id": f"FOLLOW-{i:03d}",
            "patient_id": appt["patient_id"] or random.choice(patients)["patient_id"],
            "appointment_id": appt.get("appointment_id"),
            "assigned_to": "CARE-001",
            "due_date": due_date,
            "status": random.choice(["pending", "pending", "completed"]),
        })
    return followups


def _ensure_available_slots(orgs, doctors, appointments, department, min_count=3):
    """Guarantees at least `min_count` available slots exist for a
    department, so demo flows never hit an empty-availability dead end."""
    existing = sum(1 for a in appointments if a["department"] == department and a["status"] == "available")
    if existing >= min_count:
        return
    dept_doctors = [d for d in doctors if d["department"] == department]
    if not dept_doctors:
        return
    start_idx = len(appointments) + 1
    needed = min_count - existing
    for j in range(needed):
        doctor = dept_doctors[j % len(dept_doctors)]
        org = next(o for o in orgs if o["organization_id"] == doctor["organization_id"])
        date = (_today() + timedelta(days=3 + j)).isoformat()
        appointments.append({
            "slot_id": f"SLOT-{start_idx + j:04d}",
            "appointment_id": None,
            "doctor_id": doctor["doctor_id"],
            "doctor_name": doctor["name"],
            "doctor_rating": doctor.get("rating", 4.0),
            "organization_id": org["organization_id"],
            "organization_name": org["name"],
            "department": department,
            "date": date,
            "time": SLOT_TIMES[j % len(SLOT_TIMES)],
            "status": "available",
            "patient_id": None,
        })


def generate_all():
    orgs = generate_organizations()
    doctors = generate_doctors(orgs)
    patients = generate_patients()
    appointments = generate_appointments(orgs, doctors, patients)
    _ensure_available_slots(orgs, doctors, appointments, "Endocrinology")
    _ensure_available_slots(orgs, doctors, appointments, "Cardiology")
    _ensure_available_slots(orgs, doctors, appointments, "Neurology")
    _ensure_available_slots(orgs, doctors, appointments, "General Medicine")
    referrals = generate_referrals(patients, orgs)
    followups = generate_followups(patients, appointments)

    # Backfill current_care for patients with a confirmed appointment, so
    # the demo patient (PAT-001) reliably has realistic state to query.
    for appt in appointments:
        if appt["status"] == "confirmed" and appt["patient_id"]:
            for p in patients:
                if p["patient_id"] == appt["patient_id"]:
                    p["current_care"] = {
                        "organization_id": appt["organization_id"],
                        "organization_name": appt["organization_name"],
                        "department": appt["department"],
                        "doctor_id": appt["doctor_id"],
                        "doctor_name": appt["doctor_name"],
                    }
                    p["appointments"].append(appt["appointment_id"])

    return {
        "organizations": orgs,
        "doctors": doctors,
        "services": SERVICES,
        "patients": patients,
        "appointments": appointments,
        "referrals": referrals,
        "followups": followups,
    }
