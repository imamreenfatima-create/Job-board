# Hirexo — Product, Architecture & Deployment Documentation

**Version:** 2.0.0  
**Last Updated:** November 30, 2026  
**Platform Positioning:** Global Job Portal for **Laid-Off MNC Professionals** & **Recruiters Hiring Immediate Joiners**

---

## 1. Executive Summary & Core USP (The Layoff Focus)

**Hirexo** is built to solve one specific, urgent problem in global hiring:

> **Connecting professionals laid off from multinational corporations (MNCs) anywhere in the world with recruiters who urgently need vetted, immediate-to-join talent.**

Traditional job boards bury laid-off candidates alongside passive applicants serving 60–90+ day notice periods, and notice periods go stale within weeks. Hirexo solves both sides of this marketplace upfront:

### How Hirexo Highlights & Solves the Layoff Problem
1. **Upfront Layoff-First Positioning**:
   - From the landing page (`LoginPage`), SEO metadata (`index.html`), candidate dashboard (`Discover`), and recruiter workspace (`Find Laid-Off MNC Talent`), the platform clearly states its mission: helping laid-off MNC talent get hired fast and helping recruiters find immediate joiners.
2. **Laid-Off MNC Candidate Identity**:
   - Every candidate profile explicitly tracks:
     - **`isLaidOff`** — Whether the candidate was impacted by an MNC layoff/restructuring.
     - **`previousMnc`** — Their former MNC employer (e.g., *Microsoft, Amazon, Stripe, Google*), surfaced as an **`Ex-<MNC> · Laid-Off`** badge across talent search, pipelines, and PDF dossiers.
     - **`noticePeriodDays`** — Supports **`0` days (`Immediate Joiner`)** alongside `15`, `30`, `45`, `60`, and `90` days.
     - **`lastWorkingDay` (LWD)** — Always editable (even if already separated from the company) so recruiters see exact joining dates.
3. **Mandatory Weekly Availability Check-Ins (7-Day Freshness Rule)**:
   - Candidates are prompted directly on their dashboard to confirm or update their **Notice Period** and **Last Working Day** every **7 days** in one click (`Confirm Weekly Availability`).
   - Verified profiles display **`Verified today`** / **`Verified Xd ago`** badges to recruiters.
4. **Automated Weekly Reminder Emails**:
   - If a candidate has **not** updated or confirmed their Notice Period and Last Working Day for **7+ days**, Hirexo’s backend scheduler automatically sends them a reminder email (and creates an in-app notification + audit entry) prompting a 1-click update. This guarantees recruiters never waste interviews on outdated notice windows.
5. **Recruiter Immediate-Joiner & MNC Filtering**:
   - Recruiters can toggle **`Show Laid-Off MNC Candidates Only`**, click **`Immediate Joiners (0d)`** or **`≤ 15 Days`**, and search by **`Previous MNC`** (or upload a JD to auto-rank matching laid-off talent).

---

## 2. How the App Works (End-to-End Flow Diagrams)

### 2.1 High-Level System Flow

```text
+-----------------------------------------------------------------------------------+
|                                  HIREXO PLATFORM                                  |
+-----------------------------------------------------------------------------------+
        |                               |                               |
        v                               v                               v
+-------------------+         +-------------------+           +-------------------+
|   LAID-OFF MNC    |         |     RECRUITER     |           |   PLATFORM ADMIN  |
|     CANDIDATE     |         | (HIRING MANAGER)  |           |   (OPERATIONS)    |
+-------------------+         +-------------------+           +-------------------+
        |                               |                               |
        | 1. Google Sign-In             | 1. Google Sign-In             | 1. Admin Console
        | 2. 3-Step Resume/             | 2. Voice / JD Upload          | 2. User & Job
        |    GitHub/Layoff Setup        |    to Publish Role            |    Moderation
        | 3. Weekly Notice &            | 3. Filter Laid-Off MNC        | 3. Manual / Auto
        |    LWD Confirmation           |    & 0d Immediate Joiners     |    Email Sweep
        v                               v                               v
+-----------------------------------------------------------------------------------+
|                     EXPRESS + VITE + WEBSOCKET SERVER (Port 3000)                 |
|   - Firebase Admin JWT Auth (/api/rpc, /api/ai/*, /api/sheets/*, /ws/live)        |
|   - Gemini AI Engine (Resume/JD Parser, Voice JDL, Maps Grounding, Live Coach)    |
|   - Automated Weekly Reminder Scheduler (Runs on startup + every 6 hours)         |
+-----------------------------------------------------------------------------------+
        |                               |                               |
        v                               v                               v
+-------------------+         +-------------------+           +-------------------+
| PGlite PostgreSQL |         |  Nodemailer SMTP  |           |   Google Sheets   |
|  (.hireginie-     |         |  & Email Logs DB  |           |  Two-Way OAuth    |
|   pgdata / 15 tbl)|         |  (email_logs)     |           |  Sync (Optional)  |
+-------------------+         +-------------------+           +-------------------+
```

