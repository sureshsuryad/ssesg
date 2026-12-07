import { defineConfig, devices } from "@playwright/test";

import { E2E_ADMIN } from "./tests/e2e/admin";

// The e2e run starts its own API (an empty database on port 8001, with a test platform admin) and its
// own production web build on port 3100, so it never touches your dev servers or data.

const API_PORT = 8001;
const WEB_PORT = 3100;
const python =
  process.env.PYTHON ??
  (process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python");
const resetDb =
  "import os; [os.remove(f) for f in ['e2e_test.db'] if os.path.exists(f)]";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    // Optional: point at an already-installed Chromium instead of
    // running `npx playwright install` (used in CI/cloud containers).
    launchOptions: process.env.PW_CHROMIUM_PATH
      ? { executablePath: process.env.PW_CHROMIUM_PATH }
      : {},
  },
  projects: [
    // The journey starts from an empty database, so it runs once (desktop); phone layout has its own test.
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/, dependencies: ["desktop"] },
  ],
  webServer: [
    {
      cwd: "..",
      command: `${python} -c "${resetDb}" && ${python} -m uvicorn app.main:app --port ${API_PORT}`,
      url: `http://localhost:${API_PORT}/health`,
      env: {
        DATABASE_URL: "sqlite:///./e2e_test.db",
        API_KEY: "",
        ANTHROPIC_API_KEY: "",
        ADMIN_EMAIL: E2E_ADMIN.email,
        ADMIN_PASSWORD: E2E_ADMIN.password,
        JWT_SECRET: "e2e-only-secret-that-is-long-enough-1234567890",
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npm run build && npx next start -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_URL: `http://localhost:${API_PORT}`, API_KEY: "" },
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
