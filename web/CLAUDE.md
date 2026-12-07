# ESG Compass web – frontend rules

@AGENTS.md

## What this is
Next.js frontend for the ESG Compass FastAPI backend in the folder above (`../`).
The backend owns all data, calculations and Word reports. This app only shows
them and sends user input to the API. Backend rules are in `../CLAUDE.md`.

## Stack
Next.js (App Router, TypeScript, src/ folder), Tailwind, Zod, Recharts,
Vitest for unit tests, Playwright for e2e.

## Rules
- TypeScript strict mode. No `any`.
- Never recalculate emissions, scores or scenarios in the frontend. Show what the API returns.
- All API calls go through src/lib/api.ts. Parse every response with a Zod schema.
- Validate form input with Zod before sending; still show the API's 422 messages.
- Units: energy in kWh, emissions in tCO2e, money in INR (show large amounts in INR crore).
- Show empty values as "Not reported", never as 0 or blank.
- Never show a reference number the user did not enter. When the API says something is missing
  (missing_factors, score.configured = false, scenario 409), show its message and link to Settings.
- Keep UI simple: white background, green accent, clear labels. Every page must work at phone width.
- After every change run: npm run lint, npm run typecheck, npm test, npm run build.
  Fix all errors before finishing.
- Explain what you changed in plain English at the end.

## Commands
npm run dev      # frontend on localhost:3000 (start the API first: see ../CLAUDE.md)
npm test         # unit tests
npm run test:e2e # Playwright tests
npm run build    # production build check
