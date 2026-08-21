# Healthcare AI Agent — Complete System Documentation

> **Purpose of this document**
> Authoritative reference for the backend before frontend development begins.
> Covers every module, every database collection, every data flow, and every
> cross-component dependency. Frontend developers should read this before
> designing API contracts.

---

## Table of Contents

1. [Architecture Overview](#1-architecture-overview)
2. [Technology Stack](#2-technology-stack)
3. [Environment Configuration](#3-environment-configuration)
4. [Database — Collections & Schemas](#4-database--collections--schemas)
5. [Authentication Layer](#5-authentication-layer)
6. [Patient Pipeline — Step by Step](#6-patient-pipeline--step-by-step)
7. [Engines](#7-engines)
8. [RAG — Knowledge Retrieval](#8-rag--knowledge-retrieval)
9. [Operations Agent](#9-operations-agent)
10. [CLI Entry Points](#10-cli-entry-points)
11. [Referral Lifecycle](#11-referral-lifecycle)
12. [Patient Console — Command Reference](#12-patient-console--command-reference)
13. [Ops Console — Command Reference](#13-ops-console--command-reference)
14. [Cross-Component Data Flow](#14-cross-component-data-flow)
15. [Seeded Demo Data](#15-seeded-demo-data)
16. [What Is Not Built Yet](#16-what-is-not-built-yet)

---

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        Entry Points                             │
│   cli.py (launcher)   patient_cli.py     ops_cli.py            │
└───────────────┬─────────────┬───────────────────┬──────────────┘
                │             │                   │
         Auth Gate      Auth Gate           Auth Gate
         (signin/up)    (signin/up)         (signin/up)
                │             │                   │
                │     ┌───────▼────────┐          │
                │     │  Orchestrator  │          │
                │     │  (pipeline)    │          │
                │     └───────┬────────┘          │
                │             │                   │
          ┌─────▼─────────────▼───────────────────▼──────┐
          │              app/engine/                      │
          │  safety  decision  scheduling  referral       │
          └─────────────────────┬──────────────────────── ┘
                                │
          ┌─────────────────────▼──────────────────────── ┐
          │              MongoDB Atlas                     │
          │  patients  appointments  referrals  users ...  │
          └──────────────────────────────────────────────  ┘
                                │
          ┌─────────────────────▼──────────────────────── ┐
          │              app/rag/                          │
          │   6 markdown docs  TF-IDF cosine retrieval     │
          └──────────────────────────────────────────────  ┘
                                │
          ┌─────────────────────▼──────────────────────── ┐
          │              Groq API                          │
          │   Intent Agent (NLU)   Operations Agent        │
          └──────────────────────────────────────────────  ┘
```

Two consoles, one shared MongoDB Atlas database.
Every write in one console is immediately visible in the other.

---

## 2. Technology Stack

| Layer | Library | Version | Purpose |
|---|---|---|---|
| Async DB driver | motor | 3.5.1 | All async MongoDB operations |
| Sync DB driver | pymongo | 4.8.0 | Seed script, ping check |
| DNS resolution | dnspython | 2.6.1 | Required for `mongodb+srv://` URIs |
| Environment | python-dotenv | 1.0.1 | Load `.env` into os.environ |
| LLM | groq | 0.11.0 | Intent Agent + Operations Agent |
| RAG | scikit-learn | 1.5.1 | TF-IDF vectoriser + cosine similarity |
| Numerics | numpy | 1.26.4 | scikit-learn dependency |
| Validation | pydantic | 2.8.2 | Structured data models |
| Auth | bcrypt | 4.2.1 | Password hashing (rounds=12) |

No web framework is present yet. FastAPI is the planned next layer.

---

## 3. Environment Configuration

File: `app/config/settings.py` — single `Settings` class, loaded once at import time.

| Variable | Default | Required | Purpose |
|---|---|---|---|
| `MONGODB_URI` | — | Yes | Atlas connection string (`mongodb+srv://...`) |
| `MONGODB_DATABASE` | `healthcare_agent` | No | Database name |
| `GROQ_API_KEY` | — | Yes | Groq API key |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | No | Model sent to Groq |
| `JWT_SECRET` | `change_me` | No | Reserved for FastAPI JWT layer |
| `OPS_REGISTRATION_CODE` | `ops-secret-2026` | No | Gate for ops staff self-registration |

`settings.validate()` raises `RuntimeError` if `MONGODB_URI` or `GROQ_API_KEY` are missing.
Called by `get_client()` in `groq_client.py` before every LLM call.

Copy `.env.example` to `.env` and fill in the two required values before running anything.

---

## 4. Database — Collections & Schemas

Database name: `healthcare_agent` (overridable via `MONGODB_DATABASE`).

### 4.1 organizations

Seeded. Never written at runtime.

```
organization_id   str   "ORG-001" … "ORG-005"   unique
name              str
type              str   "hospital" | "clinic" | "specialty_center"
departments       list  e.g. ["General Medicine", "Cardiology"]
operating_hours   str   "08:00-18:00 Mon-Sat"
```

### 4.2 doctors

Seeded. Never written at runtime.

```
doctor_id                 str   "DOC-001" … "DOC-015"
name                      str   "Dr. <First> <Last>"
specialization            str   department name
department                str   same as specialization
organization_id           str   FK → organizations
organization_name         str   denormalised for query speed
appointment_duration_minutes  int  30
```

Index: `department`

Guarantee: at least 2 doctors per department (`General Medicine`, `Cardiology`,
`Endocrinology`, `Neurology`) regardless of random seed.

### 4.3 services

Seeded. 8 static records.

```
name        str   e.g. "Diabetes Follow-up"
department  str   e.g. "Endocrinology"
```

Services are the ground-truth list the Intent Agent uses to validate LLM output.

| Service name | Department |
|---|---|
| General Consultation | General Medicine |
| Routine Follow-up | General Medicine |
| Diabetes Follow-up | Endocrinology |
| Endocrinology Consultation | Endocrinology |
| Cardiology Consultation | Cardiology |
| Hypertension Follow-up | Cardiology |
| Neurology Consultation | Neurology |
| Migraine Follow-up | Neurology |

### 4.4 patients

Seeded (30 records). Written by: signup (`patient_cli`), booking (`scheduling_engine`).

```
patient_id    str    "PAT-001" … "PAT-030"   unique index
name          str
age           int
gender        str    "male" | "female" | "other"
conditions    list   [{ condition, department, status: "active"|"managed" }]
current_care  dict   {} | { organization_id, organization_name,
                             department, doctor_id, doctor_name }
              (populated when a slot is booked; updated on every booking)
appointments  list   [appointment_id, ...]  (grows with each booking)
```

Index: `patient_id` (unique)

### 4.5 appointments

Seeded (45 + guaranteed minimums). Written by: `scheduling_engine.book_slot()`,
`referral_engine.schedule_referral()`.

```
slot_id         str    "SLOT-0001" …   unique index
appointment_id  str|null  "APT-0001" | null (null = slot is available)
doctor_id       str
doctor_name     str
organization_id str
organization_name str
department      str
date            str    ISO date "2026-09-01"
time            str    "09:30" | "10:15" | …
status          str    "available" | "confirmed" | "completed" | "cancelled"
patient_id      str|null  null when available
referral_id     str|null  set when booked via referral_engine.schedule_referral()
```

Indexes: `slot_id` (unique), `(department, status)` compound

Guaranteed available slots per department (minimum 3): the seed script's
`_ensure_available_slots()` appends extra slots if the random data falls short.

### 4.6 referrals

Seeded (20 records). Written by: `referral_engine.create_referral()` and all
transition functions.

```
referral_id        str    "REF-xxxx"
patient_id         str    FK → patients
target_department  str
reason             str
status             str    see §11 Referral Lifecycle
specialist_id      str|null   set after assign step
specialist_name    str|null   denormalised
slot_id            str|null   set after schedule step
appointment_id     str|null   set after schedule step
documentation_notes str|null  set after approve step
patient_confirmed_at str|null ISO datetime, set after confirm step
outcome_notes      str|null   set after complete step
organization_id    str        set by seed only
created_at         str    ISO datetime
updated_at         str    ISO datetime (updated on every transition)
```

Index: `patient_id`

### 4.7 followups

Seeded (14 records). Not written at runtime yet.

```
followup_id             str    "FOLLOW-001" …
patient_id              str    FK → patients
appointment_id          str|null  FK → appointments
assigned_to             str    "CARE-001" (placeholder)
due_date                str    ISO date
status                  str    "pending" | "completed"
type                    str    (present in some records; describes follow-up type)
notes                   str|null
related_appointment_id  str|null
```

### 4.8 human_review_tasks

Not seeded. Written by `orchestrator.handle_patient_request()` on any safety escalation.

```
task_id     str    "HR-<PATIENT_ID>-<hash>"
type        str    "agent_escalation"
patient_id  str
request     str    original patient message
reason      str    why it was escalated
status      str    "pending" | "resolved"
assigned_to null   (reserved for future assignment)
outcome     str    set when resolved via ops console
```

### 4.9 users

Not seeded initially — populated by `seed_database.py`'s `_generate_users()`.
Written by `auth.patient_signup()`.

```
user_id        str    "USR-<8hex>"
email          str    unique, lowercase
password_hash  str    bcrypt hash (rounds=12) — never returned to callers
patient_id     str    FK → patients (1-to-1)
name           str    denormalised from patient record
created_at     str    ISO datetime
```

Indexes: `email` (unique), `patient_id`

### 4.10 staff

Not seeded. Written by `auth.staff_signup()`.

```
staff_id       str    "STF-<8hex>"
email          str    unique, lowercase
password_hash  str    bcrypt hash (rounds=12) — never returned to callers
name           str
role           str    "ops"  (extensible for future roles)
org_id         str|null   optional organisation affiliation
created_at     str    ISO datetime
```

Index: `email` (unique)

---

## 5. Authentication Layer

File: `app/auth/auth.py`

Session-local only — no token is issued. A successful login unlocks the CLI loop
for the lifetime of that process. JWT issuance is reserved for the FastAPI layer.

### 5.1 Patient auth

**`patient_signup(db)`**
1. Collects: name, email, age, gender, password (confirmed, min 8 chars)
2. Checks `users.email` for duplicates → abort if found
3. Hashes password with bcrypt (rounds=12)
4. Auto-assigns next available `PAT-xxx` ID (queries patients count, guards collisions)
5. Inserts into `patients` (full clinical record, no auth fields)
6. Inserts into `users` (auth record linked by `patient_id`)
7. Returns user doc with `password_hash` stripped

**`patient_signin(db)`**
1. Collects: email, password
2. Finds user by email
3. `bcrypt.checkpw` — returns `{}` on mismatch (same message for unknown email and wrong password — prevents email enumeration)
4. Returns user doc with `password_hash` stripped

### 5.2 Staff auth

**`staff_signup(db)`**
1. Prompts for `OPS_REGISTRATION_CODE` first — abort if wrong
2. Collects: name, email, password (confirmed), optional org_id
3. Checks `staff.email` for duplicates
4. Hashes password, inserts into `staff` with `role: "ops"`
5. Returns staff doc with `password_hash` stripped

**`staff_signin(db)`**
Same flow as patient signin but queries `staff` collection.

### 5.3 Auth gate behaviour (both CLIs)

- Menu shows: `[1] Sign in` / `[2] Sign up` / `[q] Quit`
- Max 3 consecutive failed attempts → `sys.exit(1)`
- On success: `patient_id` (patient) or `staff_name` (ops) bound for the session
- Patient CLI: prompt becomes `[PAT-001] >`
- Ops CLI: prompt becomes `[ops:Jane] >`

---

## 6. Patient Pipeline — Step by Step

Every natural-language message typed in `patient_cli.py` goes through this pipeline:

```
User message
    │
    ▼
context_builder.build_patient_context(db, patient_id, user_request)
    Reads: patients, appointments, referrals, followups, services, doctors
    RAG:   retriever.retrieve(user_request, top_k=4)
    Returns: context dict
    │
    ▼
intent_agent.extract_intent(user_request, context)
    Calls: Groq LLM (JSON mode)
    Grounds: department and service against real DB values
    Overrides: requires_human=False if appointment_request + valid dept + confidence ≥ 0.85
    Returns: intent dict
    │
    ▼
safety_engine.evaluate(user_request, context, intent_result)
    1. Regex hard-block (diagnosis/medication/prescribe keywords)
    2. medical_advice_request with no valid dept → human_review
    3. medical_advice_request with valid dept + confidence ≥ 0.85 → override to appointment_request
    4. Clarification patterns (too vague)
    5. requires_human flag
    6. Unknown intent / low confidence
    Returns: { status: "safe"|"clarification_required"|"human_review", requires_human, reason }
    │
    ├── human_review → writes to human_review_tasks, returns escalation response
    ├── clarification_required → returns clarification response
    │
    ▼
decision_engine.decide(db, intent_result, context)
    appointment_request:
        → no dept → request_clarification
        → no doctors in dept → escalate_to_human
        → existing confirmed appt in dept → show_existing_appointment
        → else → find_appointment
    referral_request:
        → no dept → request_clarification
        → no doctors → escalate_to_human
        → else → create_referral
    appointment_information → lookup_appointments
    followup_information    → lookup_followups
    care_navigation         → provide_navigation_guidance
    administrative_question → answer_administrative_question
    │
    ▼
orchestrator (post-decision)
    find_appointment    → scheduling_engine.find_available_slots()
    lookup_appointments → db.appointments.find(patient_id)
    lookup_followups    → db.followups.find(patient_id)
    (other actions)     → message only, no engine call
    │
    ▼
Structured response dict returned to patient_cli for display
```

### Intent types

| Intent | Trigger examples | Action |
|---|---|---|
| `appointment_request` | "I have diabetes", "book a checkup", "I have chest pain" | Show available slots |
| `referral_request` | "I need a referral to cardiology", "my GP said get a referral" | create_referral |
| `care_navigation` | "where do I go for X" | provide_navigation_guidance |
| `appointment_information` | "what appointments do I have?" | Fetch from DB |
| `followup_information` | "show my follow-ups" | Fetch from DB |
| `administrative_question` | billing/hours/location questions | answer_administrative_question |
| `medical_advice_request` | "what disease do I have?", "what meds should I take?" | escalate_to_human |
| `unknown` | anything unclassifiable | clarification or escalation |

### Safety hard-blocks (regex, always escalate regardless of LLM output)

```
"what (disease|condition) do i have"
"what.*(medicine|medication|drug).*(should|do) i take"
"should i (stop|start|change).*(medication|medicine|dose|dosage)"
"change my (dosage|dose|medication)"
"diagnos*"
"prescri*"
"am i (dying|going to die)"
```

---

## 7. Engines

All engines are deterministic Python — no LLM calls.

### 7.1 Safety Engine (`app/engine/safety_engine.py`)

Pure function: `evaluate(request, context, agent_output) → dict`

Runs checks in order — first match wins:
1. Regex hard-block → `human_review`
2. `medical_advice_request` + no valid dept → `human_review`
3. `medical_advice_request` + valid dept + high confidence → mutates `agent_output.intent` to `appointment_request`, returns `safe`
4. Vague patterns (`"i need a doctor"` etc.) → `clarification_required`
5. `agent_output.requires_human` is True → `human_review`
6. Unknown intent or confidence < 0.4 → `clarification_required`
7. Default → `safe`

### 7.2 Decision Engine (`app/engine/decision_engine.py`)

`decide(db, intent_result, context) → dict`

Maps intent to `recommended_action`. Every routing decision is DB-verified:
- Checks `doctors` collection before recommending any department
- Checks `appointments` for existing confirmed bookings before offering new slots
- Never invents departments, doctors, or slots

### 7.3 Scheduling Engine (`app/engine/scheduling_engine.py`)

**`find_available_slots(db, department, organization_id=None, limit=5)`**
- Reads `appointments` where `status="available"` and `department` matches
- Returns up to 5 slots sorted by date ascending

**`book_slot(db, patient_id, slot_id)`**
- Verifies slot exists and is `available`
- Atomic `find_one_and_update` with filter `{slot_id, status:"available"}` — race-condition safe
- On success:
  - Updates `appointments`: `status → "confirmed"`, `patient_id` assigned
  - Updates `patients`: pushes `appointment_id` to `appointments[]`, sets `current_care`
- Returns confirmation dict or error dict

### 7.4 Referral Engine (`app/engine/referral_engine.py`)

**`create_referral(db, patient_id, department, reason)`**
- Always creates at status `pending_specialist_assignment`
- Writes `specialist_id: null`, `slot_id: null`, `updated_at`

**Transition functions** — each enforces the correct preceding status:

| Function | Expected status | Next status | Extra fields written |
|---|---|---|---|
| `assign_specialist(db, ref_id, doctor_id)` | `pending_specialist_assignment` | `awaiting_documentation` | `specialist_id`, `specialist_name` |
| `approve_documentation(db, ref_id, notes)` | `awaiting_documentation` | `awaiting_patient_confirmation` | `documentation_notes` |
| `confirm_patient(db, ref_id)` | `awaiting_patient_confirmation` | `ready_for_scheduling` | `patient_confirmed_at` |
| `schedule_referral(db, ref_id, slot_id)` | `ready_for_scheduling` | `scheduled` | `slot_id`, `appointment_id` (also books the slot in `appointments` and updates `patients`) |
| `complete_referral(db, ref_id, notes)` | `scheduled` | `completed` | `outcome_notes` |

All transitions call `_transition()` which does a `find_one_and_update`.
Wrong-stage calls return `{"error": "..."}` — they never mutate state.

---

## 8. RAG — Knowledge Retrieval

Directory: `app/rag/`

No external embeddings API. Fully offline.

### 8.1 Documents (`app/rag/documents/`)

| File | Content |
|---|---|
| `care_pathways.md` | Department routing rules for existing conditions |
| `referral_rules.md` | 6-step referral lifecycle policy |
| `safety_policy.md` | Hard prohibitions — what the system may never do |
| `scheduling_rules.md` | Slot availability rules, no invented slots |
| `services.md` | Service catalogue mapping names to departments |
| `workflow_policies.md` | Atomic update requirements, booking confirmation flow |

### 8.2 Loader (`app/rag/loader.py`)

Splits each markdown file on `##` headers into chunks. Each chunk carries:
```python
{ "title": str, "text": str, "source": str }
```

### 8.3 Retriever (`app/rag/retriever.py`)

Singleton — loaded once at first call. Uses scikit-learn `TfidfVectorizer` + `cosine_similarity`.

**`retrieve(query, top_k=4) → list[dict]`**

Returns the `top_k` highest-scoring chunks. These are injected into the Intent Agent's
user prompt so the LLM can see relevant policy text before classifying the request.

---

## 9. Operations Agent

File: `app/agents/operations_agent.py`

**`summarize_referral_queue(db, organization_id=None) → dict`**

1. Queries `referrals` collection — counts documents per status (6 statuses)
2. Computes `total_pending` = sum of statuses 1-4 (not `scheduled` or `completed`)
3. Sends the **pre-computed numbers** to Groq (`complete_text`) for plain-text phrasing
4. LLM may only phrase — it cannot change or invent any number

Returns:
```python
{
    "counts": { "pending_specialist_assignment": n, ... },
    "total_pending": n,
    "summary": "plain text from Groq"
}
```

---

## 10. CLI Entry Points

### `cli.py` — Launcher

Prints a menu, delegates to either `patient_cli.main()` or `ops_cli.main()`.
No logic of its own.

```
python cli.py          # shows menu
python patient_cli.py  # jump directly to patient portal
python ops_cli.py      # jump directly to ops console
```

### `app/cli_common.py` — Shared Startup

**`get_db() → AsyncIOMotorDatabase`**
1. Calls `ping()` (sync pymongo) — exits if Atlas unreachable
2. Counts `patients` documents — if 0, runs `seed()`
3. Returns async Motor DB handle

**`print_header(title)`** — prints a `===` banner

---

## 11. Referral Lifecycle

```
 Status                           How to advance (ops console command)
 ─────────────────────────────    ─────────────────────────────────────
 pending_specialist_assignment    referral assign <REF-ID> <DOC-ID>
         │
         ▼
 awaiting_documentation           referral approve <REF-ID> [notes]
         │
         ▼
 awaiting_patient_confirmation    referral confirm <REF-ID>
         │
         ▼
 ready_for_scheduling             referral schedule <REF-ID> <SLOT-ID>
         │                        (also books the slot + updates patient)
         ▼
 scheduled                        referral complete <REF-ID> [notes]
         │
         ▼
 completed  ◄── terminal state
```

**total_pending** (shown in `queue`) = statuses 1-4 only.
`scheduled` and `completed` are not counted as pending.

---

## 12. Patient Console — Command Reference

Run: `python patient_cli.py`

Auth gate fires first — sign in or sign up required.
After auth, `patient_id` is automatically bound from the account.

| Input | What happens | DB writes |
|---|---|---|
| Natural language | Full 5-step pipeline | Possibly writes to `human_review_tasks`; no booking yet |
| `1` or `[1]` | Books slot N from last shown list | `appointments` status→confirmed; `patients` current_care + appointments[] |
| `book SLOT-####` | Books by explicit slot ID | Same as above |
| `refer <dept> \| <reason>` | Creates referral directly (no LLM) | New doc in `referrals` at `pending_specialist_assignment` |
| `raw` | Prints last full JSON response | None |
| `quit` / `exit` | Exits | None |

**Note:** The `patient <ID>` switch command was removed when auth was added.
The active patient is now always the authenticated user's own `patient_id`.

---

## 13. Ops Console — Command Reference

Run: `python ops_cli.py`

Auth gate fires first. Prompt shows `[ops:<name>] >`.

### Read-only commands

| Command | Reads from | Description |
|---|---|---|
| `queue [ORG_ID]` | `referrals` | Counts per status + Groq-phrased summary |
| `referrals [status]` | `referrals` | List up to 50, optional status filter |
| `referral show <REF-ID>` | `referrals` | Full detail of one referral |
| `reviews` | `human_review_tasks` | Pending escalations from patient console |
| `patient <ID>` | `patients` | One patient's full clinical record |
| `patients` | `patients` | All 30 patients — ID, name, age, conditions |
| `doctors [dept]` | `doctors` | Roster, optional dept filter |
| `orgs` | `organizations` | Organisation list |
| `appointments [status]` | `appointments` | Up to 50, optional status filter |
| `slots <dept>` | `appointments` | Available slots for a department |
| `dashboard` | all collections | Live counts + status breakdowns |
| `raw` | memory | Last full JSON response |

### Write commands

| Command | Writes to | Description |
|---|---|---|
| `referral assign <REF-ID> <DOC-ID>` | `referrals` | Advance to `awaiting_documentation` |
| `referral approve <REF-ID> [notes]` | `referrals` | Advance to `awaiting_patient_confirmation` |
| `referral confirm <REF-ID>` | `referrals` | Advance to `ready_for_scheduling` |
| `referral schedule <REF-ID> <SLOT-ID>` | `referrals`, `appointments`, `patients` | Book slot, advance to `scheduled` |
| `referral complete <REF-ID> [notes]` | `referrals` | Advance to `completed` |
| `resolve <TASK_ID> <outcome>` | `human_review_tasks` | Mark review task resolved |

---

## 14. Cross-Component Data Flow

### Patient books an appointment

```
patient_cli → orchestrator.handle_patient_request()
           → context_builder (reads patients, appointments, referrals, services)
           → intent_agent (Groq: "appointment_request", dept="Cardiology")
           → safety_engine (safe)
           → decision_engine (find_appointment — verifies doctors exist, no existing appt)
           → scheduling_engine.find_available_slots() (reads appointments)
           → response with slots shown in patient_cli

patient types "1"
           → scheduling_engine.book_slot()
               WRITE appointments: status→confirmed, patient_id assigned
               WRITE patients: appointments[] += apt_id, current_care updated
```

### Patient triggers human review

```
patient_cli → orchestrator.handle_patient_request()
           → intent_agent → safety_engine → status="human_review"
               WRITE human_review_tasks: new doc, status="pending"
           → response shown in patient_cli

ops_cli → reviews (reads human_review_tasks where status=pending)
       → resolve HR-PAT-001-xxxxx "Reviewed, booked manually"
               WRITE human_review_tasks: status→resolved, outcome set
```

### Patient creates referral via natural language

```
patient_cli → "I need a referral to cardiology"
           → intent_agent: referral_request
           → decision_engine: create_referral (verifies Cardiology has doctors)
           → orchestrator: action=create_referral, shown as recommendation

patient types "refer Cardiology | chest pain evaluation"
           → referral_engine.create_referral()
               WRITE referrals: new doc at pending_specialist_assignment
```

### Ops advances a referral to scheduled

```
ops_cli → referral assign REF-xxxx DOC-003
              WRITE referrals: status→awaiting_documentation, specialist_id set
       → referral approve REF-xxxx docs received
              WRITE referrals: status→awaiting_patient_confirmation
       → referral confirm REF-xxxx
              WRITE referrals: status→ready_for_scheduling
       → slots Cardiology  (find a slot ID)
       → referral schedule REF-xxxx SLOT-0012
              WRITE appointments: status→confirmed, patient_id + referral_id set
              WRITE patients: appointments[] += new apt_id
              WRITE referrals: status→scheduled, slot_id + appointment_id set
       → referral complete REF-xxxx visit done
              WRITE referrals: status→completed, outcome_notes set
```

---

## 15. Seeded Demo Data

Run: `python -m app.seed.seed_database`

Clears and repopulates: `organizations`, `doctors`, `services`, `patients`,
`appointments`, `referrals`, `followups`, `human_review_tasks`, `documents`,
`users`, `staff`.

Note: `users` and `staff` are cleared on reseed — any manually created accounts
will be lost. The seed creates fresh user accounts for all 30 patients.

| Collection | Count | Notes |
|---|---|---|
| organizations | 5 | Deterministic templates |
| doctors | 15 | ≥2 per department guaranteed |
| services | 8 | Static, always the same |
| patients | 30 | PAT-001…PAT-030; PAT-001 = John Carter, Type 2 Diabetes |
| user accounts | 30 | One per patient, see credentials below |
| appointments | 45+ | Extra slots added by `_ensure_available_slots()` |
| referrals | 20 | Random statuses across the 6 stages |
| followups | 14 | Linked to completed appointments |

### Demo login credentials (all seeded patients)

| Patient | Email | Password |
|---|---|---|
| PAT-001 John Carter | `pat001@demo.healthcare` | `demo1234` |
| PAT-002 | `pat002@demo.healthcare` | `demo1234` |
| PAT-NNN | `patNNN@demo.healthcare` | `demo1234` |

Pattern: `pat<zero-padded-number>@demo.healthcare` / `demo1234`

### Demo patient — PAT-001

Guaranteed fields:
```json
{
  "patient_id": "PAT-001",
  "name": "John Carter",
  "age": 45,
  "gender": "male",
  "conditions": [{ "condition": "Type 2 Diabetes", "department": "Endocrinology", "status": "active" }],
  "current_care": {},
  "appointments": []
}
```

---

## 16. What Is Not Built Yet

The following were intentionally excluded from the CLI stage.
This section is the input spec for the FastAPI + frontend stage.

### FastAPI layer (all 40 planned endpoints)

The orchestrator functions are already built and ready to be wrapped:

**Auth endpoints**
- `POST /auth/patient/signup`
- `POST /auth/patient/signin`
- `POST /auth/staff/signup`
- `POST /auth/staff/signin`
- `POST /auth/signout`

**Patient endpoints**
- `POST /patient/request` — run the full agent pipeline
- `POST /patient/book/{slot_id}` — book a slot
- `POST /patient/refer` — create a referral
- `GET  /patient/appointments` — list own appointments
- `GET  /patient/followups` — list own follow-ups
- `GET  /patient/referrals` — list own referrals
- `GET  /patient/profile` — get own patient record

**Referral endpoints (staff)**
- `GET  /referrals` — list referrals with optional status filter
- `GET  /referrals/{ref_id}` — one referral detail
- `POST /referrals/{ref_id}/assign` — assign specialist
- `POST /referrals/{ref_id}/approve` — approve documentation
- `POST /referrals/{ref_id}/confirm` — confirm patient
- `POST /referrals/{ref_id}/schedule` — book slot
- `POST /referrals/{ref_id}/complete` — complete referral

**Operations endpoints (staff)**
- `GET  /ops/queue` — referral queue counts + summary
- `GET  /ops/dashboard` — live DB counts
- `GET  /ops/reviews` — pending human-review tasks
- `POST /ops/reviews/{task_id}/resolve` — resolve a review task
- `GET  /ops/patients` — patient list
- `GET  /ops/patients/{patient_id}` — one patient
- `GET  /ops/doctors` — doctor list
- `GET  /ops/appointments` — appointment list
- `GET  /ops/slots/{department}` — available slots

### JWT authentication middleware
`JWT_SECRET` is already in `settings.py`. The FastAPI layer will issue short-lived
access tokens on signin and verify them per-request via a `Depends(get_current_user)` pattern.

### Role-based access control
`staff.role` field is already `"ops"` — the schema supports adding `"admin"`, `"doctor"` etc.

### Human-review resolve → auto-action
Currently `resolve` only sets a status and outcome text. A future endpoint could
optionally trigger a booking or referral creation as part of the resolution.

### Documentation generation / approval workflow
Not implemented. Reserved for a future spec.

### Frontend
Intentionally not built at the CLI stage. The backend is fully functional
and database-verified offline. All state lives in MongoDB Atlas.
