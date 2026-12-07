# ESG Compass: End-to-End Build Prompt for Claude Code

This file has everything Claude Code needs to build ESG Compass from an empty folder into a working product, with no sample data anywhere.

**How to use it**

1. Create an empty folder (for example `esg-compass`), open it in VS Code, and start Claude Code.
2. Paste **Part A** first. Ask Claude Code to save it as `CLAUDE.md` so every later session follows the same rules.
3. Paste the **Part B** phase prompts one at a time, in order. After each phase, Claude Code runs the tests. Check the result on screen, then commit with Git.
4. Use **Part C** once the product works and you are getting it ready for real clients.

If you already have the finished project (the ESG-Compass zip), skip Parts A and B. Open the folder and use Part C.

---

## PART A: Master prompt (paste first, save as CLAUDE.md)

```
You are building ESG Compass, an India-first ESG platform, as one complete working product.
Read this whole brief before writing code, then save it as CLAUDE.md in the project root.

=== 1. WHAT THE PRODUCT DOES ===
A company enters its ESG data once, on screens. From that single dataset the product produces:
  1. Scope 1 and Scope 2 GHG emissions (GHG Protocol; Scope 2 both location- and market-based)
  2. An ESG score from 0 to 100 with E, S and G pillar scores and the top 5 gaps with actions
  3. Data quality checks (missing, impossible, inconsistent, big year-on-year jumps)
  4. Framework coverage for BRSR, BRSR Core, GRI and TCFD / IFRS S2, with what is missing
  5. Word reports: BRSR draft, GRI content index, TCFD / IFRS S2 climate disclosure
  6. Climate scenario analysis with what-if reduction levers, plus emission targets and pathways
  7. AI assistant: Q&A on the data, reading bills into data, drafting report sections, checking public claims
  8. Supplier module: suppliers answer a short questionnaire through a secret link (BRSR Core value chain)
  9. Approval workflow (draft -> submitted -> approved / rejected) with a four-eyes rule
 10. A tamper-evident audit trail of every change

=== 2. NON-NEGOTIABLE RULES ===
- NO DUMMY DATA. No sample companies, no seed scripts, no demo values, no placeholder numbers in
  code, JSON files, database migrations or the UI. A fresh install has an empty database.
- EVERY NUMBER COMES FROM THE USER. Activity data comes from the Data entry screen (or AI-read
  documents the user confirms, or supplier answers). Every reference number used in a calculation
  (emission factors, scenario carbon prices, grid-factor changes, physical-risk %, hazard uplifts,
  score benchmarks, KPI weights, sector pillar weights, kWh-per-litre for fuel switching) is entered
  by the user on the Settings or Scenarios screen and stored in the database with its source and year.
- NEVER GUESS. If a calculation needs a value that has not been entered, it must not use a default.
  It returns a clear message naming what is missing and where to enter it (for example:
  "No emission factor entered for Coal consumed. Add it in Settings."). Partial results are marked
  incomplete.
- The product ships only STRUCTURE: the metric catalogue with framework references and the KPI
  definitions (names, pillar, direction, suggested action). These are not data.
- Tests may type test inputs, but only inside the tests folder and only through the API, exactly as a
  user would on screen. Nothing from tests is ever loaded into the product.
- AI only suggests. AI output can become DRAFT values at most (entry_method = "ai_extracted"),
  never approved values. AI prompts contain only this company's own computed data and must say
  "do not invent figures". Every AI feature also works without an API key (offline rule-based mode).
- Four-eyes rule: the person who entered or last changed a value cannot approve it. Approved values
  are locked until rejected.
- Every create, update, approve, reject, delete and settings change writes to the audit log.
- Amounts in INR. Financial years written FY2025-26. Units are fixed per metric (see catalogue).
- Calculations live in pure functions (app/services) with unit tests. Routers stay thin.
- After every change: run python -m pytest -q and fix every failure before you finish.
- At the end of each task, explain what you changed in plain English.

=== 3. TECH STACK ===
Backend: Python 3.11+, FastAPI, SQLAlchemy 2, Pydantic v2, SQLite locally (PostgreSQL in
production via DATABASE_URL), python-docx for Word reports, anthropic SDK (optional), pytest.
Frontend: one self-contained page (app/static/index.html, plain HTML + JavaScript, no build step)
served by FastAPI at "/", with Chart.js saved locally in app/static (no CDN, so it works offline).
Supplier page: app/static/portal.html served at "/portal?token=...".
Config from environment / .env: DATABASE_URL, API_KEY (optional), ANTHROPIC_API_KEY (optional),
ANTHROPIC_MODEL, CORS_ORIGINS.

=== 4. FOLDER STRUCTURE ===
app/main.py            FastAPI app, routers, static files, "/" and "/portal"
app/config.py          settings from environment / .env
app/database.py        engine, session, Base
app/models.py          tables
app/schemas.py         request / response models
app/deps.py            API key check, current user (X-User header), company lookup
app/reference.py       loads structure JSON + reads user settings from the database
app/data/metrics.json  metric catalogue with framework mapping (structure only)
app/data/kpis.json     KPI definitions (structure only, no numbers)
app/services/          aggregate, emissions, scoring, quality, frameworks, scenarios, reports, ai, audit, context
app/routers/           settings, companies, data, analytics, scenarios, reports, ai, suppliers, audit_routes
app/static/            index.html, portal.html, chart.umd.js
tests/                 conftest.py, test_engines.py, test_api.py, test_ai_claude_path.py
README.md, CLAUDE.md, requirements.txt, .env.example, .gitignore

=== 5. DATABASE TABLES ===
Company(id, name, cin, sector, state, listed, created_at)
Site(id, company_id, name, city, state, hazards JSON list of: flood, heat, water_stress, cyclone)
Document(id, company_id, filename, doc_type, text, uploaded_by, created_at)
MetricValue(id, company_id, site_id nullable, fy, metric_code, value, unit, status
            [draft|submitted|approved|rejected], source_document_id, entry_method
            [manual|ai_extracted|import|supplier], note, updated_by, updated_at)
            unique per (company, site, fy, metric)
Supplier(id, company_id, name, category, annual_spend_inr, is_msme, responses JSON, status
         [invited|responded], access_token)
Target(id, company_id, name, base_fy, target_year, reduction_pct)
Setting(key, value JSON, updated_by, updated_at) with keys:
  emission_factors: {metric_code: {scope, value (kgCO2e per unit), unit, source, year}}
  sectors: {sector: {weights: {E,S,G summing to 1}, benchmarks: {kpi: {worst, best, weight}}}}
  scenarios: {key: {label, source, carbon_price_inr_per_t {year: v}, grid_factor_change_pct {year: v},
              physical_risk_pct_revenue {year: v}, hazard_uplift_pct {hazard: v}}}
AuditLog(id, company_id, actor, action, entity, entity_id, before JSON, after JSON, created_at,
         prev_hash, hash)  where hash = sha256(prev_hash + JSON of the entry); first prev_hash = 64 zeros

=== 6. METRIC CATALOGUE (app/data/metrics.json) ===
Each metric: code, label, unit, pillar (F/E/S/G), required (for BRSR), emission_scope (1, 2 or null),
brsr, brsr_core, gri, tcfd references. Use exactly these 30 metrics:

| Code | Label | Unit | Pillar | Required | Needs emission factor | BRSR | BRSR Core | GRI | TCFD / IFRS S2 |
|---|---|---|---|---|---|---|---|---|---|
| F_REVENUE_INR | Revenue from operations | INR | F | yes | - | Section A - Financials | - | 201-1 | Metrics & Targets (intensity denominator) |
| F_EBITDA_INR | EBITDA | INR | F | yes | - | - | - | 201-1 | Strategy (financial impact) |
| E_ELEC_GRID_KWH | Grid electricity purchased | kWh | E | yes | Scope 2 | Section C, P6 Essential - Energy consumption | Energy footprint | 302-1 | Metrics & Targets |
| E_ELEC_RE_KWH | Renewable electricity (purchased or on-site) | kWh | E | yes | Scope 2 | Section C, P6 Essential - Energy from renewable sources | Energy footprint | 302-1 | Metrics & Targets |
| E_DIESEL_L | Diesel consumed | litre | E | yes | Scope 1 | Section C, P6 Essential - Energy consumption | Energy footprint | 302-1 | Metrics & Targets |
| E_PETROL_L | Petrol consumed | litre | E | no | Scope 1 | Section C, P6 Essential - Energy consumption | Energy footprint | 302-1 | Metrics & Targets |
| E_LPG_KG | LPG consumed | kg | E | no | Scope 1 | Section C, P6 Essential - Energy consumption | Energy footprint | 302-1 | Metrics & Targets |
| E_NG_M3 | Natural gas consumed | m3 | E | no | Scope 1 | Section C, P6 Essential - Energy consumption | Energy footprint | 302-1 | Metrics & Targets |
| E_COAL_T | Coal consumed | tonne | E | no | Scope 1 | Section C, P6 Essential - Energy consumption | Energy footprint | 302-1 | Metrics & Targets |
| E_WATER_WITHDRAWAL_KL | Total water withdrawal | kL | E | yes | - | Section C, P6 Essential - Water withdrawal and consumption | Water footprint | 303-3 | Strategy (physical risk exposure) |
| E_WATER_RECYCLED_KL | Water recycled or reused | kL | E | no | - | Section C, P6 Essential - Water | Water footprint | 303-3 | - |
| E_WASTE_GEN_T | Total waste generated | tonne | E | yes | - | Section C, P6 Essential - Waste management | Embracing circularity | 306-3 | - |
| E_WASTE_RECYCLED_T | Waste recycled, reused or recovered | tonne | E | yes | - | Section C, P6 Essential - Waste management | Embracing circularity | 306-4 | - |
| S_EMP_TOTAL | Total employees and workers | count | S | yes | - | Section A - Employees | Enhancing employee wellbeing and safety | 2-7 | - |
| S_EMP_FEMALE | Female employees and workers | count | S | yes | - | Section A - Employees (gender) | Enabling gender diversity in business | 405-1 | - |
| S_WOMEN_MGMT_PCT | Women in management | % | S | no | - | Section A - KMP and BoD gender | Enabling gender diversity in business | 405-1 | - |
| S_LTIFR | Lost time injury frequency rate (per million hours) | rate | S | yes | - | Section C, P3 Essential - Safety incidents | Enhancing employee wellbeing and safety | 403-9 | - |
| S_FATALITIES | Work-related fatalities | count | S | yes | - | Section C, P3 Essential - Safety incidents | Enhancing employee wellbeing and safety | 403-9 | - |
| S_TRAINING_HRS_PER_EMP | Average training hours per employee | hours | S | no | - | Section C, P3 Essential - Training | - | 404-1 | - |
| S_WAGE_RATIO_FM | Median wage ratio, female to male | ratio | S | no | - | Section C, P5 Essential - Wages | Enabling gender diversity in business | 405-2 | - |
| S_WORKPLACE_COMPLAINTS | Workplace complaints (harassment, discrimination) | count | S | no | - | Section C, P5 Essential - Complaints | Enabling gender diversity in business | 406-1 | - |
| S_CSR_SPEND_INR | CSR spend | INR | S | no | - | Section A - CSR details | Enabling inclusive development | 203-1 | - |
| G_BOARD_SIZE | Board size | count | G | yes | - | Section B - Governance, leadership and oversight | - | 2-9 | Governance |
| G_INDEP_DIRECTORS | Independent directors | count | G | yes | - | Section B - Governance, leadership and oversight | - | 2-9 | Governance |
| G_WOMEN_DIRECTORS | Women directors | count | G | yes | - | Section A - BoD gender | Enabling gender diversity in business | 405-1 | Governance |
| G_ESG_COMMITTEE | Board-level ESG / sustainability committee (1 = yes) | bool | G | yes | - | Section B - Committee responsible for BRSR | - | 2-14 | Governance |
| G_ETHICS_POLICY | Anti-corruption / ethics policy in place (1 = yes) | bool | G | yes | - | Section C, P1 Essential - Anti-corruption policy | Openness of business | 205-2 | - |
| G_CLIMATE_TARGET | Approved climate target (1 = yes) | bool | G | no | - | Section B - Specific commitments and targets | - | 305-5 | Metrics & Targets |
| G_ETHICS_COMPLAINTS | Ethics / conflict-of-interest complaints | count | G | no | - | Section C, P1 Essential - Disciplinary actions | Openness of business | 205-3 | - |
| G_DATA_BREACHES | Data breaches involving customer data | count | G | yes | - | Section C, P9 Essential - Data privacy | Fairness in engaging with customers and suppliers | 418-1 | - |

=== 7. KPI DEFINITIONS (app/data/kpis.json, no numbers) ===
| KPI key | Label | Pillar | Direction | Suggested action |
|---|---|---|---|---|
| ghg_intensity_t_per_cr | GHG intensity (tCO2e per INR crore revenue) | E | higher is better | Cut fuel use and move to renewable power; start with the largest emission source. |
| renewable_share_pct | Renewable share of electricity (%) | E | higher is better | Sign a green energy open-access PPA or install rooftop solar. |
| water_recycling_pct | Water recycled (% of withdrawal) | E | higher is better | Add effluent treatment and reuse; target zero liquid discharge. |
| waste_recycling_pct | Waste recycled or recovered (%) | E | higher is better | Segregate waste at source and contract authorised recyclers. |
| women_workforce_pct | Women in workforce (%) | S | higher is better | Set gender hiring targets and fix retention (creche, safe transport, flexible shifts). |
| women_mgmt_pct | Women in management (%) | S | higher is better | Run a leadership pipeline programme for women managers. |
| ltifr | LTIFR (lower is better) | S | lower is better | Strengthen safety training, near-miss reporting and contractor safety audits. |
| fatalities | Fatalities (lower is better) | S | lower is better | Root-cause every incident and certify to ISO 45001. |
| training_hours | Training hours per employee | S | higher is better | Plan structured skill and ESG awareness training for all employees. |
| wage_parity | Female to male median wage ratio | S | higher is better | Run a pay equity review and close unexplained gaps. |
| independent_director_pct | Independent directors (%) | G | higher is better | Add independent directors to reach at least half the board. |
| women_director_pct | Women directors (%) | G | higher is better | Appoint additional women directors. |
| esg_committee | Board ESG committee | G | higher is better | Form a board-level sustainability committee with a written charter. |
| ethics_policy | Ethics / anti-corruption policy | G | higher is better | Adopt and publish an anti-bribery and ethics policy with training. |
| climate_target | Approved climate target | G | higher is better | Set a board-approved, science-based emissions target. |
| data_breaches | Data breaches (lower is better) | G | lower is better | Implement ISO 27001 controls and DPDP Act compliance. |

KPI formulas:
- ghg_intensity_t_per_cr = (Scope 1 + Scope 2 market) / (revenue / 1 crore); only when emissions are complete
- renewable_share_pct = renewable kWh / (grid kWh + renewable kWh) x 100
- water_recycling_pct = water recycled / water withdrawal x 100
- waste_recycling_pct = waste recycled / waste generated x 100
- women_workforce_pct = female employees / total employees x 100
- independent_director_pct and women_director_pct = count / board size x 100
- the rest are the entered values directly (women_mgmt_pct, ltifr, fatalities, training_hours,
  wage_parity, esg_committee, ethics_policy, climate_target, data_breaches)

=== 8. CALCULATIONS ===
Roll-up: for a company and FY, a company-level value wins; otherwise values entered per site are
summed for additive units (kWh, litre, kg, m3, tonne, kL, INR, count) and averaged for others.
"Approved only" mode uses only approved values. Drafts, submitted and approved count otherwise.

Emissions: for each metric with emission_scope, tCO2e = quantity x factor / 1000.
  Scope 1 = sum of scope-1 lines. Scope 2 market = grid kWh x grid factor + renewable kWh x renewable
  factor. Scope 2 location = (grid kWh + renewable kWh) x grid factor. Total = Scope 1 + Scope 2 market.
  Missing factor -> skip that line, list it in missing_factors, complete = false.
  Also: intensity per INR crore revenue, per employee, renewable share.

Score: for the company's sector settings. Each KPI with a benchmark:
  score = clip((value - worst) / (best - worst) x 100, 0, 100)   (works for lower-is-better when worst > best)
  pillar = weighted average of KPIs that have data; overall = pillar scores weighted by sector weights
  (re-weighted over pillars that have a score). Band: >=80 Leader, >=65 Strong, >=50 Average,
  >=35 Below average, else Laggard. Gap points for a KPI = (100 - its score, 0 if no data)
  x KPI weight / total KPI weight in pillar x pillar weight. Return the top 5 with actions.
  No sector settings -> overall = null and a message to add them in Settings.

Quality checks (severity error / warning):
  error: required metric missing; activity data without an emission factor; negative value;
  % above 100; yes/no not 0 or 1; female > total employees; recycled waste > waste generated;
  independent or women directors > board size.
  warning: recycled water > 2 x withdrawal; board under 3; any metric changing 40% or more vs the
  previous FY (skip yes/no metrics and count changes smaller than 5).
  ready_to_report = no errors. completeness = required metrics filled / required metrics.

Framework coverage: for BRSR, BRSR Core, GRI, TCFD/IFRS S2, coverage = mapped metrics filled /
  mapped metrics, plus the list of what is missing. TCFD also lists: scenario results, board oversight
  narrative, climate risk register.

Scenarios: base year = end year of the FY (FY2025-26 -> 2026). For each scenario and each year y it has:
  decay = (1 - planned yearly reduction %)^(y - base year)
  apply levers to the activity data first: efficiency % cuts all energy; fuel_to_electric % moves
  diesel litres to grid kWh using kwh_per_litre_replaced (REQUIRED if this lever is used, no default);
  renewable_share % re-splits total electricity into renewable and grid.
  Scope 1(y) = Scope 1 after levers x decay
  Scope 2(y) = (grid kWh x grid factor x (1 + grid change %(y)) + renewable kWh x renewable factor) / 1000 x decay
  carbon cost = (Scope 1 + Scope 2) x carbon price(y)
  physical cost = revenue x physical risk %(y) x (1 + sum over sites of hazard uplift % for each hazard)
  % of EBITDA = (carbon + physical) / EBITDA x 100; saving vs no action at that year's price.
  Headline = scenario with the highest total cost in its first year.
  No scenarios, or emissions incomplete -> HTTP 409 with a message saying what to add.

Targets: straight-line pathway from base FY total to (1 - reduction %) at the target year; actuals
  for every FY with data and % reduction vs base.

Suppliers: risk = unknown if not answered; else count of (no ethics policy, no human-rights policy,
  renewable share under 10%): 2+ high, 1 medium, 0 low. Summary: response rate, MSME share of spend,
  sum of supplier Scope 1+2, spend share with high-risk and unknown suppliers.

=== 9. AI AGENTS ===
Model from ANTHROPIC_MODEL; only called when ANTHROPIC_API_KEY is set. System prompt: you are an ESG
analyst for Indian companies; use ONLY the JSON data given; never invent figures.
- Copilot: question + the company's computed context -> answer.
  Offline: answers about emissions, gaps or readiness from the computed data.
- Data extraction: document text -> proposed items {metric_code, value, unit, confidence, evidence}.
  Drop any metric code not in the catalogue. Convert units (MWh -> kWh, kL -> litre, kg -> tonne).
  Offline: regular expressions for electricity kWh/MWh, diesel and petrol litres/kL, water kL/m3, waste.
  Nothing is saved until the user reviews and presses Save; then values become drafts linked to
  the document.
- Drafting: sections brsr_section_b, tcfd_governance, tcfd_strategy, tcfd_risk_management,
  sustainability_summary; 250-400 words; insert [TO CONFIRM: ...] where data is missing.
  Offline: a short template built from the data.
- Claim checker: claim -> verdict (supported | partly_supported | not_supported | cannot_verify),
  reason, safer wording. Offline: checks renewable % claims against the data, emission cut %
  claims against last year, and flags net-zero / carbon-neutral claims as cannot_verify.

=== 10. API ENDPOINTS ===
Every endpoint except "/", "/portal", "/static", "/health" and "/supplier-portal/{token}" requires
the X-API-Key header when API_KEY is set. X-User header names the person (for audit and four-eyes).

| Method | Path | Purpose |
|---|---|---|
| GET | `/settings` | All Settings |
| GET | `/settings/kpis` | The 16 KPIs you set worst / best / weight for, per sector. |
| GET | `/settings/factor-metrics` | Activity metrics that need an emission factor (kg CO2e per unit). |
| PUT | `/settings/emission-factors` | Set Emission Factors |
| DELETE | `/settings/emission-factors/{metric_code}` | Delete Emission Factor |
| PUT | `/settings/sectors/{sector}` | Pillar weights and KPI benchmarks for one sector (e.g. 'manufacturing'). |
| PUT | `/settings/scenarios/{key}` | Set Scenario |
| DELETE | `/settings/scenarios/{key}` | Delete Scenario |
| GET | `/settings/status` | What is still missing before the analysis can run in full. |
| POST | `/companies` | Create Company |
| GET | `/companies` | List Companies |
| GET | `/companies/{company_id}` | Read Company |
| POST | `/companies/{company_id}/sites` | Add Site |
| GET | `/companies/{company_id}/sites` | List Sites |
| GET | `/metrics` | Every metric with its unit and BRSR / BRSR Core / GRI / TCFD mapping. Use it to build the forms. |
| PUT | `/companies/{company_id}/values` | Create or update many values at once (saved as draft). |
| GET | `/companies/{company_id}/values` | List Values |
| POST | `/companies/{company_id}/values/{action}` | Submit, approve or reject the selected values (action = submit, approve or reject) |
| GET | `/companies/{company_id}/dashboard` | Everything the dashboard needs in one call. |
| GET | `/companies/{company_id}/emissions` | Get Emissions |
| GET | `/companies/{company_id}/score` | Get Score |
| GET | `/companies/{company_id}/quality` | Get Quality |
| GET | `/companies/{company_id}/frameworks` | Get Frameworks |
| POST | `/companies/{company_id}/scenarios` | Run Scenarios |
| POST | `/companies/{company_id}/targets` | Add Target |
| GET | `/companies/{company_id}/targets` | Each target with its straight-line pathway and progress from actual data. |
| GET | `/companies/{company_id}/reports/brsr` | Brsr Report |
| GET | `/companies/{company_id}/reports/gri` | Gri Report |
| GET | `/companies/{company_id}/reports/tcfd` | Tcfd Report |
| GET | `/companies/{company_id}/ai/status` | Ai Status |
| POST | `/companies/{company_id}/documents` | Store evidence as text (paste a bill, invoice or register). Values can then link to it. |
| POST | `/companies/{company_id}/documents/upload` | Upload a .txt or .csv file as evidence. (Add PDF/image OCR in version 2.) |
| POST | `/companies/{company_id}/documents/{document_id}/extract` | Data agent: read the document and PROPOSE metric values with evidence. Nothing is saved yet. |
| POST | `/companies/{company_id}/documents/{document_id}/apply` | Save reviewed AI suggestions as DRAFT values linked to the source document. |
| POST | `/companies/{company_id}/ai/copilot` | Ask questions about this company's ESG data in plain English. |
| POST | `/companies/{company_id}/ai/draft` | Disclosure agent: draft a report section from the data. A person must review it. |
| POST | `/companies/{company_id}/ai/check-claim` | Greenwashing guard: test a public claim against the data before it is published. |
| POST | `/companies/{company_id}/suppliers` | Invite Supplier |
| GET | `/companies/{company_id}/suppliers` | List Suppliers |
| GET | `/companies/{company_id}/suppliers/summary` | Value-chain KPIs: response rate, MSME sourcing share, supplier emissions, spend-weighted risk. |
| GET | `/audit` | List Audit |
| GET | `/audit/verify` | Recomputes every hash. valid=false means someone edited the log directly in the database. |
| GET | `/supplier-portal/{token}` | Supplier Portal |
| POST | `/supplier-portal/{token}` | Supplier Respond |
| GET | `/health` | Health |

=== 11. SCREENS (app/static/index.html) ===
Header: company selector, financial year (FY2025-26 format), "your name or email" (sent as X-User),
API key (only if set). Remember these in the browser. Show a setup banner listing anything still
missing (from GET /settings/status) until setup is complete. On a fresh install, open Settings.
Tabs:
1. Dashboard: "Approved data only" toggle and Analyse button. Cards: ESG score and band, E/S/G,
   total Scope 1+2 with change vs last year, intensity per INR crore, renewable %, data completeness.
   Emissions table and bar chart by source, framework coverage bars with "what is missing",
   top 5 actions, emission-source table showing each factor and its source and year.
   Warnings at the top for missing factors or missing sector settings.
2. Data entry: "Enter for" (whole company or a site). Form built from GET /metrics, grouped
   Financials / Environment / Social / Governance, showing unit, required mark, status badge and
   framework references. Yes/no metrics as a Yes/No select. Approved values are read-only. Save as
   draft sends only filled fields. After saving, show the data checks (completeness, errors,
   warnings, ready to report, list of issues).
3. Approvals: filter by status, select-all, Submit / Approve / Reject selected, optional comment.
   Show who entered each value and how (manual, ai_extracted, supplier).
4. Scenarios: inputs for planned yearly reduction %, target renewable %, efficiency %, diesel moved
   to electric %, kWh per litre replaced. Run -> headline, line chart of total climate cost per
   scenario (INR crore), and a table per scenario (year, tCO2e, price, carbon cost, physical cost,
   % of EBITDA, saving vs no action).
5. Targets: add target (name, base FY, target year, reduction %); show each with pathway vs actuals
   chart and table.
6. Reports: approved-only toggle, planned reduction for the TCFD scenario table, three download
   buttons (Word).
7. AI assistant: mode badge (Claude or Offline); ask box; document box (paste text or upload
   .txt/.csv) -> Save and read -> review table (tick, change metric, edit value) -> Save checked as
   drafts; draft a section into an editable text box; claim check with a coloured verdict.
8. Suppliers: invite form (name, category, annual spend INR, MSME); summary cards; table with
   status, risk and the portal link to copy.
9. Companies and sites: add company (name, CIN, sector, state, listed); add sites with hazards.
10. Settings: (a) emission factors table: every factor metric with value, source and year, saved
    together; (b) sector name, E/S/G weights (must total 1) and a worst / best / weight row for each
    of the 16 KPIs (all three or none); (c) scenarios list with edit/delete and a form: key, name,
    source, years -> one row per year (carbon price INR/t, grid factor change %, physical risk %
    of revenue) plus optional extra % for flood, heat, water stress and cyclone.
11. Audit: latest 200 entries for the company and a "Verify the chain" button.
Supplier portal page: shows who is asking, asks Scope 1, Scope 2, renewable %, women %, ethics
policy, human-rights policy; can be re-sent to update.
Design: white background, green accent (#1B7F4B), clear labels, Indian number format
(toLocaleString "en-IN"), toast messages for success and errors, every API error shown in plain words.
Typing in a field must never reload the table you are editing.

=== 12. TESTS (pytest) ===
- Engines with hand-calculated values: Scope 1 and 2, missing factor reported (not guessed),
  normalise including lower-is-better, score needs sector settings, quality rules, scenarios need
  settings, levers lower cost, kwh_per_litre required, scenario cost by hand, target pathway.
- API: fresh install has no companies, factors, sectors or scenarios; settings validation (weights
  must total 1, wrong metric for a factor, mismatched scenario years); analysis before settings says
  what is missing; full flow (company, site, data, submit, four-eyes refusal, approve, lock,
  emissions, scenarios, three Word files, audit valid); input validation; AI offline agents; AI
  Claude path with a mocked response; suppliers and targets; API key protection; audit tamper
  detection.
- Test inputs live only in tests/conftest.py and are entered through the API.

=== 13. DEFINITION OF DONE ===
- python -m pytest -q passes.
- Fresh database -> uvicorn app.main:app --reload -> open http://localhost:8000 -> the app opens on
  Settings with the setup banner and no data anywhere.
- After entering factors, a sector, a scenario, a company and its data on screen, every tab works,
  and the dashboard numbers match a hand calculation.
- README explains install, first-time setup order and where each value comes from.
```

