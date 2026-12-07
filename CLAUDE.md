# ESG Compass backend – rules for Claude Code

## What this is
FastAPI backend for an India-first ESG platform: one data entry -> ESG score (0-100),
BRSR / GRI / TCFD reports, scenario analysis, AI agents, supplier module, audit trail.

## Structure
- app/data/*.json      reference data (metrics + framework mapping, emission factors, scenarios, benchmarks)
- app/services/*.py    pure calculation engines (emissions, scoring, quality, frameworks, scenarios, reports, ai, audit)
- app/routers/*.py     HTTP endpoints, grouped by feature
- app/models.py        database tables; app/schemas.py request/response models
- tests/               pytest (engines with hand-calculated values + full API flow)
- web/                 Next.js frontend; its own rules are in web/CLAUDE.md

## Rules
- Calculations live in app/services as pure functions with unit tests. Routers stay thin.
- Never hard-code emission factors, prices or benchmarks in code; they belong in app/data with a source and year.
- Every create/update/approve must call audit.log(...) with the signed-in user's email. Never edit or delete audit rows.
- Every company endpoint checks access: reads use deps.get_company (demo company or member), changes use
  deps.company_role("data_entry" | "approver" | "admin"). Never trust a user name sent by the client.
- AI output is a suggestion: it may only create DRAFT values (entry_method="ai_extracted"), never approved ones.
- AI prompts must pass only the company's own data and must say "do not invent figures".
- Keep the offline (no API key) path working for every AI feature; tests run offline.
- After every change run: python -m pytest -q   and fix all failures before finishing.
  The suite also runs on PostgreSQL: TEST_DATABASE_URL=postgresql://user:pass@localhost/db python -m pytest -q
- Explain what you changed in plain English at the end.

## Commands
pip install -r requirements.txt
python -m scripts.seed_demo          # demo company with 2 years of data
uvicorn app.main:app --reload        # API at http://localhost:8000/docs
python -m pytest -q                  # tests
cd web && npm run dev                # frontend at http://localhost:3000
