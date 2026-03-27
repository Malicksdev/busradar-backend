# BusRadar Tanzania — Backend

Express proxy between the frontend and LATRA's GPS API, with Supabase persistence.

---

## Stack
- Node.js (ESM, no build step)
- Express
- Supabase (Postgres via `@supabase/supabase-js`)
- Deployed on Render (free tier)

---

## Step 1 — Supabase setup

1. Go to https://supabase.com and create a new project called **BusRadar**
2. Open the **SQL Editor** tab
3. Paste and run the contents of `supabase_migration.sql`
4. Go to **Project Settings → API** and copy:
   - `Project URL` → this is your `SUPABASE_URL`
   - `service_role` key (under "Project API keys") → this is your `SUPABASE_SERVICE_ROLE_KEY`

---

## Step 2 — Local development

```bash
git clone <your-repo>
cd busradar-backend

npm install

cp .env.example .env
# Fill in your SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
# Set MOCK_MODE=true while LATRA is unreachable

npm run dev
```

Test it:
```
curl http://localhost:3000/health
curl "http://localhost:3000/api/bus?plate=T611EJP"
curl http://localhost:3000/api/buses
```

---

## Step 3 — Deploy to Render

1. Push this folder to a GitHub repo (e.g. `busradar-backend`)
2. Go to https://render.com → **New → Web Service**
3. Connect your GitHub repo
4. Settings:
   - **Environment:** Node
   - **Build command:** `npm install`
   - **Start command:** `npm start`
   - **Instance type:** Free
5. Add environment variables (under **Environment** tab):
   ```
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   MOCK_MODE=false
   ```
6. Click **Deploy**
7. Your backend URL will be: `https://busradar-backend.onrender.com`

---

## API Reference

### `GET /api/bus?plate=T611EJP`
Fetches latest GPS data from LATRA and saves it to Supabase.

**Success response:**
```json
{
  "plate": "T611EJP",
  "lat": -6.812,
  "lng": 37.654,
  "speed": 78,
  "bearing": 312,
  "time": "2026-03-27 14:23:00",
  "location": "Morogoro Road",
  "trail": [
    { "lat": -6.812, "lng": 37.654 },
    ...
  ]
}
```

**Error responses:**
- `400` — plate param missing
- `404` — no GPS data found for this plate
- `500` — LATRA or Supabase error

### `GET /api/buses`
Returns all saved buses (up to 100, most recently seen first).

### `GET /health`
Returns `{ "ok": true }` — used by Render for health checks.

---

## Notes on LATRA API

The LATRA API at `pis.latra.go.tz` currently returns **HTTP 401** on direct fetch.
This means it likely requires an authenticated session (browser cookie or token).

**Options if 401 persists:**
1. Check if LATRA has a public developer program or API key system
2. Contact LATRA directly: https://www.latra.go.tz
3. Use `MOCK_MODE=true` to develop and demo the frontend with simulated data
4. If you find a working token/cookie from a browser session, add it to the
   `Authorization` or `Cookie` header in the `fetchFromLATRA` function in `server.js`

---

## MOCK_MODE

Set `MOCK_MODE=true` in your `.env` to use fake GPS data centered around
the Dar es Salaam–Arusha corridor. This lets you build and demo the entire
frontend without a working LATRA connection.

Any plate number will return data in mock mode.
