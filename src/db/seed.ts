import {
  db,
  ensureDbReady,
  executeRawSql,
  isExternalPostgresConfigured,
  queryRawRows,
  resetPgliteClient,
} from './index.ts';
import {
  applications,
  auditLogs,
  candidateProfiles,
  companies,
  credits,
  emailLogs,
  interviews,
  jobs,
  messages,
  notifications,
  savedJobs,
  settings,
  supportQueries,
  threads,
  users,
} from './schema.ts';
import { eq } from 'drizzle-orm';
import {
  formatHireginieJobDescription,
  needsJdFormatMigration,
  normalizeExistingJobDescription,
} from '../lib/jdFormat.ts';

let seedPromise: Promise<void> | null = null;
let seededChecked = false;
let tablesReady = false;

const TABLE_DDL: [string, string][] = [
  [
    'users',
    `CREATE TABLE IF NOT EXISTS users (
      id text PRIMARY KEY,
      uid text NOT NULL UNIQUE,
      email text NOT NULL,
      name text NOT NULL,
      role text NOT NULL,
      status text NOT NULL,
      avatar_url text,
      company_id text,
      created_at text NOT NULL,
      left_at text NOT NULL DEFAULT '',
      last_seen_at text NOT NULL,
      password_hash text NOT NULL DEFAULT '',
      reset_code_hash text NOT NULL DEFAULT '',
      reset_code_expires_at text NOT NULL DEFAULT '',
      reset_code_attempts integer NOT NULL DEFAULT 0
    );`,
  ],
  [
    'companies',
    `CREATE TABLE IF NOT EXISTS companies (
      id text PRIMARY KEY,
      name text NOT NULL,
      industry text NOT NULL,
      size text NOT NULL,
      website text NOT NULL,
      headquarters text NOT NULL,
      description text NOT NULL,
      logo_url text,
      verified boolean NOT NULL DEFAULT false,
      created_at text NOT NULL,
      updated_at text NOT NULL
    );`,
  ],
  [
    'candidate_profiles',
    `CREATE TABLE IF NOT EXISTS candidate_profiles (
      id text PRIMARY KEY,
      user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name text NOT NULL,
      email text NOT NULL,
      mobile text NOT NULL,
      city text NOT NULL,
      headline text NOT NULL,
      summary text NOT NULL,
      total_experience double precision NOT NULL DEFAULT 0,
      photo_file_id text,
      photo_data_url text,
      current_ctc double precision NOT NULL DEFAULT 0,
      expected_ctc double precision NOT NULL DEFAULT 0,
      notice_period_days integer NOT NULL DEFAULT 30,
      serving_notice boolean NOT NULL DEFAULT false,
      last_working_day text NOT NULL DEFAULT '',
      is_laid_off boolean NOT NULL DEFAULT false,
      previous_mnc text NOT NULL DEFAULT '',
      availability_confirmed_at text NOT NULL DEFAULT '',
      last_reminder_sent_at text NOT NULL DEFAULT '',
      severance_doc_status text NOT NULL DEFAULT 'unverified',
      severance_doc_name text NOT NULL DEFAULT '',
      severance_doc_data_url text NOT NULL DEFAULT '',
      severance_doc_source text NOT NULL DEFAULT '',
      severance_verified_at text NOT NULL DEFAULT '',
      trust_score integer NOT NULL DEFAULT 35,
      preferred_modes jsonb NOT NULL DEFAULT '[]'::jsonb,
      preferred_cities jsonb NOT NULL DEFAULT '[]'::jsonb,
      relocate boolean NOT NULL DEFAULT false,
      skills jsonb NOT NULL DEFAULT '[]'::jsonb,
      experience jsonb NOT NULL DEFAULT '[]'::jsonb,
      education jsonb NOT NULL DEFAULT '[]'::jsonb,
      projects jsonb NOT NULL DEFAULT '[]'::jsonb,
      links jsonb NOT NULL DEFAULT '[]'::jsonb,
      github_username text NOT NULL DEFAULT '',
      linkedin_url text NOT NULL DEFAULT '',
      autofill_sources jsonb NOT NULL DEFAULT '{}'::jsonb,
      onboarding_step integer NOT NULL DEFAULT 1,
      skipped_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
      completeness integer NOT NULL DEFAULT 20,
      visibility text NOT NULL DEFAULT 'public',
      created_at text NOT NULL,
      updated_at text NOT NULL
    );`,
  ],
  [
    'jobs',
    `CREATE TABLE IF NOT EXISTS jobs (
      id text PRIMARY KEY,
      recruiter_id text NOT NULL,
      company_id text NOT NULL,
      title text NOT NULL,
      designation text NOT NULL,
      hide_designation boolean NOT NULL DEFAULT false,
      company_name text NOT NULL,
      hide_company boolean NOT NULL DEFAULT false,
      function text NOT NULL,
      industry text NOT NULL,
      employment_type text NOT NULL,
      work_mode text NOT NULL,
      locations jsonb NOT NULL DEFAULT '[]'::jsonb,
      lat double precision NOT NULL,
      lng double precision NOT NULL,
      openings integer NOT NULL DEFAULT 1,
      min_exp double precision NOT NULL DEFAULT 0,
      max_exp double precision NOT NULL DEFAULT 5,
      min_salary double precision NOT NULL DEFAULT 0,
      max_salary double precision NOT NULL DEFAULT 0,
      hide_budget boolean NOT NULL DEFAULT false,
      education text NOT NULL DEFAULT '',
      skills jsonb NOT NULL DEFAULT '[]'::jsonb,
      description text NOT NULL,
      posting_type text NOT NULL DEFAULT 'standard',
      premium_credit_used boolean NOT NULL DEFAULT false,
      screening_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
      status text NOT NULL DEFAULT 'draft',
      draft_step integer NOT NULL DEFAULT 1,
      consent_accepted boolean NOT NULL DEFAULT false,
      consent_at text,
      consent_by text,
      consent_version text,
      created_at text NOT NULL,
      updated_at text NOT NULL
    );`,
  ],
  [
    'applications',
    `CREATE TABLE IF NOT EXISTS applications (
      id text PRIMARY KEY,
      job_id text NOT NULL,
      candidate_id text NOT NULL,
      recruiter_id text NOT NULL,
      stage text NOT NULL DEFAULT 'applied',
      cover_note text NOT NULL DEFAULT '',
      answers jsonb NOT NULL DEFAULT '[]'::jsonb,
      recruiter_notes text NOT NULL DEFAULT '',
      has_must_have_mismatch boolean NOT NULL DEFAULT false,
      recommended_from_job_title text,
      tags jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_at text NOT NULL,
      updated_at text NOT NULL
    );`,
  ],
  [
    'interviews',
    `CREATE TABLE IF NOT EXISTS interviews (
      id text PRIMARY KEY,
      application_id text NOT NULL,
      job_id text NOT NULL,
      candidate_id text NOT NULL,
      recruiter_id text NOT NULL,
      round_title text NOT NULL,
      format text NOT NULL DEFAULT 'video',
      duration_minutes integer NOT NULL DEFAULT 45,
      timezone text NOT NULL DEFAULT 'Asia/Kolkata (IST)',
      meeting_link text,
      location text,
      notes text NOT NULL DEFAULT '',
      proposed_slots jsonb NOT NULL DEFAULT '[]'::jsonb,
      candidate_available_slot_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
      candidate_preferred_slots jsonb NOT NULL DEFAULT '[]'::jsonb,
      candidate_availability_note text NOT NULL DEFAULT '',
      confirmed_slot jsonb,
      status text NOT NULL DEFAULT 'proposed',
      feedback jsonb,
      created_at text NOT NULL,
      updated_at text NOT NULL
    );`,
  ],
  [
    'saved_jobs',
    `CREATE TABLE IF NOT EXISTS saved_jobs (
      id text PRIMARY KEY,
      user_id text NOT NULL,
      job_id text NOT NULL,
      created_at text NOT NULL
    );`,
  ],
  [
    'threads',
    `CREATE TABLE IF NOT EXISTS threads (
      id text PRIMARY KEY,
      job_id text NOT NULL,
      candidate_id text NOT NULL,
      recruiter_id text NOT NULL,
      type text NOT NULL,
      last_message text NOT NULL,
      last_message_at text NOT NULL,
      last_sender_role text NOT NULL,
      unread_for_candidate integer NOT NULL DEFAULT 0,
      unread_for_recruiter integer NOT NULL DEFAULT 0,
      created_at text NOT NULL
    );`,
  ],
  [
    'messages',
    `CREATE TABLE IF NOT EXISTS messages (
      id text PRIMARY KEY,
      thread_id text NOT NULL,
      sender_id text NOT NULL,
      sender_name text NOT NULL,
      sender_role text NOT NULL,
      body text NOT NULL,
      attachment_name text,
      created_at text NOT NULL
    );`,
  ],
  [
    'notifications',
    `CREATE TABLE IF NOT EXISTS notifications (
      id text PRIMARY KEY,
      user_id text NOT NULL,
      title text NOT NULL,
      body text NOT NULL,
      category text NOT NULL,
      read boolean NOT NULL DEFAULT false,
      link_view text,
      created_at text NOT NULL
    );`,
  ],
  [
    'support_queries',
    `CREATE TABLE IF NOT EXISTS support_queries (
      id text PRIMARY KEY,
      user_id text NOT NULL,
      user_name text NOT NULL,
      user_email text NOT NULL,
      user_role text NOT NULL,
      subject text NOT NULL,
      category text NOT NULL,
      message text NOT NULL,
      status text NOT NULL DEFAULT 'open',
      admin_reply text,
      created_at text NOT NULL,
      updated_at text NOT NULL
    );`,
  ],
  [
    'credits',
    `CREATE TABLE IF NOT EXISTS credits (
      user_id text PRIMARY KEY,
      balance integer NOT NULL DEFAULT 0,
      updated_at text NOT NULL
    );`,
  ],
  [
    'audit_logs',
    `CREATE TABLE IF NOT EXISTS audit_logs (
      id text PRIMARY KEY,
      actor_id text NOT NULL,
      actor_email text NOT NULL,
      actor_role text NOT NULL,
      action text NOT NULL,
      entity text NOT NULL,
      entity_id text NOT NULL,
      detail text NOT NULL,
      created_at text NOT NULL
    );`,
  ],
  [
    'settings',
    `CREATE TABLE IF NOT EXISTS settings (
      id text PRIMARY KEY,
      admin_emails text NOT NULL,
      admin_password_hash text NOT NULL DEFAULT '',
      admin_mfa_q1 text NOT NULL DEFAULT '',
      admin_mfa_a1_hash text NOT NULL DEFAULT '',
      admin_mfa_q2 text NOT NULL DEFAULT '',
      admin_mfa_a2_hash text NOT NULL DEFAULT '',
      demo_mode boolean NOT NULL DEFAULT true,
      premium_credits_default integer NOT NULL DEFAULT 5,
      assistant_enabled boolean NOT NULL DEFAULT true,
      email_alerts_enabled boolean NOT NULL DEFAULT true,
      llm_provider text NOT NULL DEFAULT 'gemini'
    );`,
  ],
  [
    'email_logs',
    `CREATE TABLE IF NOT EXISTS email_logs (
      id text PRIMARY KEY,
      recipient_user_id text NOT NULL,
      recipient_email text NOT NULL,
      recipient_name text NOT NULL,
      subject text NOT NULL,
      body text NOT NULL,
      status text NOT NULL DEFAULT 'logged',
      provider text NOT NULL DEFAULT 'hireginie-mailer',
      trigger_type text NOT NULL DEFAULT 'weekly_auto',
      created_at text NOT NULL
    );`,
  ],
];

