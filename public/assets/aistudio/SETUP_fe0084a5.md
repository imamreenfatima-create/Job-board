# Hireginie backend — deployment guide

Hireginie is a React single-page app backed by one Google Apps Script web app,
one Google Spreadsheet and one Google Drive folder. There is no separate server
to run and no database to provision.

This guide takes you from an empty Google account to a live backend the
frontend can talk to, then covers quotas, security and troubleshooting.

---

## 1. Architecture

```
Browser (React SPA)
   │  POST text/plain  { action, token, payload }
   ▼
Apps Script web app  ──►  Spreadsheet (15 tables, one tab each)
   │                  └─►  Drive folder (Resumes, Logos, Attachments)
   │                  └─►  Google OAuth JWKS / tokeninfo
   │                  └─►  Optional LLM (Gemini or Claude)
   ▼
{ ok, data, error }
```

* Every request is `POST` with `Content-Type: text/plain;charset=utf-8` and a
  JSON body `{ action, token, payload }`.
* Every response is JSON `{ ok: boolean, data?: any, error?: string }`.
* `doGet` returns a health payload: `{ ok: true, data: { service: "Hireginie",
  version: "1.0.0" } }`.

### Why the browser never holds Google credentials

The web app is deployed **Execute as me** with access **Anyone**. The browser
only ever receives:

1. a short-lived Google ID token from Google Identity Services, which it sends
   to the backend for verification, and
2. a Hireginie session token signed by the backend.

The spreadsheet, Drive and mail scopes live on the Apps Script deployment, not
in the bundle. Nothing in the frontend can read the spreadsheet directly, and
the `SESSION_SECRET`, `GEMINI_API_KEY` and OAuth client secret (not used here)
never leave Script Properties. A user who opens DevTools sees only their own
session token, which is revocable and expires after 30 days.

### Files

| File | Responsibility |
| --- | --- |
| `Code.gs` | `doPost`/`doGet`, action registry, script lock, rate limit, cache and crypto helpers |
| `Auth.gs` | Google ID token verification, sessions, `auth.*`, `me.*`, `profile.*` |
| `Sheets.gs` | Table schema, header-driven reads/writes, cache invalidation |
| `Jobs.gs` | `jobs.*`, `saved.*`, `nearby.search`, match score |
| `Applications.gs` | `applications.*`, `talent.*` |
| `Messaging.gs` | `threads.*`, `messages.*`, `notifications.*` |
| `Admin.gs` | `admin.*`, `queries.*`, `company.*`, `recruiter.stats` |
| `Ai.gs` | LLM calls, assistant, resume parsing, job copy, GitHub import |
| `Setup.gs` | `initSheets()`, `seedDemoData()`, Drive upload/serve |
| `appsscript.json` | Runtime, timezone, web app access, OAuth scopes |

---

## 2. Before you start

* A Google account that will own the spreadsheet, the Drive folder and the
  Apps Script project. Use a dedicated account (for example
  `ops@yourdomain.com`) rather than a personal one.
* A blank Google Spreadsheet.
* The frontend repository, with Node and pnpm installed.
* A Google Cloud project where you can create an OAuth client ID.

---

## 3. Create the spreadsheet

1. Open <https://sheets.new> and rename it `Hireginie DB`.
2. Copy the spreadsheet id from the URL:

   ```
   https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit
                                          └──────── SPREADSHEET_ID ────────┘
   ```

3. Leave the spreadsheet private. The Apps Script deployment reads it as you;
   nobody else needs access.

You do not need to create any tabs by hand. `initSheets()` does that in step 6.

---

## 4. Create the Apps Script project

1. Open <https://script.google.com> → **New project**.
2. Rename the project `Hireginie API`.
3. For each file below, click **Files + → Script**, name it exactly as shown
   (Apps Script adds the `.gs` extension), and paste the contents:

   `Code`, `Auth`, `Sheets`, `Jobs`, `Applications`, `Messaging`, `Admin`,
   `Ai`, `Setup`.

   The order does not matter: all files share one global scope.