---

## PART B: Phase prompts (paste one at a time)

Each phase ends the same way: **run the tests, fix everything, open the app and check the screen, then commit.**

**Phase 1: Project skeleton**

```
Following CLAUDE.md, create the project skeleton: folders, requirements.txt, .env.example,
.gitignore, app/config.py, app/database.py, app/main.py with /health, and a README stub.
Set up a Python virtual environment and install the requirements. Run the app and confirm
/health returns ok. Do not create any sample data.
```

**Phase 2: Structure files and database**

```
Create app/data/metrics.json (the 30 metrics in section 6, exact codes, units, references and
emission_scope) and app/data/kpis.json (the 16 KPIs in section 7, no numbers).
Create all tables in section 5 in app/models.py, app/reference.py (structure loaders plus
readers for the user's settings from the Setting table, returning empty when nothing is
entered), and app/services/audit.py with the hash chain and a verify function.
Write tests that a fresh database has no rows in any table and that the audit chain verifies
and detects an edited row.
```

**Phase 3: Settings (all reference values from the user)**

```
Build app/routers/settings.py exactly as in section 10: emission factors (value, source, year;
only for metrics with emission_scope), sectors (E/S/G weights that must total 1, and
worst/best/weight per KPI with worst != best and weight > 0), scenarios (label, source, and the
same years for carbon price, grid change and physical risk; optional hazard uplift), deletes,
GET /settings, /settings/kpis, /settings/factor-metrics and /settings/status (what is still
missing). Every change is audited. Add validation tests. No defaults anywhere.
```

