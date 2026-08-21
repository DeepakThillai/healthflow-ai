"""
HealthFlow AI — FastAPI application entry point.

Run:
    uvicorn main:app --reload --port 8000

The app:
  - Checks MongoDB connectivity on startup (lifespan)
  - Auto-seeds the database if the patients collection is empty
  - Mounts all route groups under their canonical prefixes
  - Serves the built frontend from frontend/dist/ (static files)
  - CORS is open for localhost dev; tighten origins before deploying
"""
from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

from app.config.database import get_async_db, ping
from app.config.settings import settings
from app.api.routes.auth import router as auth_router
from app.api.routes.patient import router as patient_router
from app.api.routes.ops import router as ops_router
from app.api.routes.referrals import router as referrals_router


# ── lifespan (startup / shutdown) ──────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # ---- startup ----
    settings.validate()          # raises RuntimeError if .env is incomplete

    if not ping():               # sync ping — fast, uses a throw-away connection
        raise RuntimeError(
            "Cannot reach MongoDB Atlas. "
            "Check MONGODB_URI in your .env file and Atlas network access."
        )

    # Auto-seed if the database is empty (first run)
    db = get_async_db()
    patient_count = await db.patients.count_documents({})
    if patient_count == 0:
        print("[startup] No patients found — running seed script …")
        from app.seed.seed_database import seed  # local import avoids circular deps
        seed()
        print("[startup] Seed complete.")
    else:
        print(f"[startup] MongoDB OK — {patient_count} patients in database.")

    yield  # application runs

    # ---- shutdown ---- (nothing to clean up; Motor manages its own pool)


# ── app factory ────────────────────────────────────────────────────────────────

app = FastAPI(
    title="HealthFlow AI",
    description=(
        "Intelligent healthcare navigation and operations API.\n\n"
        "Two portals:\n"
        "- **Patient** — agent pipeline, appointment booking, referrals, care journey\n"
        "- **Ops** — referral queue management, human-review tasks, dashboard"
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)


# ── CORS ───────────────────────────────────────────────────────────────────────
# During local development the frontend Vite dev server runs on :5173.
# The production build is served as static files by this same FastAPI process.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",   # Vite dev server
        "http://localhost:8000",   # FastAPI itself (preview build)
        "http://127.0.0.1:5173",
        "http://127.0.0.1:8000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── API routers ────────────────────────────────────────────────────────────────

app.include_router(auth_router)
app.include_router(patient_router)
app.include_router(ops_router)
app.include_router(referrals_router)


# ── health check ───────────────────────────────────────────────────────────────

@app.get("/health", tags=["system"], summary="Liveness probe")
async def health():
    return {"status": "ok", "service": "healthflow-ai"}


# ── Serve built frontend (production) ─────────────────────────────────────────
# In development you run `npm run dev` in frontend/ separately.
# After `npm run build`, the dist/ folder is served here so a single
# `uvicorn main:app` command serves both the API and the UI.

_DIST = os.path.join(os.path.dirname(__file__), "frontend", "dist")

if os.path.isdir(_DIST):
    # Mount assets (JS/CSS/images) at /assets
    _ASSETS = os.path.join(_DIST, "assets")
    if os.path.isdir(_ASSETS):
        app.mount("/assets", StaticFiles(directory=_ASSETS), name="assets")

    # SPA catch-all: any non-API path returns index.html so wouter routing works
    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa_fallback(full_path: str):
        # Never intercept API routes
        if full_path.startswith(("auth/", "patient/", "ops/", "referrals/", "health", "docs", "redoc", "openapi")):
            from fastapi import HTTPException
            raise HTTPException(status_code=404, detail="Not found")
        index = os.path.join(_DIST, "index.html")
        if os.path.isfile(index):
            return FileResponse(index)
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Frontend not built. Run `npm run build` in frontend/.")
