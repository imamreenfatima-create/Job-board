# Hireginie AI — Neighborhood Job Portal

Hireginie AI connects local professionals with nearby hiring teams using commute distance, click-based availability (`Immediate Joiner` vs `MNC Talent`), recruiter pipelines, interview scheduling, optional AI resume/JD tools, and Google Sheets OAuth sync.

---

## 1. Quick Start (Local)

```bash
npm install --include=dev
cp .env.example .env   # optional — app runs without secrets using built-in DB
npm run dev            # starts Express + Vite server on http://localhost:3000
```

Production build & run:

```bash
npm run build
MALLOC_ARENA_MAX=2 NODE_ENV=production node --max-old-space-size=192 dist-server/boot.mjs
```

Health check endpoint: `GET /api/health` → `{ "ok": true, "data": { "service": "Hireginie Job Board", "version": "2.0.0" } }`

---

## 2. Free Public Deployment (GitHub + Render)

A ready-to-use **`render.yaml`** blueprint is included in this repository.

1. **Upload this project to GitHub** (skip `node_modules`, `dist-server`, and `.env`).
2. **Sign in to [render.com](https://render.com)** with GitHub (Free tier needs no credit card).
3. Either click **New + → Blueprint** (reads `render.yaml` automatically) **or** click **New + → Web Service** with:
   - **Runtime:** `Node`
   - **Plan:** `Free`
   - **Build Command:** `npm install --include=dev --legacy-peer-deps && npm run build`
   - **Start Command:** `MALLOC_ARENA_MAX=2 NODE_ENV=production node --max-old-space-size=192 dist-server/boot.mjs`
   - **Health Check Path:** `/api/health`
4. Open **Environment** in Render and fill in only the optional keys you want (table below).  
   *(Optional: add a free external Postgres `DATABASE_URL` from Neon/Supabase/Render Postgres to cut RAM even further from ~300 MB down to ~187 MB with persistent cloud storage.)*
5. Click **Create Web Service** and share your public `https://<your-app>.onrender.com` URL.  
   *(Free Render instances sleep after 15 minutes of inactivity and wake in ~30 seconds on the first visit. `npm run build` pre-compiles the server into `dist-server/boot.mjs` + `server.mjs` and pre-initializes the built-in database so runtime memory stays well under Render's 512 MB limit.)*

---

## 3. Environment Variables Reference

Never commit real secrets or `.env` files to GitHub. Set them directly in **Render → Environment** (or AI Studio **Settings → Secrets**).

| Variable | Required? | Purpose & Where to Get It |
| :--- | :--- | :--- |
| `NODE_ENV` | Auto | `production` on Render (included in start command). |
| `PORT` | Auto | Assigned automatically by Render (defaults to `3000` locally). |
| `APP_URL` | Recommended | Your live public HTTPS origin (e.g. `https://hireginie-web.onrender.com`). |
| `SITE_DOMAIN` | Optional | Your domain without protocol (e.g. `hireginie.ai`). |
| `GEMINI_API_KEY` | Optional | Enables AI chat (`Hireginie`), voice transcription, and resume/JD parsing. Free key: **aistudio.google.com/apikey**. |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Enables interactive Google Maps tiles in the browser. Create & restrict at **console.cloud.google.com**. |
| `GOOGLE_MAPS_API_KEY` | Optional | Optional server-side Google Maps key. |
| `ADMIN_EMAIL` | Optional | Email allowed to sign in to `/admin`. |
| `ADMIN_PASSWORD` | Optional | Set any new password you want for `/admin`. |
| `ADMIN_SESSION_SECRET` | Optional | Any long random string used to sign admin sessions. |
| `GOOGLE_SHEET_ID` | Optional | Spreadsheet ID from `.../spreadsheets/d/<ID>/edit` (no Sheets API key required!). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_URL` | Optional | SMTP settings for automated weekly availability reminder emails. |
| `SQL_HOST`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | Optional | External PostgreSQL credentials. Leave blank to use the built-in local PGlite database. |
| `VITE_API_URL` | Optional | Override API base URL only if hosting frontend separately from `server.ts`. |

---

## 4. Google Sheets Sync Setup (No API Key Needed!)

Hireginie AI connects to Google Sheets using **Firebase Google Sign-In OAuth** (`https://www.googleapis.com/auth/spreadsheets` scope), not a standalone API key:

1. Create a Google Sheet and copy its ID from the URL (`.../d/<GOOGLE_SHEET_ID>/edit`).
2. Go to **console.cloud.google.com** → select your Firebase project → **APIs & Services → Library** → search **Google Sheets API** → click **Enable**.
3. Go to **console.firebase.google.com** → your project → **Authentication → Settings → Authorized domains** → add your live Render domain (e.g. `hireginie-web.onrender.com`).
4. Inside Hireginie AI (Admin / Recruiter Google Sheets sync card), click **Connect Google Sheets**, sign in with Google, grant spreadsheet access, and paste your sheet URL or ID.

> **Important for Google Sign-In on any custom/Render domain:** Step 3 (adding your domain to Firebase **Authorized domains**) is also required so normal Candidate/Recruiter **Sign in with Google** works on the live URL.

---

## 5. Key App Features & Design System

- **Crisp White Sections on Subtle Ambient Canvas:** Individual cards/sections stay clean white (`#FFFFFF` light / `#141C27` dark) over subtle ambient blue and coral background shapes.
- **Slate Blue & Coral-Rose Palette:** Light coral-red (`#FCECEE` → `#F7D7DC`) and soft slate-blue (`#EEF4FB`) buttons stay light at rest and on hover, deepening only on click (`:active`). Status badges (`Live`, confirmed interviews, Applicant Summary) use cohesive slate-blue, coral-rose, and neutral tones with no jarring green/yellow clashes.
- **Typography:** `Bricolage Grotesque` (display), `Plus Jakarta Sans` (UI/body), `JetBrains Mono` (tabular metrics & dates).
- **Discover & Click-Based Availability:** Each job card includes **View Details** and **Apply**. Availability asks users to choose **Immediate Joiner** (saves immediately and removes the prompt) or **MNC Talent** (requires Company Name, Notice Period, and Last Working Day).
- **Read-Only Example Previews:** Applications, Profile, and Company pages include toggleable, clearly labeled example previews that never modify saved database records.
- **Floating Assistant:** Labeled **Hireginie** with responsive phone/tablet sizing, supporting both chat and voice inside.
- **Free Job Posting:** Both **Standard** and **Featured** job postings are enabled free with no credit charges during launch.
- **Responsive Across Devices:** Optimized header, role switcher, navigation bar, job cards, and floating chat drawer across mobile (`320–430px`), tablet (`768–1024px`), and desktop.
- **Private Admin Route:** `/admin` (never exposed publicly in the landing header or footer).
