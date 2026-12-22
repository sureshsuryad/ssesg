# ESG Compass

Live: https://ssesg.vercel.app (website) · https://esg-compass-api.onrender.com/docs (API)

India-first ESG platform. A company enters its data once, on screen, and ESG Compass analyses all of it:

- **Emissions**: Scope 1, Scope 2 (location- and market-based), intensities
- **ESG score**: 0–100 with E, S and G pillars and the top 5 actions to raise it
- **Data checks**: missing, impossible or inconsistent values and big year-on-year jumps
- **Framework coverage**: BRSR, BRSR Core, GRI, TCFD / IFRS S2, with what is missing
- **Word reports**: BRSR draft, GRI content index, TCFD / IFRS S2
- **Scenario analysis**: what-if reduction levers and emission targets
- **AI assistant**: questions on your data, reading bills into data, drafting report sections, checking public claims
- **Suppliers**: a questionnaire link for BRSR Core value-chain data
- **Scope 3 (value chain)**: the 15 GHG Protocol categories, each line measured with the supplier's own figure,
  a physical quantity × factor, or money spent × factor (labelled most accurate / good / rough estimate);
  same approvals; in the dashboard, BRSR draft and GRI 305-3
- **Faster data input**: upload a bill (PDF or photo) and its values are read and checked against the bill;
  fill one Excel template for every metric and site; start a new year from last year's approved numbers.
  Original files are kept as evidence with a SHA-256 fingerprint. Everything lands as a draft for approval.
- **Evidence quality**: every number shows what backs it (verified, backed by a document, typed, estimate),
  the share backed by bills, and a list of what to fix first; the BRSR draft includes an assurance-readiness table
- **Approvals and audit**: draft → submitted → approved with a four-eyes rule, and a tamper-evident audit trail
- **Sign-in and roles**: every company is private to its members (viewer, data entry, approver, admin);
  only the platform admin can change the shared Settings

**There is no sample data.** A fresh install is empty. Every number, including emission factors, scenario
inputs, score benchmarks and weights, is entered by you on screen, with its source. If something needed for a
calculation is missing, the app tells you what and where to enter it. It never guesses.

The repository has two parts: the API (FastAPI, in `app/`) and the website (Next.js, in `web/`).
To put it live, follow **DEPLOY.md**.

## Install and run the API (about 10 minutes)

1. Install **Python 3.11 or newer** and **VS Code**.
2. Unzip this folder and open it in VS Code (**File → Open Folder**).
3. Open **Terminal → New Terminal** and run:

```
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Mac / Linux:
source .venv/bin/activate

pip install -r requirements.txt
python -m pytest -q
```

4. Copy `.env.example` to `.env` and set `ADMIN_EMAIL`, `ADMIN_PASSWORD` (the platform admin, who enters
   Settings) and `JWT_SECRET` (any long random text). Then run `uvicorn app.main:app --reload`.
   The API documentation is at **http://localhost:8000/docs**.
5. In a second terminal: `cd web`, `npm install`, `npm run dev`, and open **http://localhost:3000**.

## First-time setup (in this order)

Sign in as the platform admin (`ADMIN_EMAIL`) for steps 1 to 3. Everyone else can read Settings but not change them.

1. **Settings → Emission factors.** Enter kg CO2e per unit for each fuel and for electricity, with source
   and year. Sources: the CEA CO2 Baseline Database (grid electricity) and the India GHG Program or IPCC
   (fuels). Renewable electricity is usually 0 under the market-based method.
2. **Settings → Sector weights and score benchmarks.** For your sector, enter how much E, S and G count
   (they must add up to 1). For each KPI, enter the value that scores 0 ("worst") and 100 ("best"), and its weight.
   Calibrate these against sector peers' published BRSR reports.
3. **Settings → Climate scenarios.** Add one or more scenarios. For each year, enter the carbon price
   (INR per tCO2e), the grid factor change and the physical risk cost (% of revenue). The NGFS Scenario
   Explorer is the usual source.
4. **Companies and sites.** Create an account, add your company (its sector must match a sector in
   Settings; you become its admin) and, on the **Sites** tab, its sites with their climate hazards.
   Add colleagues with their roles on the **Team** tab.
5. **Data entry.** Fill the form for the financial year and save it as a draft. The data checks appear below.
6. **Approvals.** One person submits and a different person approves.
7. **Scope 3 (optional).** In **Settings → Scope 3 factors**, add the activity-based (per tonne-km, kg, kWh…)
   and spend-based (per INR) factors you use, with source and year. Then add lines on the company's
   **Scope 3** tab, or turn a supplier's answer into a line from the **Suppliers** tab. Lines are approved
   like other data. Lines whose factor is missing are named and left out; nothing is assumed.
8. **Dashboard, Scenarios, Targets, Reports, AI assistant, Suppliers.** Everything now runs on your data.

## Turn on the Claude AI (optional)

Copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`. Without a key, every AI feature still works in
offline mode, using rule-based logic on your data.

## Security

- Sign-in uses JWTs (12 hours) and scrypt password hashes; repeated wrong passwords are slowed down.
- Every company endpoint checks that you are a member with a high enough role; other companies look missing.
  Nobody can approve values they entered. Settings are platform-admin only. Every change is in the audit trail.
- In production: set `JWT_SECRET`, use PostgreSQL (`DATABASE_URL`), serve over HTTPS and take daily backups.
  Optionally set `API_KEY` (the website sends it from its own server) and `ALLOW_SIGNUP=false`.

## Build or extend it with Claude Code

`BUILD_PROMPT.md` has the full end-to-end prompt: the master brief (save it as CLAUDE.md), 11 phase prompts
that build the product from an empty folder, and go-live prompts. `CLAUDE.md` holds the rules Claude Code
follows in this project.

## Tests

- API: `python -m pytest -q` (SQLite). On PostgreSQL: `TEST_DATABASE_URL=postgresql://user:pw@localhost/db python -m pytest -q`.
- Website: in `web/`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` (starts its own API
  with an empty database and walks the whole journey in a browser, including the platform admin's Settings).
