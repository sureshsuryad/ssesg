# ESG Compass – build plan and status

Source: "ESG Compass Competitor Analysis and Advanced Product Spec" and the "Build Guide" (7 Dec 2026).
Live: https://ssesg.vercel.app (website) · https://esg-compass-api.onrender.com/docs (API)

## Done and working end to end (tested on the live site)

| Area | What works | Where |
|---|---|---|
| Accounts | Sign up, sign in, sign out; tokens expire after 12 hours; password guessing slowed | /signup, /login |
| Companies | Create your company (you become admin); private to members; public demo company | / , /companies/new |
| Roles | Viewer, data entry, approver, admin; platform admin from env | Team page |
| Data entry | 30 BRSR-aligned fields in E / S / G / Financials tabs, units, framework references, progress bar, save draft, submit | Data entry |
| Four-eyes approvals | Approve / reject with comment; nobody approves their own entry; approved values locked; unlock by rejecting | Approvals |
| Emissions | Scope 1 and 2 (location- and market-based), intensity, year-on-year | Dashboard |
| ESG score | 0–100, E/S/G pillars, sector weights, exact gap points | Dashboard |
| Data quality | Missing, impossible, inconsistent, year-on-year jumps | Dashboard |
| Frameworks | BRSR, BRSR Core, GRI, TCFD coverage and what is missing | Reports |
| Word reports | BRSR draft, GRI index, TCFD summary; all data or approved only | Reports |
| Scenarios | 3 NGFS-style scenarios to 2050, what-if sliders, chart + tables | Scenarios & targets |
| Targets | Add / remove targets, pathway vs actual, on-track flag | Scenarios & targets |
| AI agents | Copilot Q&A, claim checker, disclosure drafts, read a bill into drafts (offline mode or Claude) | AI assistant |
| Suppliers | Invite with private link, questionnaire without account, MSME share, risk | Suppliers, /supplier/… |
| Audit trail | Hash-chained, per company, chain check; safe under concurrent writes on PostgreSQL | Audit trail |
| Tests | 38 API tests (SQLite and PostgreSQL), 25 unit tests, 36 browser tests | CI-ready |

Backend issues fixed: audit log readable across companies; spoofable X-User and the four-eyes bypass;
audit-chain race on PostgreSQL; hard-coded scenario base year; physical risk summed across sites;
overstated gap points for missing KPIs.

## To do before real clients (owner: you)

- [ ] Neon PostgreSQL + JWT_SECRET on Render (DEPLOY.md, about 10 minutes). Until then data resets on restart.
- [ ] Verify every `verify: true` value in app/data (CEA grid factor, India GHG Program fuels, NGFS prices).
- [ ] Calibrate score benchmarks on real BRSR filings; publish a short methodology note.
- [ ] Paid Render plan (no sleeping), daily database backups.
- [ ] DPDP Act review: privacy notice, consent, data location.
- [ ] Pilot with 3–5 companies.

## Next features (from the spec roadmap)

| Phase | Feature |
|---|---|
| Next 3 months | PDF / photo OCR for bills; BRSR XBRL export; draft this year's BRSR from last year's; password reset by email |
| 3–6 months | CBAM calculator; spend-based Scope 3; Tally / SAP / Zoho connectors; peer benchmarks from NSE BRSR data |
| 6–12 months | Product footprints and DPP; CCTS carbon market; TNFD water and biodiversity; net-zero roadmap builder |
