"""
Staff / Operations interactive CLI.

Run with:  python ops_cli.py

Covers the staff-side view of the system:
  • Referral queue summaries (all orgs or one org)
  • Full referral list with status filtering
  • Human-review task queue
  • Resolve / update a human-review task
  • Patient lookup
  • Doctor & organisation roster
  • Appointment roster with status filter
  • Live DB counts dashboard

Commands
--------
  queue [ORG_ID]                 referral queue summary (Groq-phrased)
  referrals [status]             list referrals, optional status filter
  reviews                        list pending human-review tasks
  resolve <TASK_ID> <outcome>    mark a human-review task resolved
  patient <PATIENT_ID>           look up a patient record
  patients                       list all patients (ID, name, conditions)
  doctors [department]           list doctors, optional dept filter
  orgs                           list organisations
  appointments [status]          list appointments, optional status filter
  slots <department>             show available slots for a department
  dashboard                      live counts across all collections
  raw                            print last raw JSON response
  quit / exit                    exit
"""
import asyncio
import json

from app.cli_common import get_db, print_header
from app.auth.auth import staff_signup, staff_signin
from app.agents.operations_agent import summarize_referral_queue
from app.engine.referral_engine import (
    assign_specialist,
    approve_documentation,
    confirm_patient,
    schedule_referral,
    complete_referral,
)

_MAX_AUTH_ATTEMPTS = 3


# ── helpers ────────────────────────────────────────────────────────────────

def _table(rows: list[dict], keys: list[str], widths: list[int]):
    """Print a simple fixed-width table."""
    header = "  ".join(k.upper().ljust(w) for k, w in zip(keys, widths))
    print(f"\n  {header}")
    print("  " + "-" * (sum(widths) + 2 * (len(widths) - 1)))
    for row in rows:
        line = "  ".join(str(row.get(k, "")).ljust(w) for k, w in zip(keys, widths))
        print(f"  {line}")
    print(f"\n  {len(rows)} record(s)")


async def _cmd_queue(db, args: str):
    org_id = args.strip() or None
    label = f"org {org_id}" if org_id else "all organisations"
    print(f"\nFetching referral queue — {label} …")
    summary = await summarize_referral_queue(db, org_id)
    print("\n--- Referral queue counts ---")
    for status, count in summary["counts"].items():
        print(f"  {status:<35} {count}")
    print(f"\n  Total pending: {summary['total_pending']}")
    print(f"\n--- Summary (Groq) ---\n{summary['summary']}")
    return summary


async def _cmd_referrals(db, args: str):
    query: dict = {}
    status_filter = args.strip()
    if status_filter:
        query["status"] = status_filter
    cursor = db.referrals.find(query, {"_id": 0}).sort("created_at", -1).limit(50)
    rows = [r async for r in cursor]
    if not rows:
        print("  No referrals found.")
        return rows
    _table(rows,
           ["referral_id", "patient_id", "target_department", "status", "created_at"],
           [14, 10, 22, 32, 26])
    return rows