### 2.2 Candidate Layoff & Weekly Availability Flow

```text
[Candidate Signs In via Google]
        |
        v
[3-Step Guided Builder]
  |-- Step 1: AI Resume Scanner (PDF/DOCX/Image -> Skills, Exp, City)
  |-- Step 2: GitHub Repo Importer + LinkedIn Text Parser
  |-- Step 3: Layoff & Availability Setup
  |            - Toggle "Impacted by MNC layoff" (isLaidOff)
  |            - Enter Previous MNC (e.g. Microsoft, Stripe)
  |            - Select Notice Period (0d Immediate / 15d / 30d / ...)
  |            - Enter Last Working Day (LWD)
        |
        v
[Candidate Dashboard ("Discover")]
  |-- Ranked Live Jobs (Skill + Commute + Salary Match)
  |-- Weekly Availability & MNC Layoff Card:
        |
        +--> Confirmed < 7 days ago?
        |      YES --> Green "Weekly Availability Verified (Xd ago)" badge
        |      NO  --> Amber Warning "Weekly Availability Update Required"
        |                |
        |                +--> Candidate edits Notice / LWD & clicks
        |                     "Confirm Weekly Availability"
        |                     --> Updates availabilityConfirmedAt = NOW
        v
[Apply to Jobs / Track Stages / Confirm Interview Slots / Message Recruiters]
```

### 2.3 Automated 7-Day Reminder Email Flow (Background Job)

```text
[Server Boot (+12s)] & [Recurring Timer (Every 6 Hours)]
        |
        v
[Check global settings: email_alerts_enabled == true?]
        |
        +--> NO  --> Skip sweep
        +--> YES --> Query all active Candidate Profiles
                        |
                        v
        [Age = NOW - (availabilityConfirmedAt || updatedAt || createdAt)]
                        |
                        +--> Age < 7 days  --> Fresh (No action)
                        +--> Age >= 7 days --> Stale Candidate Detected!
                                                |
                                                v
                        [Cooldown check: lastReminderSentAt >= 7 days ago?]
                                                |
                                                +--> YES:
                                                     1. Send email via SMTP (Nodemailer)
                                                        or log to email_logs (fallback)
                                                     2. Stamp lastReminderSentAt = NOW
                                                     3. Insert in-app Notification
                                                     4. Record Audit Log entry
```

### 2.4 Recruiter Hiring & Voice JD ("MIKE") Flow