**Phase 4: Companies, sites, data entry and approvals**

```
Build companies and sites, GET /metrics, PUT /companies/{id}/values (bulk save as draft, checks
metric code, negative values, yes/no as 0 or 1, site belongs to the company, approved values
locked), GET values with fy and status filters, and POST values/{submit|approve|reject} with the
four-eyes rule. Audit every change. Write the roll-up in app/services/aggregate.py.
Test the full maker/checker flow.
```

**Phase 5: Analysis engines**

```
Build app/services/emissions.py, scoring.py, quality.py, frameworks.py and context.py exactly as
in sections 7 and 8, reading factors and sector settings from the database. When something is
missing, say what and where to add it; never use a default. Add GET dashboard, emissions, score,
quality and frameworks endpoints. Write engine tests with hand-calculated expected values,
including a missing-factor test and a no-sector-settings test.
```

**Phase 6: Scenarios, levers and targets**

```
Build app/services/scenarios.py and its router as in section 8: scenarios from Settings, levers
(efficiency, fuel to electric with REQUIRED kwh_per_litre_replaced, renewable share), physical
risk with site hazard uplifts, HTTP 409 with a clear message when scenarios or factors are
missing. Add targets with pathway and actuals. Test a scenario cost by hand.
```

**Phase 7: Word reports**

