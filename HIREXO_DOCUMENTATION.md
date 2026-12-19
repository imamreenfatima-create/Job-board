# Hirexo — Complete Product, Feature & Design Guide

**Version:** 2.1.0  
**Last Updated:** December 9, 2026  
**Core USP:** **Neighborhood Jobs** — Connecting Local Professionals with Nearby Workplaces by Real Commute Distance, Verified Availability, and AI Intake

---

## Table of Contents
1. [The Big Idea: Neighborhood Jobs (Our Core USP)](#1-the-big-idea-neighborhood-jobs-our-core-usp)
2. [Color Theme, Typography & Design Philosophy](#2-color-theme-typography--design-philosophy)
3. [How Hirexo Works (Visual Flow Diagrams)](#3-how-hirexo-works-visual-flow-diagrams)
4. [Complete Feature Guide (For Everyone)](#4-complete-feature-guide-for-everyone)
   - [For Candidates](#41-for-candidates-finding-neighborhood-jobs)
   - [For Recruiters & Hiring Teams](#42-for-recruiters--local-hiring-teams)
   - [For Platform Administrators](#43-for-platform-administrators)
   - [Cross-Platform Smart & Sync Features](#44-cross-platform-features)
5. [Candidate Trust Score Explained (0–100)](#5-candidate-trust-score-explained-0100)
6. [Technology Stack, Database & Security (Behind the Scenes)](#6-technology-stack-database--security)
7. [How Hirexo Goes Live (Deployment Checklist)](#7-how-hirexo-goes-live-deployment-checklist)

---

## 1. The Big Idea: Neighborhood Jobs (Our Core USP)

### The Problem We Solve
Traditional job portals treat every city like a single flat pin—sending professionals into 2-hour cross-town commutes while great teams a few kilometers away struggle to find ready local talent:

1. **Commute guesswork wastes everyone's time:** Candidates apply to jobs that look close on paper but take 90 minutes in traffic, leading to late-stage drop-offs and offer declines.
2. **Local neighborhood opportunities stay hidden:** Great engineering, product, and operations roles inside nearby tech hubs (e.g., *Indiranagar, Koramangala, Whitefield, BKC, HITEC City*) get buried inside generic national feeds.
3. **Stale availability & unverified readiness:** Recruiters lose weeks chasing profiles whose Notice Period, Last Working Day (LWD), or separation status hasn't been updated in months.

### Hirexo's Solution (Built Around Neighborhood Jobs)
Hirexo puts **hyper-local neighborhood matching** right upfront across the landing page, candidate navigation (`Discover` + `Neighborhood`), and recruiter talent search:

1. **Neighborhood Jobs & Live Commute Explorer (Primary USP):** Hirexo detects the candidate's area via geolocation or quick hub selection, draws interactive **5–40 km commute rings** on Google Maps / Leaflet, computes travel time across **Walk, Bike, Car, and Public Transit**, and uses **Gemini Maps Grounding** to highlight nearby metro stations, lunch spots, and commute corridors—ranking every job by both **skill match and commute proximity**.
2. **Weekly 7-Day Availability Freshness Guarantee:** A front-end browser scheduler and an automated backend email engine prompt candidates every **7 days** to confirm their Notice Period and Last Working Day, keeping local recruiter pipelines accurate.
3. **AI Resume Intake, Layoff Verification & Trust Score (0–100):** Candidates can auto-sync their profile from any resume in seconds and optionally verify layoff/severance documentation to boost their **Trust Score**, while recruiters can dictate complete job posts hands-free using **"MIKE"** and filter both nearby talent and immediate-joiner MNC alumni.

---

## 2. Color Theme, Typography & Design Philosophy

### The Design Idea: *"Local Clarity Meets Executive Trust"*
Most job boards suffer from loud gradients, cluttered pill badges, or sterile spreadsheet styling. Hirexo is designed like a **modern city-and-career editorial publication**—warm enough for neighborhood discovery, yet structured enough for fast enterprise hiring:

* **Logo-Matched Cyan, Cobalt Blue & Violet (`#0369A1` / `#2563EB` / `#7C3AED`):** Mirrors the Hirexo scanner logo mark—pairing a crisp Cobalt Blue primary (`#2563EB`) with Sky Cyan (`#0369A1` light / `#22D3EE` dark) and Violet (`#7C3AED` light / `#A78BFA` dark) accents across gradients, Match Rings, and active states.
* **Comfortable Paper Surfaces (`#F4F7FB` Light / `#070D19` Dark):** Light Mode pairs an ice-tinted paper canvas (`#F4F7FB`) with subtle ambient gradients (`paper-grain`) and crisp white cards (`#FFFFFF`). Dark Mode transitions cleanly to deep midnight navy (`#070D19`) with elevated slate cards (`#0E1729`) for comfortable day-and-night browsing.
* **Disciplined Semantic Color:** Status colors are never decorative—**Emerald** marks *Immediate Joiner / Verified Availability*, **Warm Amber** marks *7-Day Check-In Due*, and **Crimson** marks *Errors / Declines*.
* **Zero Clutter & Single-Line Navigation:** Clean, simple plain-English copy, generous whitespace, crisp `1px` hairline borders, and balanced editorial headings.

### Complete Color Palette

| Role | Light Mode Hex | Dark Mode Hex | Meaning & Where It Appears |
| :--- | :--- | :--- | :--- |
| **Primary Brand (Cobalt Blue)** | `#2563EB` *(Hover `#1D4ED8`)* | `#2563EB` *(Hover `#3B82F6`)* | Primary buttons, active navigation underlines, Match & Trust rings |
| **Primary Gradient** | `#0284C7 -> #2563EB -> #7C3AED` | `#0891B2 -> #2563EB -> #7C3AED` | Hero highlights, scan-line gradients, primary CTAs matching the Hirexo logo |
| **Primary Soft Tint** | `#E0ECFF` | `#172554` | Active workspace tabs, selected role cards, subtle highlights |
| **Cyan Accent** | `#0369A1` *(Soft `#E0F2FE`)* | `#22D3EE` *(Soft `#083344`)* | Commute distance labels (`km`), map rings, AI insight eyebrows, `NEIGHBORHOOD JOBS` mark |
| **Violet Secondary Accent** | `#7C3AED` *(Soft `#F3E8FF`)* | `#A78BFA` *(Soft `#2E1065`)* | Gradient end-stops, Auto-Mic highlight, secondary badges |
| **Page Background Canvas** | `#F4F7FB` | `#070D19` | Main application canvas with subtle radial depth (`paper-grain`) |
| **Elevated Card Surface** | `#FFFFFF` | `#0E1729` | Neighborhood job cards, map panels, candidate profiles, modals |
| **Muted Surface** | `#E8EFF8` | `#16233D` | Filter toolbars, commute mode toggles, skeleton loading placeholders |
| **Primary Ink (Text)** | `#0B1528` | `#F4F8FF` | Headlines, job titles, candidate names (verified WCAG AA/AAA contrast) |
| **Muted Ink (Secondary Text)** | `#42526E` | `#94A8C7` | Neighborhood metadata, commute summaries, helper labels |
| **Hairline Border** | `#D0DCEB` | `#233554` | Crisp `1px` card outlines and dividers |
| **Success (Emerald)** | `#047857` *(Soft `#D1FAE5`)* | `#34D399` *(Soft `#053325`)* | `Availability Confirmed`, `Immediate Joiner (0d)`, `Severance Doc Verified` |
| **Warning (Warm Amber)** | `#B45309` *(Soft `#FEF3C7`)* | `#FBBF24` *(Soft `#2D210B`)* | `Availability Check-In Due` banner, snooze reminders, overdue alerts |
| **Danger (Crimson)** | `#DC2626` *(Soft `#FEE2E2`)* | `#F87171` *(Soft `#311218`)* | Validation errors, destructive actions (`Clear`, `Remove`), rejected stage |

> **Automated Contrast Verification:** `scripts/theme.mjs` validates Light and Dark contrast ratios against WCAG AA thresholds before generating `--hg-*` design tokens.

### Typography System (3-Font Editorial Pairing)

| Font Family | Purpose | Why It Was Chosen |
| :--- | :--- | :--- |
| **`Fraunces`** *(Editorial Serif)* | Hero headlines, section headings, job titles, candidate names | Brings human warmth and neighborhood publication authority |
| **`Plus Jakarta Sans`** *(Clean Sans)* | Navigation, descriptions, form labels, chat messages, buttons | High legibility at 12px–16px across maps, cards, and pipeline tables |
| **`JetBrains Mono`** *(Tabular Monospace)* | Commute distances (`3.4 km · ~12 min`), Notice days, LWD dates, Trust Scores (`80/100`), CTC | `tabular-nums` alignment keeps metrics and dates crisp without shifting |

### Brand Mark & Motion Style
* **Logo (`HIREXO · NEIGHBORHOOD JOBS`):** Dynamically swaps between light and dark bespoke marks (`/assets/aistudio/hirexo_mark_light.png` & `hirexo_mark_dark.png`) with a matching Cyan -> Cobalt Blue -> Violet inline SVG fallback.
* **Accessible Motion:** Smooth `160ms–280ms` transitions (`motion/react`) across views, wizard steps, and modals while respecting `prefers-reduced-motion`.

---

## 3. How Hirexo Works (Visual Flow Diagrams)

### 3.1 Platform Overview
```text
+------------------------------------------------------------------------------------+
|                           HIREXO · NEIGHBORHOOD JOB PORTAL                         |
+------------------------------------------------------------------------------------+
          |                                 |                                |
          v                                 v                                v
+--------------------+           +--------------------+           +--------------------+
|     CANDIDATE      |           |     RECRUITER      |           |   PLATFORM ADMIN   |
|   (LOCAL TALENT)   |           |  (NEARBY TEAMS)    |           |    (OPERATIONS)    |
+--------------------+           +--------------------+           +--------------------+
| - Google Sign-In   |           | - Google Sign-In   |           | - Private /admin   |
| - Neighborhood Map |           | - Voice JD ("MIKE")|           |   & Google Auth    |
| - AI Resume Sync   |           | - Nearby & Ready   |           | - User & Job Audit |
| - 7-Day LWD Loop   |           |   Talent Filters   |           | - Mailer & Sheets  |
| - Layoff Trust Doc |           | - Pipeline & Slots |           | - CSV Exports      |
+--------------------+           +--------------------+           +--------------------+
          |                                 |                                |
          +---------------------------------+--------------------------------+
                                            |
                                            v
+------------------------------------------------------------------------------------+
|                   FULL-STACK SERVER (Express + Vite + WebSocket)                   |
|  - Firebase Auth + Custom Scrypt Admin Auth                                        |
|  - Gemini AI (Resume Parser, Voice JDs, Google Maps Grounding, Live Voice Coach)   |
|  - Automated 7-Day Availability Email Sweeper + Google Sheets OAuth Sync           |
+------------------------------------------------------------------------------------+
                                            |
                                            v
+------------------------------------------------------------------------------------+
|            PGlite PostgreSQL (15 Persistent Tables in .hireginie-pgdata)           |
+------------------------------------------------------------------------------------+
```

### 3.2 Candidate Journey: Neighborhood Discovery, AI Sync & 7-Day Loop
```text
[1. Candidate Signs In with Google]
        |
        +---> [Explore Neighborhood Jobs & Commute Map]
        |        '-- Auto-detect GPS / Pick Hub -> Set 5–40 km Radius ->
        |            Compare Walk / Bike / Car / Transit times ->
        |            Ask Gemini Maps Grounding about nearest metro & cafes -> Apply
        |
        +---> [Build / Sync Candidate Profile]
        |        |-- Upload / Paste / Dictate Resume (PDF, DOCX, TXT, Image)
        |        |     '-- Gemini AI extracts Employment History, Skills,
        |        |         Notice Period Days, Serving Status & Last Working Day
        |        |-- Optional GitHub Repo Import & LinkedIn Text Import
        |        '-- Layoff Verification Section (Upload / Camera / Sample / Self-Confirm)
        |              '-- Raises Candidate Trust Score up to 100/100
        |
        '---> [Live 7-Day Availability Scheduler (Active while logged in)]
                 |-- Confirmed < 7 days ago?  --> Green "Weekly Availability Verified"
                 '-- >= 7 days or missing?    --> Triggers Bell Alert + Top Banner +
                                                  Toast + Check-In Modal + Reminder Email
```

### 3.3 Recruiter Hiring & Voice Job Creation Flow
```text
[Recruiter Signs In]
        |
        +---> [Post Role via "MIKE" Voice / JD File]
        |        '-- Speak naturally or upload JD -> Gemini structures title,
        |            neighborhood coordinates, Confidential flags & screening Qs
        |
        +---> [Find Nearby & Ready Talent]
        |        '-- Filter by: City / Neighborhood | Skills | Notice (0d / <=15d / <=30d) |
        |            Previous MNC | Laid-Off Only | Weekly Verified & Trust Score
        |            --> Download PDF Dossier or Start Direct Message ("Reach Out")
        |
        '---> [Applicant Pipeline & Interviews]
                 '-- 3-Column Kanban -> Screening Mismatch & Cross-Role AI Flags ->
                     Calendar Slot Proposals -> 5-Dimension Scorecards -> Hire
```

---

## 4. Complete Feature Guide (For Everyone)

### 4.1 For Candidates (Finding Neighborhood Jobs)

1. **Neighborhood Jobs Feed & Explorer (`Discover` & `Neighborhood`)**
   * **Discover Feed:** Ranks local roles with a live **Match Ring (`0–100%`)** combining skill overlap, experience fit, and distance (`km` + estimated commute minutes), plus **Voice Search** and On-site / Hybrid / Remote filters.
   * **Neighborhood Jobs Explorer (`Neighborhood` tab):**
     * Detects your current neighborhood using browser geolocation + reverse geocoding or lets you switch local hubs (*Indiranagar, Koramangala, Whitefield, BKC, HITEC City, Bengaluru Center*).
     * Renders **5 km, 10 km, 20 km, or 40 km** radius rings on Google Maps with live route polylines and travel-time estimates for **Walk, Bike, Car, and Transit**.
     * Includes **Gemini Maps Grounding** so candidates can inspect closest metro/bus corridors, cafes, coworking spots, and traffic patterns around any workplace before applying.

2. **AI Resume Scanner & Profile Sync (`Profile` & `Builder`)**
   * Upload a resume (`PDF`, `DOCX`, `TXT`, `MD`, or image), paste resume text, or dictate via the **Auto Mic** button.
   * Automatically extracts **employment history** (role, company, period, summary), **skills**, education, projects, and **notice period / Last Working Day** details (*Immediate Joiner*, *Serving Notice*, exact LWD date).
   * Supports **Merge** (preserve existing profile edits) or **Replace**, with per-section checkboxes before saving.

3. **7-Day Last Working Day (LWD) Scheduler & Check-In Modal**
   * Monitors `availabilityConfirmedAt` continuously in the browser and wakes on tab focus.
   * When an update is older than **7 days** (or unconfirmed), candidates receive an actionable **toast**, a **Header Notification Bell alert**, a dismissible **top banner** (with **Snooze 12h**), and the **Confirm Your Last Working Day** modal with one-click *Immediate Joiner* vs. *Serving Notice* presets.

4. **Layoff Verification & Trust Score (`Candidate Profile`)**
   * Candidates impacted by layoffs can verify separation status via **File Upload** (`PNG/JPG/WEBP/PDF` with auto-compression), **Device Camera Capture**, a **Generated Sample Notice Placeholder**, or **Quick Self-Confirmation** (`+20` Trust Score points).

5. **GitHub/LinkedIn Importers, Applications & PDF Export**
   * Import public GitHub repos (`/api/github/:username`), track application stages (`Applied` -> `Hired`), pick proposed interview slots, and export a formatted **PDF Dossier** (`jsPDF`).

---

### 4.2 For Recruiters & Local Hiring Teams

1. **Hands-Free Voice Role Creator ("MIKE") & Smart Job Wizard**
   * Record natural voice requirements until stopped or upload an existing JD file; Gemini extracts structured job details, coordinates, skills, screening questions, and **Confidential Hiring** flags (`hideCompany`, `hideDesignation`, `hideBudget`).

2. **Find Nearby & Ready Talent Directory**
   * Search local candidates by **city/neighborhood keywords**, skills, minimum experience, **Notice Period** (`0d Immediate`, `<= 15d`, `<= 30d`, `<= 60d`), previous MNC employer, or **`Show Laid-Off MNC Candidates Only`**—or upload a JD file to auto-fill search filters.
   * Every candidate card displays location, notice readiness, `LWD` + weekly freshness timestamp, **Candidate Trust Score (`0–100`)**, and one-click **PDF Profile** or **Reach Out** messaging.

3. **3-Column Applicant Pipeline, Interview Calendar & Scorecards**
   * Manage applicants across **Applied / Screening**, **Shortlisted / Interview**, and **Offer / Hired** with automated **Must-Have Screening Alerts** and **Cross-Role AI Recommendations**.
   * Propose calendar slots, run side-by-side comparisons, and record **1–5 Panel Scorecards** (*Overall, Technical, Problem Solving, Communication, Ownership*).

4. **Company Profile, Posting Credits & Quick Inbox**
   * Manage verified company details, track posting credit balances, and message candidates directly in the slide-over **Quick Inbox Drawer**.

---

### 4.3 For Platform Administrators

1. **Private Admin Authentication (`/admin` + Authorized Google Sign-In)**
   * Public `/` shows only Candidate & Recruiter sign-in with no visible Admin Sign-In option. Admins sign in either via the private **`/admin`** URL using `amreen.fatima@hireginie.com` and their password, or via Google Sign-In with an authorized admin email.
2. **Platform Analytics & Google Sheets Sync (`Admin Overview`)**
   * Hosts platform-wide **Hiring & Interview Analytics** (filterable by job) and **Two-Way Google Sheets Sync** (`spreadsheets` scope to push/pull `Jobs`, `Candidates`, and `Applications`), keeping the Recruiter Dashboard clean and uncluttered.
3. **Weekly Email Reminder Operations**
   * Monitor candidates due for a 7-day Notice/LWD check-in, toggle automated alerts, trigger an immediate sweep (**Run Weekly Reminder Check Now**), and audit `email_logs`.
4. **Full Workspace Governance & Data Export**
   * Activate/suspend accounts, switch workspace roles in Demo Mode, grant recruiter credits, moderate jobs, resolve support tickets, review immutable `audit_logs`, and download any table as **CSV**.

---

### 4.4 Cross-Platform Features

* **Floating Role-Scoped AI Assistant & Live Voice Coach:** Fast / Balanced / Deep chat modes plus real-time WebSocket voice guidance (`/ws/live`), strictly scoped to the signed-in user's data.
* **Persistent Light & Dark Theme Switcher:** Available on the landing header and every workspace top bar.

---

## 5. Candidate Trust Score Explained (0–100)

Calculated identically on browser and server (`src/lib/trustScore.ts`):

| Verification Signal | Max Points | How Candidates Earn Full Points |
| :--- | :---: | :--- |
| **Verified Contact Details** | **+10** | Email address and mobile number saved on profile |
| **Career & Public Profile Links** | **+10** | At least one employment history entry, LinkedIn URL, or GitHub username |
| **7-Day LWD & Notice Confirmation** | **+25** | Notice Period & Last Working Day confirmed within the last 7 days *(+10 if older than 7 days)* |
| **Layoff / Former Employer Context** | **+15** | Marked as impacted by layoff **and** former employer/MNC name provided *(+8 if partial)* |
| **Severance Documentation** | **+40** | Severance notice uploaded, captured via camera, or placeholder attached *(+20 if self-confirmed without document)* |
| **Maximum Trust Score** | **100** | **Tiers:** `85–100` = *Verified MNC Talent* · `60–84` = *Confirmed* · `35–59` = *Standard* · `0–34` = *Incomplete* |

---

## 6. Technology Stack, Database & Security

### Technology Stack

| Layer | Technology | What It Does |
| :--- | :--- | :--- |
| **Frontend UI** | React 19 + TypeScript + Vite 8 | Fast, modular Single-Page Application |
| **Styling & Motion** | Tailwind CSS v4 + Motion (`motion/react`) | Responsive layout, semantic Light/Dark CSS tokens, accessible motion |
| **Icons & PDFs** | Lucide React + `jsPDF` | Crisp UI icons and client-side PDF dossier exports |
| **Maps & Geolocation** | Google Maps (`@vis.gl/react-google-maps`) + Leaflet | Neighborhood radius rings, geolocation, route lines, and travel times |
| **Backend Server** | Node.js + Express 4 + WebSocket (`ws`) | Serves API routes (`/api/*`), RPC engine (`/api/rpc`), and Live Voice proxy (`/ws/live`) on port `3000` |
| **AI Engine** | Google `@google/genai` SDK | `gemini-4-hydrogen` (resume/JD parsing, role creation, assistant), `gemini-3.1-flash-lite` (audio transcription & fast fallback), `gemini-3.8-live` (real-time voice) |
| **Authentication** | Firebase Auth + Firebase Admin + Custom `scrypt` Admin Auth | Google OAuth login, server-verified Bearer tokens, and secure admin credentials |
| **Email Scheduler** | `nodemailer` + Background Timer | Automated 7-day Notice/LWD reminder emails (SMTP when configured, with database logging fallback) |
| **Google Workspace Sync** | Google Sheets REST API v4 | User-authorized two-way spreadsheet backup & editing |
| **Database & ORM** | PGlite (`@electric-sql/pglite`) + Drizzle ORM | Embedded PostgreSQL database in `.hireginie-pgdata/` with automatic recovery and PostgreSQL compatibility |

### Database Structure (15 Tables)
1. `users` — Account identity, role (`candidate`, `recruiter`, `admin`), status
2. `companies` — Hiring organizations and headquarters details
3. `candidate_profiles` — Resume fields, skills, experience, CTC, `city`, `is_laid_off`, `previous_mnc`, `notice_period_days`, `last_working_day`, `availability_confirmed_at`, `severance_doc_status`, `severance_doc_name`, `severance_doc_data_url`, `trust_score`
4. `jobs` — Neighborhood job listings, coordinates (`lat`/`lng`), work mode, confidentiality flags, screening questions
5. `applications` — Pipeline stages, screening answers, recruiter notes & tags
6. `interviews` — Proposed slots, candidate preferences, confirmed times, panel scorecards
7. `saved_jobs` — Candidate bookmarked neighborhood roles
8. `threads` & `messages` — Recruiter-candidate chat conversations
9. `notifications` — In-app bell alerts (including 7-day LWD prompts)
10. `support_queries` — Helpdesk tickets & admin replies
11. `credits` — Recruiter premium posting credit balances
12. `audit_logs` — Immutable security and activity audit trail
13. `settings` — Platform flags (`demo_mode`, `assistant_enabled`, `email_alerts_enabled`, `admin_emails`, `admin_password_hash`)
14. `email_logs` — History of every automated or manual 7-day reminder email

### Built-In Security Safeguards
* **Server-Only Secrets:** `GEMINI_API_KEY`, SMTP passwords, and `ADMIN_SESSION_SECRET` stay strictly on the server.
* **Parameterized Queries:** All database operations use Drizzle ORM parameterized statements.
* **Strict Ownership & Role Checks:** Every API endpoint and WebSocket connection verifies user identity and record ownership server-side.
* **Memory-Only Tokens:** Admin session tokens and Google Sheets OAuth tokens stay strictly in browser memory (never saved to `localStorage`).

---

## 7. How Hirexo Goes Live on a `.ai` Domain (Deployment Checklist)

1. **Build & Verify:**
   ```bash
   npm install
   npm run build     # Bundles optimized website & static assets into /dist
   npm run lint      # Runs TypeScript type verification (tsc --noEmit)
   ```
2. **Configure Custom `.ai` Domain & Environment Variables:**
   * `NODE_ENV=production` — Serves compiled static files from `/dist` via Express on port `3000`.
   * `APP_URL=https://hirexo.ai` *(replace with your `.ai` domain)* — Dynamically sets `<link rel="canonical">`, OpenGraph `og:url`, `og:image`, `/sitemap.xml`, `/robots.txt`, and links inside candidate reminder emails.
   * `GEMINI_API_KEY` — Powers AI Resume Sync, Voice Role Creator ("MIKE"), Maps Grounding, and Live Coach.
   * `ADMIN_PASSWORD` & `ADMIN_SESSION_SECRET` *(optional)* — Locks Admin credentials via environment secret (`/admin`).
   * `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` *(optional)* — Sends live outbound 7-day reminder emails.
   * `VITE_GOOGLE_MAPS_API_KEY` *(optional)* — Enables interactive Google Maps tiles alongside Leaflet maps.
3. **DNS, HTTPS & Reverse Proxy (for your `.ai` domain):**
   * Point your `.ai` apex/root (`A` record or `ALIAS`) and `www` (`CNAME`) to your host/load balancer with TLS/HTTPS termination (`https://yourdomain.ai` -> `http://localhost:3000`).
   * Express sets `trust proxy = 1`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `/robots.txt`, and `/sitemap.xml` automatically.
4. **Authorize Your `.ai` Domain for Sign-In:**
   * Add both `yourdomain.ai` and `www.yourdomain.ai` under **Firebase Console -> Authentication -> Settings -> Authorized domains**.
   * Add the domain to **Google Cloud Console -> OAuth Consent Screen -> Authorized domains** so Google Sign-In and Google Sheets sync work without warnings.
5. **Database Scaling (Optional):** Mount a persistent volume to `.hireginie-pgdata/` or switch `src/db/index.ts` from `drizzle-orm/pglite` to `drizzle-orm/node-postgres` (`pg` is pre-installed) for external managed Cloud SQL / PostgreSQL.
6. **Start & Verify Live Website Endpoints:**
   ```bash
   NODE_ENV=production npm start
   ```
   * `GET /api/health` -> `{"ok":true,"data":{"service":"Hirexo","version":"2.0.0"}}`
   * `GET /api/public/landing` -> live neighborhood jobs & hub counts
   * `GET /sitemap.xml` & `GET /robots.txt` -> domain-exact XML sitemap & crawler rules