async def _cmd_referral(db, args: str):
    """
    referral <action> <REF-ID> [extra]

    Actions and required lifecycle stage:
      show    <REF-ID>              — print full referral detail
      assign  <REF-ID> <DOC-ID>    — assign specialist  (pending_specialist_assignment)
      approve <REF-ID> [notes]     — docs received       (awaiting_documentation)
      confirm <REF-ID>             — patient confirmed   (awaiting_patient_confirmation)
      schedule <REF-ID> <SLOT-ID>  — book a slot         (ready_for_scheduling)
      complete <REF-ID> [notes]    — mark visit done     (scheduled)
    """
    parts  = args.split(None, 2)
    if not parts:
        _print_referral_help()
        return None

    action = parts[0].lower()

    if action == "show":
        if len(parts) < 2:
            print("  Usage: referral show <REF-ID>")
            return None
        ref = await db.referrals.find_one({"referral_id": parts[1]}, {"_id": 0})
        if not ref:
            print(f"  Referral {parts[1]!r} not found.")
            return None
        print()
        for k, v in ref.items():
            print(f"  {k:<25} {v}")
        return ref

    if action == "assign":
        if len(parts) < 3:
            print("  Usage: referral assign <REF-ID> <DOC-ID>")
            return None
        result = await assign_specialist(db, parts[1], parts[2])
        return _print_referral_result(result, "Specialist assigned — awaiting documentation.")

    if action == "approve":
        if len(parts) < 2:
            print("  Usage: referral approve <REF-ID> [notes]")
            return None
        notes  = parts[2] if len(parts) > 2 else ""
        result = await approve_documentation(db, parts[1], notes)
        return _print_referral_result(result, "Documentation approved — awaiting patient confirmation.")

    if action == "confirm":
        if len(parts) < 2:
            print("  Usage: referral confirm <REF-ID>")
            return None
        result = await confirm_patient(db, parts[1])
        return _print_referral_result(result, "Patient confirmed — ready for scheduling.")

    if action == "schedule":
        if len(parts) < 3:
            print("  Usage: referral schedule <REF-ID> <SLOT-ID>")
            print("  Tip  : run 'slots <department>' to find available slots.")
            return None
        result = await schedule_referral(db, parts[1], parts[2])
        return _print_referral_result(result, "Slot booked — referral scheduled.")

    if action == "complete":
        if len(parts) < 2:
            print("  Usage: referral complete <REF-ID> [notes]")
            return None
        notes  = parts[2] if len(parts) > 2 else ""
        result = await complete_referral(db, parts[1], notes)
        return _print_referral_result(result, "Referral completed.")

    _print_referral_help()
    return None


def _print_referral_result(result: dict, success_msg: str) -> dict:
    if "error" in result:
        print(f"\n  Error: {result['error']}")
        return result
    print(f"\n  {success_msg}")
    print(f"  Referral : {result.get('referral_id')}")
    print(f"  Status   : {result.get('status')}")
    print(f"  Patient  : {result.get('patient_id')}")
    print(f"  Dept     : {result.get('target_department')}")
    if result.get("specialist_name"):
        print(f"  Specialist: {result['specialist_name']} ({result.get('specialist_id')})")
    if result.get("slot_id"):
        print(f"  Slot     : {result['slot_id']}  →  Appt: {result.get('appointment_id')}")
    return result


def _print_referral_help():
    print("""
  Usage: referral <action> <REF-ID> [extra]

  Actions:
    show     <REF-ID>              print full referral detail
    assign   <REF-ID> <DOC-ID>    assign specialist      needs: pending_specialist_assignment
    approve  <REF-ID> [notes]     docs received          needs: awaiting_documentation
    confirm  <REF-ID>             patient confirmed      needs: awaiting_patient_confirmation
    schedule <REF-ID> <SLOT-ID>   book a slot            needs: ready_for_scheduling
    complete <REF-ID> [notes]     mark visit done        needs: scheduled

  Lifecycle:
    pending_specialist_assignment → assign → awaiting_documentation
    → approve → awaiting_patient_confirmation
    → confirm → ready_for_scheduling
    → schedule → scheduled
    → complete → completed
    """)


async def _cmd_reviews(db):
    cursor = db.human_review_tasks.find(
        {"status": "pending"}, {"_id": 0}
    ).sort("task_id", 1)
    rows = [r async for r in cursor]
    if not rows:
        print("  No pending human-review tasks.")
        return rows
    print(f"\n  {'TASK_ID':<22} {'PATIENT':<10} {'REASON'}")
    print("  " + "-" * 70)
    for r in rows:
        reason = (r.get("reason") or "")[:55]
        print(f"  {r['task_id']:<22} {r['patient_id']:<10} {reason}")
    print(f"\n  {len(rows)} pending task(s)")
    return rows


async def _cmd_resolve(db, args: str):
    parts = args.split(None, 1)
    if len(parts) < 2:
        print("Usage: resolve <TASK_ID> <outcome>")
        return None
    task_id, outcome = parts[0].strip(), parts[1].strip()
    result = await db.human_review_tasks.find_one_and_update(
        {"task_id": task_id},
        {"$set": {"status": "resolved", "outcome": outcome}},
        return_document=True,
    )
    if not result:
        print(f"  Task {task_id!r} not found.")
        return None
    print(f"\n  Resolved: {task_id}")
    print(f"  Outcome : {outcome}")
    return result


