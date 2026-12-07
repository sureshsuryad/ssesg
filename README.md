# ESG Compass – Backend API

India-first ESG platform backend. Enter a company's data once and get:

- **ESG score** (0–100, E/S/G pillars, ranked gaps with actions)
- **Emissions** (Scope 1, Scope 2 location- and market-based, intensities)
- **Data quality checks** (missing data, impossible values, year-on-year anomalies)
- **Framework coverage** for BRSR, BRSR Core, GRI and TCFD / IFRS S2
- **Word reports**: BRSR draft, GRI content index, TCFD / IFRS S2 summary
- **Scenario analysis** (3 NGFS-style scenarios) with **what-if levers** and **target pathways**
- **AI agents**: copilot Q&A, data extraction from bills, disclosure drafting, greenwashing claim check
- **Supplier module** for BRSR Core value-chain data (suppliers answer through a secret link)
- **Approval workflow** (draft → submitted → approved, with a four-eyes rule)
- **Tamper-evident audit trail** (hash-chained log with a verify endpoint)

## Run it in VS Code (10 minutes)

1. Install **Python 3.11+** (python.org) and **VS Code**.
2. Unzip this folder and open it: **File → Open Folder**.
3. Open a terminal: **Terminal → New Terminal**, then run:

```
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Mac / Linux:
source .venv/bin/activate

pip install -r requirements.txt
python -m pytest -q                # should say: 38 passed
python -m scripts.seed_demo        # loads a demo company
uvicorn app.main:app --reload
```

4. Open **http://localhost:8000/docs**. Every endpoint is listed there; click **Try it out** to run it.
   Start with `GET /companies/1/dashboard` and `fy = FY2025-26`.

## Run the web dashboard (Next.js)

With the API running on port 8000, open a second terminal:

```
cd web
npm install
cp .env.example .env.local      # Windows: copy .env.example .env.local
npm run dev
```

Open **http://localhost:3000**. Sign in with a demo account (shown on the sign-in page, password
`esg-demo-2026`) or create your own account and company. Pages: dashboard, data entry, approvals,
scenarios & targets, reports, AI assistant, suppliers, team and audit trail. Checks: `npm run lint`, `npm run typecheck`,
`npm test`, `npm run build`. `npm run test:e2e` starts its own API with a fresh demo database (ports 8001
and 3100), so it never touches your data.

To put it online (Vercel + Render + Neon PostgreSQL), follow **DEPLOY.md**.

## Turn on the Claude AI agents (optional)

Copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY` (from console.anthropic.com).
Without a key, every AI endpoint still works in **offline mode** using rule-based logic.

## Main endpoints

| Area | Endpoint |
|---|---|
| Companies and sites | `POST /companies`, `POST /companies/{id}/sites` |
| Metric catalogue | `GET /metrics` |
| Data entry | `PUT /companies/{id}/values` |
| Workflow | `POST /companies/{id}/values/submit · approve · reject` |
| Dashboard | `GET /companies/{id}/dashboard?fy=` |
| Score, emissions, quality, frameworks | `GET /companies/{id}/score · emissions · quality · frameworks?fy=` |
| Scenarios and what-if | `POST /companies/{id}/scenarios` |
| Targets | `POST/GET /companies/{id}/targets` |
| Reports (Word) | `GET /companies/{id}/reports/brsr · gri · tcfd?fy=` |
| Evidence | `POST /companies/{id}/documents`, `/documents/upload` |
| AI | `POST /companies/{id}/documents/{doc}/extract · apply`, `/ai/copilot`, `/ai/draft`, `/ai/check-claim` |
| Suppliers | `POST/GET /companies/{id}/suppliers`, `GET /companies/{id}/suppliers/summary`, `/supplier-portal/{token}` |
| Audit | `GET /audit`, `GET /audit/verify` |

Send header `X-User: name@company.com` so the audit trail records who did what.

## Before real client use

- **Verify reference data** in `app/data/`: every value marked `"verify": true` (emission factors from the CEA
  CO2 Baseline Database and India GHG Program, carbon prices from the NGFS Scenario Explorer, BRSR / GRI references,
  scoring benchmarks calibrated on sector peers).
- **Add real login** (JWT, e.g. Supabase Auth or Auth0) and per-company access control; `X-User` is only for development.
- **Use PostgreSQL**: `pip install "psycopg[binary]"` and set `DATABASE_URL=postgresql+psycopg://...`.
- **Set `API_KEY`** and serve over HTTPS.
- Add PDF/image OCR for document extraction (currently text and CSV files).

## Continue building with Claude Code

`CLAUDE.md` holds the project rules. Open the folder in VS Code, start Claude Code, and ask for the next feature,
for example: *"Add a CBAM calculator for steel and aluminium exports, with unit tests and an endpoint."*