4. Open **Project Settings** and tick **Show `appsscript.json` manifest file in
   editor**. Open the manifest and replace it with the contents of
   `apps-script/appsscript.json`:

   ```json
   {
     "timeZone": "Asia/Kolkata",
     "dependencies": {},
     "exceptionLogging": "STACKDRIVER",
     "runtimeVersion": "V8",
     "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" },
     "oauthScopes": [
       "https://www.googleapis.com/auth/spreadsheets",
       "https://www.googleapis.com/auth/drive",
       "https://www.googleapis.com/auth/script.external_request",
       "https://www.googleapis.com/auth/script.send_mail",
       "https://www.googleapis.com/auth/userinfo.email"
     ]
   }
   ```

5. Save the project.

---

## 5. Set Script Properties

**Project Settings → Script Properties → Add script property.**

| Property | Required | Value |
| --- | --- | --- |
| `SPREADSHEET_ID` | Yes | The id from step 3. |
| `SESSION_SECRET` | Yes | A random string of at least 40 characters. See below. |
| `GOOGLE_CLIENT_ID` | Yes for Google sign-in | The OAuth **Web application** client id from step 9. |
| `LLM_PROVIDER` | No | `gemini` (default) or `claude`. |
| `GEMINI_API_KEY` | No | Enables the assistant, resume parsing and job copy. |
| `CLAUDE_API_KEY` | No | Alternative provider. |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.5-flash`. |
| `CLAUDE_MODEL` | No | Defaults to `claude-3-5-sonnet-latest`. |
| `ADMIN_EMAILS` | No | Comma-separated emails copied into the `admin_emails` setting by `initSheets()`. |
| `APP_URL` | No | Public frontend URL, used to build links in email alerts. |
| `ALLOW_EMAIL_ONLY_LOGIN` | No | `true` only for the compatibility mode described in step 9. Default `false`. |

Generate `SESSION_SECRET` with any of these:

```bash
openssl rand -hex 32
# or
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Changing `SESSION_SECRET` invalidates every existing session immediately.

`initSheets()` also writes these ids back into Script Properties after it
creates the folders: `DRIVE_FOLDER_ID`, `RESUMES_FOLDER_ID`,
`LOGOS_FOLDER_ID`, `ATTACHMENTS_FOLDER_ID`. Do not set them by hand.

---

## 6. Initialise the spreadsheet

1. In the editor, select the function `initSheets` and click **Run**.
2. Google asks for authorisation the first time. Review the scopes (Sheets,
   Drive, external requests, mail, email address) and allow them.
3. Open **Executions** or the log. You should see:

   ```
   Hireginie initialised. Tables: 15. Drive root: …, resumes: …, logos: …, attachments: …
   ```

4. Check the spreadsheet. It now has one tab per table, each with a bold header
   row and a frozen first row:

   `Users`, `Companies`, `CandidateProfiles`, `Jobs`, `Applications`,
   `SavedJobs`, `Threads`, `Messages`, `Notifications`, `Queries`, `Credits`,
   `AuditLog`, `GeoCache`, `Settings`, `Sessions`.

5. Check Drive. A folder `Hireginie` exists with `Resumes`, `Logos` and
   `Attachments` inside it.

6. Open the `Settings` tab and confirm the defaults:

   | key | value |
   | --- | --- |
   | `admin_emails` | your admin email(s), comma separated |
   | `demo_mode` | `false` |
   | `premium_credits_default` | `5` |
   | `assistant_enabled` | `true` |
   | `email_alerts_enabled` | `false` |
   | `llm_provider` | `gemini` |

   **Set `admin_emails` before your first sign-in.** Any Google account whose
   email is in this list is promoted to `admin` on login. If the list is empty,
   nobody can reach the admin console.

7. Optional: load demo data. In the editor, run `seedDemoData`. It is
   idempotent — it refuses to run when `Users` already has rows. To wipe and
   reseed from the admin console, call `admin.reset` with `{ "force": true }`.

`initSheets()` is safe to run again. It creates missing tabs, appends missing
columns to existing headers and only writes settings that do not exist yet.

---

## 7. Deploy the web app

