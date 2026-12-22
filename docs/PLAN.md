# ESG Compass – build plan and status

Source: "ESG Compass Competitor Analysis and Advanced Product Spec", the "Build Guide" and BUILD_PROMPT.md (7 Dec 2026).

**Rule from BUILD_PROMPT.md: no dummy data.** There is no demo company, seed script or built-in number.
Every emission factor, sector weight, score benchmark and scenario input is entered in Settings (platform
admin only) with its source and year. When something is missing, the app names it and links to Settings.
Live: https://ssesg.vercel.app (website) · https://esg-compass-api.onrender.com/docs (API)

## Done and working end to end (tested on the live site)

| Area | What works | Where |
|---|---|---|
| Accounts | Sign up, sign in, sign out; tokens expire after 12 hours; password guessing slowed | /signup, /login |
| Companies and sites | Create your company (you become admin); private to members; sites with climate hazards | / , /companies/new, Sites |
| Roles | Viewer, data entry, approver, admin; platform admin from env | Team page |
| Data entry | 30 BRSR-aligned fields in E / S / G / Financials tabs, units, framework references, progress bar, save draft, submit | Data entry |
| Four-eyes approvals | Approve / reject with comment; nobody approves their own entry; approved values locked; unlock by rejecting | Approvals |
| Settings | Emission factors, sector weights + 16 KPI benchmarks, climate scenarios, each with source and year; setup checklist; change history | /settings |
| Emissions | Scope 1 and 2 (location- and market-based), intensity, year-on-year; factors used and their sources; "incomplete" when a factor is missing | Dashboard |
| ESG score | 0–100, E/S/G pillars from the sector's Settings; says what to set up when the sector has none | Dashboard |
| Data quality | Missing, impossible, inconsistent, year-on-year jumps | Dashboard |
| Frameworks | BRSR, BRSR Core, GRI, TCFD coverage and what is missing | Reports |
| Word reports | BRSR draft, GRI index, TCFD summary; all data or approved only | Reports |
| Scenarios | The scenarios in Settings, what-if sliders incl. diesel-to-electric with your kWh-per-litre, site hazards, chart + tables | Scenarios & targets |
| Targets | Add / remove targets, pathway vs actual, on-track flag | Scenarios & targets |
| AI agents | Copilot Q&A, claim checker, disclosure drafts, read a bill into drafts (offline mode or Claude) | AI assistant |
| Suppliers | Invite with private link, questionnaire without account, MSME share, risk | Suppliers, /supplier/… |
| Scope 3 | 15 GHG Protocol categories; supplier-specific, activity-based and spend-based lines with quality labels; factors in Settings with source and year; supplier answers become lines; four-eyes approval; by-category and method mix; BRSR + GRI 305-3 | Scope 3, Settings, Suppliers |
| Audit trail | Hash-chained, per company, chain check; safe under concurrent writes on PostgreSQL | Audit trail |
| Faster data input | Upload a bill (PDF, photo, text): text PDFs read directly, scans and photos read by Claude when AI is on; every extracted value checked against the bill (quote must be in the document, number in the quote) and unticked if not; original file kept with SHA-256 fingerprint and downloadable; Excel template with every metric, upload with row-by-row check and preview, all-or-nothing save as drafts; copy last year's approved values as drafts | AI assistant, Data entry |
| Evidence quality | Every value labelled Verified (document + approved), Backed by a document, Typed with no document, or Estimate (copied from last year); coverage shares with no made-up weights; values without a document listed with emission inputs first; attach an uploaded bill to any value (audited; cannot be removed once approved); badge on each Data entry field; dashboard card; "Data assurance readiness" section in the BRSR draft | Evidence, Dashboard, Data entry, Reports |
| Tests | 62 API tests (SQLite and PostgreSQL), 38 unit tests, 13 browser tests from an empty database | CI-ready |

Backend issues fixed: audit log readable across companies; spoofable X-User and the four-eyes bypass;
audit-chain race on PostgreSQL; hard-coded scenario base year; physical risk summed across sites;
overstated gap points for missing KPIs.

## To do before real clients (owner: you)

- [ ] Neon PostgreSQL, JWT_SECRET, ADMIN_EMAIL and ADMIN_PASSWORD on Render (DEPLOY.md, about 10 minutes).
      Until then data resets on restart and nobody can change Settings.
- [ ] Enter Settings from official sources: CEA grid factor, India GHG Program fuel factors, NGFS scenarios.
- [ ] Calibrate score benchmarks on real BRSR filings; publish a short methodology note.
- [ ] Paid Render plan (no sleeping), daily database backups.
- [ ] DPDP Act review: privacy notice, consent, data location.
- [ ] Pilot with 3–5 companies.

## Next features (from the spec roadmap)

| Phase | Feature |
|---|---|
| Next 3 months | PDF / photo OCR for bills; BRSR XBRL export; draft this year's BRSR from last year's; password reset by email |
| 3–6 months | CBAM calculator; Scope 3 evidence upload per line; Tally / SAP / Zoho connectors; peer benchmarks from NSE BRSR data |
| 6–12 months | Product footprints and DPP; CCTS carbon market; TNFD water and biodiversity; net-zero roadmap builder |
