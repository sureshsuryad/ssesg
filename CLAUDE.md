# ESG Compass – rules for Claude Code

The full product brief is Part A of BUILD_PROMPT.md. Read it before any large change.

## What this is
India-first ESG platform: data entered once on screen -> emissions, ESG score (0-100), data checks,
BRSR / BRSR Core / GRI / TCFD coverage and Word reports, scenario analysis, targets, AI assistant,
supplier portal, Scope 3 (15 categories, three methods), approvals and a hash-chained audit trail.

## Non-negotiable rules
- NO DUMMY DATA. No sample companies, seed scripts, demo or placeholder values anywhere in the product.
- Every number comes from the user: activity data on Data entry; every reference value (emission factors,
  scenario inputs, benchmarks, weights, kWh-per-litre) on Settings / Scenarios, stored in the Setting table
  with source and year.
- Never guess. If a value is missing, return a message naming it and where to enter it; mark results incomplete.
- app/data holds STRUCTURE only (metrics.json, kpis.json, scope3_categories.json). No numbers used in calculations.
  One exception, by the owner's decision: factor_library.json holds PUBLISHED factors (CEA grid factor, IPCC 2006
  fuel defaults) with full citation and working. They are never read by calculations; the platform admin copies
  them into Settings with POST /settings/factor-library/{pack}/apply (audited; values already entered are kept
  unless overwrite). Only values with an exact, checkable source go in the pack.
- Scope 3 factors live in the Setting table ("scope3_factors"); Scope 3 is reported separately from Scope 1+2,
  and a category with no lines is "not reported", never zero.
- Test inputs live only in tests/conftest.py and go in through the API.
- AI only suggests: at most DRAFT values (entry_method "ai_extracted"). Prompts contain only this company's
  data and forbid inventing figures. Every AI feature has an offline mode.
- Four-eyes rule on approvals; approved values are locked.
- Faster input never bypasses review: uploads, Excel imports (entry_method "import") and copies from last year
  (entry_method "copied") land as drafts. Uploaded files are kept in evidence_files with their SHA-256.
  AI-extracted values go through services/grounding.py; ungrounded ones are flagged and start unticked.
- Evidence quality is counts and shares of real values (services/provenance.py): no weights or invented scores.
  Import spreadsheets and last year's documents are not evidence for this year's numbers.
- Menu and Home follow docs/IA.md: five jobs (Collect, Review, Insights, Act, Report) plus Home and Settings;
  company settings (country, currency, reporting year, base year, boundary, modules) live in company_profiles.
  Roles: auditor and viewer read only; data_entry < approver < admin. New companies start in Simple mode
  ("simple" stored in company_profiles.modules): the menu shows only Collect, Review and Report. Home shows a
  welcome checklist that ticks itself from real records (home.start).
- Monthly data is a worksheet: months are added up into the yearly draft (entry_method "monthly") only when all
  12 are present. Unit conversion uses exact definitions only (services/units.py); heat contents or densities are
  reference values for Settings.
- BRSR workbook: numeric answers are never typed; they come from data, emissions or Scope 3. Only written answers
  are stored (brsr_answers) with owner and four-eyes approval. Question refs carry SEBI numbers only where checked.
  The assurance pack (ZIP) is read-only for any member, including auditors, and its download is audited.
- Carbon credits are never subtracted from gross emissions, BRSR, GRI or target figures; they are listed beside them.
  Targets use only the user's base year, target year and cut (straight line); project savings and costs are the
  company's own estimates, and cost per tCO2e is shown only when capex, life and saving are entered.
- Insights: unusual months only WARN (modified z-score > 3.5, at least 6 months). Materiality scores and the threshold
  come from the company; material = either dimension at or above the threshold. Product footprints = materials x
  Scope 3 factors from Settings (kg CO2e per unit) + the company's own allocation of Scope 1+2; incomplete if any is missing.
- Consulting firms (firms, firm_members, firm_clients): partners act as admin and consultants as approver in every
  client the firm manages (deps.role_of); a person is in at most one firm. The portfolio health is a rule on real
  counts and the firm's own deadline (services/portfolio.py), never a score. Client contacts never see the firm.
- New columns need a NEW table (there are no migrations; create_all does not alter existing tables).
- Sign-in (JWT) on every endpoint except /health, /auth/register, /auth/login and the supplier portal.
  Company endpoints use deps.get_company (any member) or deps.company_role("data_entry"|"approver"|"admin").
  Settings writes use deps.require_platform_admin. Audit entries name the signed-in user's email.
- Every change calls audit.log(...). Never edit or delete audit rows.
- Calculations are pure functions in app/services with unit tests; routers stay thin.
- Screens: typing in a field must never reload the table being edited.
- After every change run: python -m pytest -q and fix all failures. Explain changes in plain English.

## Structure
app/data          metrics.json, kpis.json, scope3_categories.json, brsr_questions.json, sdg_map.json, materiality_topics.json (structure)
app/services      aggregate, emissions, scoring, quality, frameworks, scenarios, reports, ai, audit, auth, context, scope3,
                  documents (bill reading), grounding (checks AI values against the bill), importer (Excel/CSV), provenance (evidence level of each value),
                  journey (Home progress and the one next step per role), units (exact unit definitions only),
                  monthly (month labels, roll-up, data-owner tasks), brsr (workbook question by question),
                  act (target on-track check, project totals, credits beside gross),
                  insights (unusual months, SDG view, double materiality, product footprints),
                  portfolio (consulting firm: client health against deadline)
app/routers       auth, firms (consulting firm team, clients, portfolio board), settings, companies, home (profile + next step), data, monthly (months, owners, tasks), brsr (workbook, written answers, assurance pack), act (target details, projects, credits), insights (SDG, materiality, products), imports, evidence, analytics, scenarios, scope3, reports, ai, suppliers, audit_routes
web/              the website (Next.js); see web/CLAUDE.md
tests             conftest (test inputs, sign-in helpers), test_engines, test_api, test_auth, test_scope3, test_inputs, test_evidence_quality, test_home, test_monthly, test_brsr, test_act, test_insights, test_firms,
                  test_ai_claude_path

## Commands
pip install -r requirements.txt
uvicorn app.main:app --reload        # API at http://localhost:8000, docs at /docs (website: cd web && npm run dev)
python -m pytest -q                  # tests (TEST_DATABASE_URL=postgresql://... to run them on PostgreSQL)
