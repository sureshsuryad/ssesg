import { type Page, expect, test } from "@playwright/test";

import { E2E_ADMIN, signIn } from "./helpers";

/**
 * The whole product, end to end, from an EMPTY database, as real people use it:
 * sign up, create a company, enter data, see what is missing, the platform admin enters the
 * reference values in Settings, invite an approver, approve as that approver (four-eyes),
 * then see the score, scenarios (with the kWh-per-litre lever), sites, reports and audit trail.
 * Every number below is typed in by the test; the product ships with none.
 */
test.describe.configure({ mode: "serial" });

const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const maker = { name: "Meera Maker", email: `maker-${run}@e2e.test`, password: "maker-pass-123" };
const checker = { name: "Chetan Checker", email: `checker-${run}@e2e.test`, password: "checker-pass-123" };
let companyUrl = "";

async function fill(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: false }).first().fill(value);
}

test("sign up and create a company", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(maker.name);
  await page.getByLabel("Work email").fill(maker.email);
  await page.getByLabel("Password").fill(maker.password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/companies\/new/);
  await expect(page.getByText(/No sector has score settings yet/)).toBeVisible();
  await page.getByLabel("Company name").fill(`Kaveri Textiles ${run}`);
  await page.getByLabel("Sector").fill("Manufacturing");
  await page.getByLabel("State (optional)").fill("Tamil Nadu");
  await page.getByRole("button", { name: "Create company" }).click();

  await expect(page).toHaveURL(/\/companies\/\d+\/data/);
  companyUrl = page.url().replace(/\/data.*$/, "");
  await expect(page.getByText("Admin", { exact: true })).toBeVisible();
});

test("enter data, save as draft and submit for approval", async ({ page }) => {
  await signIn(page, maker.email, maker.password);
  await page.goto(`${companyUrl}/data?fy=FY2025-26`);

  await fill(page, "Grid electricity purchased", "500000");
  await fill(page, "Diesel consumed", "20000");
  await page.getByRole("tab", { name: /Financials/ }).click();
  await fill(page, "Revenue from operations", "300000000");
  await page.getByRole("tab", { name: /Social/ }).click();
  await fill(page, "Total employees", "400");
  await page.getByRole("tab", { name: /Governance/ }).click();
  await page.getByLabel("ESG / sustainability committee", { exact: false }).first().selectOption("1");

  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText(/Saved 5 values as draft/)).toBeVisible();
  await expect(page.getByText(/5 of 30 fields filled/)).toBeVisible();

  await page.getByRole("button", { name: /Submit 5 for approval/ }).click();
  await expect(page.getByText(/Sent 5 values for approval/)).toBeVisible();
});

test("before Settings: nothing is guessed, and each page says what is missing", async ({ page }) => {
  await signIn(page, maker.email, maker.password);

  await page.goto(companyUrl);
  await expect(page.getByText("Setup not finished: some results cannot be calculated yet")).toBeVisible();
  await expect(page.getByTestId("score-message")).toContainText("No scoring settings for sector 'manufacturing'");
  await expect(page.getByTestId("missing-factors")).toContainText("Grid electricity purchased");
  await expect(page.getByTestId("missing-factors")).toContainText("Diesel consumed");
  await expect(page.getByText("tCO2e · incomplete").first()).toBeVisible();

  await page.goto(`${companyUrl}/scenarios`);
  await expect(page.getByTestId("scenario-setup")).toContainText("Add at least one scenario in Settings");

  // Only the platform admin may change the shared reference values
  await page.goto("/settings");
  await expect(page.getByText("Only the platform admin can change Settings.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save scenario" })).toHaveCount(0);
});