```
Build app/services/reports.py with python-docx: BRSR draft (Section A, B, C Principle 6,
Principles 3 and 5, Principles 1 and 9, BRSR Core attributes), GRI content index, and a
TCFD / IFRS S2 report with the four pillars and the scenario table. Show "Not reported" for
empty fields, list missing emission factors, and write "Scenario analysis not available: add
scenarios and emission factors in Settings" when scenarios cannot run. Add download endpoints
with an approved_only option. Test that each returns a valid .docx.
```

**Phase 8: AI agents and evidence**

```
Build app/services/ai.py and the AI router as in section 9: copilot, document save (text and
.txt/.csv upload), extract (proposals only), apply (drafts linked to the document, entry_method
ai_extracted), draft sections and claim checker. Claude is used only when ANTHROPIC_API_KEY is
set; otherwise offline mode. Test offline mode, and test the Claude path with a mocked _claude
function (including dropping unknown metric codes).
```

**Phase 9: Suppliers and security**

```
Build the supplier module: invite (returns the portal token and /portal?token= link), list with
risk, summary, and the public supplier-portal GET/POST that needs no API key. Add the optional
API_KEY check to every other endpoint. Test the portal and the API key.
```

**Phase 10: Screens**

```
Build app/static/index.html and portal.html exactly as section 11 describes, served at "/" and
"/portal". Download Chart.js 4 from npm and save chart.umd.js into app/static (no CDN).
Every button must call the real API; no sample data in the page. Then test the screens in a
real browser with Playwright, starting from an empty database: enter emission factors, a
sector with all 16 benchmarks and a scenario on Settings, add a company and a site, fill and
save the data entry form, submit as one user, check the same user cannot approve, approve as a
second user, analyse the dashboard, run a scenario, add a target, download all three reports,
use every AI box, invite a supplier and answer through the portal link, and verify the audit
chain. Fix every failure and every browser console error.
```

