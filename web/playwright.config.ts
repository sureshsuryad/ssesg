import { defineConfig, devices } from "@playwright/test";

// The e2e run starts its own API (fresh demo database on port 8001) and its own
// production web build on port 3100, so it never touches your dev servers or data.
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
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      cwd: "..",
      command: `${python} -c "${resetDb}" && ${python} -m scripts.seed_demo && ${python} -m uvicorn app.main:app --port ${API_PORT}`,
      url: `http://localhost:${API_PORT}/health`,
      env: { DATABASE_URL: "sqlite:///./e2e_test.db", API_KEY: "", ANTHROPIC_API_KEY: "" },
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
