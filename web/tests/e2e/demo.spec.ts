import { expect, test } from "@playwright/test";

const DEMO_PASSWORD = "esg-demo-2026";

test("visitors can look at the demo company but not change it", async ({ page }) => {
  await page.goto("/companies/1/data");
  await expect(page.getByText(/viewing this company without signing in/)).toBeVisible();
  await expect(page.getByLabel("Diesel", { exact: false }).first()).toBeDisabled();
  await expect(page.getByRole("button", { name: "Save as draft" })).toHaveCount(0);
});

test("the demo approver can approve, the demo data-entry person cannot", async ({ page }) => {
  await page.goto("/login?email=entry%40esgcompass.demo");
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.goto("/companies/1/approvals");
  await expect(page.getByText(/Your role here is Data entry\. Approving needs the approver/)).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();

  await page.goto("/login");
  await page.getByLabel("Email").fill("approver@esgcompass.demo");
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await page.goto("/companies/1/approvals");
  const first = page.locator('input[name="id"]').first();
  await first.check();
  await page.getByRole("button", { name: /Approve 1 selected/ }).click();
  await expect(page.getByText("Approved 1 value.")).toBeVisible();
});

test("wrong password shows a clear message", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("approver@esgcompass.demo");
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Wrong email or password")).toBeVisible();
});

test("AI assistant answers from the company's own data", async ({ page }) => {
  await page.goto("/companies/1/assistant?fy=FY2025-26");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByTestId("copilot-answer")).toContainText("Scope 1");
  await page.getByRole("button", { name: "Check claim" }).click();
  await expect(page.getByTestId("claim-result")).toContainText("Not supported");
});

test("a supplier answers the questionnaire through the link", async ({ page }) => {
  await page.goto("/supplier/demo-greenpack");
  await expect(page.getByText(/Deccan Auto Components/)).toBeVisible();
  await page.getByLabel("Your Scope 1 emissions last year").fill("120");
  await page.getByLabel("Do you have a written ethics", { exact: false }).selectOption("yes");
  await page.getByRole("button", { name: "Send answers" }).click();
  await expect(page.getByText(/Thank you/)).toBeVisible();
});

test("every company page fits a phone screen", async ({ page }) => {
  for (const path of ["", "/data", "/approvals", "/scenarios", "/reports", "/assistant", "/suppliers", "/audit"]) {
    await page.goto(`/companies/1${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `sideways scroll on ${path || "dashboard"}`).toBeLessThanOrEqual(0);
  }
});