const MIGRATION_STATEMENTS: string[] = [
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS left_at text NOT NULL DEFAULT '';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code_hash text NOT NULL DEFAULT '';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code_expires_at text NOT NULL DEFAULT '';`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_code_attempts integer NOT NULL DEFAULT 0;`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS is_laid_off boolean NOT NULL DEFAULT false;`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS previous_mnc text NOT NULL DEFAULT '';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS availability_confirmed_at text NOT NULL DEFAULT '';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS last_reminder_sent_at text NOT NULL DEFAULT '';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS severance_doc_status text NOT NULL DEFAULT 'unverified';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS severance_doc_name text NOT NULL DEFAULT '';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS severance_doc_data_url text NOT NULL DEFAULT '';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS severance_doc_source text NOT NULL DEFAULT '';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS severance_verified_at text NOT NULL DEFAULT '';`,
  `ALTER TABLE candidate_profiles ADD COLUMN IF NOT EXISTS trust_score integer NOT NULL DEFAULT 35;`,
  `ALTER TABLE settings ADD COLUMN IF NOT EXISTS admin_password_hash text NOT NULL DEFAULT '';`,
  `ALTER TABLE settings ADD COLUMN IF NOT EXISTS admin_mfa_q1 text NOT NULL DEFAULT '';`,
  `ALTER TABLE settings ADD COLUMN IF NOT EXISTS admin_mfa_a1_hash text NOT NULL DEFAULT '';`,
  `ALTER TABLE settings ADD COLUMN IF NOT EXISTS admin_mfa_q2 text NOT NULL DEFAULT '';`,
  `ALTER TABLE settings ADD COLUMN IF NOT EXISTS admin_mfa_a2_hash text NOT NULL DEFAULT '';`,
];

async function ensureTablesExist(): Promise<void> {
  if (tablesReady) return;
  await ensureDbReady();

  const rows = await queryRawRows<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
  );
  const rawNames = rows.map((r) => r.tablename);
  const existingTables = new Set(rawNames);
  if (rawNames.length !== existingTables.size) {
    throw new Error('Corrupted catalog detected (duplicate pg_tables entries)');
  }

  for (const [tableName, ddl] of TABLE_DDL) {
    if (!existingTables.has(tableName)) {
      await executeRawSql(ddl);
    }
  }
  for (const stmt of MIGRATION_STATEMENTS) {
    await executeRawSql(stmt);
  }
  tablesReady = true;
}