test("the platform admin enters emission factors, a sector and a scenario in Settings", async ({ page }) => {
  await signIn(page, E2E_ADMIN.email, E2E_ADMIN.password);
  await page.goto("/settings");

  for (const [code, value] of [
    ["E_DIESEL_L", "2.68"],
    ["E_ELEC_GRID_KWH", "0.727"],
  ] as const) {
    const row = page.getByTestId(`factor-${code}`);
    await row.getByLabel(/factor in/).fill(value);
    await row.getByLabel(/source/).fill("E2E test input");
    await row.getByLabel(/year/).fill("2025");
    await row.getByRole("button", { name: "Save" }).click();
    await expect(row.getByText("Saved.")).toBeVisible();
    await expect(row.getByText(/E2E test input, 2025/)).toBeVisible();
  }

  // Sector: weights that do not add up to 100 are refused with a clear message
  const sector = page.locator("#sector-form");
  await sector.getByLabel("Sector name").fill("manufacturing");
  await sector.getByLabel("Environment", { exact: true }).fill("50");
  await sector.getByLabel("Social", { exact: true }).fill("30");
  await sector.getByLabel("Governance", { exact: true }).fill("30");
  await sector.getByLabel("GHG intensity (tCO2e per INR crore revenue): worst").fill("120");
  await sector.getByLabel("GHG intensity (tCO2e per INR crore revenue): best").fill("10");
  await sector.getByLabel("GHG intensity (tCO2e per INR crore revenue): weight").fill("1");
  await sector.getByRole("button", { name: "Save sector" }).click();
  await expect(sector.getByText("E + S + G must add up to 100%. They add up to 110%.")).toBeVisible();
  await sector.getByLabel("Environment", { exact: true }).fill("40");
  await sector.getByLabel("Board ESG committee: worst").fill("0");
  await sector.getByLabel("Board ESG committee: best").fill("1");
  await sector.getByLabel("Board ESG committee: weight").fill("1");
  await sector.getByRole("button", { name: "Save sector" }).click();
  await expect(sector.getByText(/Saved sector "manufacturing"/)).toBeVisible();
  await expect(page.getByTestId("sector-manufacturing")).toContainText("40.0%");

  const scenario = page.locator("#scenario-form");
  await scenario.getByLabel("Short name").fill("net_zero_2050");
  await scenario.getByLabel("Full name").fill("Net Zero 2050");
  await scenario.getByLabel("Source").fill("E2E test input");
  const rows = [
    ["2030", "11760", "-30", "0.2"],
    ["2040", "21840", "-65", "0.3"],
  ];
  for (const [i, [year, price, grid, physical]] of rows.entries()) {
    await scenario.getByLabel(`Row ${i + 1} year`).fill(year);
    await scenario.getByLabel(`Row ${i + 1} carbon price`).fill(price);
    await scenario.getByLabel(`Row ${i + 1} grid factor change`).fill(grid);
    await scenario.getByLabel(`Row ${i + 1} physical risk`).fill(physical);
  }
  await scenario.getByLabel("Flood").fill("25");
  await scenario.getByRole("button", { name: "Save scenario" }).click();
  await expect(scenario.getByText('Saved scenario "Net Zero 2050".')).toBeVisible();
  await expect(page.getByTestId("scenario-net_zero_2050")).toContainText("11,760");

  // Every change to Settings is recorded under the admin's name
  await expect(page.getByText(`${E2E_ADMIN.email} set scenario`).first()).toBeVisible();
});

test("the person who entered data cannot approve it (four-eyes)", async ({ page }) => {
  await signIn(page, maker.email, maker.password);
  await page.goto(`${companyUrl}/approvals`);
  await expect(page.getByTestId("count-Waiting for approval")).toHaveText("5");
  await expect(page.getByText("You entered this").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Approve/ })).toBeDisabled();
});

test("company admin adds a colleague as approver and a site with hazards", async ({ page }) => {
  await signIn(page, maker.email, maker.password);
  await page.goto(`${companyUrl}/team`);
  await page.getByLabel("Email").fill(checker.email);
  await page.getByRole("combobox", { name: "Role", exact: true }).selectOption("approver");
  await page.getByLabel("Their name").fill(checker.name);
  await page.getByLabel("First password").fill(checker.password);
  await page.getByRole("button", { name: "Add to company" }).click();
  await expect(page.getByText(/Share the first password/)).toBeVisible();
  await expect(page.getByText(checker.email).first()).toBeVisible();

  await page.goto(`${companyUrl}/sites`);
  await page.getByLabel("Site name").fill("Tiruppur unit");
  await page.getByLabel("City (optional)").fill("Tiruppur");
  await page.getByRole("checkbox", { name: "Flood" }).check();
  await page.getByRole("button", { name: "Add site" }).click();
  await expect(page.getByText("Added Tiruppur unit.")).toBeVisible();
  await expect(page.getByTestId("site-list")).toContainText("Hazards: Flood");
});