1. **Deploy → New deployment**.
2. Select type **Web app**.
3. Fill in:

   | Field | Value |
   | --- | --- |
   | Description | `Hireginie API v1` |
   | Execute as | **Me** (`USER_DEPLOYING`) |
   | Who has access | **Anyone** (`ANYONE_ANONYMOUS`) |

4. Click **Deploy** and copy the **Web app URL**. It ends in `/exec`:

   ```
   https://script.google.com/macros/s/AKfycb.../exec
   ```

5. Open the URL in a browser. You should see:

   ```json
   {"ok":true,"data":{"service":"Hireginie","version":"1.0.0"}}
   ```

Use the `/exec` URL, never the `/dev` URL. `/dev` requires a Google session and
will fail from the browser with a 401.

After changing any `.gs` file you must publish a new version:
**Deploy → Manage deployments → edit the existing deployment → Version: New
version → Deploy**. The `/exec` URL stays the same.

---

## 8. Point the frontend at the backend

The frontend reads two environment variables at build time.

Create or edit `.env` in the repository root:

```bash
VITE_API_URL=https://script.google.com/macros/s/AKfycb.../exec
VITE_GOOGLE_CLIENT_ID=1234567890-abcdef.apps.googleusercontent.com
```

Then rebuild and redeploy the site:

```bash
pnpm install
pnpm build
```

`VITE_API_URL` is read once by `src/lib/api.ts`. With it set, every
`call(action, payload)` becomes a `POST` to the Apps Script URL. With it empty
or missing, the same action contract is served by the in-browser demo engine
(`src/lib/demoBackend.ts`), which keeps its data in `localStorage`. That is why
the app is fully explorable with no backend at all — and why a missing
`VITE_API_URL` looks like "my changes disappeared": you are editing the demo
database, not the spreadsheet.

Vite inlines environment variables at build time. Restart `pnpm dev` after
editing `.env`, and rebuild the production bundle; changing `.env` on the host
without a rebuild has no effect.

---

## 9. Configure Google OAuth

1. Open <https://console.cloud.google.com/apis/credentials>.
2. Select (or create) a project.
3. **Create credentials → OAuth client ID**.
4. Application type: **Web application**.
5. Name: `Hireginie web`.
6. **Authorised JavaScript origins** — add every origin that serves the app,
   with scheme and no trailing slash:

   ```
   http://localhost:5173
   https://your-site.netlify.app
   ```

   Add your custom domain too if you have one. You do **not** need an
   authorised redirect URI: the Google Identity Services button returns a
   credential directly to the page.
7. Create, then copy the client id.
8. Put the same value in two places:
   * the frontend `.env` as `VITE_GOOGLE_CLIENT_ID`, then rebuild;
   * the Apps Script Script Property `GOOGLE_CLIENT_ID`.

The backend checks that the token's `aud` claim equals `GOOGLE_CLIENT_ID`, so a
mismatch produces "Google sign-in could not be verified."

### Compatibility note for the current frontend build

`src/pages/Login.tsx` decodes the Google credential in the browser and sends
`{ email, name, picture, emailVerified: true }` to `auth.login`. It does not
send the raw `credential`. The backend verifies a real Google ID token when one
is present and rejects an unverified email by default, because accepting a bare
email would let anyone sign in as anyone.

You have two options:

