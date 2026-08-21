"""
Patient-facing interactive CLI.

Run with:  python patient_cli.py

On startup you are asked to sign in or sign up. After authentication the
full agent pipeline runs for every natural-language request:
  context builder → RAG retrieval → intent agent → safety engine
  → decision engine → scheduling / referral engine

Commands
--------
  book <slot_id>                book a specific slot by ID
  <number>  or  [<number>]      book slot N from the last shown list
  refer <department> | <reason> create a referral for the active patient
  raw                           print the last full JSON response
  quit / exit                   exit
"""
import asyncio
import json

from app.cli_common import get_db, print_header
from app.auth.auth import patient_signup, patient_signin
from app.agents.orchestrator import (
    handle_patient_request,
    book_appointment,
    create_referral_for_patient,
)

_MAX_AUTH_ATTEMPTS = 3


def _display_result(result: dict) -> list | None:
    """Pretty-print one agent response. Returns the slot list if slots were shown."""
    print("\n--- Agent response ---")
    print(f"Intent:   {result['intent']['type']}  "
          f"(confidence: {result['intent'].get('confidence')})")

    safety = result["safety"]
    suffix = f"  — {safety['reason']}" if safety.get("reason") else ""
    print(f"Safety:   {safety['status']}{suffix}")

    if result.get("pathway"):
        p = result["pathway"]
        print(f"Pathway:  department={p.get('department')}  service={p.get('service')}")

    print(f"Action:   {result['action']['type']} ({result['action']['status']})")
    print(f"Message:  {result['message']}")

    if result.get("existing_appointment"):
        ea = result["existing_appointment"]
        print(f"\nExisting appointment: {ea['appointment_id']}  "
              f"{ea['date']} {ea['time']}  with {ea['doctor_id']}")

    if result.get("appointments") is not None:
        rows = result["appointments"]
        print("\nYour appointments:")
        if not rows:
            print("  No appointments on record.")
        for a in rows:
            print(f"  • {a['appointment_id']}  {a['date']} {a['time']}  "
                  f"{a.get('service') or a.get('department', 'N/A')}  "
                  f"[{a['status']}]")

    if result.get("followups") is not None:
        rows = result["followups"]
        print("\nYour follow-ups:")
        if not rows:
            print("  No follow-ups on record.")
        for f in rows:
            print(f"  • {f['followup_id']}  {f['type']}  due {f['due_date']}  "
                  f"[{f['status']}]")
            if f.get("notes"):
                print(f"    Notes: {f['notes']}")

    if result.get("available_slots"):
        slots = result["available_slots"]
        print("\nAvailable slots:")
        for i, s in enumerate(slots, start=1):
            print(f"  [{i}] {s['slot_id']}  {s['date']} {s['time']}  "
                  f"{s['doctor_name']} @ {s['organization_name']}")
        print("\nType a slot number (e.g. 1) or 'book SLOT-####' to confirm.")
        return slots

    return None


async def _auth_gate(db) -> dict:
    """
    Show the sign-in / sign-up menu and return the authenticated user dict.
    Exits the process after _MAX_AUTH_ATTEMPTS consecutive failures.
    """
    print_header("Patient Portal — Authentication")
    print("  [1]  Sign in   (existing account)")
    print("  [2]  Sign up   (new account)")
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
        if choice == "1":
            user = await patient_signin(db)
        else:
            user = await patient_signup(db)

        if user:
            return user

        remaining = _MAX_AUTH_ATTEMPTS - attempt
        if remaining:
            print(f"\n  {remaining} attempt(s) remaining.")
            # Let the user retry the same flow
        else:
            print("\n  Too many failed attempts. Exiting.")
            raise SystemExit(1)

    raise SystemExit(1)  # unreachable, satisfies type checkers


async def main():
    db = await get_db()

    # ── authentication gate ────────────────────────────────────────────────
    user       = await _auth_gate(db)
    patient_id = user["patient_id"]
    name       = user["name"]

    # ── main session ───────────────────────────────────────────────────────
    print_header(f"Patient Portal — {name} ({patient_id})")
    print("  <number>  or  [<number>]    book slot from last list  (e.g. 1)")
    print("  book <slot_id>              book by slot ID           (e.g. book SLOT-0036)")
    print("  refer <dept> | <reason>     create a referral")
    print("  raw                         print last full JSON response")
    print("  quit / exit                 exit")
    print("\nOtherwise just type your request naturally.\n")

    last_result: dict | None = None
    last_slots:  list | None = None

    while True:
        try:
            line = input(f"\n[{patient_id}] > ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nExiting.")
            break

        if not line:
            continue

        # ── exit ───────────────────────────────────────────────────────────
        if line.lower() in ("quit", "exit"):
            break

        # ── numeric slot shortcut  1 / [1] ────────────────────────────────
        stripped = line.replace("[", "").replace("]", "")
        if stripped.isdigit():
            if not last_slots:
                print("No slots shown yet — ask for an appointment first.")
                continue
            idx = int(stripped)
            if 1 <= idx <= len(last_slots):
                outcome = await book_appointment(db, patient_id, last_slots[idx - 1]["slot_id"])
                print("\n--- Booking result ---")
                print(json.dumps(outcome, indent=2, default=str))
                last_slots = None
            else:
                print(f"Pick a number between 1 and {len(last_slots)}.")
            continue

        # ── explicit book command ──────────────────────────────────────────
        if line.lower().startswith("book "):
            slot_id = line.split(" ", 1)[1].strip()
            outcome = await book_appointment(db, patient_id, slot_id)
            print("\n--- Booking result ---")
            print(json.dumps(outcome, indent=2, default=str))
            last_slots = None
            continue

        # ── create referral ────────────────────────────────────────────────
        if line.lower().startswith("refer "):
            body = line.split(" ", 1)[1]
            if "|" not in body:
                print("Usage: refer <department> | <reason>")
                continue
            dept, reason = [x.strip() for x in body.split("|", 1)]
            outcome = await create_referral_for_patient(db, patient_id, dept, reason)
            print("\n--- Referral created ---")
            print(json.dumps(outcome, indent=2, default=str))
            continue

        # ── raw JSON dump ──────────────────────────────────────────────────
        if line.lower() == "raw":
            print(json.dumps(last_result, indent=2, default=str)
                  if last_result else "No response yet.")
            continue

        # ── natural-language request → full agent pipeline ─────────────────
        last_result = await handle_patient_request(db, patient_id, line)
        slots = _display_result(last_result)
        if slots is not None:
            last_slots = slots


if __name__ == "__main__":
    asyncio.run(main())
