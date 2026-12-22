# ESG Compass – information architecture

## Pain points we design against (sources: KPMG, BARC, Harvard Law Forum, Verdantix, CFA/NSE BRSR survey, G2 reviews)
| Pain | What ESG Compass does |
|---|---|
| Data lives in spreadsheets and e-mails; collection is the biggest hurdle | One data layer; Excel import with per-row errors; bill reading; copy last year; (Part 2) monthly data, owners, due dates |
| Poor data quality; numbers nobody can trace | Data checks, grounding of AI values against the bill, evidence level per value, hash-chained audit trail |
| Too complex, long learning curve | Five-job menu, ONE next step on Home per role, modules switched off are hidden |
| Assurance / BRSR Core assessment is hard to prepare | Four-eyes approval, evidence coverage, auditor role (read-only), (Part 3) auditor pack |
| Value chain and Scope 3 are thin (CFA: <40% report Scope 3) | Scope 3 with three methods and supplier questionnaires |
| Multiple frameworks, re-typing the same number | Every number entered once; BRSR, GRI, TCFD read the same values |
| Global tools are India-adapted; Indian tools are India-only | India defaults (April–March, INR, BRSR) but country, currency, reporting year and boundary are company settings |

## Menu (web/src/lib/navigation.ts)
Home · Collect (My tasks, Data entry, Monthly data, Read bills & ask AI, Suppliers) · Review (Approvals, Evidence, Audit trail) ·
Insights (Scope 3, Materiality, Product footprints, SDGs) · Act (Targets, projects & credits; Scenarios) · Report (BRSR workbook, Downloads) · Settings (Company setup, Sites, Team).
Pages of a switched-off module and pages above the person's role are hidden (the address still works).

## Home (GET /companies/{id}/home, app/services/journey.py)
Steps Set up → Collect → Review → Report with progress, then ONE next step chosen by role:
setup → sites → your values sent back → approvals waiting (approver/admin) → required values missing →
your drafts → data errors → evidence missing (admin) → reports ready → all caught up.
Auditors and viewers are pointed at the reports or the numbers.

## Roles
auditor (reads like a viewer, labelled for assurance / BRSR Core assessment) · viewer · data_entry · approver · admin.

## Collect (Part 2)
- Data owners: admin assigns each metric (optionally per site) to a team member, monthly or yearly, due N days after the period.
- My tasks: sent back, overdue, or due within two weeks; Home's next step points here when you have overdue tasks.
  Reminders are in-app only (no e-mail yet).
- Monthly data: site × month worksheet; units by exact definition (MWh, GJ, kL, tonne, lakh, crore);
  "Add up to year" writes the yearly draft only when all 12 months exist.

## Report (Part 3)
- BRSR workbook: 34 questions across Sections A, B and C covering all nine BRSR Core attributes and the voluntary
  green-credits indicator (SEBI, 28 March 2025). Numbers fill from data; written answers have owner, draft →
  approval (four-eyes), and copy last year's approved answers as drafts.
- Assurance pack (ZIP): values with evidence level and SHA-256, workbook, audit trail with hashes, chain check,
  original evidence files. Works for an assessment or an assurance engagement.
- Not built: XBRL export (needs the SEBI/NSE taxonomy file; to be added once checked).

## Act (Part 4)
- Targets: scope (1+2 or 3), type (near-term, long-term, net zero), SBTi status as the company states it, and an
  on-track check of the latest year against the user's straight line.
- Reduction projects: lever, scope, status, expected cut, optional capex / saving / life → cost per tCO2e; committed
  projects compared with what is still to cut.
- Carbon credits: registry, serial, vintage, avoidance or removal, held or retired; shown beside gross emissions only.

## Insights (Part 5)
- Double materiality: 16 topics scored 1-5 on impact and on financial effect; board threshold; material on either side.
- Product footprints: cradle-to-gate per declared unit from bill of materials x Settings factors + allocated Scope 1+2.
- SDGs: indicative metric-to-goal links (GRI/UNGC approach); not a claim of contribution.
- Unusual months: highlighted on Monthly data (warning only).

## Consultants (Part 6)
- /firm: an ESG consulting firm's client board. Start a firm (you become partner), add consultants, onboard clients
  (company + engagement: service, deadline, lead + optional client contact), then go straight to the client's setup.
- Board: clients most urgent first, health against the deadline (At risk / Watch / On track / Ready), the four steps,
  required values missing, approvals waiting, overdue tasks and evidence %, with links to Review, Data tasks, BRSR, Team.
- Consultants approve in every client without separate invitations; the four-eyes rule still applies.

## Simple by default (Part 7)
- Simple mode (default for new companies): Home, Collect, Review, Report, Settings. "+ More features" leads to
  Company setup, where unticking Simple mode shows Insights and Act.
- Welcome guide on Home: tell us how you report, add sites, enter first numbers, send for approval, invite an
  approver. Each step ticks itself; "Hide this guide" is remembered per browser.
- Settings > Quick start: load India's official factors (CEA v22.0 grid 0.675; IPCC 2006 diesel, petrol, LPG;
  renewable 0 under the market-based method) in one click, with sources. Natural gas and coal need the supplier's
  calorific value, so they are explained, not filled.
