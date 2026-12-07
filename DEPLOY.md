# Put ESG Compass live (read-only demo)

The live demo has two parts, and both deploy straight from this GitHub repo:

| Part | Where | Cost |
|---|---|---|
| API (FastAPI backend) | Render, free web service | Free. Sleeps after about 15 minutes idle; the first visit after that takes up to a minute |
| Website (Next.js in `web/`) | Vercel, Hobby plan | Free |

The demo is **read-only**: visitors can look at the dashboard, but nothing can be added or changed.
The API rebuilds the demo company each time it starts. There is no login yet, so never enter real
client data in this demo.

## Step 1: API on Render (about 5 minutes)

1. Go to https://render.com and **sign up with GitHub**.
2. Click **New +**, then **Blueprint**, and connect the repository `sureshsuryad/ssesg`.
   (If it isn't listed, click **Configure account** and give Render access to it.)
3. Render reads `render.yaml` and shows one service, `esg-compass-api`. Click **Apply** (or **Deploy Blueprint**).
4. Wait until the service shows **Live** (about 3–5 minutes).
5. Copy two things from the service page:
   - the **URL** at the top, like `https://esg-compass-api-xxxx.onrender.com`
   - **Environment** tab, then the value of **API_KEY** (click the eye icon)
6. Check it: open `<your URL>/health`. You should see `"status":"ok"` and `"read_only":true`.

## Step 2: Website on Vercel (about 5 minutes)

1. Go to https://vercel.com and **sign up with GitHub** (Hobby plan).
2. Click **Add New…**, then **Project**, and import `sureshsuryad/ssesg`.
3. Set **Root Directory** to `web` (click **Edit** next to it). Framework: Next.js (detected automatically).
4. Open **Environment Variables** and add three:

   | Name | Value |
   |---|---|
   | `API_URL` | the Render URL from step 1, with no slash at the end |
   | `API_KEY` | the API_KEY value from step 1 |
   | `READ_ONLY_DEMO` | `true` |

5. Click **Deploy**. When it finishes, open the link Vercel gives you (like `https://ssesg.vercel.app`).
6. Click the demo company. If the page says it is loading, wait up to a minute while Render wakes up.

## After that

Every push to the `main` branch on GitHub updates both Render and Vercel automatically.

## Before real clients use it

- Add login and per-company access, and switch `READ_ONLY` off only after that.
- Move the API to PostgreSQL (`DATABASE_URL`) so data survives restarts.
- Verify every value marked `verify: true` in `app/data/`.