test("the approver approves the submitted values", async ({ page }) => {
  await signIn(page, checker.email, checker.password);
  await page.goto(`${companyUrl}/approvals`);
  await page.getByRole("checkbox", { name: "Select all" }).check();
  await page.getByRole("button", { name: /Approve 5 selected/ }).click();
  await expect(page.getByText("Approved 5 values.")).toBeVisible();
  await expect(page.getByTestId("count-Approved")).toHaveText("5");

  // Approved values are locked on the data entry page
  await page.goto(`${companyUrl}/data?fy=FY2025-26`);
  await expect(page.getByLabel("Diesel consumed", { exact: false }).first()).toBeDisabled();
});

test("dashboard, scenarios, reports and audit use the entered numbers", async ({ page }) => {
  await signIn(page, maker.email, maker.password);

  await page.goto(companyUrl);
  await expect(page.getByTestId("missing-factors")).toHaveCount(0);
  await expect(page.getByTestId("scope1")).toHaveText("53.6"); // 20,000 L x 2.68 / 1000
  await expect(page.getByTestId("scope2")).toHaveText("363.5"); // 500,000 kWh x 0.727 / 1000
  await expect(page.getByTestId("esg-score")).toBeVisible();
  await page.getByText("Emission factors used").click();
  await expect(page.getByText(/Diesel consumed: 2\.68 kgCO2e\/litre \(E2E test input, 2025\)/)).toBeVisible();

  await page.goto(`${companyUrl}/scenarios`);
  const after = page.getByTestId("after-levers");
  await expect(after).toHaveText("417.1 tCO2e");
  await expect(page.getByTestId("table-net_zero_2050")).toBeVisible();
  await page.waitForLoadState("networkidle"); // sliders respond once the page's script has loaded
  await page.getByTestId("slider-efficiency").fill("20");
  await expect(after).toHaveText("333.7 tCO2e");

  // Switching diesel to electricity needs the user's kWh-per-litre figure; nothing is assumed
  await page.getByTestId("slider-efficiency").fill("0");
  await expect(after).toHaveText("417.1 tCO2e");
  await page.getByTestId("slider-electric").fill("50");
  await expect(page.getByText(/ESG Compass does not assume a value/)).toBeVisible();
  await page.getByTestId("kwh-per-litre").fill("3");
  await expect(after).not.toHaveText("417.1 tCO2e");

  await page.goto(`${companyUrl}/reports?fy=FY2025-26&approved=1`);
  for (const kind of ["brsr", "gri", "tcfd"]) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`download-${kind}`).click()]);
    expect(download.suggestedFilename()).toMatch(/\.docx$/);
  }

  await page.goto(`${companyUrl}/audit`);
  await expect(page.getByTestId("audit-verify")).toContainText("Chain intact");
  await expect(page.getByRole("cell", { name: checker.email }).first()).toBeVisible();
});