async def _cmd_patient(db, patient_id: str):
    patient = await db.patients.find_one({"patient_id": patient_id}, {"_id": 0})
    if not patient:
        print(f"  Patient {patient_id!r} not found.")
        return None
    print(f"\n  ID        : {patient['patient_id']}")
    print(f"  Name      : {patient['name']}")
    print(f"  Age/Gender: {patient['age']} / {patient['gender']}")
    conds = patient.get("conditions", [])
    if conds:
        for c in conds:
            print(f"  Condition : {c['condition']} — {c['department']} [{c['status']}]")
    else:
        print("  Conditions: none on record")
    cc = patient.get("current_care", {})
    if cc:
        print(f"  Care at   : {cc.get('organization_name')} / {cc.get('department')} "
              f"({cc.get('doctor_name')})")
    apts = patient.get("appointments", [])
    print(f"  Appt IDs  : {apts if apts else 'none'}")
    return patient


async def _cmd_patients(db):
    cursor = db.patients.find({}, {"_id": 0,
        "patient_id": 1, "name": 1, "age": 1, "gender": 1, "conditions": 1}
    ).sort("patient_id", 1)
    rows = [r async for r in cursor]
    print(f"\n  {'ID':<10} {'NAME':<25} {'AGE':<5} {'CONDITIONS'}")
    print("  " + "-" * 70)
    for p in rows:
        conds = ", ".join(c["condition"] for c in p.get("conditions", [])) or "—"
        print(f"  {p['patient_id']:<10} {p['name']:<25} {str(p['age']):<5} {conds}")
    print(f"\n  {len(rows)} patient(s)")
    return rows


async def _cmd_doctors(db, args: str):
    query: dict = {}
    dept_filter = args.strip()
    if dept_filter:
        query["department"] = {"$regex": dept_filter, "$options": "i"}
    cursor = db.doctors.find(query, {"_id": 0}).sort("department", 1)
    rows = [r async for r in cursor]
    if not rows:
        print("  No doctors found.")
        return rows
    _table(rows,
           ["doctor_id", "name", "department", "organization_name"],
           [10, 28, 20, 30])
    return rows


async def _cmd_orgs(db):
    cursor = db.organizations.find({}, {"_id": 0}).sort("organization_id", 1)
    rows = [r async for r in cursor]
    _table(rows,
           ["organization_id", "name", "type", "departments"],
           [15, 35, 18, 40])
    return rows


async def _cmd_appointments(db, args: str):
    query: dict = {}
    status_filter = args.strip()
    if status_filter:
        query["status"] = status_filter
    cursor = db.appointments.find(query, {"_id": 0}).sort("date", 1).limit(50)
    rows = [r async for r in cursor]
    if not rows:
        print("  No appointments found.")
        return rows
    _table(rows,
           ["slot_id", "date", "time", "department", "doctor_name", "status", "patient_id"],
           [10, 12, 6, 20, 28, 12, 10])
    return rows


async def _cmd_slots(db, args: str):
    dept = args.strip()
    if not dept:
        print("Usage: slots <department>")
        print("Departments: General Medicine, Cardiology, Endocrinology, Neurology")
        return None
    cursor = db.appointments.find(
        {"department": {"$regex": dept, "$options": "i"}, "status": "available"},
        {"_id": 0}
    ).sort("date", 1)
    rows = [r async for r in cursor]
    if not rows:
        print(f"  No available slots for '{dept}'.")
        return rows
    _table(rows,
           ["slot_id", "date", "time", "doctor_name", "organization_name"],
           [10, 12, 6, 28, 30])
    return rows


async def _cmd_dashboard(db):
    print("\n--- Live database counts ---")
    collections = [
        ("organizations",      "Organisations"),
        ("doctors",            "Doctors"),
        ("services",           "Services"),
        ("patients",           "Patients"),
        ("appointments",       "Appointments (total)"),
        ("referrals",          "Referrals (total)"),
        ("followups",          "Follow-ups"),
        ("human_review_tasks", "Human-review tasks"),
    ]
    for col, label in collections:
        n = await db[col].count_documents({})
        print(f"  {label:<30} {n}")

    # Appointment breakdown by status
    print("\n  Appointments by status:")
    for status in ("available", "confirmed", "completed", "cancelled"):
        n = await db.appointments.count_documents({"status": status})
        print(f"    {status:<15} {n}")

    # Referral breakdown by status
    print("\n  Referrals by status:")
    for status in ("pending_specialist_assignment", "awaiting_documentation",
                   "awaiting_patient_confirmation", "ready_for_scheduling",
                   "scheduled", "completed"):
        n = await db.referrals.count_documents({"status": status})
        print(f"    {status:<35} {n}")

    # Human-review by status
    print("\n  Human-review tasks by status:")
    for status in ("pending", "resolved"):
        n = await db.human_review_tasks.count_documents({"status": status})
        print(f"    {status:<15} {n}")


