import { expect, test } from "@playwright/test";

import { signIn } from "./helpers";

test.describe.configure({ mode: "serial" });

const run = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const partner = { name: "Priya Partner", email: `partner-${run}@e2e.test`, password: "partner-pass-123" };
const consultant = { name: "Kiran Consultant", email: `kiran-${run}@e2e.test`, password: "kiran-pass-123" };
const contact = { name: "Asha Client", email: `asha-${run}@e2e.test`, password: "asha-pass-123" };

test("a consultant starts a firm, adds a consultant and a client, and sees the client board", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Your name").fill(partner.name);
  await page.getByLabel("Work email").fill(partner.email);
  await page.getByLabel("Password").fill(partner.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/companies\/new/);

  await page.goto("/firm");
  await page.getByLabel("Firm name").fill(`Green Advisors ${run}`);
  await page.getByRole("button", { name: "Start my firm" }).click();
  await expect(page.getByRole("heading", { name: `Green Advisors ${run}` })).toBeVisible();
  await expect(page.getByText("No clients yet.")).toBeVisible();

  const team = page.getByRole("form", { name: "Add to your team" });
  await team.getByLabel("Email").fill(consultant.email);
  await team.getByLabel("Name (new accounts only)").fill(consultant.name);
  await team.getByLabel("First password (new accounts only)").fill(consultant.password);
  await team.getByRole("button", { name: "Add to team" }).click();
  await expect(page.getByTestId("firm-team")).toContainText(consultant.name);

  const add = page.getByRole("form", { name: "Add a client" });
  await add.getByLabel("Client company name").fill(`Client Textiles ${run}`);
  await add.getByLabel("Sector").fill("manufacturing");
  const due = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  await add.getByLabel("Deadline (optional)").fill(due);
  await add.getByRole("combobox", { name: "Lead consultant" }).selectOption({ label: consultant.name });
  await add.getByLabel("Contact email").fill(contact.email);
  await add.getByLabel("Contact name").fill(contact.name);
  await add.getByLabel("First password").fill(contact.password);
  await add.getByRole("button", { name: "Add client" }).click();
  await page.waitForURL(/companies\/\d+\/setup/);

  await signIn(page, consultant.email, consultant.password);
  await page.goto("/firm");
  const card = page.getByTestId("firm-clients");
  await expect(card).toContainText(`Client Textiles ${run}`);
  await expect(card).toContainText(`lead ${consultant.name}`);
  await expect(card).toContainText("Watch: 20 day(s) left");
  await expect(page.getByRole("form", { name: "Add a client" })).toHaveCount(0);

  await signIn(page, contact.email, contact.password);
  await page.goto("/firm");
  await expect(page.getByRole("button", { name: "Start my firm" })).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(`Client Textiles ${run}`)).toBeVisible();
});