```text
[Recruiter Signs In]
        |
        +---> [Option A: Smart Role Creator ("MIKE" Voice / File Intake)]
        |        |-- Hold/Click Mic (Manual Stop only — never auto-cuts off)
        |        |-- Speak title, designation, skills, city, CTC, hide flags,
        |        |   and screening questions
        |        |-- Gemini parses into Complete JDL + detects missing fields
        |        |-- Pop-up prompts recruiter for any missed details
        |        |-- Auto-applies hideCompany / hideBudget / screeningQuestions
        |        '-- Publish Live Role
        |
        +---> [Option B: Find Laid-Off MNC Talent]
        |        |-- Upload JD (auto-fills skills/exp) OR type keywords
        |        |-- Filter: [x] Laid-Off MNC Only
        |        |-- Filter: Previous MNC (e.g. Amazon)
        |        |-- Filter: Immediate Joiner (0d) / <= 15d
        |        '-- Inspect Ex-MNC badge, LWD, Weekly Verified status ->
        |            Export PDF Dossier or "Reach Out" (Direct Chat)
        |
        '---> [Option C: Applicant Pipeline & Interviews]
                 |-- 3-Column Board (Applied/Reviewed -> Shortlisted/Interview -> Offer/Hired)
                 |-- Cross-role AI recommendations & Screening mismatch flags
                 |-- Calendar Slot Proposals + Panel Scorecards (1-5 ratings)
                 '-- Side-by-side Candidate Comparison
```

---

## 3. Feature Inventory

### For Laid-Off MNC Candidates
* **One-Click Google Sign-In** with Firebase Authentication.
* **AI Resume & Document Scanner**: Extracts structured skills, work history, education, and summary from PDF, DOCX, TXT, or image uploads.
* **GitHub & LinkedIn Importers**: Fetches public GitHub repositories/languages via `/api/github/:username` and parses pasted LinkedIn profile text.
* **Weekly Availability Check-In Banner**: Displays days since last confirmation, alerts when >= 7 days stale, and updates `isLaidOff`, `previousMnc`, `noticePeriodDays`, and `lastWorkingDay` in one click.
* **Smart Job Discovery & Commute Explorer (`Nearby Map`)**: Interactive Google Maps / Leaflet map with live geolocation city auto-detection, transit/commute radius exploration, and Gemini Maps grounding insights.
* **Voice Job Search**: Speak target roles or skills directly into the search bar.
* **Application Tracker & Interview Slot Picker**: Submit availability across recruiter-proposed interview slots and message hiring teams in real time.
* **PDF Resume Dossier Export**: Client-side structured PDF generation (`jsPDF`) highlighting `Ex-<MNC> (Laid-Off)`, Notice Period, and Last Working Day.

### For Recruiters & Hiring Teams
* **Hands-Free Voice Role Creator ("MIKE")**: Continuous microphone dictation until stopped by the user; automatically drafts professional JDs, handles confidential company/budget hiding, generates screening questions, and pops up follow-up prompts for any missing details.
* **Find Laid-Off MNC Talent Directory**: Dedicated search workspace filtered by `Laid-Off MNC Only`, `Previous MNC`, `Immediate Joiner (0d)`, `Notice <= 15d/30d/60d`, experience, and skill chips—or auto-filled from an uploaded JD file.
* **Applicant Pipeline, Calendar & Scorecards**: 3-stage Kanban board, interactive interview calendar, structured 5-dimension interview feedback scorecards, side-by-side candidate comparison, and cross-role AI fit recommendations.
* **Real-Time Candidate Inbox & Google Sheets Two-Way Sync**: Direct recruiter-candidate messaging plus OAuth-authenticated export/import to Google Sheets.

### For Platform Administrators (`Admin Console`)
* **Overview Metrics**: Users, live jobs, applications, messages, and support ticket volume.
* **User, Role & Credit Management**: Suspend/activate users, grant recruiter credits, moderate job postings.
* **Weekly Reminder Mailer Controls**: Toggle automated weekly availability reminder emails, view candidates currently pending update (>= 7 days), inspect `email_logs`, and run an on-demand reminder sweep (`Run Weekly Reminder Check Now`).
* **Immutable Audit Trail & Raw CSV Explorer**: Inspect and export every table (`Users`, `CandidateProfiles`, `Jobs`, `Applications`, `EmailLogs`, `AuditLog`, etc.).

### Cross-Platform Capabilities
* **Floating Role-Scoped AI Assistant**: Text & real-time bidirectional Voice Coach (`/ws/live` using Gemini Live) scoped strictly to the signed-in user's authorized data.
* **Light & Dark Theme Support** with persistent preferences and editorial typography.

---

## 4. Tech Stack Breakdown