# ── auth gate ──────────────────────────────────────────────────────────────

async def _auth_gate(db) -> dict:
    """
    Show the sign-in / sign-up menu and return the authenticated staff dict.
    Exits after _MAX_AUTH_ATTEMPTS consecutive failures.
    """
    print_header("Operations Console — Authentication")
    print("  [1]  Sign in   (existing staff account)")
    print("  [2]  Sign up   (new staff account — requires registration code)")
    print("  [q]  Quit")

    while True:
        choice = input("\nSelect [1 / 2 / q]: ").strip().lower()
        if choice == "q":
            print("Bye.")
            raise SystemExit(0)
        if choice in ("1", "2"):
            break
        print("  Please enter 1, 2, or q.")

    for attempt in range(1, _MAX_AUTH_ATTEMPTS + 1):
        staff = await staff_signin(db) if choice == "1" else await staff_signup(db)
        if staff:
            return staff
        remaining = _MAX_AUTH_ATTEMPTS - attempt
        if remaining:
            print(f"\n  {remaining} attempt(s) remaining.")
        else:
            print("\n  Too many failed attempts. Exiting.")
            raise SystemExit(1)

    raise SystemExit(1)


# ── main loop ──────────────────────────────────────────────────────────────

async def main():
    db = await get_db()

    # ── authentication gate ────────────────────────────────────────────────
    staff      = await _auth_gate(db)
    staff_name = staff["name"]
    prompt     = f"[ops:{staff_name}]"

    print_header(f"Operations Console — {staff_name} ({staff['role']})")
    print("  queue [ORG_ID]               referral queue summary")
    print("  referrals [status]           list referrals")
    print("  referral <action> <REF-ID>   action a referral (assign/approve/confirm/schedule/complete)")
    print("  reviews                      pending human-review tasks")
    print("  resolve <TASK_ID> <outcome>  mark a review task resolved")
    print("  patient <PATIENT_ID>         look up one patient")
    print("  patients                     list all patients")
    print("  doctors [department]         list doctors")
    print("  orgs                         list organisations")
    print("  appointments [status]        list appointments")
    print("  slots <department>           available slots for a dept")
    print("  dashboard                    live DB counts")
    print("  raw                          last raw JSON response")
    print("  quit / exit                  exit\n")

    last_raw = None

    while True:
        try:
            line = input(f"\n{prompt} > ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nExiting.")
            break

        if not line:
            continue

        if line.lower() in ("quit", "exit"):
            break

        cmd, _, args = line.partition(" ")
        cmd = cmd.lower()

        if cmd == "queue":
            last_raw = await _cmd_queue(db, args)

        elif cmd == "referrals":
            last_raw = await _cmd_referrals(db, args)

        elif cmd == "referral":
            last_raw = await _cmd_referral(db, args)

        elif cmd == "reviews":
            last_raw = await _cmd_reviews(db)

        elif cmd == "resolve":
            last_raw = await _cmd_resolve(db, args)

        elif cmd == "patient":
            last_raw = await _cmd_patient(db, args.strip())

        elif cmd == "patients":
            last_raw = await _cmd_patients(db)

        elif cmd == "doctors":
            last_raw = await _cmd_doctors(db, args)

        elif cmd == "orgs":
            last_raw = await _cmd_orgs(db)

        elif cmd == "appointments":
            last_raw = await _cmd_appointments(db, args)

        elif cmd == "slots":
            last_raw = await _cmd_slots(db, args)

        elif cmd == "dashboard":
            await _cmd_dashboard(db)

        elif cmd == "raw":
            print(json.dumps(last_raw, indent=2, default=str)
                  if last_raw else "No response yet.")

        else:
            print(f"  Unknown command '{cmd}'. Type 'quit' to exit.")


if __name__ == "__main__":
    asyncio.run(main())