* **Recommended:** send the credential. In `Login.tsx`, change the
  `signInWithGoogle` call to include `credential: res.credential` (the backend
  accepts `credential` or `idToken` and verifies the RS256 signature against
  Google's JWKS, plus `aud`, `iss`, `exp` and `email_verified`).
* **Pilot only:** set the Script Property `ALLOW_EMAIL_ONLY_LOGIN=true`. The
  backend then accepts the email the client sends. This is convenient for a
  private pilot but it is impersonation-prone: anyone who knows an email can
  sign in as that user. Turn it off before you open the app to the public.

---

## 10. First sign-in, roles and demo mode

1. Open the frontend and sign in with the Google account listed in
   `admin_emails`. The backend creates the user with status `onboarding`,
   promotes the role to `admin` and returns `needsOnboarding: true`.
2. Complete onboarding. Candidates get a `CandidateProfiles` row; recruiters
   get a `Companies` row and `premium_credits_default` credits.
3. Every later login re-checks the `Users` row. A suspended user is rejected on
   the next request, even with a valid token.

**Demo mode.** `auth.login` also accepts `{ demoRole: "candidate" | "recruiter"
| "admin" }`, but only when the `demo_mode` setting is `true`. It signs in as
the first active user with that role. Leave `demo_mode` at `false` in
production: with it on, anyone can sign in as your first admin.

---

## 11. Quotas and limits

Google's published limits for consumer (`@gmail.com`) accounts. Workspace
accounts get higher limits; check
<https://developers.google.com/apps-script/guides/services/quotas>.

| Resource | Consumer limit | What it means here |
| --- | --- | --- |
| Script runtime | 6 minutes per execution | One request must finish in 6 minutes. Every handler is a single pass over a few tabs, so this is not close. |
| Simultaneous executions | 30 per user | Requests queue on the script lock rather than corrupting rows. |
| URL Fetch calls | 20,000 per day | Google JWKS (cached 1 hour), tokeninfo fallback, GitHub import, LLM calls. |
| Triggers | 20 per user per script | None are required by this backend. |
| Spreadsheet size | 10 million cells | At roughly 20 columns, that is about 500,000 rows across all tabs. |
| Drive storage | 15 GB shared with Gmail and Photos | Resumes and attachments are capped at 5 MB each. |
| MailApp recipients | 100 per day | Only used when `email_alerts_enabled` is `true`. |
| CacheService | 100 KB per key, 6 hours max TTL | Large job lists are not cached; the cache write is skipped above 90 KB. |
| Script Properties | 500 KB total | Only ids, keys and secrets are stored. |
| Lock wait | 20 seconds in this code | A write that cannot get the lock returns "The server is busy right now." |

**Design target:** a few thousand users and tens of thousands of rows. That
fits comfortably inside the spreadsheet and runtime limits. Beyond roughly
50,000 rows in `Applications` or `Messages`, move those two tables to a real
database; the action contract does not change.

### Mitigations already in the code

* **Caching.** Settings 60 s, company list 60 s, the anonymous default job list
  30 s, session validity 5 minutes, Google signing keys 1 hour. Writes bump a
  cache generation so stale entries are never served after a change.
* **Batching.** Every read is one `getValues()` per tab; every multi-row write
  is one `setValues()`. Nothing writes cell by cell.
* **Per-request memo.** A tab read twice in one request is read from memory the
  second time.
* **Script lock.** Every write action runs under `LockService.getScriptLock()`
  with a 20 s wait, so two applications cannot claim the same row.
* **Rate limiting.** 60 requests per minute per signed-in user, 300 per minute
  for anonymous traffic, counted in `CacheService`.
* **Soft deletes.** Jobs close (`status = closed`), users suspend
  (`status = suspended`). Only `SavedJobs` rows are physically removed, because
  unsaving must remove the join row.
* **Pagination.** `jobs.list` returns pages of 12 by default and never more
  than 100. `admin.data.tables` caps each table at 500 rows.
* **Throttled presence.** `lastSeenAt` is written at most once every five
  minutes per user.

---

## 12. Security notes

**Identity.** `auth.login` verifies a Google ID token: RS256 signature against
Google's JWKS (`https://www.googleapis.com/oauth2/v3/certs`, cached), `iss`,
`aud === GOOGLE_CLIENT_ID`, `exp` in the future and `email_verified === true`.
If local verification is unavailable it falls back to Google's `tokeninfo`
endpoint, which performs the same checks server-side. The client is never
trusted for identity.

**Sessions.** The session token is `base64url(payload).HMAC-SHA256(payload,
SESSION_SECRET)`, valid for 30 days. The payload carries the user id, expiry and
a session id. A `Sessions` row stores the token hash and a `revokedAt` column,
so logout revokes immediately. Every request re-reads the user and rejects a
missing or suspended account.

**Roles.** The role always comes from the `Users` tab. Emails in the
`admin_emails` setting are promoted to admin on login. The action registry
declares a minimum role per action and `requireRole_` re-checks inside each
handler.

**Ownership.** Recruiters can only read and edit their own jobs, applicants and
threads; candidates can only read and withdraw their own applications and
profiles. Admins can read everything but cannot change their own role or
status, which prevents an accidental lockout.

**Files.** `serveFile_` allows a file only for the candidate who owns the
resume, the recruiter of a job that candidate applied to, a participant of the
thread that carries the attachment, or an admin. Uploads are limited to PDF,
DOCX, TXT, PNG and JPG and 5 MB.

**Audit.** Every mutation writes an `AuditLog` row with actor, action, entity,
entity id and a short detail. Admin mutations are all covered.

**Rate limiting.** Per-user counters in `CacheService` blunt scripted abuse.
This is not a substitute for a WAF, but it stops accidental loops and trivial
scraping.

**Secrets.** `SESSION_SECRET`, `GOOGLE_CLIENT_ID`, `GEMINI_API_KEY` and
`CLAUDE_API_KEY` live in Script Properties. They are never returned by any
action. `admin.settings.get` returns the `Settings` tab, which contains no
secrets — keep it that way.

**Spreadsheet access.** Keep the spreadsheet private to the owning account.
Sharing it with editors gives them direct write access that bypasses every
check in this backend.

---

## 13. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| Browser console shows a CORS error | The request is not a simple `text/plain` POST, or the deployment is not public | Keep `Content-Type: text/plain;charset=utf-8` (the frontend already does). Confirm **Who has access: Anyone** and that you are using `/exec`. |
| `401` or an HTML Google sign-in page instead of JSON | The deployment is not `ANYONE_ANONYMOUS`, or you opened `/dev` | Redeploy with access **Anyone** and use the `/exec` URL. |
| "Authorization required" in the editor | Scopes changed after the last authorisation | Run any function (for example `doGet`) from the editor and approve the prompt. |
| `{"ok":false,"error":"The backend is not configured…"}` | `SPREADSHEET_ID` is missing | Add it in Script Properties. |
| "Could not open the spreadsheet" | Wrong id, or the script account has no access | Copy the id again from the sheet URL; make sure the sheet is owned by the deploying account. |
| "Google sign-in could not be verified" | `GOOGLE_CLIENT_ID` missing or different from `VITE_GOOGLE_CLIENT_ID`; or the client sent only an email | Set both to the same client id. For the current build see the compatibility note in step 9. |
| "This account is suspended. Contact the admin." | `Users.status = suspended` | An admin can set the status back to `active` from the Users screen. |
| "Your session has expired. Please sign in again." | Token older than 30 days, revoked, or `SESSION_SECRET` changed | Sign in again. |
| Settings or job list changes take up to a minute | Cache TTL (60 s settings, 30 s job list) | Wait, or run `clearCaches` from the editor. |
| "The server is busy right now." | The script lock was not free within 20 s | Retry. If it repeats, look for a slow write in **Executions**. |
| "You are sending requests too quickly." | More than 60 requests in a minute for one user | Wait a minute. Check for a render loop calling `jobs.list`. |
| Emails are not arriving | `email_alerts_enabled` is `false`, or the daily MailApp quota is exhausted | Set the setting to `true`; check **Executions** for quota errors. |
| Assistant answers look templated | No `GEMINI_API_KEY` / `CLAUDE_API_KEY`, or the provider returned an error | Add a key. The rule-based fallback is intentional and keeps the feature usable. |
| "Unknown action: …" | Frontend and backend versions disagree | Redeploy the backend and rebuild the frontend from the same commit. |
| A new column is ignored | The header row was not updated | Add the header to the tab, then run `initSheets()` again. |
| `admin.settings.get` fails on the login page | It is admin-only by design; the login page calls it without a session | Expected. The page falls back to showing demo buttons. |

Logs live in **Apps Script → Executions** (per invocation) and in **Cloud
Logging** (`exceptionLogging: STACKDRIVER`). Unhandled errors are logged with a
stack trace and returned to the client as a generic message, so internal
details never leak.

---

## 14. Operations

**Backups.** The spreadsheet has version history (**File → Version history**).
For a hard copy, **File → Make a copy** weekly, or export each tab to CSV.

**Adding a column.** Add the header at the end of the row in the tab, add the
column to `TABLE_SCHEMA` in `Sheets.gs`, then run `initSheets()`. Reads are
header-driven, so existing rows keep working with the default value.

**Rotating secrets.** Change `SESSION_SECRET` and redeploy to sign everyone
out. Rotate `GEMINI_API_KEY` / `CLAUDE_API_KEY` in Script Properties; no
redeploy is needed for property changes.

**Clearing caches.** Run `clearCaches` from the editor after editing the
spreadsheet by hand.

**Monitoring.** Watch **Executions** for failures and duration. A request that
regularly takes more than 30 seconds means a tab has grown too large; archive
old `Messages` or `AuditLog` rows.

**Scaling past the spreadsheet.** The action contract is the seam. Replace
`Sheets.gs` with a database-backed implementation of `readTable_`,
`appendRow_`, `updateRow_` and `findRow_`; nothing above that layer changes.

## Addendum part 2 — candidate builder, theme and new API surface

### Re-theming from the logo
`src/theme/tokens.css` is generated, never hand-edited. Replace `src/assets/logo.png`
(or point `scripts/theme.mjs` at another file), then run:

```bash
npm run theme
```

The script decodes the image, extracts the dominant colour and a complementary
accent, builds a WCAG AA palette for light and dark, applies the manual overrides
in `src/theme/theme.config.json`, and rewrites `src/theme/tokens.css`. Every
component reads semantic tokens (`bg-primary`, `text-muted-foreground`, …), so no
hard-coded colours remain.

### Candidate profile builder
`/profile/build` is a three-step, skippable flow: general information with resume
autofill, GitHub and LinkedIn data, then photo and career details. Only name,
email and mobile are required to save. Progress is written after each step
(`onboardingStep`, `skippedSteps`), and the completeness ring plus the Discover
banner link back to the unfinished step. Candidates land here straight after
choosing the candidate role at onboarding.

### New sheet columns
Run `initSheets()` once after deploying — it appends any missing columns to
existing tabs without touching data.

- **Jobs**: `designation`, `hideDesignation`, `hideBudget`, `consentAccepted`,
  `consentAt`, `consentBy`, `consentVersion`, `draftStep`, `premiumCreditUsed`.
  `hideSalary` is kept in sync with `hideBudget` for older rows.
- **CandidateProfiles**: `mobile`, `photoFileId`, `noticePeriodDays`,
  `servingNotice`, `lastWorkingDay`, `onboardingStep`, `skippedSteps`,
  `autofillSources`, `githubUsername`, `linkedinUrl`.
- **Threads**: `type` (`application` or `enquiry`), `lastSenderRole`.

### New API actions
`jobs.saveDraft`, `jobs.publish`, `jobs.suggestQuestions`,
`profile.parseResume`, `profile.importGithub`, `profile.importLinkedinData`,
`profile.saveStep`, `profile.skipStep`, `profile.uploadPhoto`,
`inbox.quick`, `threads.startEnquiry`.

Every action is role-checked in `Code.gs` before its handler runs. Writes take
`LockService` through `withLock`, reads are batched per table, and hot reads are
cached. The frontend never writes to Sheets directly.

### Consent enforcement
`jobs.publish` rejects any call where `consentAccepted !== true`, so the consent
checkbox cannot be bypassed with a direct API request. `jobs.create` applies the
same rule when it is asked to create a job with `status: 'live'`. Publishing
records `consentAt`, `consentBy` and `consentVersion`.

### Drive folders
`initSheets()` now also creates a **Photos** folder and stores its id in
`PHOTOS_FOLDER_ID`. Cropped profile photos are written there and only the file id
is kept on the profile row.

### LinkedIn honesty
LinkedIn does not expose profiles to third-party apps. The UI says so, saves the
profile URL as a link, and only parses text the candidate pastes or uploads from
their own export.