### Frontend
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **UI Framework** | **React 19** + **TypeScript** | Modular SPA with Context providers (`AuthContext`, `ThemeContext`, `ToastContext`) |
| **Bundler** | **Vite 8** (`@vitejs/plugin-react`) | Fast dev HMR/middleware integration and production static bundling |
| **Styling** | **Tailwind CSS v4** (`@tailwindcss/vite`) | Utility-first styling, custom editorial CSS tokens (`--hg-*`), paper grain & glow cards |
| **Animation** | **Motion** (`motion/react`) | Page transitions, wizard step slides, staggered lists, rolling numbers |
| **Icons** | **Lucide React** | Crisp UI iconography across dashboards, maps, and modals |
| **Maps & Geo** | **Google Maps (`@vis.gl/react-google-maps`)** + **Leaflet** | Interactive commute explorer, city detection, and job pin clustering |
| **PDF Generation** | **jsPDF** | In-browser candidate dossier PDF export with MNC layoff & LWD snapshot |
| **Client Auth & OAuth** | **Firebase Client SDK** (`firebase/auth`) | Google Sign-In & Google Sheets OAuth consent popup (`spreadsheets` scope) |

---

## 5. Backend Architecture & Database

### Server Runtime & APIs
* **Runtime**: Node.js + **Express 4** (`server.ts`, executed via `tsx server.ts`) listening on **port `3000`**.
* **Authentication Middleware** (`src/middleware/auth.ts`): Every protected API validates Firebase ID tokens using **`firebase-admin`** (`adminAuth.verifyIdToken`).
* **Unified RPC Engine** (`/api/rpc` -> `server/rpc.ts`): Role-checked RPC actions covering `me.get`, `profile.saveStep`, `profile.confirmAvailability`, `jobs.*`, `applications.*`, `interviews.*`, `talent.search`, `threads.*`, `queries.*`, and `admin.*`.
* **AI Endpoints** (`/api/ai/*` -> `server/gemini.ts` via **`@google/genai`**):
  * `gemini-4-hydrogen` (primary reasoning / JD generation / JDL extraction / assistant)
  * `gemini-3.1-flash-lite` (fast audio transcription & fallback)
  * `gemini-3.8-live` (real-time bidirectional audio over WebSocket `/ws/live` using `ws`)
  * Endpoints: `parse-resume`, `parse-linkedin`, `parse-jd`, `auto-jdl`, `generate-job-description`, `suggest-questions`, `transcribe`, `maps-grounding`, `reverse-geocode`, `assistant`.
* **Automated Weekly Email Engine** (`server/email.ts`):
  * Powered by **`nodemailer`** (`SMTP_URL` or `SMTP_HOST`/`SMTP_PORT`/`SMTP_USER`/`SMTP_PASS`).
  * Gracefully logs simulated emails to `email_logs` (`hirexo-inapp-mailer`) when external SMTP credentials are omitted, and dispatches real HTML + text emails when SMTP is configured.
  * Scheduled via `setTimeout` (+12s after startup) and `setInterval` (every 6 hours) in `server.ts`.
* **Google Sheets Integration** (`server/sheets.ts`):
  * Uses user-scoped Google OAuth Bearer tokens (`x-google-access-token`) to create/connect spreadsheets, push portal tables, preview sheets, and pull updates back into the database.

