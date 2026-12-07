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

There is no sample data. A new install is empty until the platform admin enters Settings
and people add their companies.

## 1. Database on Neon (5 minutes)

1. Go to https://neon.tech and sign up (GitHub sign-in is fine).
2. Create a project. Name: `esg-compass`. Region: **AWS Asia Pacific (Singapore)** (closest to India).
3. On the project dashboard click **Connect** and copy the connection string. It looks like
   `postgresql://user:password@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
   Keep it private: paste it only into Render.

## 2. API on Render

1. Open https://dashboard.render.com and the service **esg-compass-api**.
2. Click **Environment**, then add these variables:

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Neon connection string from step 1 |
   | `JWT_SECRET` | any long random text (at least 40 characters). It keeps people signed in across restarts |
   | `ADMIN_EMAIL` | your email. This account is the platform admin: the only one who can change Settings |
   | `ADMIN_PASSWORD` | a strong password for that account (at least 12 characters) |

   Remove `SEED_DEMO` if it is still there (it is no longer used).
   Optional: `ANTHROPIC_API_KEY` switches the AI assistant from offline rules to Claude.
   Make sure `READ_ONLY` is **not** set to `true` (it switches off all changes).
3. Click **Save, rebuild and deploy** (or **Manual Deploy → Deploy latest commit**).
4. Check: open `https://esg-compass-api.onrender.com/health`. You should see
   `"database":"postgresql"`, `"admin_configured":true` and `"read_only":false`.

First-time setup instead: **New + → Blueprint**, pick the repo, and Render reads `render.yaml`
(it creates `JWT_SECRET` for you and asks for `DATABASE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`).

Every start of the API makes sure the platform admin exists with `ADMIN_PASSWORD`. To change that
password, change the variable on Render and redeploy.

## 3. Website on Vercel

Nothing to set: `web/.env.production` already points at the API. Every push to `main`
redeploys it. (First-time setup: import the repo, set **Root Directory** to `web`.)

## 4. First use

1. Open https://ssesg.vercel.app and **Sign in** with `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
2. Open **Settings** (top right) and enter, each with its source and year:
   emission factors, at least one sector's weights and benchmarks, and at least one climate scenario.
   The yellow "Setup not finished" box lists what is still missing.
3. People **Create account**, add their company (choose a sector you set up), enter data, invite a
   colleague as approver on the **Team** tab, and approve on the **Approvals** tab.

## Who can see what

- Every page needs sign-in. A company is visible only to its members (and the platform admin).
- Roles: viewer, data entry, approver, admin. Nobody can approve values they entered themselves.
- Settings are shared by all companies; only the platform admin can change them, and every change is logged.
- Every change is in the **Audit trail**, which is hash-chained and checked.

## Before real clients use it

- Check every Settings value against its official source (CEA, India GHG Program, NGFS).
- Close open sign-up if you want invite-only accounts: set `ALLOW_SIGNUP=false` on Render.
- Upgrade from the free Render plan so the API does not sleep (the first visit after a quiet
  spell takes up to a minute on the free plan), and turn on Neon backups.
- Do a DPDP Act review: privacy notice, consent and where data is stored.