**Phase 11: Final check**

```
Do a full review against CLAUDE.md: search the code for any hard-coded factor, price,
benchmark, weight, sample company or demo value and remove it; check every missing-value
message names what to enter and where; run all tests; run the Playwright flow again on an
empty database; update README with install steps, the first-time setup order (Settings, then
Companies and sites, then Data entry, then Approvals, then Dashboard) and where to find each
reference value (CEA CO2 Baseline Database for grid electricity, India GHG Program or IPCC
for fuels, NGFS Scenario Explorer for scenarios, sector peers' BRSR filings for benchmarks).
```

---

## PART C: Going live (after the product works)

**Real login and roles**

```
Add JWT login with users and roles (data entry, approver, admin). Every endpoint must check that
the user belongs to the company. Replace the X-User header with the logged-in user. Only admins
can change Settings. Keep the four-eyes rule. Add tests.
```

**Production database and hosting**

```
Move production to PostgreSQL (DATABASE_URL=postgresql+psycopg://...) with Alembic migrations,
set API_KEY, serve over HTTPS, add daily backups, and write a deployment guide for a small
cloud server. Keep SQLite for local development.
```

**More data sources**

```
Add PDF and image reading for bills (OCR), and CSV import of a full year's data with a
preview and error list before saving as drafts.
```

**Next features**

```
Add, one at a time and each with tests: BRSR XBRL export; pre-filling this year's BRSR from
last year's; a CBAM calculator for steel and aluminium exports; spend-based Scope 3;
connectors for Tally, SAP and Zoho; peer benchmarking from published BRSR data.
Follow every rule in CLAUDE.md: all reference values entered by the user, nothing hard-coded.
```