### Database (`Drizzle ORM` + `PGlite PostgreSQL`)
* **Engine**: Embedded PostgreSQL via **`@electric-sql/pglite`** stored persistently in `.hireginie-pgdata/` (with Drizzle schema defined in `src/db/schema.ts` and `pg` / `drizzle-kit` compatibility).
* **15 Core Tables**:
  1. `users` — Accounts, roles (`candidate`, `recruiter`, `admin`), status, company links
  2. `companies` — Verified employer profiles
  3. `candidate_profiles` — Resumes, skills, CTC, `is_laid_off`, `previous_mnc`, `notice_period_days`, `last_working_day`, `availability_confirmed_at`, `last_reminder_sent_at`
  4. `jobs` — Live/draft roles, geolocation (`lat`/`lng`), `hide_company`, `hide_budget`, screening questions, compliance consent
  5. `applications` — Candidate applications, stage tracking, screening answers, recruiter tags & notes
  6. `interviews` — Proposed slots, candidate availability, confirmed slots, panel feedback scorecards
  7. `saved_jobs` — Candidate bookmarks
  8. `threads` & `messages` — Recruiter-candidate chat threads
  9. `notifications` — In-app alerts (including weekly availability reminders)
  10. `support_queries` — Helpdesk tickets & admin replies
  11. `credits` — Recruiter premium posting credits
  12. `audit_logs` — Immutable security & operations log
  13. `settings` — Global toggles (`demo_mode`, `assistant_enabled`, `email_alerts_enabled`, `admin_emails`)
  14. `email_logs` — Every automated or manual weekly reminder email sent/logged

---

## 6. How Hirexo Goes Live (Deployment & Production Checklist)

Hirexo is already structured as a single full-stack Node.js + Vite application that runs cleanly in containerized cloud environments (such as **Google Cloud Run** or any Node 20+ server).

### Live Environment URLs (Current Instance)
* **Development URL:** `https://ais-dev-bush4sae3qxq3oliy5qs5x-483653814977.asia-east1.run.app`
* **Shared / Preview URL:** `https://ais-pre-bush4sae3qxq3oliy5qs5x-483653814977.asia-east1.run.app`

### Step-by-Step Production Go-Live Checklist

1. **Install & Build Frontend Assets**
   ```bash
   npm install
   npm run build     # Compiles React/Vite SPA into /dist
   npm run lint      # Verifies TypeScript types (tsc --noEmit)
   ```
2. **Configure Production Environment Variables**
   Set the following environment variables in your hosting environment (Cloud Run / Docker / `.env`):
   * **`NODE_ENV=production`** — Instructs `server.ts` to serve the optimized `/dist` bundle instead of Vite dev middleware.
   * **`APP_URL`** — Your public live HTTPS URL (used inside automated reminder emails so candidates click straight back to their dashboard).
   * **`GEMINI_API_KEY`** — Required for resume/JD parsing, MIKE voice job creation, Maps grounding, and the Live Voice Coach.
   * **`VITE_GOOGLE_MAPS_API_KEY`** (optional) — Enables Google Maps tiles alongside Leaflet commute maps.
   * **Live Outbound SMTP Emails** (for real email delivery of weekly Notice Period & LWD reminders):
     ```env
     SMTP_HOST=smtp.yourprovider.com
     SMTP_PORT=587
     SMTP_SECURE=false
     SMTP_USER=your_smtp_username
     SMTP_PASS=your_smtp_password
     SMTP_FROM="Hirexo Alerts <alerts@yourdomain.com>"
     ```
     *(Tip: Services like Resend, SendGrid, Mailgun, Postmark, or Amazon SES work out of the box with Nodemailer.)*
3. **Authorize Your Live Domain in Firebase & Google Cloud**
   * Add your live production domain (e.g., `hirexo.yourdomain.com` and `.run.app`) under **Firebase Console -> Authentication -> Settings -> Authorized domains** so Google Sign-In popups succeed in production.
   * If using Google Sheets sync, ensure the OAuth consent screen in Google Cloud Console authorizes your production origin.
4. **Database Persistence for Scale**
   * Currently, PGlite persists data in `.hireginie-pgdata/` on disk. For multi-instance Cloud Run scaling or zero-downtime restarts, mount a persistent volume to `.hireginie-pgdata/` **or** swap the Drizzle driver in `src/db/index.ts` from `drizzle-orm/pglite` to `drizzle-orm/node-postgres` (`pg` is already installed in `package.json`) pointing to a managed **Cloud SQL / PostgreSQL** instance.
5. **Start the Production Server**
   ```bash
   NODE_ENV=production npm start   # Runs tsx server.ts on port 3000
   ```
   Verify health at `GET /api/health` -> `{"ok":true,"data":{"service":"Hirexo","version":"2.0.0"}}`.
