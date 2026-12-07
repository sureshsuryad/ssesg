import { type Page, expect, test } from "@playwright/test";

/**
 * The whole product, end to end, as real people use it: sign up, create a company, enter data,
 * submit it, invite an approver, approve as that approver (four-eyes), then see the score,
 * scenarios, reports and audit trail. Each run uses fresh email addresses.
 */
test.describe.configure({ mode: "serial" });

const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const maker = { name: "Meera Maker", email: `maker-${run}@e2e.test`, password: "maker-pass-123" };
const checker = { name: "Chetan Checker", email: `checker-${run}@e2e.test`, password: "checker-pass-123" };
let companyUrl = "";

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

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
  await page.getByLabel("Company name").fill(`Kaveri Textiles ${run}`);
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
  await fill(page, "Diesel", "20000");
  await page.getByRole("tab", { name: /Financials/ }).click();
  await fill(page, "Revenue from operations", "300000000");
  await page.getByRole("tab", { name: /Social/ }).click();
  await fill(page, "Total employees", "400");
  await page.getByRole("tab", { name: /Governance/ }).click();
  await page.getByLabel("ESG / sustainability committee", { exact: false }).first().selectOption("1");

  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByText(/Saved 5 values as draft/)).toBeVisible();
  await expect(page.getByText(/5 of 30 fields filled/)).toBeVisible();

  // Bad input is refused with a clear message, not a crash
  await page.getByRole("tab", { name: /Environment/ }).click();
  await fill(page, "Petrol", "-3");
  await page.getByRole("button", { name: "Save as draft" }).click();
  await expect(page.getByRole("alert")).toContainText(/negative|greater than or equal/i).catch(async () => {
    // The browser's own number check may stop the form first; either way nothing is saved.
    await expect(page.getByText(/5 of 30 fields filled/)).toBeVisible();
  });
  await fill(page, "Petrol", "");

  await page.getByRole("button", { name: /Submit 5 for approval/ }).click();
  await expect(page.getByText(/Sent 5 values for approval/)).toBeVisible();
});

test("the person who entered data cannot approve it (four-eyes)", async ({ page }) => {
  await signIn(page, maker.email, maker.password);
  await page.goto(`${companyUrl}/approvals`);
  await expect(page.getByTestId("count-Waiting for approval")).toHaveText("5");
  await expect(page.getByText("You entered this").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Approve/ })).toBeDisabled();
});

test("admin adds a colleague as approver", async ({ page }) => {
  await signIn(page, maker.email, maker.password);
  await page.goto(`${companyUrl}/team`);
  await page.getByLabel("Email").fill(checker.email);
  await page.getByRole("combobox", { name: "Role", exact: true }).selectOption("approver");
  await page.getByLabel("Their name").fill(checker.name);
  await page.getByLabel("First password").fill(checker.password);
  await page.getByRole("button", { name: "Add to company" }).click();
  await expect(page.getByText(/Share the first password/)).toBeVisible();
  await expect(page.getByText(checker.email).first()).toBeVisible();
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
  await expect(page.getByLabel("Diesel", { exact: false }).first()).toBeDisabled();
});

test("dashboard, scenarios, reports and audit use the new data", async ({ page }) => {
  await signIn(page, maker.email, maker.password);

  await page.goto(companyUrl);
  await expect(page.getByTestId("scope1")).toHaveText("53.6"); // 20,000 L x 2.68 / 1000
  await expect(page.getByTestId("scope2")).toHaveText("363.5"); // 500,000 kWh x 0.727 / 1000

  await page.goto(`${companyUrl}/scenarios`);
  const after = page.getByTestId("after-levers");
  await expect(after).toHaveText("417.1 tCO2e");
  await page.waitForLoadState("networkidle"); // sliders respond once the page's script has loaded
  await page.getByTestId("slider-efficiency").fill("20");
  await expect(after).not.toHaveText("417.1 tCO2e");
  await expect(page.getByTestId("table-net_zero_2050")).toBeVisible();

  await page.goto(`${companyUrl}/reports?fy=FY2025-26&approved=1`);
  for (const kind of ["brsr", "gri", "tcfd"]) {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId(`download-${kind}`).click()]);
    expect(download.suggestedFilename()).toMatch(/\.docx$/);
  }

  await page.goto(`${companyUrl}/audit`);
  await expect(page.getByTestId("audit-verify")).toContainText("Chain intact");
  await expect(page.getByRole("cell", { name: checker.email }).first()).toBeVisible();
});

test("other people cannot see a private company", async ({ page }) => {
  await page.goto(companyUrl);
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
});
