import { expect, test } from "@playwright/test";

import { E2E_ADMIN, noSidewaysScroll, signIn } from "./helpers";

// Runs after the desktop journey (see playwright.config.ts), so a company and Settings exist.
test("every main page fits a phone screen without sideways scrolling", async ({ page }) => {
  await signIn(page, E2E_ADMIN.email, E2E_ADMIN.password);
  await noSidewaysScroll(page);

  await page.getByRole("link", { name: /Kaveri Textiles/ }).first().click();
  await expect(page.getByTestId("esg-score")).toBeVisible();
  await noSidewaysScroll(page);
  const companyUrl = page.url();

  for (const path of ["/setup", "/tasks", "/monthly", "/brsr", "/act", "/materiality", "/products", "/sdg", "/data", "/scope3", "/evidence", "/scenarios", "/sites", "/team", "/suppliers"]) {
    await page.goto(companyUrl + path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await noSidewaysScroll(page);
  }

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await noSidewaysScroll(page);
});
