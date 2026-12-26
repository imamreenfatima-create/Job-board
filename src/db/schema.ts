import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
} from 'drizzle-orm/pg-core';
import type {
  ApplicationTag,
  EducationItem,
  ExperienceItem,
  InterviewFeedback,
  InterviewSlot,
  ProjectItem,
  ScreeningAnswer,
  ScreeningQuestion,
} from '../types.ts';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull(), // 'candidate' | 'recruiter' | 'admin'
  status: text('status').notNull(), // 'active' | 'onboarding' | 'suspended'
  avatarUrl: text('avatar_url'),
  companyId: text('company_id'),
  createdAt: text('created_at').notNull(),
  leftAt: text('left_at').notNull().default(''),
  lastSeenAt: text('last_seen_at').notNull(),
  passwordHash: text('password_hash').notNull().default(''),
  resetCodeHash: text('reset_code_hash').notNull().default(''),
  resetCodeExpiresAt: text('reset_code_expires_at').notNull().default(''),
  resetCodeAttempts: integer('reset_code_attempts').notNull().default(0),
});

export const companies = pgTable('companies', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  industry: text('industry').notNull(),
  size: text('size').notNull(),
  website: text('website').notNull(),
  headquarters: text('headquarters').notNull(),
  description: text('description').notNull(),
  logoUrl: text('logo_url'),
  verified: boolean('verified').notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const candidateProfiles = pgTable('candidate_profiles', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  fullName: text('full_name').notNull(),
  email: text('email').notNull(),
  mobile: text('mobile').notNull(),
  city: text('city').notNull(),
  headline: text('headline').notNull(),
  summary: text('summary').notNull(),
  totalExperience: doublePrecision('total_experience').notNull().default(0),
  photoFileId: text('photo_file_id'),
  photoDataUrl: text('photo_data_url'),
  currentCtc: doublePrecision('current_ctc').notNull().default(0),
  expectedCtc: doublePrecision('expected_ctc').notNull().default(0),
  noticePeriodDays: integer('notice_period_days').notNull().default(30),
  servingNotice: boolean('serving_notice').notNull().default(false),
  lastWorkingDay: text('last_working_day').notNull().default(''),
  isLaidOff: boolean('is_laid_off').notNull().default(false),
  previousMnc: text('previous_mnc').notNull().default(''),
  availabilityConfirmedAt: text('availability_confirmed_at').notNull().default(''),
  lastReminderSentAt: text('last_reminder_sent_at').notNull().default(''),
  severanceDocStatus: text('severance_doc_status').notNull().default('unverified'),
  severanceDocName: text('severance_doc_name').notNull().default(''),
  severanceDocDataUrl: text('severance_doc_data_url').notNull().default(''),
  severanceDocSource: text('severance_doc_source').notNull().default(''),
  severanceVerifiedAt: text('severance_verified_at').notNull().default(''),
  trustScore: integer('trust_score').notNull().default(35),
  preferredModes: jsonb('preferred_modes').$type<string[]>().notNull().default([]),
  preferredCities: jsonb('preferred_cities').$type<string[]>().notNull().default([]),
  relocate: boolean('relocate').notNull().default(false),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  experience: jsonb('experience').$type<ExperienceItem[]>().notNull().default([]),
  education: jsonb('education').$type<EducationItem[]>().notNull().default([]),
  projects: jsonb('projects').$type<ProjectItem[]>().notNull().default([]),
  links: jsonb('links').$type<{ label: string; url: string }[]>().notNull().default([]),
  githubUsername: text('github_username').notNull().default(''),
  linkedinUrl: text('linkedin_url').notNull().default(''),
  autofillSources: jsonb('autofill_sources')
    .$type<Record<string, 'resume' | 'github' | 'linkedin' | 'manual'>>()
    .notNull()
    .default({}),
  onboardingStep: integer('onboarding_step').notNull().default(1),
  skippedSteps: jsonb('skipped_steps').$type<number[]>().notNull().default([]),
  completeness: integer('completeness').notNull().default(20),
  visibility: text('visibility').notNull().default('public'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const jobs = pgTable('jobs', {
  id: text('id').primaryKey(),
  recruiterId: text('recruiter_id').notNull(),
  companyId: text('company_id').notNull(),
  title: text('title').notNull(),
  designation: text('designation').notNull(),
  hideDesignation: boolean('hide_designation').notNull().default(false),
  companyName: text('company_name').notNull(),
  hideCompany: boolean('hide_company').notNull().default(false),
  function: text('function').notNull(),
  industry: text('industry').notNull(),
  employmentType: text('employment_type').notNull(),
  workMode: text('work_mode').notNull(),
  locations: jsonb('locations').$type<string[]>().notNull().default([]),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  openings: integer('openings').notNull().default(1),
  minExp: doublePrecision('min_exp').notNull().default(0),
  maxExp: doublePrecision('max_exp').notNull().default(5),
  minSalary: doublePrecision('min_salary').notNull().default(0),
  maxSalary: doublePrecision('max_salary').notNull().default(0),
  hideBudget: boolean('hide_budget').notNull().default(false),
  education: text('education').notNull().default(''),
  skills: jsonb('skills').$type<string[]>().notNull().default([]),
  description: text('description').notNull(),
  postingType: text('posting_type').notNull().default('standard'),
  premiumCreditUsed: boolean('premium_credit_used').notNull().default(false),
  screeningQuestions: jsonb('screening_questions')
    .$type<ScreeningQuestion[]>()
    .notNull()
    .default([]),
  status: text('status').notNull().default('draft'),
  draftStep: integer('draft_step').notNull().default(1),
  consentAccepted: boolean('consent_accepted').notNull().default(false),
  consentAt: text('consent_at'),
  consentBy: text('consent_by'),
  consentVersion: text('consent_version'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const applications = pgTable('applications', {
  id: text('id').primaryKey(),
  jobId: text('job_id').notNull(),
  candidateId: text('candidate_id').notNull(),
  recruiterId: text('recruiter_id').notNull(),
  stage: text('stage').notNull().default('applied'),
  coverNote: text('cover_note').notNull().default(''),
  answers: jsonb('answers').$type<ScreeningAnswer[]>().notNull().default([]),
  recruiterNotes: text('recruiter_notes').notNull().default(''),
  hasMustHaveMismatch: boolean('has_must_have_mismatch').notNull().default(false),
  recommendedFromJobTitle: text('recommended_from_job_title'),
  tags: jsonb('tags').$type<ApplicationTag[]>().notNull().default([]),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const interviews = pgTable('interviews', {
  id: text('id').primaryKey(),
  applicationId: text('application_id').notNull(),
  jobId: text('job_id').notNull(),
  candidateId: text('candidate_id').notNull(),
  recruiterId: text('recruiter_id').notNull(),
  roundTitle: text('round_title').notNull(),
  format: text('format').notNull().default('video'),
  durationMinutes: integer('duration_minutes').notNull().default(45),
  timezone: text('timezone').notNull().default('Asia/Kolkata (IST)'),
  meetingLink: text('meeting_link'),
  location: text('location'),
  notes: text('notes').notNull().default(''),
  proposedSlots: jsonb('proposed_slots').$type<InterviewSlot[]>().notNull().default([]),
  candidateAvailableSlotIds: jsonb('candidate_available_slot_ids')
    .$type<string[]>()
    .notNull()
    .default([]),
  candidatePreferredSlots: jsonb('candidate_preferred_slots')
    .$type<InterviewSlot[]>()
    .notNull()
    .default([]),
  candidateAvailabilityNote: text('candidate_availability_note').notNull().default(''),
  confirmedSlot: jsonb('confirmed_slot').$type<InterviewSlot | null>(),
  status: text('status').notNull().default('proposed'),
  feedback: jsonb('feedback').$type<InterviewFeedback | null>(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const savedJobs = pgTable('saved_jobs', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  jobId: text('job_id').notNull(),
  createdAt: text('created_at').notNull(),
});

export const threads = pgTable('threads', {
  id: text('id').primaryKey(),
  jobId: text('job_id').notNull(),
  candidateId: text('candidate_id').notNull(),
  recruiterId: text('recruiter_id').notNull(),
  type: text('type').notNull(),
  lastMessage: text('last_message').notNull(),
  lastMessageAt: text('last_message_at').notNull(),
  lastSenderRole: text('last_sender_role').notNull(),
  unreadForCandidate: integer('unread_for_candidate').notNull().default(0),
  unreadForRecruiter: integer('unread_for_recruiter').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  threadId: text('thread_id').notNull(),
  senderId: text('sender_id').notNull(),
  senderName: text('sender_name').notNull(),
  senderRole: text('sender_role').notNull(),
  body: text('body').notNull(),
  attachmentName: text('attachment_name'),
  createdAt: text('created_at').notNull(),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  category: text('category').notNull(),
  read: boolean('read').notNull().default(false),
  linkView: text('link_view'),
  createdAt: text('created_at').notNull(),
});

export const supportQueries = pgTable('support_queries', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  userEmail: text('user_email').notNull(),
  userRole: text('user_role').notNull(),
  subject: text('subject').notNull(),
  category: text('category').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'),
  adminReply: text('admin_reply'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const credits = pgTable('credits', {
  userId: text('user_id').primaryKey(),
  balance: integer('balance').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').notNull(),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull(),
  detail: text('detail').notNull(),
  createdAt: text('created_at').notNull(),
});

export const settings = pgTable('settings', {
  id: text('id').primaryKey(),
  adminEmails: text('admin_emails').notNull(),
  adminPasswordHash: text('admin_password_hash').notNull().default(''),
  adminMfaQ1: text('admin_mfa_q1').notNull().default(''),
  adminMfaA1Hash: text('admin_mfa_a1_hash').notNull().default(''),
  adminMfaQ2: text('admin_mfa_q2').notNull().default(''),
  adminMfaA2Hash: text('admin_mfa_a2_hash').notNull().default(''),
  demoMode: boolean('demo_mode').notNull().default(true),
  premiumCreditsDefault: integer('premium_credits_default').notNull().default(5),
  assistantEnabled: boolean('assistant_enabled').notNull().default(true),
  emailAlertsEnabled: boolean('email_alerts_enabled').notNull().default(true),
  llmProvider: text('llm_provider').notNull().default('gemini'),
});

export const emailLogs = pgTable('email_logs', {
  id: text('id').primaryKey(),
  recipientUserId: text('recipient_user_id').notNull(),
  recipientEmail: text('recipient_email').notNull(),
  recipientName: text('recipient_name').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  status: text('status').notNull().default('logged'), // 'sent' | 'logged' | 'failed'
  provider: text('provider').notNull().default('hireginie-mailer'),
  triggerType: text('trigger_type').notNull().default('weekly_auto'), // 'weekly_auto' | 'manual_admin'
  createdAt: text('created_at').notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  profiles: many(candidateProfiles),
}));

export const candidateProfilesRelations = relations(candidateProfiles, ({ one }) => ({
  user: one(users, {
    fields: [candidateProfiles.userId],
    references: [users.id],
  }),
}));

export const messagesRelations = relations(messages, ({ one }) => ({
  thread: one(threads, {
    fields: [messages.threadId],
    references: [threads.id],
  }),
}));
