# Healthcare AI Operations & Patient Navigation Agent — Backend (Agent + RAG + MongoDB Atlas)

This is the **agent core** of the system: Context Builder -> RAG -> Groq
Intent Agent -> Safety Engine -> Decision Engine -> Scheduling/Referral
Engines -> MongoDB Atlas. No FastAPI routes / Swagger / frontend yet —
everything runs and is testable from the terminal, per your request.
The full 40-endpoint FastAPI layer from the spec is a thin wrapper you can
add later around `app/agents/orchestrator.py` without changing any of
this logic.

## What's actually wired up :

- **MongoDB Atlas connection** — auto-connects on startup (`app/config/database.py`), both sync (seeding) and async/motor (runtime).
- **Synthetic data generation + auto-seed** — `app/seed/generate_data.py` builds 5 orgs, 15 doctors, 8 services, 30 patients, 45 appointments, 20 referrals, 14 follow-ups. `cli.py` auto-seeds on first run if the DB is empty.
- **RAG** — 6 markdown policy docs (`app/rag/documents/`) chunked and retrieved with TF-IDF/cosine similarity (`app/rag/retriever.py`) — no external embeddings API, per the "don't over-engineer RAG" rule.
- **Context Builder** — pulls real patient/appointment/referral/follow-up/service data from Mongo + relevant RAG chunks (`app/context/context_builder.py`).
- **Intent Agent** — calls Groq `openai/gpt-oss-120b` in JSON mode (`app/agents/intent_agent.py`). Grounds every department/service the LLM returns against what's actually in the DB — a hallucinated department gets stripped and forces human review, it can never pass through.
- **Safety Engine** — deterministic, regex-based, runs on the raw text (not just the LLM's opinion of it) so it can't be talked around (`app/engine/safety_engine.py`). Passes all 5 Stage-33 test cases from the spec.
- **Decision Engine** — verifies the recommended department/service actually exists and has a provider before recommending any action (`app/engine/decision_engine.py`).
- **Scheduling / Referral engines** — real reads/writes against MongoDB; booking never invents a slot and updates patient + doctor state together (`app/engine/scheduling_engine.py`, `referral_engine.py`).
- **Operations Agent** — computes real counts from MongoDB first, then asks Groq to phrase them; the LLM never sees raw data it could misreport as different numbers (`app/agents/operations_agent.py`).
- **Orchestrator** — ties all of the above together (`app/agents/orchestrator.py`).

## Setup

```bash
cd healthcare-agent
python -m venv venv && source venv/bin/activate   # or your preferred env manager
pip install -r requirements.txt
cp .env.example .env
```

Edit `.env`:
- `MONGODB_URI` — from Atlas > Connect > Drivers. Replace `<db_username>`/`<db_password>` with a real Atlas database user (Database Access tab). Make sure your current IP is allowed under Network Access, or allow `0.0.0.0/0` for local testing.
- `GROQ_API_KEY` — from console.groq.com.

## Run

**Interactive terminal session** (auto-connects, auto-seeds if empty):

```bash
python cli.py
```

```
[PAT-001] > I need a follow-up appointment for my diabetes.

--- Agent response ---
Intent:   appointment_request  (confidence: 0.94)
Safety:   safe
Pathway:  department=Endocrinology  service=Diabetes Follow-up
Action:   find_appointment (ready)
Message:  The appropriate operational pathway is a Endocrinology appointment...

Available slots:
  [1] SLOT-0014  2026-09-01 12:00  Dr. Manoj Menon @ Lakeside General Hospital
  [2] SLOT-0022  2026-09-02 09:30  Dr. Priya Sharma @ CityCare Hospital

[PAT-001] > book SLOT-0014
--- Booking result ---
{ "status": "confirmed", "appointment_id": "APT-...", ... }
```

Other CLI commands: `patient <ID>` to switch patient, `ops` to run the
operations agent (referral queue summary from real counts), `refer
<department> | <reason>` to create a referral, `raw` to dump the last
full JSON response.

**Non-interactive end-to-end demo** (mirrors Stage 30 of the spec — request -> pathway -> book -> verify Mongo state changed):

```bash
python demo_e2e.py
```

**Reseed manually** (clears and regenerates all synthetic data):

```bash
python -m app.seed.seed_database
```

## Notes

- The demo patient `PAT-001` (John Carter, Type 2 Diabetes, no appointment yet) is guaranteed by the generator every time you seed, along with at least 3 available slots per department, so the walkthrough in the spec always works on a fresh DB.
- Safety and decision logic were verified offline against an in-memory Mongo mock (all 5 Stage-33 safety cases pass, hallucinated-department guard confirmed, booking correctly updates patient + slot state together). You'll still want to run it once against your real Atlas cluster + Groq key to confirm connectivity end to end.
- Booking/referral creation are deliberately separate calls from the recommendation step (`book <slot_id>` / `refer ...` in the CLI), matching Stage 16's "do not book automatically" rule — the natural-language request only ever *recommends* a pathway.