async function runSeedPass(forceReset: boolean): Promise<void> {
  await ensureTablesExist();
  const existingSettings = await db
    .select({ id: settings.id })
    .from(settings)
    .where(eq(settings.id, 'global'))
    .limit(1);

  const seedDefaultInterviews = async () => {
    const existingInts = await db.select({ id: interviews.id }).from(interviews).limit(1);
        if (existingInts.length > 0) return;

        const futureSlotIso = (daysAhead: number, hour: number, minute: number, durationMin: number) => {
          const d = new Date(Date.now() + daysAhead * 86400 * 1000);
          d.setUTCHours(hour - 5, minute - 30, 0, 0); // Approximate IST offset cleanly
          const end = new Date(d.getTime() + durationMin * 60 * 1000);
          return { startIso: d.toISOString(), endIso: end.toISOString() };
        };

        const r1s1 = futureSlotIso(2, 11, 0, 60);
        const r1s2 = futureSlotIso(3, 15, 0, 60);
        const a1s1 = futureSlotIso(1, 15, 0, 45);
        const a1s2 = futureSlotIso(2, 11, 30, 45);
        const a1s3 = futureSlotIso(3, 16, 0, 45);
        const a1Pref = futureSlotIso(2, 17, 30, 45);

        await db
          .insert(interviews)
          .values([
            {
              id: 'int_1',
              applicationId: 'app_3',
              jobId: 'job_2',
              candidateId: 'usr_cand_2',
              recruiterId: 'usr_rec_1',
              roundTitle: 'Design Systems & SwissGrid Portfolio Panel',
              format: 'video',
              durationMinutes: 60,
              timezone: 'Asia/Kolkata (IST)',
              meetingLink: 'https://meet.kestrel.example.com/design-panel-rohan',
              location: null,
              notes: 'Please prepare a 20-minute walkthrough of your SwissGrid Token Compiler architecture.',
              proposedSlots: [
                { id: 'slot_r1_1', ...r1s1 },
                { id: 'slot_r1_2', ...r1s2 },
              ],
              candidateAvailableSlotIds: ['slot_r1_1', 'slot_r1_2'],
              candidatePreferredSlots: [],
              candidateAvailabilityNote: 'Both windows work great — confirmed for the morning slot.',
              confirmedSlot: { id: 'slot_r1_1', ...r1s1 },
              status: 'confirmed',
              createdAt: new Date(Date.now() - 9 * 3600 * 1000).toISOString(),
              updatedAt: new Date(Date.now() - 7 * 3600 * 1000).toISOString(),
            },
            {
              id: 'int_2',
              applicationId: 'app_1',
              jobId: 'job_1',
              candidateId: 'usr_cand_1',
              recruiterId: 'usr_rec_1',
              roundTitle: 'Frontend Platform Architecture Round',
              format: 'video',
              durationMinutes: 45,
              timezone: 'Asia/Kolkata (IST)',
              meetingLink: 'https://meet.kestrel.example.com/frontend-arch-aarav',
              location: null,
              notes: 'Deep-dive on React rendering performance, browser state, and PostgreSQL telemetry UI.',
              proposedSlots: [
                { id: 'slot_a1_1', ...a1s1 },
                { id: 'slot_a1_2', ...a1s2 },
                { id: 'slot_a1_3', ...a1s3 },
              ],
              candidateAvailableSlotIds: ['slot_a1_1', 'slot_a1_3'],
              candidatePreferredSlots: [{ id: 'slot_a1_pref_1', ...a1Pref }],
              candidateAvailabilityNote:
                'Afternoon slots on Day 1 and Day 3 work best for me; also open at 5:30 PM on Day 2.',
              confirmedSlot: null,
              status: 'availability_submitted',
              createdAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
              updatedAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
            },
          ])
          .onConflictDoNothing();
      };

      const seedDefaultAppTags = async () => {
        const defaults: Record<string, { label: string; category: 'skill' | 'source' | 'custom' }[]> = {
          app_1: [
            { label: 'TypeScript', category: 'skill' },
            { label: 'React', category: 'skill' },
            { label: 'Inbound Portal', category: 'source' },
          ],
          app_2: [
            { label: 'PostgreSQL', category: 'skill' },
            { label: 'Referral', category: 'source' },
          ],
          app_3: [
            { label: 'Design Systems', category: 'skill' },
            { label: 'GitHub', category: 'source' },
          ],
          app_4: [
            { label: 'Data Engineering', category: 'skill' },
            { label: 'Spark & Kafka', category: 'skill' },
            { label: 'Inbound Portal', category: 'source' },
          ],
        };
        const existingApps = await db.select().from(applications);
        const seedRows = existingApps.filter((a) => Boolean(defaults[a.id]));
        if (seedRows.length > 0 && seedRows.every((a) => !a.tags || a.tags.length === 0)) {
          for (const row of seedRows) {
            await db
              .update(applications)
              .set({ tags: defaults[row.id] })
              .where(eq(applications.id, row.id));
          }
        }
      };

      const seedLayoffMncUpdates = async () => {
        const existingProfs = await db.select().from(candidateProfiles);
        const daysAgoIso = (d: number) => new Date(Date.now() - d * 86400 * 1000).toISOString();
        const dateOffset = (d: number) =>
          new Date(Date.now() + d * 86400 * 1000).toISOString().slice(0, 10);

        const p1 = existingProfs.find((p) => p.id === 'prof_1');
        if (p1 && !p1.previousMnc && !p1.isLaidOff) {
          await db
            .update(candidateProfiles)
            .set({
              isLaidOff: true,
              previousMnc: 'Microsoft',
              noticePeriodDays: 0,
              servingNotice: false,
              lastWorkingDay: dateOffset(-6),
              availabilityConfirmedAt: daysAgoIso(2),
            })
            .where(eq(candidateProfiles.id, 'prof_1'));
        }
        const p2 = existingProfs.find((p) => p.id === 'prof_2');
        if (p2 && !p2.previousMnc && !p2.isLaidOff) {
          await db
            .update(candidateProfiles)
            .set({
              isLaidOff: true,
              previousMnc: 'Stripe',
              noticePeriodDays: 15,
              servingNotice: true,
              lastWorkingDay: dateOffset(14),
              availabilityConfirmedAt: daysAgoIso(9),
            })
            .where(eq(candidateProfiles.id, 'prof_2'));
        }
        const p3 = existingProfs.find((p) => p.id === 'prof_3');
        if (p3 && !p3.previousMnc && !p3.isLaidOff) {
          await db
            .update(candidateProfiles)
            .set({
              isLaidOff: true,
              previousMnc: 'Amazon',
              noticePeriodDays: 0,
              servingNotice: false,
              lastWorkingDay: dateOffset(-10),
              availabilityConfirmedAt: daysAgoIso(1),
            })
            .where(eq(candidateProfiles.id, 'prof_3'));
        }
      };

      const migrateLegacyAdmin = async () => {
        const [setRow] = await db
          .select()
          .from(settings)
          .where(eq(settings.id, 'global'))
          .limit(1);
        if (
          setRow &&
          (setRow.adminEmails.toLowerCase().includes('imamreenfatima@gmail.com') ||
            setRow.adminEmails.toLowerCase().includes('admin@hirexo.io'))
        ) {
          const cleaned = setRow.adminEmails
            .split(',')
            .map((e) => e.trim())
            .filter(
              (e) =>
                e &&
                e.toLowerCase() !== 'imamreenfatima@gmail.com' &&
                e.toLowerCase() !== 'admin@hirexo.io'
            );
          if (!cleaned.some((e) => e.toLowerCase() === 'amreen.fatima@hireginie.com')) {
            cleaned.unshift('amreen.fatima@hireginie.com');
          }
          await db
            .update(settings)
            .set({ adminEmails: cleaned.join(',') })
            .where(eq(settings.id, 'global'));
        }
        const [legacyAdmin] = await db
          .select()
          .from(users)
          .where(eq(users.id, 'usr_admin_1'))
          .limit(1);
        if (legacyAdmin && legacyAdmin.email.toLowerCase() === 'imamreenfatima@gmail.com') {
          await db
            .update(users)
            .set({
              uid: 'seed_usr_admin_1',
              email: 'amreen.fatima@hireginie.com',
              name: 'Amreen Fatima',
              role: 'admin',
            })
            .where(eq(users.id, 'usr_admin_1'));
        }
        await db
          .update(users)
          .set({ role: 'candidate' })
          .where(eq(users.email, 'imamreenfatima@gmail.com'));
      };

      const migrateJobDescriptionsToHireginieFormat = async () => {
        const allJobs = await db.select().from(jobs);
        for (const j of allJobs) {
          if (!needsJdFormatMigration(j.description)) continue;
          const formatted = normalizeExistingJobDescription({
            title: j.title,
            designation: j.designation,
            companyName: j.companyName,
            hideCompany: j.hideCompany,
            hideDesignation: j.hideDesignation,
            hideBudget: j.hideBudget,
            industry: j.industry,
            workMode: j.workMode,
            locations: Array.isArray(j.locations) ? (j.locations as string[]) : [],
            minExp: j.minExp,
            maxExp: j.maxExp,
            education: j.education,
            skills: Array.isArray(j.skills) ? (j.skills as string[]) : [],
            description: j.description,
          });
          if (formatted && formatted !== j.description) {
            await db
              .update(jobs)
              .set({ description: formatted, updatedAt: new Date().toISOString() })
              .where(eq(jobs.id, j.id));
          }
        }
      };

      if (existingSettings.length > 0 && !forceReset) {
        await migrateLegacyAdmin();
        await seedDefaultInterviews();
        await seedDefaultAppTags();
        await seedLayoffMncUpdates();
        await migrateJobDescriptionsToHireginieFormat();
        seededChecked = true;
        return;
      }

      if (forceReset) {
        await db.delete(emailLogs);
        await db.delete(interviews);
        await db.delete(messages);
        await db.delete(threads);
        await db.delete(applications);
        await db.delete(savedJobs);
        await db.delete(notifications);
        await db.delete(supportQueries);
        await db.delete(auditLogs);
        await db.delete(credits);
        await db.delete(jobs);
        await db.delete(candidateProfiles);
        await db.delete(companies);
        await db.delete(users);
        await db.delete(settings);
      }

      const now = new Date().toISOString();
      const hoursAgo = (h: number) => new Date(Date.now() - h * 3600 * 1000).toISOString();
      const daysAgo = (d: number) => new Date(Date.now() - d * 86400 * 1000).toISOString();

      await db
        .insert(settings)
        .values({
          id: 'global',
          adminEmails: 'amreen.fatima@hireginie.com',
          adminPasswordHash: '',
          demoMode: true,
          premiumCreditsDefault: 5,
          assistantEnabled: true,
          emailAlertsEnabled: true,
          llmProvider: 'gemini',
        })
        .onConflictDoNothing();

      await db
        .insert(companies)
        .values([
          {
            id: 'comp_kestrel',
            name: 'Kestrel Labs',
            industry: 'Enterprise AI & Developer Infrastructure',
            size: '120–250 employees',
            website: 'https://kestrel.example.com',
            headquarters: 'Indiranagar, Bengaluru',
            description:
              'Kestrel Labs builds low-latency inference tooling and observability pipelines for engineering-led product organisations across India and Europe.',
            verified: true,
            createdAt: daysAgo(30),
            updatedAt: daysAgo(4),
          },
          {
            id: 'comp_meridian',
            name: 'Meridian FinTech',
            industry: 'Financial Infrastructure & Payments',
            size: '500–1,000 employees',
            website: 'https://meridian.example.com',
            headquarters: 'Bandra Kurla Complex, Mumbai',
            description:
              'Meridian powers compliant treasury settlement, cross-border FX rails, and real-time ledger reconciliation for high-volume institutional merchants.',
            verified: true,
            createdAt: daysAgo(45),
            updatedAt: daysAgo(10),
          },
          {
            id: 'comp_vektor',
            name: 'Vektor Robotics',
            industry: 'Autonomous Warehousing & Robotics',
            size: '50–120 employees',
            website: 'https://vektor.example.com',
            headquarters: 'Whitefield, Bengaluru',
            description:
              'Vektor designs vision-guided fulfillment robots and fleet orchestration software deployed across modern cold-chain and e-commerce hubs.',
            verified: true,
            createdAt: daysAgo(40),
            updatedAt: daysAgo(7),
          },
          {
            id: 'comp_solstice',
            name: 'Solstice Cloud',
            industry: 'Distributed Cloud Storage',
            size: '250–500 employees',
            website: 'https://solstice.example.com',
            headquarters: 'HITEC City, Hyderabad',
            description:
              'Solstice operates multi-region object storage and zero-egress analytics clusters for data-intensive product teams.',
            verified: true,
            createdAt: daysAgo(50),
            updatedAt: daysAgo(12),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(users)
        .values([
          {
            id: 'usr_cand_1',
            uid: 'seed_usr_cand_1',
            email: 'aarav.mehta@example.com',
            name: 'Aarav Mehta',
            role: 'candidate',
            status: 'active',
            createdAt: daysAgo(14),
            lastSeenAt: hoursAgo(1),
          },
          {
            id: 'usr_cand_new',
            uid: 'seed_usr_cand_new',
            email: 'neha.kapoor@example.com',
            name: 'Neha Kapoor',
            role: 'candidate',
            status: 'onboarding',
            createdAt: hoursAgo(3),
            lastSeenAt: hoursAgo(3),
          },
          {
            id: 'usr_cand_2',
            uid: 'seed_usr_cand_2',
            email: 'rohan.verma@example.com',
            name: 'Rohan Verma',
            role: 'candidate',
            status: 'active',
            createdAt: daysAgo(21),
            lastSeenAt: hoursAgo(6),
          },
          {
            id: 'usr_cand_3',
            uid: 'seed_usr_cand_3',
            email: 'kavya.iyer@example.com',
            name: 'Kavya Iyer',
            role: 'candidate',
            status: 'active',
            createdAt: daysAgo(12),
            lastSeenAt: hoursAgo(2),
          },
          {
            id: 'usr_rec_1',
            uid: 'seed_usr_rec_1',
            email: 'priya.nair@kestrel.io',
            name: 'Priya Nair',
            role: 'recruiter',
            status: 'active',
            companyId: 'comp_kestrel',
            createdAt: daysAgo(30),
            lastSeenAt: hoursAgo(0.5),
          },
          {
            id: 'usr_rec_2',
            uid: 'seed_usr_rec_2',
            email: 'vikram.rao@meridian.in',
            name: 'Vikram Rao',
            role: 'recruiter',
            status: 'active',
            companyId: 'comp_meridian',
            createdAt: daysAgo(25),
            lastSeenAt: daysAgo(1),
          },
          {
            id: 'usr_admin_1',
            uid: 'seed_usr_admin_1',
            email: 'amreen.fatima@hireginie.com',
            name: 'Amreen Fatima',
            role: 'admin',
            status: 'active',
            companyId: 'comp_kestrel',
            createdAt: daysAgo(60),
            lastSeenAt: hoursAgo(0.2),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(candidateProfiles)
        .values([
          {
            id: 'prof_1',
            userId: 'usr_cand_1',
            fullName: 'Aarav Mehta',
            email: 'aarav.mehta@example.com',
            mobile: '+91 98450 11234',
            city: 'Bengaluru',
            headline: 'Senior Full-Stack Engineer · TypeScript, React & Distributed Systems',
            summary:
              'Six years building high-throughput developer dashboards, real-time collaborative editors, and resilient Node.js microservices. Focused on clean architecture, accessibility, and measurable latency reductions.',
            totalExperience: 6,
            currentCtc: 28.5,
            expectedCtc: 38,
            noticePeriodDays: 0,
            servingNotice: false,
            lastWorkingDay: new Date(Date.now() - 6 * 86400 * 1000).toISOString().slice(0, 10),
            isLaidOff: true,
            previousMnc: 'Microsoft',
            availabilityConfirmedAt: daysAgo(2),
            lastReminderSentAt: '',
            preferredModes: ['Hybrid', 'Remote'],
            preferredCities: ['Bengaluru', 'Pune'],
            relocate: false,
            skills: [
              'TypeScript',
              'React',
              'Node.js',
              'PostgreSQL',
              'Tailwind CSS',
              'GraphQL',
              'Docker',
              'Redis',
            ],
            experience: [
              {
                id: 'exp_1',
                role: 'Senior Software Engineer',
                company: 'Northstar Commerce',
                period: '2023 – Present',
                summary:
                  'Led frontend platform architecture across 4 merchant squads; cut P95 bundle load time by 38% and mentored 5 engineers.',
                source: 'resume',
              },
              {
                id: 'exp_2',
                role: 'Software Engineer II',
                company: 'Trellis Cloud',
                period: '2020 – 2023',
                summary:
                  'Built real-time log streaming interfaces and role-based access control microservices handling 18k RPS.',
                source: 'resume',
              },
            ],
            education: [
              {
                id: 'edu_1',
                degree: 'B.Tech in Computer Science',
                institution: 'NIT Surathkal',
                year: '2020',
              },
            ],
            projects: [
              {
                id: 'proj_1',
                title: 'PulseGrid Query Inspector',
                description:
                  'Open-source flamegraph visualizer for PostgreSQL query plans built with React and WebWorkers.',
                techStack: ['TypeScript', 'React', 'WebWorkers'],
                url: 'https://github.com/aaravmehta/pulsegrid',
                period: '2024',
                source: 'github',
              },
            ],
            links: [
              { label: 'GitHub', url: 'https://github.com/aaravmehta' },
              { label: 'Portfolio', url: 'https://aaravmehta.dev' },
            ],
            githubUsername: 'aaravmehta',
            linkedinUrl: 'https://linkedin.com/in/aaravmehta',
            autofillSources: {
              fullName: 'resume',
              headline: 'resume',
              skills: 'resume',
              projects: 'github',
            },
            onboardingStep: 3,
            skippedSteps: [],
            completeness: 92,
            visibility: 'public',
            createdAt: daysAgo(14),
            updatedAt: daysAgo(1),
          },
          {
            id: 'prof_new',
            userId: 'usr_cand_new',
            fullName: 'Neha Kapoor',
            email: 'neha.kapoor@example.com',
            mobile: '',
            city: '',
            headline: '',
            summary: '',
            totalExperience: 0,
            currentCtc: 0,
            expectedCtc: 0,
            noticePeriodDays: 0,
            servingNotice: false,
            lastWorkingDay: '',
            isLaidOff: true,
            previousMnc: '',
            availabilityConfirmedAt: hoursAgo(3),
            lastReminderSentAt: '',
            preferredModes: ['Hybrid'],
            preferredCities: ['Bengaluru'],
            relocate: true,
            skills: [],
            experience: [],
            education: [],
            projects: [],
            links: [],
            githubUsername: '',
            linkedinUrl: '',
            autofillSources: {},
            onboardingStep: 1,
            skippedSteps: [],
            completeness: 20,
            visibility: 'public',
            createdAt: hoursAgo(3),
            updatedAt: hoursAgo(3),
          },
          {
            id: 'prof_2',
            userId: 'usr_cand_2',
            fullName: 'Rohan Verma',
            email: 'rohan.verma@example.com',
            mobile: '+91 99001 44582',
            city: 'Bengaluru',
            headline: 'Staff Product Designer · Design Systems & FinTech Workflows',
            summary:
              'Design systems lead with 8 years crafting institutional financial tools, dense data tables, and multi-platform editorial interfaces.',
            totalExperience: 8,
            currentCtc: 34,
            expectedCtc: 44,
            noticePeriodDays: 15,
            servingNotice: true,
            lastWorkingDay: new Date(Date.now() + 14 * 86400 * 1000).toISOString().slice(0, 10),
            isLaidOff: true,
            previousMnc: 'Stripe',
            availabilityConfirmedAt: daysAgo(9),
            lastReminderSentAt: '',
            preferredModes: ['Hybrid', 'On-site'],
            preferredCities: ['Bengaluru', 'Mumbai'],
            relocate: true,
            skills: [
              'Design Systems',
              'Figma',
              'TypeScript',
              'Accessibility',
              'Data Visualization',
              'User Research',
            ],
            experience: [
              {
                id: 'exp_r1',
                role: 'Lead Product Designer',
                company: 'LedgerFlow',
                period: '2021 – Present',
                summary: 'Owned enterprise design tokens and merchant reconciliation consoles.',
                source: 'manual',
              },
            ],
            education: [
              {
                id: 'edu_r1',
                degree: 'M.Des in Interaction Design',
                institution: 'IDC School of Design, IIT Bombay',
                year: '2018',
              },
            ],
            projects: [
              {
                id: 'proj_r1',
                title: 'SwissGrid Token Compiler',
                description:
                  'WCAG AA contrast-checked CSS variable pipeline for multi-brand web products.',
                techStack: ['Design Tokens', 'CSS', 'TypeScript'],
                period: '2025',
                source: 'manual',
              },
            ],
            links: [{ label: 'LinkedIn', url: 'https://linkedin.com/in/rohanverma-design' }],
            githubUsername: '',
            linkedinUrl: 'https://linkedin.com/in/rohanverma-design',
            autofillSources: { fullName: 'manual' },
            onboardingStep: 3,
            skippedSteps: [],
            completeness: 96,
            visibility: 'public',
            createdAt: daysAgo(21),
            updatedAt: daysAgo(2),
          },
          {
            id: 'prof_3',
            userId: 'usr_cand_3',
            fullName: 'Kavya Iyer',
            email: 'kavya.iyer@example.com',
            mobile: '+91 98801 77410',
            city: 'Bengaluru',
            headline: 'Senior Data Engineer · Python, Apache Spark, Airflow, Kafka & SQL',
            summary:
              'Five years designing petabyte-scale batch and streaming lakehouses, dbt data models, and real-time Kafka telemetry pipelines.',
            totalExperience: 5,
            currentCtc: 26,
            expectedCtc: 34,
            noticePeriodDays: 0,
            servingNotice: false,
            lastWorkingDay: new Date(Date.now() - 10 * 86400 * 1000).toISOString().slice(0, 10),
            isLaidOff: true,
            previousMnc: 'Amazon',
            availabilityConfirmedAt: daysAgo(1),
            lastReminderSentAt: '',
            preferredModes: ['Hybrid', 'Remote'],
            preferredCities: ['Bengaluru', 'Hyderabad'],
            relocate: false,
            skills: [
              'Python',
              'Apache Spark',
              'SQL',
              'Kafka',
              'Airflow',
              'dbt',
              'PostgreSQL',
              'Snowflake',
            ],
            experience: [
              {
                id: 'exp_k1',
                role: 'Senior Data Engineer',
                company: 'StreamScale Analytics',
                period: '2022 – Present',
                summary: 'Architected Spark + Kafka streaming ETL pipelines processing 40TB/day.',
                source: 'resume',
              },
            ],
            education: [
              {
                id: 'edu_k1',
                degree: 'B.Tech in Information Technology',
                institution: 'IIIT Bangalore',
                year: '2021',
              },
            ],
            projects: [],
            links: [],
            githubUsername: 'kavyaiyer-data',
            linkedinUrl: 'https://linkedin.com/in/kavyaiyer',
            autofillSources: { fullName: 'resume' },
            onboardingStep: 3,
            skippedSteps: [],
            completeness: 90,
            visibility: 'public',
            createdAt: daysAgo(12),
            updatedAt: daysAgo(1),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(jobs)
        .values([
          {
            id: 'job_1',
            recruiterId: 'usr_rec_1',
            companyId: 'comp_kestrel',
            title: 'Senior Frontend Engineer — Platform Architecture',
            designation: 'Senior Software Engineer (L5)',
            hideDesignation: false,
            companyName: 'Kestrel Labs',
            hideCompany: false,
            function: 'Engineering',
            industry: 'Enterprise AI',
            employmentType: 'Full-time',
            workMode: 'Hybrid',
            locations: ['Indiranagar, Bengaluru'],
            lat: 12.9784,
            lng: 77.6408,
            openings: 2,
            minExp: 4,
            maxExp: 8,
            minSalary: 32,
            maxSalary: 46,
            hideBudget: false,
            education: 'B.Tech / B.E. or equivalent practical experience',
            skills: [
              'TypeScript',
              'React',
              'Tailwind CSS',
              'Node.js',
              'PostgreSQL',
              'Performance Optimization',
            ],
            description: formatHireginieJobDescription({
              title: 'Senior Frontend Engineer — Platform Architecture',
              aboutClient:
                'Kestrel Labs is an enterprise AI company building reliable telemetry consoles, multi-step workflow builders, and high-density operational workspaces for modern engineering teams.',
              locations: ['Indiranagar, Bengaluru'],
              minExp: 4,
              maxExp: 8,
              education: 'B.Tech / B.E. or equivalent practical experience',
              aboutRole:
                'We are looking for a Senior Frontend Engineer to own the core web workspace at Kestrel Labs. You will architect fast, accessible React and TypeScript interfaces powering mission-critical enterprise workflows.',
              responsibilities: [
                'Architect modular React 19 and TypeScript interfaces with sub-100ms interaction latency.',
                'Partner directly with design and backend systems teams to ship zero-downtime releases.',
                'Build crisp data tables, multi-step AI workflow builders, and responsive monitoring views.',
                'Establish automated accessibility and visual regression checks across all product modules.',
                'Mentor engineers through code reviews, architecture notes, and performance profiling.',
              ],
              requirements: [
                '4 - 8 years of experience building complex browser applications with TypeScript and React.',
                'Strong grasp of state architecture, browser rendering, Tailwind CSS, and REST/streaming APIs.',
                'Comfort working closely with Node.js and PostgreSQL-backed product teams.',
                'Track record of optimizing Core Web Vitals and maintaining accessible UI systems.',
                'Comprehensive family health insurance and annual learning stipend provided.',
              ],
            }),
            postingType: 'premium',
            premiumCreditUsed: true,
            screeningQuestions: [
              {
                id: 'sq_1',
                prompt: 'How many years of production TypeScript & React experience do you have?',
                type: 'number',
                preferredAnswer: '4',
                mustHave: true,
              },
              {
                id: 'sq_2',
                prompt: 'Are you comfortable working hybrid 3 days/week from Indiranagar, Bengaluru?',
                type: 'yes_no',
                preferredAnswer: 'Yes',
                mustHave: true,
              },
            ],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(6),
            consentBy: 'usr_rec_1 (priya.nair@kestrel.io)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(6),
            updatedAt: daysAgo(2),
          },
          {
            id: 'job_2',
            recruiterId: 'usr_rec_1',
            companyId: 'comp_kestrel',
            title: 'Staff Product Designer — Developer Surfaces',
            designation: 'Staff Designer',
            hideDesignation: false,
            companyName: 'Kestrel Labs',
            hideCompany: false,
            function: 'Design',
            industry: 'Enterprise AI',
            employmentType: 'Full-time',
            workMode: 'Hybrid',
            locations: ['Koramangala, Bengaluru'],
            lat: 12.9352,
            lng: 77.6245,
            openings: 1,
            minExp: 6,
            maxExp: 11,
            minSalary: 38,
            maxSalary: 52,
            hideBudget: false,
            education: 'B.Des / M.Des or equivalent portfolio',
            skills: ['Design Systems', 'Figma', 'Accessibility', 'Data Visualization', 'TypeScript'],
            description: formatHireginieJobDescription({
              title: 'Staff Product Designer — Developer Surfaces',
              aboutClient:
                'Kestrel Labs develops enterprise AI software used by engineering and operations leaders who value clarity, speed, and dependable interfaces.',
              locations: ['Koramangala, Bengaluru'],
              minExp: 6,
              maxExp: 11,
              education: 'B.Des / M.Des or equivalent portfolio',
              aboutRole:
                'We are seeking a Staff Product Designer to shape Kestrel Labs’ visual language and editorial component library across web dashboards and CLI companion interfaces.',
              responsibilities: [
                'Lead end-to-end UX from discovery interviews through production design tokens.',
                'Audit typography, contrast ratios, and high-density table ergonomics across workflows.',
                'Partner with frontend engineers to maintain design-to-code parity inside Figma and React.',
                'Define data visualization patterns for real-time telemetry and evaluation reports.',
              ],
              requirements: [
                '6 - 11 years designing enterprise developer, infrastructure, or analytics software.',
                'Deep fluency in token-driven design systems, Figma, and WCAG AA accessibility standards.',
                'Working understanding of TypeScript/CSS constraints when partnering with engineering teams.',
              ],
            }),
            postingType: 'standard',
            premiumCreditUsed: false,
            screeningQuestions: [
              {
                id: 'sq_3',
                prompt: 'Have you maintained a multi-theme design token system in production?',
                type: 'yes_no',
                preferredAnswer: 'Yes',
                mustHave: false,
              },
            ],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(5),
            consentBy: 'usr_rec_1 (priya.nair@kestrel.io)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(5),
            updatedAt: daysAgo(3),
          },
          {
            id: 'job_3',
            recruiterId: 'usr_rec_1',
            companyId: 'comp_kestrel',
            title: 'Distributed Systems Engineer — Inference Control Plane',
            designation: 'Principal Systems Engineer',
            hideDesignation: true,
            companyName: 'Kestrel Labs',
            hideCompany: true,
            function: 'Engineering',
            industry: 'Enterprise AI',
            employmentType: 'Full-time',
            workMode: 'On-site',
            locations: ['MG Road, Bengaluru'],
            lat: 12.9756,
            lng: 77.6066,
            openings: 1,
            minExp: 5,
            maxExp: 10,
            minSalary: 42,
            maxSalary: 60,
            hideBudget: true,
            education: 'B.Tech / M.Tech in CS or related field',
            skills: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'Docker', 'Kubernetes'],
            description: formatHireginieJobDescription({
              title: 'Distributed Systems Engineer — Inference Control Plane',
              aboutClient:
                'Our client is a confidential Enterprise AI initiative building deterministic job-queue scheduling and low-jitter control planes for high-throughput workloads.',
              locations: ['MG Road, Bengaluru'],
              minExp: 5,
              maxExp: 10,
              education: 'B.Tech / M.Tech in CS or related field',
              aboutRole:
                'We are hiring a Distributed Systems Engineer to design and operate resilient orchestration infrastructure that keeps inference routing fast, predictable, and fault-tolerant.',
              responsibilities: [
                'Design fault-tolerant queue coordinators and multi-region failover protocols.',
                'Instrument real-time latency budgets, backpressure controls, and memory profiling.',
                'Lead incident reviews and capacity planning for high-concurrency backend services.',
              ],
              requirements: [
                '5 - 10 years operating distributed backend services at production scale.',
                'Strong fluency with Go or Node.js, PostgreSQL, Redis, Docker, and Kubernetes.',
                'Comfortable collaborating on-site from MG Road, Bengaluru.',
              ],
            }),
            postingType: 'premium',
            premiumCreditUsed: true,
            screeningQuestions: [],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(4),
            consentBy: 'usr_rec_1 (priya.nair@kestrel.io)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(4),
            updatedAt: daysAgo(4),
          },
          {
            id: 'job_4',
            recruiterId: 'usr_rec_2',
            companyId: 'comp_meridian',
            title: 'Backend Engineer — Treasury Settlement APIs',
            designation: 'Software Engineer III',
            hideDesignation: false,
            companyName: 'Meridian FinTech',
            hideCompany: false,
            function: 'Engineering',
            industry: 'FinTech',
            employmentType: 'Full-time',
            workMode: 'Hybrid',
            locations: ['HSR Layout, Bengaluru', 'BKC, Mumbai'],
            lat: 12.9121,
            lng: 77.6446,
            openings: 3,
            minExp: 3,
            maxExp: 7,
            minSalary: 26,
            maxSalary: 39,
            hideBudget: false,
            education: 'Bachelor’s in Computer Science or Engineering',
            skills: ['Node.js', 'TypeScript', 'PostgreSQL', 'Redis', 'GraphQL'],
            description: formatHireginieJobDescription({
              title: 'Backend Engineer — Treasury Settlement APIs',
              aboutClient:
                'Meridian FinTech powers high-reliability treasury infrastructure, ledger accounting, and settlement pipelines for fast-growing businesses across India.',
              locations: ['HSR Layout, Bengaluru', 'BKC, Mumbai'],
              minExp: 3,
              maxExp: 7,
              education: 'Bachelor’s in Computer Science or Engineering',
              aboutRole:
                'Join Meridian FinTech to build idempotent ledger APIs and settlement reconciliation pipelines processing millions of daily payouts accurately and safely.',
              responsibilities: [
                'Maintain strict double-entry accounting invariants and transactional lock boundaries.',
                'Design resilient GraphQL and REST APIs backed by PostgreSQL and Redis.',
                'Collaborate with compliance, risk, and partner banking integration teams.',
                'Monitor payout SLA health and automate reconciliation exception handling.',
              ],
              requirements: [
                '3 - 7 years writing production TypeScript/Node.js or Java services backed by PostgreSQL.',
                'Solid grasp of database transactions, idempotency keys, and concurrency patterns.',
                'Experience with Redis caching and payment/fintech compliance workflows is a plus.',
              ],
            }),
            postingType: 'standard',
            premiumCreditUsed: false,
            screeningQuestions: [
              {
                id: 'sq_4',
                prompt: 'Which relational database have you used most extensively in production?',
                type: 'single_choice',
                options: ['PostgreSQL', 'MySQL', 'SQL Server', 'Other'],
                preferredAnswer: 'PostgreSQL',
                mustHave: false,
              },
            ],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(8),
            consentBy: 'usr_rec_2 (vikram.rao@meridian.in)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(8),
            updatedAt: daysAgo(2),
          },
          {
            id: 'job_5',
            recruiterId: 'usr_rec_2',
            companyId: 'comp_vektor',
            title: 'Full-Stack Fleet Console Engineer',
            designation: 'Senior Engineer',
            hideDesignation: false,
            companyName: 'Vektor Robotics',
            hideCompany: false,
            function: 'Engineering',
            industry: 'Robotics',
            employmentType: 'Full-time',
            workMode: 'On-site',
            locations: ['Whitefield, Bengaluru'],
            lat: 12.9698,
            lng: 77.75,
            openings: 2,
            minExp: 3,
            maxExp: 6,
            minSalary: 24,
            maxSalary: 35,
            hideBudget: false,
            education: 'B.E. / B.Tech in CS, Robotics, or ECE',
            skills: ['React', 'TypeScript', 'WebSockets', 'Google Maps', 'Python'],
            description: formatHireginieJobDescription({
              title: 'Full-Stack Fleet Console Engineer',
              aboutClient:
                'Vektor Robotics builds autonomous warehouse robotics platforms and real-time operator tooling for enterprise logistics hubs.',
              locations: ['Whitefield, Bengaluru'],
              minExp: 3,
              maxExp: 6,
              education: 'B.E. / B.Tech in CS, Robotics, or ECE',
              aboutRole:
                'Build real-time spatial floorplan maps and operator dispatch tools that monitor and coordinate autonomous warehouse fleets around the clock.',
              responsibilities: [
                'Render live WebSocket telemetry streams for 500+ concurrent robotics units.',
                'Build diagnostic replay timelines, routing overlays, and alert triage consoles.',
                'Develop Python backend endpoints to support fleet diagnostics and command dispatch.',
              ],
              requirements: [
                '3 - 6 years of full-stack engineering experience with React, TypeScript, and Python.',
                'Experience with WebSockets, mapping libraries, or real-time operational dashboards.',
                'Comfortable collaborating on-site with hardware engineers in Whitefield, Bengaluru.',
              ],
            }),
            postingType: 'standard',
            premiumCreditUsed: false,
            screeningQuestions: [],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(7),
            consentBy: 'usr_rec_2 (vikram.rao@meridian.in)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(7),
            updatedAt: daysAgo(7),
          },
          {
            id: 'job_6',
            recruiterId: 'usr_rec_1',
            companyId: 'comp_solstice',
            title: 'Developer Advocate & Technical Writer',
            designation: 'Senior Developer Advocate',
            hideDesignation: false,
            companyName: 'Solstice Cloud',
            hideCompany: false,
            function: 'Developer Relations',
            industry: 'Cloud Infrastructure',
            employmentType: 'Full-time',
            workMode: 'Remote',
            locations: ['Remote (India)', 'HITEC City, Hyderabad'],
            lat: 17.4435,
            lng: 78.3772,
            openings: 1,
            minExp: 3,
            maxExp: 7,
            minSalary: 22,
            maxSalary: 32,
            hideBudget: false,
            education: 'Any degree with strong technical portfolio',
            skills: ['TypeScript', 'Technical Writing', 'Docker', 'PostgreSQL', 'Open Source'],
            description: formatHireginieJobDescription({
              title: 'Developer Advocate & Technical Writer',
              aboutClient:
                'Solstice Cloud provides modern distributed storage and developer infrastructure designed for high-velocity engineering teams.',
              locations: ['Remote (India)', 'HITEC City, Hyderabad'],
              minExp: 3,
              maxExp: 7,
              education: 'Any degree with strong technical portfolio',
              aboutRole:
                'Author crisp architectural guides, reference starter repositories, and live workshops that help developers adopt distributed cloud tools effortlessly.',
              responsibilities: [
                'Ship reproducible sample apps, quickstarts, and SDK migration playbooks.',
                'Partner with product engineering to refine developer onboarding and API ergonomics.',
                'Host community workshops and engage constructively across open-source channels.',
              ],
              requirements: [
                '3 - 7 years of technical writing, developer advocacy, or software engineering experience.',
                'Hands-on comfort with TypeScript, Docker, PostgreSQL, and Git-based workflows.',
                'Portfolio of published guides, documentation, or open-source contributions.',
              ],
            }),
            postingType: 'standard',
            premiumCreditUsed: false,
            screeningQuestions: [],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(10),
            consentBy: 'usr_rec_1 (priya.nair@kestrel.io)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(10),
            updatedAt: daysAgo(5),
          },
          {
            id: 'job_7',
            recruiterId: 'usr_rec_1',
            companyId: 'comp_kestrel',
            title: 'AI Evaluation & Applied ML Engineer',
            designation: 'ML Engineer II',
            hideDesignation: false,
            companyName: 'Kestrel Labs',
            hideCompany: false,
            function: 'AI & Data',
            industry: 'Enterprise AI',
            employmentType: 'Full-time',
            workMode: 'Hybrid',
            locations: ['Bellandur, Bengaluru'],
            lat: 12.9279,
            lng: 77.6762,
            openings: 2,
            minExp: 2,
            maxExp: 5,
            minSalary: 28,
            maxSalary: 42,
            hideBudget: false,
            education: 'B.Tech / M.S. in CS or Data Science',
            skills: ['Python', 'TypeScript', 'LLM Evaluation', 'Structured Outputs', 'PostgreSQL'],
            description: formatHireginieJobDescription({
              title: 'AI Evaluation & Applied ML Engineer',
              aboutClient:
                'Kestrel Labs builds enterprise AI workflow platforms focused on measurable accuracy, deterministic guardrails, and production reliability.',
              locations: ['Bellandur, Bengaluru'],
              minExp: 2,
              maxExp: 5,
              education: 'B.Tech / M.S. in CS or Data Science',
              aboutRole:
                'Build deterministic evaluation harnesses, JSON-schema guardrails, and automated benchmark suites for enterprise AI workflows and agents.',
              responsibilities: [
                'Design repeatable offline and online evaluation pipelines across task categories.',
                'Develop structured output validators and regression gates for model upgrades.',
                'Collaborate with product teams to translate failure modes into measurable fixes.',
              ],
              requirements: [
                '2 - 5 years working with Python, TypeScript, and PostgreSQL in production.',
                'Hands-on experience with LLM evaluation, prompt testing, or applied ML systems.',
                'Strong analytical rigor and attention to reproducible benchmarking.',
              ],
            }),
            postingType: 'standard',
            premiumCreditUsed: false,
            screeningQuestions: [],
            status: 'draft',
            draftStep: 2,
            consentAccepted: false,
            createdAt: daysAgo(1),
            updatedAt: hoursAgo(4),
          },
          {
            id: 'job_8',
            recruiterId: 'usr_rec_1',
            companyId: 'comp_kestrel',
            title: 'Data Engineer — Telemetry Pipelines',
            designation: 'Senior Data Engineer',
            hideDesignation: false,
            companyName: 'Kestrel Labs',
            hideCompany: false,
            function: 'Data Engineering',
            industry: 'Enterprise AI',
            employmentType: 'Full-time',
            workMode: 'Hybrid',
            locations: ['Indiranagar, Bengaluru'],
            lat: 12.9784,
            lng: 77.6408,
            openings: 2,
            minExp: 3,
            maxExp: 7,
            minSalary: 28,
            maxSalary: 40,
            hideBudget: false,
            education: 'B.Tech / B.E. in CS or Data Engineering',
            skills: ['Python', 'Apache Spark', 'SQL', 'Kafka', 'Airflow', 'dbt', 'PostgreSQL'],
            description: formatHireginieJobDescription({
              title: 'Data Engineer — Telemetry Pipelines',
              aboutClient:
                'Kestrel Labs builds enterprise AI telemetry and workflow infrastructure powering real-time analytics across high-scale deployments.',
              locations: ['Indiranagar, Bengaluru'],
              minExp: 3,
              maxExp: 7,
              education: 'B.Tech / B.E. in CS or Data Engineering',
              aboutRole:
                'Own streaming telemetry ingestion, Spark lakehouse jobs, and dbt warehouse modeling that keep Kestrel Labs’ analytics accurate and fast.',
              responsibilities: [
                'Architect streaming Kafka pipelines and resilient Apache Spark batch transforms.',
                'Maintain clean, tested dbt data models and Airflow orchestration schedules.',
                'Ensure data quality monitoring, schema evolution safety, and query efficiency.',
              ],
              requirements: [
                '3 - 7 years of data engineering experience with Python, SQL, Spark, Kafka, and Airflow.',
                'Strong warehouse modeling experience using dbt and PostgreSQL.',
                'Comfort working hybrid from Indiranagar, Bengaluru.',
              ],
            }),
            postingType: 'standard',
            premiumCreditUsed: false,
            screeningQuestions: [],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(3),
            consentBy: 'usr_rec_1 (priya.nair@kestrel.io)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(3),
            updatedAt: daysAgo(2),
          },
          {
            id: 'job_9',
            recruiterId: 'usr_rec_1',
            companyId: 'comp_kestrel',
            title: 'Engineering Manager — Platform Systems',
            designation: 'Engineering Manager',
            hideDesignation: false,
            companyName: 'Kestrel Labs',
            hideCompany: false,
            function: 'Engineering Leadership',
            industry: 'Enterprise AI',
            employmentType: 'Full-time',
            workMode: 'Hybrid',
            locations: ['Indiranagar, Bengaluru'],
            lat: 12.9784,
            lng: 77.6408,
            openings: 1,
            minExp: 8,
            maxExp: 14,
            minSalary: 50,
            maxSalary: 72,
            hideBudget: false,
            education: 'B.Tech / M.Tech or equivalent leadership experience',
            skills: [
              'Engineering Management',
              'People Leadership',
              'Kubernetes',
              'Go',
              'System Architecture',
              'Roadmap Planning',
            ],
            description: formatHireginieJobDescription({
              title: 'Engineering Manager — Platform Systems',
              aboutClient:
                'Kestrel Labs is an enterprise AI company delivering high-availability control planes and developer platforms for demanding enterprise customers.',
              locations: ['Indiranagar, Bengaluru'],
              minExp: 8,
              maxExp: 14,
              education: 'B.Tech / M.Tech or equivalent leadership experience',
              aboutRole:
                'Lead 3 platform engineering squads delivering high-availability inference routing and multi-tenant control planes while growing strong technical leaders.',
              responsibilities: [
                'Manage, coach, and grow multiple platform engineering squads.',
                'Drive quarterly roadmap planning, reliability SLAs, and cross-team delivery.',
                'Review core architectural proposals across Kubernetes, Go, and distributed systems.',
                'Partner with recruiting and product leadership to scale high-trust teams.',
              ],
              requirements: [
                '8 - 14 years of software engineering experience including 3+ years managing engineers.',
                'Strong foundation in distributed system architecture, Go, and Kubernetes.',
                'Proven track record delivering platform reliability and mentoring senior ICs.',
              ],
            }),
            postingType: 'premium',
            premiumCreditUsed: true,
            screeningQuestions: [],
            status: 'live',
            draftStep: 3,
            consentAccepted: true,
            consentAt: daysAgo(4),
            consentBy: 'usr_rec_1 (priya.nair@kestrel.io)',
            consentVersion: 'v1.0-2026',
            createdAt: daysAgo(4),
            updatedAt: daysAgo(3),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(applications)
        .values([
          {
            id: 'app_1',
            jobId: 'job_1',
            candidateId: 'usr_cand_1',
            recruiterId: 'usr_rec_1',
            stage: 'shortlisted',
            coverNote:
              'I have led TypeScript + React architecture at Northstar Commerce for 3 years and live 15 minutes from Indiranagar.',
            answers: [
              {
                questionId: 'sq_1',
                prompt: 'How many years of production TypeScript & React experience do you have?',
                answer: '6',
                mustHave: true,
                preferredAnswer: '4',
                flaggedMismatch: false,
              },
              {
                questionId: 'sq_2',
                prompt:
                  'Are you comfortable working hybrid 3 days/week from Indiranagar, Bengaluru?',
                answer: 'Yes',
                mustHave: true,
                preferredAnswer: 'Yes',
                flaggedMismatch: false,
              },
            ],
            recruiterNotes:
              'Strong open-source PostgreSQL visualizer. Schedule technical system design round.',
            hasMustHaveMismatch: false,
            tags: [
              { label: 'TypeScript', category: 'skill' },
              { label: 'React', category: 'skill' },
              { label: 'Inbound Portal', category: 'source' },
            ],
            createdAt: daysAgo(3),
            updatedAt: hoursAgo(5),
          },
          {
            id: 'app_2',
            jobId: 'job_4',
            candidateId: 'usr_cand_1',
            recruiterId: 'usr_rec_2',
            stage: 'screening',
            coverNote: 'Experienced with high-throughput Node.js + PostgreSQL systems.',
            answers: [
              {
                questionId: 'sq_4',
                prompt: 'Which relational database have you used most extensively in production?',
                answer: 'PostgreSQL',
                mustHave: false,
                preferredAnswer: 'PostgreSQL',
                flaggedMismatch: false,
              },
            ],
            recruiterNotes: 'Good backend fundamentals.',
            hasMustHaveMismatch: false,
            tags: [
              { label: 'PostgreSQL', category: 'skill' },
              { label: 'Referral', category: 'source' },
            ],
            createdAt: daysAgo(2),
            updatedAt: daysAgo(1),
          },
          {
            id: 'app_3',
            jobId: 'job_2',
            candidateId: 'usr_cand_2',
            recruiterId: 'usr_rec_1',
            stage: 'interview',
            coverNote:
              'Currently serving notice period (28 days remaining). Designed enterprise token compilers.',
            answers: [
              {
                questionId: 'sq_3',
                prompt: 'Have you maintained a multi-theme design token system in production?',
                answer: 'Yes',
                mustHave: false,
                preferredAnswer: 'Yes',
                flaggedMismatch: false,
              },
            ],
            recruiterNotes: 'Portfolio review went exceptionally well; panel interview Thursday.',
            hasMustHaveMismatch: false,
            tags: [
              { label: 'Design Systems', category: 'skill' },
              { label: 'GitHub', category: 'source' },
            ],
            createdAt: daysAgo(4),
            updatedAt: hoursAgo(8),
          },
          {
            id: 'app_4',
            jobId: 'job_9',
            candidateId: 'usr_cand_3',
            recruiterId: 'usr_rec_1',
            stage: 'shortlisted',
            coverNote:
              'Looking to grow into platform teams — 5 years building Python, Spark, Kafka, and Airflow telemetry infrastructure.',
            answers: [],
            recruiterNotes: 'Strong data engineering background — verify best-fit open role.',
            hasMustHaveMismatch: false,
            tags: [
              { label: 'Data Engineering', category: 'skill' },
              { label: 'Spark & Kafka', category: 'skill' },
              { label: 'Inbound Portal', category: 'source' },
            ],
            createdAt: daysAgo(2),
            updatedAt: hoursAgo(3),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(savedJobs)
        .values([
          {
            id: 'sav_1',
            userId: 'usr_cand_1',
            jobId: 'job_2',
            createdAt: daysAgo(2),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(threads)
        .values([
          {
            id: 'thr_1',
            jobId: 'job_1',
            candidateId: 'usr_cand_1',
            recruiterId: 'usr_rec_1',
            type: 'application',
            lastMessage:
              'Would Thursday at 3:00 PM IST work for a 45-minute architecture conversation with our staff engineer?',
            lastMessageAt: hoursAgo(2),
            lastSenderRole: 'recruiter',
            unreadForCandidate: 1,
            unreadForRecruiter: 0,
            createdAt: daysAgo(3),
          },
          {
            id: 'thr_2',
            jobId: 'job_3',
            candidateId: 'usr_cand_1',
            recruiterId: 'usr_rec_1',
            type: 'enquiry',
            lastMessage:
              'Hi Priya, could you share whether the inference control plane team works primarily in Go or Node.js?',
            lastMessageAt: hoursAgo(4),
            lastSenderRole: 'candidate',
            unreadForCandidate: 0,
            unreadForRecruiter: 1,
            createdAt: hoursAgo(4),
          },
          {
            id: 'thr_3',
            jobId: 'job_2',
            candidateId: 'usr_cand_2',
            recruiterId: 'usr_rec_1',
            type: 'application',
            lastMessage:
              'Confirmed for Thursday! Looking forward to walking through the SwissGrid token case study.',
            lastMessageAt: hoursAgo(7),
            lastSenderRole: 'candidate',
            unreadForCandidate: 0,
            unreadForRecruiter: 1,
            createdAt: daysAgo(4),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(messages)
        .values([
          {
            id: 'msg_1',
            threadId: 'thr_1',
            senderId: 'usr_cand_1',
            senderName: 'Aarav Mehta',
            senderRole: 'candidate',
            body: 'Hi Priya, excited to apply for the Senior Frontend Engineer role at Kestrel Labs!',
            createdAt: daysAgo(3),
          },
          {
            id: 'msg_2',
            threadId: 'thr_1',
            senderId: 'usr_rec_1',
            senderName: 'Priya Nair',
            senderRole: 'recruiter',
            body: 'Thanks Aarav! We reviewed your PulseGrid project and moved your application to Shortlisted.',
            createdAt: daysAgo(1),
          },
          {
            id: 'msg_3',
            threadId: 'thr_1',
            senderId: 'usr_rec_1',
            senderName: 'Priya Nair',
            senderRole: 'recruiter',
            body: 'Would Thursday at 3:00 PM IST work for a 45-minute architecture conversation with our staff engineer?',
            createdAt: hoursAgo(2),
          },
          {
            id: 'msg_4',
            threadId: 'thr_2',
            senderId: 'usr_cand_1',
            senderName: 'Aarav Mehta',
            senderRole: 'candidate',
            body: 'Hi Priya, could you share whether the inference control plane team works primarily in Go or Node.js?',
            createdAt: hoursAgo(4),
          },
          {
            id: 'msg_5',
            threadId: 'thr_3',
            senderId: 'usr_rec_1',
            senderName: 'Priya Nair',
            senderRole: 'recruiter',
            body: 'Hi Rohan, we have scheduled your design systems panel for Thursday 11 AM.',
            createdAt: hoursAgo(9),
          },
          {
            id: 'msg_6',
            threadId: 'thr_3',
            senderId: 'usr_cand_2',
            senderName: 'Rohan Verma',
            senderRole: 'candidate',
            body: 'Confirmed for Thursday! Looking forward to walking through the SwissGrid token case study.',
            createdAt: hoursAgo(7),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(notifications)
        .values([
          {
            id: 'notif_1',
            userId: 'usr_cand_1',
            title: 'Shortlisted at Kestrel Labs',
            body: 'Your application for Senior Frontend Engineer moved to Shortlisted.',
            category: 'application',
            read: false,
            linkView: 'applications',
            createdAt: hoursAgo(5),
          },
          {
            id: 'notif_2',
            userId: 'usr_rec_1',
            title: 'New pre-application enquiry',
            body: 'Aarav Mehta sent an enquiry regarding Distributed Systems Engineer.',
            category: 'message',
            read: false,
            linkView: 'inbox',
            createdAt: hoursAgo(4),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(supportQueries)
        .values([
          {
            id: 'qry_1',
            userId: 'usr_rec_1',
            userName: 'Priya Nair',
            userEmail: 'priya.nair@kestrel.io',
            userRole: 'recruiter',
            subject: 'Requesting 5 additional Premium Job Credits for Q4 hiring',
            category: 'billing',
            message:
              'We are opening 3 senior engineering roles next week and would like to top up our premium listing allocation.',
            status: 'open',
            createdAt: daysAgo(1),
            updatedAt: daysAgo(1),
          },
        ])
        .onConflictDoNothing();

      await db
        .insert(credits)
        .values([
          { userId: 'usr_rec_1', balance: 5, updatedAt: now },
          { userId: 'usr_rec_2', balance: 4, updatedAt: now },
          { userId: 'usr_admin_1', balance: 5, updatedAt: now },
        ])
        .onConflictDoNothing();

      await db
        .insert(auditLogs)
        .values([
          {
            id: 'aud_1',
            actorId: 'usr_rec_1',
            actorEmail: 'priya.nair@kestrel.io',
            actorRole: 'recruiter',
            action: 'jobs.publish',
            entity: 'Job',
            entityId: 'job_1',
            detail: 'Published Senior Frontend Engineer with verified consent v1.0-2026',
            createdAt: daysAgo(6),
          },
          {
            id: 'aud_2',
            actorId: 'usr_cand_1',
            actorEmail: 'aarav.mehta@example.com',
            actorRole: 'candidate',
            action: 'applications.apply',
            entity: 'Application',
            entityId: 'app_1',
            detail: 'Applied to job_1 (Kestrel Labs)',
            createdAt: daysAgo(3),
          },
        ])
        .onConflictDoNothing();

      await seedDefaultInterviews();

      seededChecked = true;
}

export async function ensureSeeded(forceReset = false): Promise<void> {
  if (seededChecked && !forceReset) return;
  if (seedPromise && !forceReset) return seedPromise;

  seedPromise = (async () => {
    try {
      await runSeedPass(forceReset);
    } catch (firstErr) {
      if (isExternalPostgresConfigured()) {
        seedPromise = null;
        console.error('[Hireginie DB] External PostgreSQL seed/init error:', firstErr);
        throw firstErr;
      }
      console.log('[Hireginie DB] Rebuilding local database store cleanly...');
      tablesReady = false;
      seededChecked = false;
      try {
        await resetPgliteClient({ wipeDisk: true });
        await runSeedPass(forceReset);
      } catch {
        console.log('[Hireginie DB] Switching to in-memory database store...');
        tablesReady = false;
        seededChecked = false;
        try {
          await resetPgliteClient({ memoryOnly: true });
          await runSeedPass(forceReset);
        } catch (memoryError) {
          seedPromise = null;
          console.error('Database seed check failed after recovery attempts:', memoryError);
          throw new Error('Database initialization failed. Please try again later.', {
            cause: memoryError,
          });
        }
      }
    }
  })();

  return seedPromise;
}
