# Put ESG Compass live

The live app has three parts. All are free to start and deploy from this GitHub repo.

| Part | Where | What it does |
|---|---|---|
| Website (Next.js in `web/`) | Vercel | The pages people use |
| API (FastAPI backend) | Render, free web service | Calculations, sign-in, reports |
| Database (PostgreSQL) | Neon, free plan | Keeps every company's data |

Without the database step the API still works, but it uses a temporary file that is wiped
whenever Render restarts the free service (after about 15 minutes with no visitors).
**Do the Neon step before anyone enters real data.**

## 1. Database on Neon (5 minutes)

1. Go to https://neon.tech and sign up (GitHub sign-in is fine).
2. Create a project. Name: `esg-compass`. Region: **AWS Asia Pacific (Singapore)** (closest to India).
3. On the project dashboard click **Connect** and copy the connection string. It looks like
   `postgresql://user:password@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`

## 2. API on Render

1. Open https://dashboard.render.com and the service **esg-compass-api**.
2. Click **Environment**, then add these variables:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Neon connection string from step 1 |
   | `JWT_SECRET` | any long random text (at least 40 characters). It keeps people signed in across restarts |
   | `SEED_DEMO` | `true` (loads the demo company and its two demo sign-ins once) |

   Optional: `ADMIN_EMAIL` and `ADMIN_PASSWORD` create a platform admin who can see every company.
   Optional: `ANTHROPIC_API_KEY` switches the AI assistant from offline rules to Claude.
   Make sure `READ_ONLY` is **not** set to `true` (it switches off all changes).
3. Click **Save, rebuild and deploy** (or **Manual Deploy → Deploy latest commit**).
4. Check: open `https://esg-compass-api.onrender.com/health`. You should see
   `"database":"postgresql"` and `"read_only":false`.

First-time setup instead: **New + → Blueprint**, pick the repo, and Render reads `render.yaml`
(it creates `JWT_SECRET` for you and asks for `DATABASE_URL`).

## 3. Website on Vercel

Nothing to set: `web/.env.production` already points at the API. Every push to `main`
redeploys it. (First-time setup: import the repo, set **Root Directory** to `web`.)

## Try it

- Open the website, click **Sign in**, and use a demo account shown on that page
  (`entry@esgcompass.demo` or `approver@esgcompass.demo`, password `esg-demo-2026`).
  These can only change the demo company.
- Or **Create account**, add your company, enter data, invite a colleague as approver on the
  **Team** page, and approve on the **Approvals** page.

## Who can see what

- Anyone can look at the demo company. Every other company is visible only to its members.
- Roles: viewer, data entry, approver, admin. Nobody can approve values they entered themselves.
- Every change is in the company's **Audit trail**, which is hash-chained and checked.

## Before real clients use it

- Verify every value marked `verify: true` in `app/data/` (CEA grid factor, fuel factors, NGFS prices).
- Close open sign-up if you want invite-only accounts: set `ALLOW_SIGNUP=false` on Render.
- Upgrade from the free Render plan so the API does not sleep (the first visit after a quiet
  spell takes up to a minute on the free plan).
- Do a DPDP Act review: privacy notice, consent and where data is stored.
