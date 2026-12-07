import { expect, test } from "@playwright/test";

test("company list links to the demo company's dashboard", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/ESG Compass/);
  await page.getByRole("link", { name: /Deccan Auto Components/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Deccan Auto Components/);
});

test("dashboard shows the latest year's numbers from the API", async ({ page }) => {
  await page.goto("/companies/1");
  await expect(page.getByTestId("esg-score")).toHaveText("66.6");
  await expect(page.getByText("Strong", { exact: true })).toBeVisible();
  await expect(page.getByTestId("scope1")).toHaveText("829.4");
  await expect(page.getByTestId("scope2")).toHaveText("6,470.3");
  await expect(page.getByTestId("total")).toHaveText("7,299.7");
  await expect(page.getByText("9.7% lower").first()).toBeVisible();
  await expect(page.getByRole("meter", { name: "Environment" })).toHaveAttribute(
    "aria-valuenow",
    "62.4",
  );
  await expect(page.getByText("Renewable share of electricity (%)")).toBeVisible();
  await expect(page.getByText("+8.1 points")).toBeVisible();
  await expect(page.getByText(/Starter value – verify/)).toBeVisible();
  await expect(page.locator(".recharts-bar-rectangle").first()).toBeVisible();
});

test("switching year shows that year's numbers", async ({ page }) => {
  await page.goto("/companies/1");
  await page.getByRole("link", { name: "FY2024-25" }).click();
  await expect(page).toHaveURL(/fy=FY2024-25/);
  await expect(page.getByTestId("total")).toHaveText("8,080.6");
  await expect(page.getByRole("link", { name: "FY2024-25" })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("unknown company shows a friendly not-found page", async ({ page }) => {
  await page.goto("/companies/999");
  await expect(page.getByRole("heading", { name: "Not found" })).toBeVisible();
});

test("page fits a phone screen without sideways scrolling", async ({ page }) => {
  await page.goto("/companies/1");
  await expect(page.getByTestId("esg-score")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