test("Scope 3: factors from Settings, three methods, a supplier's answer and four-eyes approval", async ({ page }) => {
  const scope3 = `${companyUrl}/scope3?fy=FY2025-26`;

  // Before any Scope 3 factor exists: activity and spend lines cannot be calculated, and the page says so
  await signIn(page, maker.email, maker.password);
  await page.goto(scope3);
  await expect(page.getByTestId("scope3-total")).toHaveText("Not reported");
  const form = page.getByTestId("scope3-entry-form");
  await expect(form.getByTestId("scope3-no-factor")).toBeVisible();
  await form.getByLabel("Category").selectOption("6");
  await form.getByRole("radio", { name: /Supplier-specific/ }).check();
  await form.getByLabel("Description").fill("Air travel (agency's figure)");
  await form.getByLabel("Supplier's figure (tCO2e)").fill("12.5");
  await form.getByRole("button", { name: "Add as draft" }).click();
  await expect(page.getByTestId("scope3-total")).toHaveText("12.5");

  // The platform admin adds an activity-based factor with its source and year
  await signIn(page, E2E_ADMIN.email, E2E_ADMIN.password);
  await page.goto("/settings");
  const f = page.getByTestId("scope3-factor-form");
  await f.getByLabel("Short id").fill("road_freight_tkm");
  await f.getByLabel("Name").fill("Road freight, diesel truck");
  await f.getByLabel("Unit of the quantity").fill("tonne-km");
  await f.getByLabel("Factor (kg CO2e per unit)").fill("0.1");
  await f.getByLabel("Year of the source").fill("2025");
  await f.getByRole("textbox", { name: /^Source/ }).fill("E2E test input");
  await f.getByRole("button", { name: "Save Scope 3 factor" }).click();
  await expect(page.getByText("Saved Road freight, diesel truck.")).toBeVisible();
  await expect(page.getByTestId("scope3-factors")).toContainText("road_freight_tkm");

  // An activity-based line uses that factor: 200,000 tonne-km x 0.1 / 1000 = 20 tCO2e
  await signIn(page, maker.email, maker.password);
  await page.goto(scope3);
  await form.getByLabel("Category").selectOption("4");
  await form.getByRole("combobox", { name: /^Factor from Settings/ }).selectOption("road_freight_tkm");
  await form.getByLabel("Description").fill("Inbound yarn transport");
  await form.getByLabel("Quantity (tonne-km)").fill("200,000");
  await form.getByRole("button", { name: "Add as draft" }).click();
  await expect(page.getByTestId("scope3-total")).toHaveText("32.5");
  await expect(page.getByTestId("scope3-lines")).toContainText("E2E test input, 2025");

  // A supplier answers through its private link; the answer becomes a draft line (7.5 tCO2e)
  await page.goto(`${companyUrl}/suppliers`);
  await page.getByLabel("Supplier name").fill("Noyyal Dyeing");
  await page.getByLabel("Yearly spend (INR crore)").fill("2");
  await page.getByRole("button", { name: "Invite supplier" }).click();
  const link = (await page.getByTestId("portal-link").textContent())?.trim() ?? "";
  expect(link).toContain("/supplier/");
  const portal = await page.context().newPage();
  await portal.goto(link);
  await portal.getByLabel("Emissions of the goods and services you supplied to us last year").fill("7.5");
  await portal.getByRole("button", { name: "Send answers" }).click();
  await expect(portal.getByRole("status")).toBeVisible();
  await portal.close();
  await page.reload();
  await expect(page.getByText("7.50 tCO2e supplied to you")).toBeVisible();
  await page.getByLabel("Year for Noyyal Dyeing").selectOption("FY2025-26");
  await page.getByLabel("Scope 3 category for Noyyal Dyeing").selectOption("1");
  await page.getByRole("button", { name: "Add to Scope 3" }).click();
  await expect(page.getByText("Added to Scope 3 for FY2025-26 as a draft.")).toBeVisible();

  // 12.5 + 20 + 7.5 = 40 tCO2e. The maker sends all lines for approval but cannot approve them
  await page.goto(scope3);
  await expect(page.getByTestId("scope3-total")).toHaveText("40.0");
  await expect(page.getByTestId("scope3-mix-supplier")).toHaveText("50.0%");
  const lines = page.getByTestId("scope3-lines");
  await page.waitForLoadState("networkidle"); // tick boxes once the page's script has loaded
  for (const box of await lines.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: /Send 3 for approval/ }).click();
  await expect(page.getByText("Sent for approval: 3 lines.")).toBeVisible();
  for (const box of await lines.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: /Approve 3/ }).click();
  await expect(page.getByText(/four-eyes rule/).first()).toBeVisible();

  // The approver approves; the dashboard and reports then carry Scope 3
  await signIn(page, checker.email, checker.password);
  await page.goto(scope3);
  await page.waitForLoadState("networkidle");
  for (const box of await lines.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: /Approve 3/ }).click();
  await expect(page.getByText("Approved: 3 lines.")).toBeVisible();
  await expect(lines.getByText("Approved")).toHaveCount(3);
  await page.goto(`${companyUrl}?fy=FY2025-26`);
  await expect(page.getByTestId("dashboard-scope3")).toHaveText("40.0 t");
});

test("other people cannot see a private company", async ({ page }) => {
  // Not signed in: sent to the sign-in page
  await page.goto(companyUrl);
  await expect(page).toHaveURL(/\/login/);

  // Signed in as someone else: the company looks missing
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Outside Person");
  await page.getByLabel("Work email").fill(`outsider-${run}@e2e.test`);
  await page.getByLabel("Password").fill("outsider-pass-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/companies\/new/);
  await page.goto(companyUrl);
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
});
