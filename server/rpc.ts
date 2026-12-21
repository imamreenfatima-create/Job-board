import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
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
} from '../src/db/schema.ts';
import { ensureSeeded } from '../src/db/seed.ts';
import { rowToUser } from '../src/db/users.ts';
import { computeCandidateTrustScore } from '../src/lib/trustScore.ts';
import { normalizeExistingJobDescription, stripMarkdownHashtags } from '../src/lib/jdFormat.ts';
import { getAdminMfaConfig } from './adminAuth.ts';
import { rowToEmailLog, runWeeklyAvailabilityReminderSweep } from './email.ts';
import type {
  Application,
  ApplicationStage,
  ApplicationTag,
  AppNotification,
  AuditLogEntry,
  CandidateProfile,
  Company,
  Interview,
  InterviewFeedback,
  InterviewFormat,
  InterviewRecommendation,
  InterviewSlot,
  InterviewStatus,
  Job,
  Message,
  SupportQuery,
  SystemSettings,
  Thread,
  User,
  UserRole,
} from '../src/types.ts';

const CONSENT_VERSION = 'v1.0-2026';

const CITY_COORDS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Gurugram: { lat: 28.4595, lng: 77.0266 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
};

function computeInterviewMetrics(params: {
  scopedJobs: Job[];
  scopedApps: Application[];
  scopedInterviews: Interview[];
  userMap: Map<string, User>;
}) {
  const { scopedJobs, scopedApps, scopedInterviews, userMap } = params;
  const nowMs = Date.now();
  const next7DaysMs = nowMs + 7 * 86400 * 1000;
  const appById = new Map(scopedApps.map((a) => [a.id, a]));

  const hiredApps = scopedApps.filter((a) => a.stage === 'hired');
  const avgTimeToHireDays =
    hiredApps.length > 0
      ? Number(
          (
            hiredApps.reduce((sum, a) => {
              const diffDays = Math.max(
                0.1,
                (new Date(a.updatedAt).getTime() - new Date(a.createdAt).getTime()) / 86400000
              );
              return sum + diffDays;
            }, 0) / hiredApps.length
          ).toFixed(1)
        )
      : null;

  const activePipelineApps = scopedApps.filter((a) => a.stage !== 'rejected');
  const avgPipelineAgeDays =
    activePipelineApps.length > 0
      ? Number(
          (
            activePipelineApps.reduce((sum, a) => {
              const diffDays = Math.max(0.1, (nowMs - new Date(a.createdAt).getTime()) / 86400000);
              return sum + diffDays;
            }, 0) / activePipelineApps.length
          ).toFixed(1)
        )
      : 0;

  const activeInterviews = scopedInterviews.filter((iv) => iv.status !== 'cancelled');
  const timeToInterviewSamples: number[] = [];
  const turnaroundHourSamples: number[] = [];

  for (const iv of activeInterviews) {
    const app = appById.get(iv.applicationId);
    if (app) {
      const diffDays =
        (new Date(iv.createdAt).getTime() - new Date(app.createdAt).getTime()) / 86400000;
      if (Number.isFinite(diffDays) && diffDays >= 0) {
        timeToInterviewSamples.push(Math.max(0.1, diffDays));
      }
    }
    if (
      iv.status === 'availability_submitted' ||
      iv.status === 'confirmed' ||
      iv.status === 'completed'
    ) {
      const diffHrs =
        (new Date(iv.updatedAt).getTime() - new Date(iv.createdAt).getTime()) / 3600000;
      if (Number.isFinite(diffHrs) && diffHrs >= 0) {
        turnaroundHourSamples.push(Math.max(0.5, diffHrs));
      }
    }
  }

  const avgTimeToInterviewDays =
    timeToInterviewSamples.length > 0
      ? Number(
          (
            timeToInterviewSamples.reduce((s, v) => s + v, 0) / timeToInterviewSamples.length
          ).toFixed(1)
        )
      : null;

  const avgResponseTurnaroundHours =
    turnaroundHourSamples.length > 0
      ? Number(
          (
            turnaroundHourSamples.reduce((s, v) => s + v, 0) / turnaroundHourSamples.length
          ).toFixed(1)
        )
      : null;

  const totalScopedApps = scopedApps.length;
  const screenedPlus = scopedApps.filter((a) =>
    ['screening', 'shortlisted', 'interview', 'offer', 'hired'].includes(a.stage)
  ).length;
  const shortlistedPlus = scopedApps.filter((a) =>
    ['shortlisted', 'interview', 'offer', 'hired'].includes(a.stage)
  ).length;
  const interviewPlus = scopedApps.filter((a) =>
    ['interview', 'offer', 'hired'].includes(a.stage)
  ).length;
  const offerPlus = scopedApps.filter((a) => ['offer', 'hired'].includes(a.stage)).length;
  const hiredTotal = hiredApps.length;

  const pct = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) : 0);

  const confirmedOrCompleted = activeInterviews.filter(
    (iv) => iv.status === 'confirmed' || iv.status === 'completed'
  ).length;
  const slotConfirmationRate = pct(confirmedOrCompleted, activeInterviews.length);

  const funnel = [
    {
      key: 'applied',
      label: 'Applied',
      count: totalScopedApps,
      pctOfTotal: totalScopedApps > 0 ? 100 : 0,
      stepConversionPct: 100,
    },
    {
      key: 'screening',
      label: 'Screened+',
      count: screenedPlus,
      pctOfTotal: pct(screenedPlus, totalScopedApps),
      stepConversionPct: pct(screenedPlus, totalScopedApps),
    },
    {
      key: 'shortlisted',
      label: 'Shortlisted+',
      count: shortlistedPlus,
      pctOfTotal: pct(shortlistedPlus, totalScopedApps),
      stepConversionPct: pct(shortlistedPlus, screenedPlus),
    },
    {
      key: 'interview',
      label: 'Interview+',
      count: interviewPlus,
      pctOfTotal: pct(interviewPlus, totalScopedApps),
      stepConversionPct: pct(interviewPlus, shortlistedPlus),
    },
    {
      key: 'offer',
      label: 'Offer+',
      count: offerPlus,
      pctOfTotal: pct(offerPlus, totalScopedApps),
      stepConversionPct: pct(offerPlus, interviewPlus),
    },
    {
      key: 'hired',
      label: 'Hired',
      count: hiredTotal,
      pctOfTotal: pct(hiredTotal, totalScopedApps),
      stepConversionPct: pct(hiredTotal, offerPlus),
    },
  ];

  const interviewerLoadMap = new Map<
    string,
    {
      interviewerId: string;
      name: string;
      email: string;
      activeInterviews: number;
      confirmedCount: number;
      readyToConfirmCount: number;
      awaitingCandidateCount: number;
      totalMinutes: number;
      upcoming7dCount: number;
    }
  >();

  for (const iv of activeInterviews) {
    const rec = userMap.get(iv.recruiterId);
    const entry = interviewerLoadMap.get(iv.recruiterId) || {
      interviewerId: iv.recruiterId,
      name: rec?.name || 'Hiring Lead',
      email: rec?.email || '',
      activeInterviews: 0,
      confirmedCount: 0,
      readyToConfirmCount: 0,
      awaitingCandidateCount: 0,
      totalMinutes: 0,
      upcoming7dCount: 0,
    };
    entry.activeInterviews += 1;
    entry.totalMinutes += iv.durationMinutes || 45;
    if (iv.status === 'confirmed' || iv.status === 'completed') {
      entry.confirmedCount += 1;
    } else if (iv.status === 'availability_submitted') {
      entry.readyToConfirmCount += 1;
    } else if (iv.status === 'proposed') {
      entry.awaitingCandidateCount += 1;
    }

    const relevantSlot = iv.confirmedSlot || iv.proposedSlots[0];
    if (relevantSlot) {
      const slotMs = new Date(relevantSlot.startIso).getTime();
      if (slotMs >= nowMs && slotMs <= next7DaysMs) {
        entry.upcoming7dCount += 1;
      }
    }
    interviewerLoadMap.set(iv.recruiterId, entry);
  }

  for (const j of scopedJobs) {
    if (!interviewerLoadMap.has(j.recruiterId)) {
      const rec = userMap.get(j.recruiterId);
      if (rec) {
        interviewerLoadMap.set(j.recruiterId, {
          interviewerId: j.recruiterId,
          name: rec.name,
          email: rec.email,
          activeInterviews: 0,
          confirmedCount: 0,
          readyToConfirmCount: 0,
          awaitingCandidateCount: 0,
          totalMinutes: 0,
          upcoming7dCount: 0,
        });
      }
    }
  }

  const interviewerLoad = Array.from(interviewerLoadMap.values()).sort(
    (a, b) => b.totalMinutes - a.totalMinutes || b.activeInterviews - a.activeInterviews
  );

  const roleLoad = scopedJobs
    .filter((j) => j.status === 'live' || scopedApps.some((a) => a.jobId === j.id))
    .map((j) => {
      const roleApps = scopedApps.filter((a) => a.jobId === j.id);
      const roleInts = activeInterviews.filter((iv) => iv.jobId === j.id);
      const roleShortPlus = roleApps.filter((a) =>
        ['shortlisted', 'interview', 'offer', 'hired'].includes(a.stage)
      ).length;
      const roleMinutes = roleInts.reduce((s, iv) => s + (iv.durationMinutes || 45), 0);
      return {
        jobId: j.id,
        title: j.title,
        applicants: roleApps.length,
        shortlistedPlus: roleShortPlus,
        activeInterviews: roleInts.length,
        confirmedInterviews: roleInts.filter((iv) => iv.status === 'confirmed').length,
        totalMinutes: roleMinutes,
        conversionPct: pct(roleShortPlus, roleApps.length),
      };
    })
    .sort((a, b) => b.activeInterviews - a.activeInterviews || b.applicants - a.applicants)
    .slice(0, 6);

  const formatBreakdown = {
    video: activeInterviews.filter((iv) => iv.format === 'video').length,
    phone: activeInterviews.filter((iv) => iv.format === 'phone').length,
    onsite: activeInterviews.filter((iv) => iv.format === 'onsite').length,
  };

  const feedbackEntries = activeInterviews
    .map((iv) => iv.feedback)
    .filter((f): f is InterviewFeedback => Boolean(f));
  const fbCount = feedbackEntries.length;
  const avgFb = (pick: (f: InterviewFeedback) => number) =>
    fbCount > 0
      ? Number((feedbackEntries.reduce((s, f) => s + pick(f), 0) / fbCount).toFixed(1))
      : null;
  const recommendationCounts = {
    strong_hire: feedbackEntries.filter((f) => f.recommendation === 'strong_hire').length,
    hire: feedbackEntries.filter((f) => f.recommendation === 'hire').length,
    leaning_no: feedbackEntries.filter((f) => f.recommendation === 'leaning_no').length,
    no_hire: feedbackEntries.filter((f) => f.recommendation === 'no_hire').length,
  };
  const hireSignalRate = pct(
    recommendationCounts.strong_hire + recommendationCounts.hire,
    fbCount
  );

  return {
    avgTimeToHireDays,
    avgPipelineAgeDays,
    avgTimeToInterviewDays,
    avgResponseTurnaroundHours,
    hiredCount: hiredTotal,
    totalApplications: totalScopedApps,
    activeInterviewsCount: activeInterviews.length,
    confirmedInterviewsCount: confirmedOrCompleted,
    readyToConfirmCount: activeInterviews.filter(
      (iv) => iv.status === 'availability_submitted'
    ).length,
    awaitingCandidateCount: activeInterviews.filter((iv) => iv.status === 'proposed').length,
    cancelledCount: scopedInterviews.filter((iv) => iv.status === 'cancelled').length,
    totalScheduledHours: Number(
      (activeInterviews.reduce((s, iv) => s + (iv.durationMinutes || 45), 0) / 60).toFixed(1)
    ),
    applyToShortlistRate: pct(shortlistedPlus, totalScopedApps),
    shortlistToInterviewRate: pct(interviewPlus, shortlistedPlus),
    interviewToOfferRate: pct(offerPlus, interviewPlus),
    overallHireRate: pct(hiredTotal, totalScopedApps),
    slotConfirmationRate,
    funnel,
    interviewerLoad,
    roleLoad,
    formatBreakdown,
    feedbackCount: fbCount,
    avgOverallRating: avgFb((f) => f.overallRating),
    avgTechnicalRating: avgFb((f) => f.technicalRating),
    avgCommunicationRating: avgFb((f) => f.communicationRating),
    avgProblemSolvingRating: avgFb((f) => f.problemSolvingRating),
    avgCultureFitRating: avgFb((f) => f.cultureFitRating),
    hireSignalRate,
    recommendationCounts,
  };
}

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function httpError(message: string, statusCode: number): Error & { statusCode: number } {
  return Object.assign(new Error(message), { statusCode });
}

function rowToCompany(r: typeof companies.$inferSelect): Company {
  return {
    id: r.id,
    name: r.name,
    industry: r.industry,
    size: r.size,
    website: r.website,
    headquarters: r.headquarters,
    description: r.description,
    logoUrl: r.logoUrl ?? undefined,
    verified: r.verified,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function rowToProfile(r: typeof candidateProfiles.$inferSelect): CandidateProfile {
  const mapped: CandidateProfile = {
    id: r.id,
    userId: r.userId,
    fullName: r.fullName,
    email: r.email,
    mobile: r.mobile,
    city: r.city,
    headline: r.headline,
    summary: r.summary,
    totalExperience: r.totalExperience,
    photoFileId: r.photoFileId ?? undefined,
    photoDataUrl: r.photoDataUrl ?? undefined,
    currentCtc: r.currentCtc,
    expectedCtc: r.expectedCtc,
    noticePeriodDays: r.noticePeriodDays,
    servingNotice: r.servingNotice,
    lastWorkingDay: r.lastWorkingDay,
    isLaidOff: r.isLaidOff ?? true,
    previousMnc: r.previousMnc ?? '',
    availabilityConfirmedAt: r.availabilityConfirmedAt ?? '',
    lastReminderSentAt: r.lastReminderSentAt ?? '',
    severanceDocStatus:
      (r.severanceDocStatus as CandidateProfile['severanceDocStatus']) || 'unverified',
    severanceDocName: r.severanceDocName ?? '',
    severanceDocDataUrl: r.severanceDocDataUrl || undefined,
    severanceDocSource:
      (r.severanceDocSource as CandidateProfile['severanceDocSource']) || '',
    severanceVerifiedAt: r.severanceVerifiedAt ?? '',
    trustScore: r.trustScore ?? 35,
    preferredModes: r.preferredModes ?? [],
    preferredCities: r.preferredCities ?? [],
    relocate: r.relocate,
    skills: r.skills ?? [],
    experience: r.experience ?? [],
    education: r.education ?? [],
    projects: r.projects ?? [],
    links: r.links ?? [],
    githubUsername: r.githubUsername,
    linkedinUrl: r.linkedinUrl,
    autofillSources: r.autofillSources ?? {},
    onboardingStep: r.onboardingStep,
    skippedSteps: r.skippedSteps ?? [],
    completeness: r.completeness,
    visibility: (r.visibility as CandidateProfile['visibility']) || 'public',
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
  mapped.trustScore = computeCandidateTrustScore(mapped).score;
  return mapped;
}

function rowToJob(r: typeof jobs.$inferSelect): Job {
  return {
    id: r.id,
    recruiterId: r.recruiterId,
    companyId: r.companyId,
    title: r.title,
    designation: r.designation,
    hideDesignation: r.hideDesignation,
    companyName: r.companyName,
    hideCompany: r.hideCompany,
    function: r.function,
    industry: r.industry,
    employmentType: r.employmentType as Job['employmentType'],
    workMode: r.workMode as Job['workMode'],
    locations: r.locations ?? [],
    lat: r.lat,
    lng: r.lng,
    openings: r.openings,
    minExp: r.minExp,
    maxExp: r.maxExp,
    minSalary: r.minSalary,
    maxSalary: r.maxSalary,
    hideBudget: r.hideBudget,
    education: r.education,
    skills: r.skills ?? [],
    description: r.description,
    postingType: (r.postingType as Job['postingType']) || 'standard',
    premiumCreditUsed: r.premiumCreditUsed,
    screeningQuestions: r.screeningQuestions ?? [],
    status: (r.status as Job['status']) || 'draft',
    draftStep: r.draftStep,
    consentAccepted: r.consentAccepted,
    consentAt: r.consentAt ?? undefined,
    consentBy: r.consentBy ?? undefined,
    consentVersion: r.consentVersion ?? undefined,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function normalizeTags(raw: unknown): ApplicationTag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ApplicationTag[] = [];
  for (const item of raw.slice(0, 15)) {
    const label = String(item?.label || '').trim().slice(0, 36);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const cat = item?.category;
    const category: ApplicationTag['category'] =
      cat === 'skill' || cat === 'source' || cat === 'custom' ? cat : 'custom';
    out.push({ label, category });
  }
  return out;
}

function rowToApplication(r: typeof applications.$inferSelect): Application {
  return {
    id: r.id,
    jobId: r.jobId,
    candidateId: r.candidateId,
    recruiterId: r.recruiterId,
    stage: r.stage as ApplicationStage,
    coverNote: r.coverNote,
    answers: r.answers ?? [],
    recruiterNotes: r.recruiterNotes,
    hasMustHaveMismatch: r.hasMustHaveMismatch,
    recommendedFromJobTitle: r.recommendedFromJobTitle ?? undefined,
    tags: r.tags ?? [],
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function rowToInterview(r: typeof interviews.$inferSelect): Interview {
  return {
    id: r.id,
    applicationId: r.applicationId,
    jobId: r.jobId,
    candidateId: r.candidateId,
    recruiterId: r.recruiterId,
    roundTitle: r.roundTitle,
    format: (r.format as InterviewFormat) || 'video',
    durationMinutes: r.durationMinutes,
    timezone: r.timezone,
    meetingLink: r.meetingLink ?? undefined,
    location: r.location ?? undefined,
    notes: r.notes ?? '',
    proposedSlots: r.proposedSlots ?? [],
    candidateAvailableSlotIds: r.candidateAvailableSlotIds ?? [],
    candidatePreferredSlots: r.candidatePreferredSlots ?? [],
    candidateAvailabilityNote: r.candidateAvailabilityNote ?? '',
    confirmedSlot: r.confirmedSlot ?? undefined,
    status: (r.status as InterviewStatus) || 'proposed',
    feedback: r.feedback ?? undefined,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function sanitizeMeetingLink(raw: unknown): string | null {
  const val = String(raw || '').trim();
  if (!val) return null;
  let parsed: URL;
  try {
    parsed = new URL(val);
  } catch {
    throw httpError('Meeting link must be a valid https:// or http:// URL.', 400);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw httpError('Meeting link must use https:// or http://.', 400);
  }
  return parsed.toString().slice(0, 500);
}

function normalizeSlots(raw: unknown, maxSlots = 8): InterviewSlot[] {
  if (!Array.isArray(raw)) return [];
  const out: InterviewSlot[] = [];
  for (const item of raw.slice(0, maxSlots)) {
    const startMs = Date.parse(String(item?.startIso || ''));
    const endMs = Date.parse(String(item?.endIso || ''));
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      throw httpError('Each interview slot must have a valid start time before its end time.', 400);
    }
    const slotId =
      typeof item?.id === 'string' && item.id.trim()
        ? item.id.trim().slice(0, 64)
        : genId('slot');
    out.push({
      id: slotId,
      startIso: new Date(startMs).toISOString(),
      endIso: new Date(endMs).toISOString(),
      label: typeof item?.label === 'string' && item.label.trim() ? item.label.trim().slice(0, 100) : undefined,
    });
  }
  return out.sort((a, b) => a.startIso.localeCompare(b.startIso));
}

function rowToThread(r: typeof threads.$inferSelect): Thread {
  return {
    id: r.id,
    jobId: r.jobId,
    candidateId: r.candidateId,
    recruiterId: r.recruiterId,
    type: r.type as Thread['type'],
    lastMessage: r.lastMessage,
    lastMessageAt: r.lastMessageAt,
    lastSenderRole: r.lastSenderRole as UserRole,
    unreadForCandidate: r.unreadForCandidate,
    unreadForRecruiter: r.unreadForRecruiter,
    createdAt: r.createdAt,
  };
}

function rowToMessage(r: typeof messages.$inferSelect): Message {
  return {
    id: r.id,
    threadId: r.threadId,
    senderId: r.senderId,
    senderName: r.senderName,
    senderRole: r.senderRole as UserRole,
    body: r.body,
    attachmentName: r.attachmentName ?? undefined,
    createdAt: r.createdAt,
  };
}

function rowToNotification(r: typeof notifications.$inferSelect): AppNotification {
  return {
    id: r.id,
    userId: r.userId,
    title: r.title,
    body: r.body,
    category: r.category as AppNotification['category'],
    read: r.read,
    linkView: r.linkView ?? undefined,
    createdAt: r.createdAt,
  };
}

function rowToQuery(r: typeof supportQueries.$inferSelect): SupportQuery {
  return {
    id: r.id,
    userId: r.userId,
    userName: r.userName,
    userEmail: r.userEmail,
    userRole: r.userRole as UserRole,
    subject: r.subject,
    category: r.category as SupportQuery['category'],
    message: r.message,
    status: r.status as SupportQuery['status'],
    adminReply: r.adminReply ?? undefined,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

function rowToAudit(r: typeof auditLogs.$inferSelect): AuditLogEntry {
  return {
    id: r.id,
    actorId: r.actorId,
    actorEmail: r.actorEmail,
    actorRole: r.actorRole as AuditLogEntry['actorRole'],
    action: r.action,
    entity: r.entity,
    entityId: r.entityId,
    detail: r.detail,
    createdAt: r.createdAt,
  };
}

const MAX_LIVE_JOBS_PER_RECRUITER = 5;

async function countRecruiterLiveJobs(userId: string, excludeJobId?: string): Promise<number> {
  const rows = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(eq(jobs.recruiterId, userId), eq(jobs.status, 'live')));
  return rows.filter((r) => !excludeJobId || r.id !== excludeJobId).length;
}

async function assertRecruiterLiveJobLimit(user: User, excludeJobId?: string): Promise<void> {
  if (user.role === 'admin') return;
  const liveCount = await countRecruiterLiveJobs(user.id, excludeJobId);
  if (liveCount >= MAX_LIVE_JOBS_PER_RECRUITER) {
    throw httpError(
      `You already have ${MAX_LIVE_JOBS_PER_RECRUITER} live jobs (maximum allowed per account). Pause, close, or delete one live job to publish another.`,
      400
    );
  }
}

function rowToSettings(r: typeof settings.$inferSelect): SystemSettings {
  const mfa = getAdminMfaConfig(r);
  return {
    admin_emails: r.adminEmails,
    demo_mode: r.demoMode,
    premium_credits_default: r.premiumCreditsDefault,
    assistant_enabled: r.assistantEnabled,
    email_alerts_enabled: r.emailAlertsEnabled,
    llm_provider: r.llmProvider,
    admin_mfa_configured: mfa.configured,
    admin_mfa_q1: mfa.q1,
    admin_mfa_q2: mfa.q2,
  };
}

export function calcCompleteness(p: Partial<CandidateProfile>): number {
  let score = 0;
  if (p.fullName?.trim()) score += 10;
  if (p.email?.trim()) score += 10;
  if (p.mobile?.trim()) score += 10;
  if (p.city?.trim()) score += 6;
  if (p.headline?.trim()) score += 8;
  if (p.summary?.trim()) score += 8;
  if ((p.totalExperience ?? 0) > 0) score += 4;
  if (p.skills && p.skills.length > 0) score += 10;
  if (p.projects && p.projects.length > 0) score += 8;
  if (p.experience && p.experience.length > 0) score += 8;
  if (p.photoDataUrl || p.photoFileId) score += 6;
  if ((p.currentCtc ?? 0) > 0 || (p.expectedCtc ?? 0) > 0) score += 6;
  if (p.preferredCities && p.preferredCities.length > 0) score += 6;
  return Math.min(100, score);
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateCommuteMinutes(
  distanceKm: number,
  mode: 'walk' | 'bike' | 'car' | 'transit'
): number {
  const speedsKmh = { walk: 4.8, bike: 16, car: 22, transit: 20 };
  const overhead = { walk: 0, bike: 3, car: 6, transit: 10 };
  return Math.max(3, Math.round((distanceKm / speedsKmh[mode]) * 60 + overhead[mode]));
}

function computeProfileJobMatch(
  candProfile: CandidateProfile,
  job: Pick<Job, 'title' | 'skills' | 'minExp' | 'maxExp'>
): number {
  const jobSkills = new Set(job.skills.map((s) => s.toLowerCase()));
  const candSkills = candProfile.skills.map((s) => s.toLowerCase());
  const overlap = candSkills.filter((s) => jobSkills.has(s)).length;
  const skillRatio = jobSkills.size > 0 ? overlap / jobSkills.size : 0.4;

  const titleWords = job.title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
  const candText = `${candProfile.headline} ${candProfile.summary}`.toLowerCase();
  const titleHits = titleWords.filter((w) => candText.includes(w)).length;
  const titleRatio = titleWords.length > 0 ? titleHits / titleWords.length : 0.3;

  const expFit =
    candProfile.totalExperience >= job.minExp && candProfile.totalExperience <= job.maxExp + 3
      ? 1
      : candProfile.totalExperience >= Math.max(0, job.minExp - 2)
      ? 0.6
      : 0.3;

  const raw = Math.round(skillRatio * 64 + titleRatio * 20 + expFit * 16);
  return Math.min(100, Math.max(22, raw));
}

function isRecruiterOwner(
  ownerId: string,
  companyId: string | undefined,
  viewer: User,
  demoMode: boolean
): boolean {
  if (viewer.role === 'admin') return true;
  if (ownerId === viewer.id) return true;
  if (
    demoMode &&
    viewer.role === 'recruiter' &&
    viewer.companyId &&
    (companyId === viewer.companyId ||
      (viewer.companyId === 'comp_kestrel' && ownerId === 'usr_rec_1'))
  ) {
    return true;
  }
  return false;
}

function presentJobForViewer(
  job: Job,
  viewer: User,
  demoMode: boolean,
  allApps: Application[],
  savedJobIds: Set<string>,
  candProfile?: CandidateProfile | null
): Job {
  const ownerOrAdmin = isRecruiterOwner(job.recruiterId, job.companyId, viewer, demoMode);
  const applicantCount = allApps.filter((a) => a.jobId === job.id).length;
  const isSaved = savedJobIds.has(job.id);

  let matchScore: number | undefined;
  if (candProfile) {
    matchScore = computeProfileJobMatch(candProfile, job);
  }

  if (ownerOrAdmin) {
    return { ...job, applicantCount, isSaved, matchScore };
  }

  return {
    ...job,
    companyName: job.hideCompany ? 'Confidential Company' : job.companyName,
    designation: job.hideDesignation ? 'Confidential Role' : job.designation,
    minSalary: job.hideBudget ? 0 : job.minSalary,
    maxSalary: job.hideBudget ? 0 : job.maxSalary,
    applicantCount,
    isSaved,
    matchScore,
  };
}

function inferCoords(locations: string[]): { lat: number; lng: number } {
  const text = locations.join(' ').toLowerCase();
  if (text.includes('indiranagar')) return { lat: 12.9784, lng: 77.6408 };
  if (text.includes('koramangala')) return { lat: 12.9352, lng: 77.6245 };
  if (text.includes('whitefield')) return { lat: 12.9698, lng: 77.75 };
  if (text.includes('hsr')) return { lat: 12.9121, lng: 77.6446 };
  if (text.includes('mumbai') || text.includes('bkc')) return CITY_COORDS.Mumbai;
  if (text.includes('hyderabad') || text.includes('hitec')) return CITY_COORDS.Hyderabad;
  if (text.includes('pune')) return CITY_COORDS.Pune;
  if (text.includes('delhi') || text.includes('gurugram')) return CITY_COORDS.Delhi;
  if (text.includes('chennai')) return CITY_COORDS.Chennai;
  return {
    lat: CITY_COORDS.Bengaluru.lat + (Math.random() - 0.5) * 0.04,
    lng: CITY_COORDS.Bengaluru.lng + (Math.random() - 0.5) * 0.04,
  };
}

function requireRole(user: User, roles: UserRole[]): User {
  if (!roles.includes(user.role)) {
    throw httpError('You do not have permission to perform this action.', 403);
  }
  return user;
}

async function addAudit(
  actor: { id: string; email: string; role: UserRole | 'system' },
  action: string,
  entity: string,
  entityId: string,
  detail: string
): Promise<void> {
  await db.insert(auditLogs).values({
    id: genId('aud'),
    actorId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    action,
    entity,
    entityId,
    detail,
    createdAt: new Date().toISOString(),
  });
}

async function getGlobalSettings(): Promise<typeof settings.$inferSelect> {
  const rows = await db.select().from(settings).where(eq(settings.id, 'global')).limit(1);
  if (rows.length > 0) return rows[0];
  return {
    id: 'global',
    adminEmails: 'amreen.fatima@hireginie.com',
    adminPasswordHash: '',
    adminMfaQ1: '',
    adminMfaA1Hash: '',
    adminMfaQ2: '',
    adminMfaA2Hash: '',
    demoMode: true,
    premiumCreditsDefault: 5,
    assistantEnabled: true,
    emailAlertsEnabled: false,
    llmProvider: 'gemini',
  };
}

async function hydrateThreadsList(rawThreads: Thread[], viewer: User): Promise<Thread[]> {
  if (rawThreads.length === 0) return [];
  const [allJobs, allUsers, allProfiles, allApps] = await Promise.all([
    db.select().from(jobs),
    db.select().from(users),
    db.select().from(candidateProfiles),
    db.select().from(applications),
  ]);

  const jobMap = new Map(allJobs.map((j) => [j.id, rowToJob(j)]));
  const userMap = new Map(allUsers.map((u) => [u.id, rowToUser(u)]));
  const profileMap = new Map(allProfiles.map((p) => [p.userId, rowToProfile(p)]));

  return rawThreads.map((t) => {
    const job = jobMap.get(t.jobId);
    const candidate = userMap.get(t.candidateId);
    const recruiter = userMap.get(t.recruiterId);
    const candProfile = profileMap.get(t.candidateId);
    const app = allApps.find((a) => a.jobId === t.jobId && a.candidateId === t.candidateId);
    const isCandidateViewer = viewer.id === t.candidateId;

    const companyName = job
      ? job.hideCompany && isCandidateViewer
        ? 'Confidential Company'
        : job.companyName
      : 'Company';

    return {
      ...t,
      jobTitle: job?.title ?? 'Role',
      companyName,
      otherPartyName: isCandidateViewer
        ? recruiter?.name ?? 'Recruiter'
        : candidate?.name ?? 'Candidate',
      otherPartyRole: isCandidateViewer ? 'recruiter' : 'candidate',
      otherPartyHeadline: isCandidateViewer ? companyName : candProfile?.headline ?? '',
      applicationStage: app?.stage as ApplicationStage | undefined,
      applicationId: app?.id,
    };
  });
}

async function hydrateThreadSingle(t: Thread, viewer: User): Promise<Thread> {
  const list = await hydrateThreadsList([t], viewer);
  return list[0];
}

async function hydrateInterviewsList(raw: Interview[], viewer: User, demoMode: boolean): Promise<Interview[]> {
  if (raw.length === 0) return [];
  const [allJobs, allUsers, allProfiles, allApps] = await Promise.all([
    db.select().from(jobs),
    db.select().from(users),
    db.select().from(candidateProfiles),
    db.select().from(applications),
  ]);
  const jobMap = new Map(allJobs.map((j) => [j.id, rowToJob(j)]));
  const userMap = new Map(allUsers.map((u) => [u.id, rowToUser(u)]));
  const profileMap = new Map(allProfiles.map((p) => [p.userId, rowToProfile(p)]));
  const appMap = new Map(allApps.map((a) => [a.id, rowToApplication(a)]));

  return raw.map((item) => {
    const job = jobMap.get(item.jobId);
    const cand = userMap.get(item.candidateId);
    const prof = profileMap.get(item.candidateId);
    const app = appMap.get(item.applicationId);
    const isCand = viewer.id === item.candidateId;
    const hideComp = job?.hideCompany && isCand && !isRecruiterOwner(item.recruiterId, job?.companyId, viewer, demoMode);
    return {
      ...item,
      candidateName: prof?.fullName || cand?.name || 'Candidate',
      candidateHeadline: prof?.headline || '',
      jobTitle: job?.title || 'Role',
      companyName: hideComp ? 'Confidential Company' : job?.companyName || 'Company',
      applicationStage: app?.stage,
    };
  });
}

export async function handleRpcAction(
  user: User,
  action: string,
  payload: Record<string, any> = {}
): Promise<any> {
  await ensureSeeded();
  if (user.status === 'suspended') {
    throw httpError('This account is suspended. Contact the administrator.', 403);
  }

  try {
    const globalSettings = await getGlobalSettings();

    switch (action) {
      case 'auth.logout': {
        return { loggedOut: true };
      }

      case 'me.get': {
        const [profileRows, creditRows, companyRows] = await Promise.all([
          db
            .select()
            .from(candidateProfiles)
            .where(eq(candidateProfiles.userId, user.id))
            .limit(1),
          db.select().from(credits).where(eq(credits.userId, user.id)).limit(1),
          user.companyId
            ? db.select().from(companies).where(eq(companies.id, user.companyId)).limit(1)
            : Promise.resolve([]),
        ]);
        const profile = profileRows[0] ? rowToProfile(profileRows[0]) : null;
        const company = companyRows[0] ? rowToCompany(companyRows[0]) : null;
        const creditBalance = creditRows[0]?.balance ?? 0;

        return {
          user,
          profile,
          company,
          creditBalance,
          needsOnboarding: user.role === 'candidate' && user.status === 'onboarding',
          settings: {
            demo_mode: globalSettings.demoMode,
            assistant_enabled: globalSettings.assistantEnabled,
          },
        };
      }

      case 'auth.switchRole': {
        const targetRole = payload.role as UserRole;
        if (!['candidate', 'recruiter', 'admin'].includes(targetRole)) {
          throw httpError('Invalid role specified.', 400);
        }
        const adminList = globalSettings.adminEmails
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean);
        const isAdminEmail = adminList.includes(user.email.toLowerCase());

        if (targetRole === 'admin' && !isAdminEmail) {
          throw httpError('Administrator role is restricted to authorized admin emails.', 403);
        }
        if (!globalSettings.demoMode && targetRole !== user.role && !isAdminEmail) {
          throw httpError('Role switching is disabled when Demo Mode is off.', 403);
        }

        const now = new Date().toISOString();
        let nextCompanyId = user.companyId ?? null;

        if (targetRole === 'recruiter' || targetRole === 'admin') {
          if (!nextCompanyId) {
            if (globalSettings.demoMode) {
              nextCompanyId = 'comp_kestrel';
            } else {
              nextCompanyId = genId('comp');
              await db.insert(companies).values({
                id: nextCompanyId,
                name: `${user.name}'s Team`,
                industry: 'Technology',
                size: '10–50 employees',
                website: '',
                headquarters: 'Bengaluru',
                description: '',
                verified: false,
                createdAt: now,
                updatedAt: now,
              });
            }
          }
          await db
            .insert(credits)
            .values({
              userId: user.id,
              balance: globalSettings.premiumCreditsDefault,
              updatedAt: now,
            })
            .onConflictDoNothing();
        }

        if (targetRole === 'candidate') {
          const existingProfile = await db
            .select()
            .from(candidateProfiles)
            .where(eq(candidateProfiles.userId, user.id))
            .limit(1);
          if (existingProfile.length === 0) {
            await db.insert(candidateProfiles).values({
              id: genId('prof'),
              userId: user.id,
              fullName: user.name,
              email: user.email,
              mobile: '',
              city: 'Bengaluru',
              headline: 'Software Engineer · Open to Opportunities',
              summary: '',
              totalExperience: 2,
              currentCtc: 0,
              expectedCtc: 0,
              noticePeriodDays: 30,
              servingNotice: false,
              lastWorkingDay: '',
              preferredModes: ['Hybrid', 'Remote'],
              preferredCities: ['Bengaluru'],
              relocate: false,
              skills: ['TypeScript', 'React', 'PostgreSQL'],
              experience: [],
              education: [],
              projects: [],
              links: [],
              githubUsername: '',
              linkedinUrl: '',
              autofillSources: {},
              onboardingStep: 1,
              skippedSteps: [],
              completeness: 45,
              visibility: 'public',
              createdAt: now,
              updatedAt: now,
            });
          }
        }

        const [updatedRow] = await db
          .update(users)
          .set({
            role: targetRole,
            status: 'active',
            companyId: nextCompanyId,
            lastSeenAt: now,
          })
          .where(eq(users.id, user.id))
          .returning();

        const updatedUser = rowToUser(updatedRow);
        const [profileRows, creditRows, companyRows] = await Promise.all([
          db
            .select()
            .from(candidateProfiles)
            .where(eq(candidateProfiles.userId, updatedUser.id))
            .limit(1),
          db.select().from(credits).where(eq(credits.userId, updatedUser.id)).limit(1),
          updatedUser.companyId
            ? db
                .select()
                .from(companies)
                .where(eq(companies.id, updatedUser.companyId))
                .limit(1)
            : Promise.resolve([]),
        ]);

        await addAudit(
          { id: updatedUser.id, email: updatedUser.email, role: updatedUser.role },
          'auth.switchRole',
          'User',
          updatedUser.id,
          `Switched workspace role to ${targetRole}`
        );

        return {
          user: updatedUser,
          profile: profileRows[0] ? rowToProfile(profileRows[0]) : null,
          company: companyRows[0] ? rowToCompany(companyRows[0]) : null,
          creditBalance: creditRows[0]?.balance ?? 0,
          needsOnboarding: false,
          settings: {
            demo_mode: globalSettings.demoMode,
            assistant_enabled: globalSettings.assistantEnabled,
          },
        };
      }

      case 'profile.get': {
        const targetUserId =
          payload.userId && user.role !== 'candidate' ? String(payload.userId) : user.id;
        const rows = await db
          .select()
          .from(candidateProfiles)
          .where(eq(candidateProfiles.userId, targetUserId))
          .limit(1);
        if (rows.length === 0) {
          throw httpError('Candidate profile not found.', 404);
        }
        return { profile: rowToProfile(rows[0]) };
      }

      case 'profile.saveStep': {
        requireRole(user, ['candidate', 'admin']);
        const targetId = user.id;
        const existingRows = await db
          .select()
          .from(candidateProfiles)
          .where(eq(candidateProfiles.userId, targetId))
          .limit(1);

        const now = new Date().toISOString();
        let profile: CandidateProfile;

        if (existingRows.length === 0) {
          const [created] = await db
            .insert(candidateProfiles)
            .values({
              id: genId('prof'),
              userId: targetId,
              fullName: user.name,
              email: user.email,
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
              availabilityConfirmedAt: now,
              lastReminderSentAt: '',
              preferredModes: ['Hybrid'],
              preferredCities: ['Bengaluru'],
              relocate: false,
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
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          profile = rowToProfile(created);
        } else {
          profile = rowToProfile(existingRows[0]);
        }

        const updates = payload.data || {};
        const step = Number(payload.step || profile.onboardingStep || 1);
        const finalize = Boolean(payload.finalize);

        if (finalize) {
          const nextName = String(updates.fullName ?? profile.fullName ?? '').trim();
          const nextEmail = String(updates.email ?? profile.email ?? '').trim();
          const nextMobile = String(updates.mobile ?? profile.mobile ?? '').trim();
          if (!nextName || !nextEmail || !nextMobile || nextMobile.replace(/\D/g, '').length < 7) {
            throw httpError(
              'Full Name, Email, and a valid Mobile Number are required to save your profile.',
              400
            );
          }
        }

        const allowedFields: (keyof CandidateProfile)[] = [
          'fullName',
          'mobile',
          'city',
          'headline',
          'summary',
          'totalExperience',
          'photoDataUrl',
          'photoFileId',
          'currentCtc',
          'expectedCtc',
          'noticePeriodDays',
          'servingNotice',
          'lastWorkingDay',
          'isLaidOff',
          'previousMnc',
          'availabilityConfirmedAt',
          'preferredModes',
          'preferredCities',
          'relocate',
          'skills',
          'experience',
          'education',
          'projects',
          'links',
          'githubUsername',
          'linkedinUrl',
          'autofillSources',
          'visibility',
        ];
        for (const key of allowedFields) {
          if (updates[key] !== undefined) {
            (profile as any)[key] = updates[key];
          }
        }

        if (
          updates.noticePeriodDays !== undefined ||
          updates.servingNotice !== undefined ||
          updates.lastWorkingDay !== undefined ||
          updates.isLaidOff !== undefined ||
          updates.previousMnc !== undefined ||
          updates.confirmAvailability === true ||
          finalize
        ) {
          profile.availabilityConfirmedAt = now;
        }

        const parsedNotice = Number(profile.noticePeriodDays);
        const safeNoticeDays = Number.isFinite(parsedNotice)
          ? Math.max(0, Math.round(parsedNotice))
          : 30;
        profile.noticePeriodDays = safeNoticeDays;

        profile.skippedSteps = profile.skippedSteps.filter((s) => s !== step);
        profile.onboardingStep = Math.max(profile.onboardingStep, Math.min(3, step));
        profile.completeness = calcCompleteness(profile);
        profile.trustScore = computeCandidateTrustScore(profile).score;
        profile.updatedAt = now;

        const [savedProfileRow] = await db
          .update(candidateProfiles)
          .set({
            fullName: profile.fullName,
            mobile: profile.mobile,
            city: profile.city,
            headline: profile.headline,
            summary: profile.summary,
            totalExperience: Number(profile.totalExperience || 0),
            photoDataUrl: profile.photoDataUrl ?? null,
            photoFileId: profile.photoFileId ?? null,
            currentCtc: Number(profile.currentCtc || 0),
            expectedCtc: Number(profile.expectedCtc || 0),
            noticePeriodDays: safeNoticeDays,
            servingNotice: Boolean(profile.servingNotice),
            lastWorkingDay: String(profile.lastWorkingDay || ''),
            isLaidOff: Boolean(profile.isLaidOff),
            previousMnc: String(profile.previousMnc || '').trim(),
            availabilityConfirmedAt: profile.availabilityConfirmedAt || now,
            trustScore: profile.trustScore,
            preferredModes: profile.preferredModes,
            preferredCities: profile.preferredCities,
            relocate: Boolean(profile.relocate),
            skills: profile.skills,
            experience: profile.experience,
            education: profile.education,
            projects: profile.projects,
            links: profile.links,
            githubUsername: profile.githubUsername,
            linkedinUrl: profile.linkedinUrl,
            autofillSources: profile.autofillSources,
            onboardingStep: profile.onboardingStep,
            skippedSteps: profile.skippedSteps,
            completeness: profile.completeness,
            visibility: profile.visibility,
            updatedAt: now,
          })
          .where(eq(candidateProfiles.id, profile.id))
          .returning();

        const [updatedUserRow] = await db
          .update(users)
          .set({
            name: profile.fullName || user.name,
            status: finalize ? 'active' : user.status,
            lastSeenAt: now,
          })
          .where(eq(users.id, targetId))
          .returning();

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'profile.saveStep',
          'CandidateProfile',
          profile.id,
          `Saved step ${step}${finalize ? ' (finalized)' : ''}`
        );

        return {
          profile: rowToProfile(savedProfileRow),
          user: updatedUserRow ? rowToUser(updatedUserRow) : user,
        };
      }

      case 'profile.skipStep': {
        requireRole(user, ['candidate', 'admin']);
        const rows = await db
          .select()
          .from(candidateProfiles)
          .where(eq(candidateProfiles.userId, user.id))
          .limit(1);
        if (rows.length === 0) throw httpError('Candidate profile not found.', 404);
        const profile = rowToProfile(rows[0]);
        const step = Number(payload.step || 1);
        if (!profile.skippedSteps.includes(step)) {
          profile.skippedSteps.push(step);
        }
        profile.onboardingStep = Math.min(3, step + 1);
        const now = new Date().toISOString();

        const [savedRow] = await db
          .update(candidateProfiles)
          .set({
            skippedSteps: profile.skippedSteps,
            onboardingStep: profile.onboardingStep,
            updatedAt: now,
          })
          .where(eq(candidateProfiles.id, profile.id))
          .returning();

        let nextUser = user;
        if (step === 3 && profile.mobile.trim()) {
          const [uRow] = await db
            .update(users)
            .set({ status: 'active', lastSeenAt: now })
            .where(eq(users.id, user.id))
            .returning();
          if (uRow) nextUser = rowToUser(uRow);
        }
        return { profile: rowToProfile(savedRow), user: nextUser };
      }

      case 'profile.confirmAvailability': {
        requireRole(user, ['candidate', 'admin']);
        const rows = await db
          .select()
          .from(candidateProfiles)
          .where(eq(candidateProfiles.userId, user.id))
          .limit(1);
        if (rows.length === 0) throw httpError('Candidate profile not found.', 404);

        const existing = rowToProfile(rows[0]);
        const now = new Date().toISOString();
        const rawNotice =
          payload.noticePeriodDays !== undefined
            ? Number(payload.noticePeriodDays)
            : existing.noticePeriodDays;
        const safeNotice = Number.isFinite(rawNotice) ? Math.max(0, Math.round(rawNotice)) : 0;
        const nextServing =
          payload.servingNotice !== undefined
            ? Boolean(payload.servingNotice)
            : safeNotice > 0
            ? existing.servingNotice
            : false;
        const nextLwd =
          payload.lastWorkingDay !== undefined
            ? String(payload.lastWorkingDay).trim()
            : existing.lastWorkingDay;
        const nextLaidOff =
          payload.isLaidOff !== undefined ? Boolean(payload.isLaidOff) : existing.isLaidOff;
        const nextPreviousMnc =
          payload.previousMnc !== undefined
            ? String(payload.previousMnc).trim()
            : existing.previousMnc;

        const nextTrust = computeCandidateTrustScore({
          ...existing,
          noticePeriodDays: safeNotice,
          servingNotice: nextServing,
          lastWorkingDay: nextLwd,
          isLaidOff: nextLaidOff,
          previousMnc: nextPreviousMnc,
          availabilityConfirmedAt: now,
        }).score;

        const [savedRow] = await db
          .update(candidateProfiles)
          .set({
            noticePeriodDays: safeNotice,
            servingNotice: nextServing,
            lastWorkingDay: nextLwd,
            isLaidOff: nextLaidOff,
            previousMnc: nextPreviousMnc,
            availabilityConfirmedAt: now,
            trustScore: nextTrust,
            updatedAt: now,
          })
          .where(eq(candidateProfiles.id, existing.id))
          .returning();

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'profile.confirmAvailability',
          'CandidateProfile',
          existing.id,
          `Confirmed weekly availability: ${safeNotice}d notice · LWD ${nextLwd || 'immediate'}`
        );

        return { profile: rowToProfile(savedRow) };
      }

      case 'profile.submitLayoffVerification': {
        requireRole(user, ['candidate', 'admin']);
        const rows = await db
          .select()
          .from(candidateProfiles)
          .where(eq(candidateProfiles.userId, user.id))
          .limit(1);
        if (rows.length === 0) throw httpError('Candidate profile not found.', 404);

        const existing = rowToProfile(rows[0]);
        const mode = String(payload.mode || '').trim() as CandidateProfile['severanceDocSource'];
        if (!['upload', 'camera', 'placeholder', 'attestation'].includes(mode)) {
          throw httpError('Invalid verification mode.', 400);
        }

        const rawDocName = String(payload.docName || '')
          .replace(/[^\w.\- ()]/g, '_')
          .trim()
          .slice(0, 120);
        const rawDocDataUrl =
          typeof payload.docDataUrl === 'string' ? payload.docDataUrl.trim() : '';

        if (mode !== 'attestation') {
          if (!rawDocDataUrl) {
            throw httpError('Please attach or capture a severance document first.', 400);
          }
          if (rawDocDataUrl.length > 2_800_000) {
            throw httpError('Severance document exceeds 2 MB limit.', 400);
          }
          if (
            !/^data:(image\/(png|jpeg|jpg|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i.test(
              rawDocDataUrl
            )
          ) {
            throw httpError(
              'Unsupported file format. Upload a PNG, JPG, WEBP image or PDF document.',
              400
            );
          }
        }

        const nextPreviousMnc =
          payload.previousMnc !== undefined
            ? String(payload.previousMnc).trim().slice(0, 120)
            : existing.previousMnc;
        const nextLwd =
          payload.lastWorkingDay !== undefined
            ? String(payload.lastWorkingDay).trim().slice(0, 20)
            : existing.lastWorkingDay;
        const now = new Date().toISOString();
        const nextStatus: CandidateProfile['severanceDocStatus'] =
          mode === 'attestation' ? 'self_confirmed' : 'document_uploaded';
        const finalDocName =
          mode === 'attestation'
            ? rawDocName || 'Self-Confirmed Severance Declaration'
            : rawDocName || `severance-${mode}-${now.slice(0, 10)}.png`;
        const finalDocDataUrl = mode === 'attestation' ? existing.severanceDocDataUrl || '' : rawDocDataUrl;

        const nextTrust = computeCandidateTrustScore({
          ...existing,
          isLaidOff: true,
          previousMnc: nextPreviousMnc,
          lastWorkingDay: nextLwd,
          severanceDocStatus: nextStatus,
          severanceDocName: finalDocName,
          severanceDocDataUrl: finalDocDataUrl || undefined,
          severanceDocSource: mode,
          severanceVerifiedAt: now,
        }).score;

        const [savedRow] = await db
          .update(candidateProfiles)
          .set({
            isLaidOff: true,
            previousMnc: nextPreviousMnc,
            lastWorkingDay: nextLwd,
            severanceDocStatus: nextStatus,
            severanceDocName: finalDocName,
            severanceDocDataUrl: finalDocDataUrl,
            severanceDocSource: mode,
            severanceVerifiedAt: now,
            trustScore: nextTrust,
            updatedAt: now,
          })
          .where(eq(candidateProfiles.id, existing.id))
          .returning();

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'profile.submitLayoffVerification',
          'CandidateProfile',
          existing.id,
          `Submitted layoff verification (${mode}) · Trust Score ${nextTrust}/100`
        );

        return { profile: rowToProfile(savedRow) };
      }

      case 'profile.removeLayoffVerification': {
        requireRole(user, ['candidate', 'admin']);
        const rows = await db
          .select()
          .from(candidateProfiles)
          .where(eq(candidateProfiles.userId, user.id))
          .limit(1);
        if (rows.length === 0) throw httpError('Candidate profile not found.', 404);

        const existing = rowToProfile(rows[0]);
        const now = new Date().toISOString();
        const nextTrust = computeCandidateTrustScore({
          ...existing,
          severanceDocStatus: 'unverified',
          severanceDocName: '',
          severanceDocDataUrl: undefined,
          severanceDocSource: '',
          severanceVerifiedAt: '',
        }).score;

        const [savedRow] = await db
          .update(candidateProfiles)
          .set({
            severanceDocStatus: 'unverified',
            severanceDocName: '',
            severanceDocDataUrl: '',
            severanceDocSource: '',
            severanceVerifiedAt: '',
            trustScore: nextTrust,
            updatedAt: now,
          })
          .where(eq(candidateProfiles.id, existing.id))
          .returning();

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'profile.removeLayoffVerification',
          'CandidateProfile',
          existing.id,
          `Cleared layoff verification document · Trust Score ${nextTrust}/100`
        );

        return { profile: rowToProfile(savedRow) };
      }

      case 'jobs.list': {
        const [jobRows, appRows, savedRows, candProfRows] = await Promise.all([
          db.select().from(jobs),
          db.select().from(applications),
          db.select().from(savedJobs).where(eq(savedJobs.userId, user.id)),
          user.role === 'candidate'
            ? db
                .select()
                .from(candidateProfiles)
                .where(eq(candidateProfiles.userId, user.id))
                .limit(1)
            : Promise.resolve([]),
        ]);

        const allApps = appRows.map(rowToApplication);
        const savedIds = new Set(savedRows.map((s) => s.jobId));
        const candProfile = candProfRows[0] ? rowToProfile(candProfRows[0]) : null;
        let list = jobRows.map(rowToJob);

        if (user.role === 'candidate') {
          list = list.filter((j) => j.status === 'live');
        } else if (user.role === 'recruiter' && payload.mineOnly) {
          list = list.filter((j) =>
            isRecruiterOwner(j.recruiterId, j.companyId, user, globalSettings.demoMode)
          );
        } else if (user.role === 'recruiter') {
          list = list.filter(
            (j) =>
              j.status === 'live' ||
              isRecruiterOwner(j.recruiterId, j.companyId, user, globalSettings.demoMode)
          );
        }

        const q = String(payload.query || '').trim().toLowerCase();
        if (q) {
          list = list.filter(
            (j) =>
              j.title.toLowerCase().includes(q) ||
              j.companyName.toLowerCase().includes(q) ||
              j.skills.some((s) => s.toLowerCase().includes(q)) ||
              j.locations.some((l) => l.toLowerCase().includes(q))
          );
        }
        if (payload.workMode && payload.workMode !== 'All') {
          list = list.filter((j) => j.workMode === payload.workMode);
        }

        list.sort((a, b) => {
          if (a.postingType !== b.postingType) {
            return a.postingType === 'premium' ? -1 : 1;
          }
          return b.createdAt.localeCompare(a.createdAt);
        });

        const liveJobCount =
          user.role === 'recruiter'
            ? jobRows.filter((j) => j.recruiterId === user.id && j.status === 'live').length
            : 0;

        return {
          jobs: list.map((j) =>
            presentJobForViewer(j, user, globalSettings.demoMode, allApps, savedIds, candProfile)
          ),
          liveJobCount,
          maxLiveJobs: MAX_LIVE_JOBS_PER_RECRUITER,
        };
      }

      case 'jobs.get': {
        const [jobRows, appRows, savedRows, candProfRows] = await Promise.all([
          db.select().from(jobs).where(eq(jobs.id, String(payload.jobId || ''))).limit(1),
          db.select().from(applications),
          db.select().from(savedJobs).where(eq(savedJobs.userId, user.id)),
          user.role === 'candidate'
            ? db
                .select()
                .from(candidateProfiles)
                .where(eq(candidateProfiles.userId, user.id))
                .limit(1)
            : Promise.resolve([]),
        ]);
        if (jobRows.length === 0) throw httpError('Job not found.', 404);
        const job = rowToJob(jobRows[0]);
        const candProfile = candProfRows[0] ? rowToProfile(candProfRows[0]) : null;
        return {
          job: presentJobForViewer(
            job,
            user,
            globalSettings.demoMode,
            appRows.map(rowToApplication),
            new Set(savedRows.map((s) => s.jobId)),
            candProfile
          ),
        };
      }

      case 'nearby.search': {
        const originLat = typeof payload.lat === 'number' ? payload.lat : 12.9716;
        const originLng = typeof payload.lng === 'number' ? payload.lng : 77.5946;
        const radiusKm = Number(payload.radiusKm || 20);
        const mode = (
          ['walk', 'bike', 'car', 'transit'].includes(payload.mode) ? payload.mode : 'transit'
        ) as 'walk' | 'bike' | 'car' | 'transit';

        const [jobRows, appRows, savedRows, candProfRows] = await Promise.all([
          db.select().from(jobs).where(eq(jobs.status, 'live')),
          db.select().from(applications),
          db.select().from(savedJobs).where(eq(savedJobs.userId, user.id)),
          user.role === 'candidate'
            ? db
                .select()
                .from(candidateProfiles)
                .where(eq(candidateProfiles.userId, user.id))
                .limit(1)
            : Promise.resolve([]),
        ]);

        const allApps = appRows.map(rowToApplication);
        const savedIds = new Set(savedRows.map((s) => s.jobId));
        const candProfile = candProfRows[0] ? rowToProfile(candProfRows[0]) : null;

        const enriched = jobRows
          .map(rowToJob)
          .map((j) => {
            const dist = Number(haversineKm(originLat, originLng, j.lat, j.lng).toFixed(1));
            const presented = presentJobForViewer(
              j,
              user,
              globalSettings.demoMode,
              allApps,
              savedIds,
              candProfile
            );
            return {
              ...presented,
              distanceKm: dist,
              commuteMinutes: estimateCommuteMinutes(dist, mode),
            };
          })
          .filter((j) => j.workMode === 'Remote' || (j.distanceKm ?? 999) <= radiusKm)
          .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));

        return {
          origin: { lat: originLat, lng: originLng },
          radiusKm,
          mode,
          jobs: enriched,
        };
      }

      case 'jobs.saveDraft': {
        requireRole(user, ['recruiter', 'admin']);
        const companyRows = user.companyId
          ? await db.select().from(companies).where(eq(companies.id, user.companyId)).limit(1)
          : [];
        const company = companyRows[0] ? rowToCompany(companyRows[0]) : null;
        const now = new Date().toISOString();
        const coords = inferCoords(Array.isArray(payload.locations) ? payload.locations : []);

        if (payload.id) {
          const existingRows = await db
            .select()
            .from(jobs)
            .where(eq(jobs.id, String(payload.id)))
            .limit(1);
          if (existingRows.length === 0) throw httpError('Draft job not found.', 404);
          const existing = rowToJob(existingRows[0]);
          if (
            !isRecruiterOwner(
              existing.recruiterId,
              existing.companyId,
              user,
              globalSettings.demoMode
            )
          ) {
            throw httpError('You can only edit your own job postings.', 403);
          }

          const [updated] = await db
            .update(jobs)
            .set({
              title: payload.title ?? existing.title,
              designation: payload.designation ?? existing.designation,
              hideDesignation: Boolean(payload.hideDesignation ?? existing.hideDesignation),
              companyName: payload.companyName ?? existing.companyName,
              hideCompany: Boolean(payload.hideCompany ?? existing.hideCompany),
              function: payload.function ?? existing.function,
              industry: payload.industry ?? existing.industry,
              employmentType: payload.employmentType ?? existing.employmentType,
              workMode: payload.workMode ?? existing.workMode,
              locations: Array.isArray(payload.locations)
                ? payload.locations
                : existing.locations,
              lat: coords.lat,
              lng: coords.lng,
              openings: Number(payload.openings ?? existing.openings),
              minExp: Number(payload.minExp ?? existing.minExp),
              maxExp: Number(payload.maxExp ?? existing.maxExp),
              minSalary: Number(payload.minSalary ?? existing.minSalary),
              maxSalary: Number(payload.maxSalary ?? existing.maxSalary),
              hideBudget: Boolean(payload.hideBudget ?? existing.hideBudget),
              education: payload.education ?? existing.education,
              skills: Array.isArray(payload.skills) ? payload.skills : existing.skills,
              description:
                payload.description !== undefined
                  ? stripMarkdownHashtags(String(payload.description || '')).trim()
                  : existing.description,
              postingType: payload.postingType ?? existing.postingType,
              screeningQuestions: Array.isArray(payload.screeningQuestions)
                ? payload.screeningQuestions
                : existing.screeningQuestions,
              draftStep: Number(payload.draftStep ?? existing.draftStep),
              updatedAt: now,
            })
            .where(eq(jobs.id, existing.id))
            .returning();
          return { job: rowToJob(updated) };
        }

        const [inserted] = await db
          .insert(jobs)
          .values({
            id: genId('job'),
            recruiterId: user.id,
            companyId: company?.id || 'comp_kestrel',
            title: String(payload.title || 'Untitled Role Draft').trim(),
            designation: String(payload.designation || '').trim(),
            hideDesignation: Boolean(payload.hideDesignation),
            companyName: String(
              payload.companyName || company?.name || 'Hiring Organisation'
            ).trim(),
            hideCompany: Boolean(payload.hideCompany),
            function: String(payload.function || 'Engineering').trim(),
            industry: String(payload.industry || company?.industry || 'Technology').trim(),
            employmentType: payload.employmentType || 'Full-time',
            workMode: payload.workMode || 'Hybrid',
            locations:
              Array.isArray(payload.locations) && payload.locations.length
                ? payload.locations
                : ['Bengaluru'],
            lat: coords.lat,
            lng: coords.lng,
            openings: Number(payload.openings || 1),
            minExp: Number(payload.minExp ?? 2),
            maxExp: Number(payload.maxExp ?? 6),
            minSalary: Number(payload.minSalary ?? 18),
            maxSalary: Number(payload.maxSalary ?? 32),
            hideBudget: Boolean(payload.hideBudget),
            education: String(payload.education || '').trim(),
            skills: Array.isArray(payload.skills) ? payload.skills : [],
            description: stripMarkdownHashtags(String(payload.description || '')).trim(),
            postingType: payload.postingType === 'premium' ? 'premium' : 'standard',
            premiumCreditUsed: false,
            screeningQuestions: Array.isArray(payload.screeningQuestions)
              ? payload.screeningQuestions
              : [],
            status: 'draft',
            draftStep: Number(payload.draftStep || 1),
            consentAccepted: false,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        return { job: rowToJob(inserted) };
      }

      case 'jobs.publish': {
        requireRole(user, ['recruiter', 'admin']);
        if (payload.consentAccepted !== true) {
          await addAudit(
            { id: user.id, email: user.email, role: user.role },
            'security.consent_rejected',
            'Job',
            String(payload.id || 'new'),
            'Rejected job publish attempt lacking explicit consent verification'
          );
          throw httpError(
            'Mandatory recruiter authorization consent must be accepted before publishing.',
            400
          );
        }

        const requiredStrings: [string, unknown][] = [
          ['title', payload.title],
          ['designation', payload.designation],
          ['companyName', payload.companyName],
          ['function', payload.function],
          ['description', payload.description],
        ];
        for (const [field, val] of requiredStrings) {
          if (!String(val || '').trim()) {
            throw httpError(`Required field missing: ${field}`, 400);
          }
        }
        if (!Array.isArray(payload.locations) || payload.locations.length === 0) {
          throw httpError('At least one job location is required.', 400);
        }
        if (!Array.isArray(payload.skills) || payload.skills.length === 0) {
          throw httpError('At least one required skill is needed.', 400);
        }

        const now = new Date().toISOString();
        const isPremium = payload.postingType === 'premium';

        let creditRows = await db
          .select()
          .from(credits)
          .where(eq(credits.userId, user.id))
          .limit(1);
        if (creditRows.length === 0) {
          const [createdCred] = await db
            .insert(credits)
            .values({
              userId: user.id,
              balance: globalSettings.demoMode ? globalSettings.premiumCreditsDefault : 0,
              updatedAt: now,
            })
            .returning();
          creditRows = [createdCred];
        }
        let creditBalance = creditRows[0].balance;

        let existing: Job | null = null;
        if (payload.id) {
          const existingRows = await db
            .select()
            .from(jobs)
            .where(eq(jobs.id, String(payload.id)))
            .limit(1);
          if (existingRows.length > 0) {
            existing = rowToJob(existingRows[0]);
            if (
              !isRecruiterOwner(
                existing.recruiterId,
                existing.companyId,
                user,
                globalSettings.demoMode
              )
            ) {
              throw httpError('You do not own this job listing.', 403);
            }
          }
        }

        // Enforce strict 5-live-job cap per recruiter account (each Gmail/login ID).
        if (!existing || existing.status !== 'live') {
          await assertRecruiterLiveJobLimit(user, existing?.id);
        }

        // Both Standard and Featured job listings are free during launch (no credit charge).
        const alreadyPaid = existing?.premiumCreditUsed === true;

        const coords = inferCoords(payload.locations);
        const jobValues = {
          title: String(payload.title).trim(),
          designation: String(payload.designation).trim(),
          hideDesignation: Boolean(payload.hideDesignation),
          companyName: String(payload.companyName).trim(),
          hideCompany: Boolean(payload.hideCompany),
          function: String(payload.function).trim(),
          industry: String(payload.industry || 'Technology').trim(),
          employmentType: payload.employmentType || 'Full-time',
          workMode: payload.workMode || 'Hybrid',
          locations: payload.locations,
          lat: coords.lat,
          lng: coords.lng,
          openings: Math.max(1, Number(payload.openings || 1)),
          minExp: Math.max(0, Number(payload.minExp ?? 0)),
          maxExp: Math.max(0, Number(payload.maxExp ?? 5)),
          minSalary: Math.max(0, Number(payload.minSalary ?? 0)),
          maxSalary: Math.max(0, Number(payload.maxSalary ?? 0)),
          hideBudget: Boolean(payload.hideBudget),
          education: String(payload.education || '').trim(),
          skills: payload.skills.slice(0, 20),
          description: normalizeExistingJobDescription({
            title: String(payload.title).trim(),
            designation: String(payload.designation).trim(),
            companyName: String(payload.companyName).trim(),
            hideCompany: Boolean(payload.hideCompany),
            hideDesignation: Boolean(payload.hideDesignation),
            hideBudget: Boolean(payload.hideBudget),
            industry: String(payload.industry || 'Technology').trim(),
            workMode: String(payload.workMode || 'Hybrid'),
            locations: Array.isArray(payload.locations) ? payload.locations.map(String) : [],
            minExp: Math.max(0, Number(payload.minExp ?? 0)),
            maxExp: Math.max(0, Number(payload.maxExp ?? 5)),
            education: String(payload.education || '').trim(),
            skills: Array.isArray(payload.skills) ? payload.skills.slice(0, 20).map(String) : [],
            description: String(payload.description).trim(),
          }),
          postingType: isPremium ? 'premium' : 'standard',
          premiumCreditUsed: alreadyPaid || isPremium,
          screeningQuestions: Array.isArray(payload.screeningQuestions)
            ? payload.screeningQuestions.slice(0, 10)
            : [],
          status: 'live',
          draftStep: 3,
          consentAccepted: true,
          consentAt: now,
          consentBy: `${user.id} (${user.email})`,
          consentVersion: CONSENT_VERSION,
          updatedAt: now,
        };

        let savedJobRow;
        if (existing) {
          const [upd] = await db
            .update(jobs)
            .set(jobValues)
            .where(eq(jobs.id, existing.id))
            .returning();
          savedJobRow = upd;
        } else {
          const [ins] = await db
            .insert(jobs)
            .values({
              id: genId('job'),
              recruiterId: user.id,
              companyId: user.companyId || 'comp_kestrel',
              createdAt: now,
              ...jobValues,
            })
            .returning();
          savedJobRow = ins;
        }

        const publishedJob = rowToJob(savedJobRow);
        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'jobs.publish',
          'Job',
          publishedJob.id,
          `Published "${publishedJob.title}" (${publishedJob.postingType}) with consent ${CONSENT_VERSION}`
        );

        return { job: publishedJob, creditBalance };
      }

      case 'jobs.toggleStatus': {
        requireRole(user, ['recruiter', 'admin']);
        const jobRows = await db
          .select()
          .from(jobs)
          .where(eq(jobs.id, String(payload.jobId || '')))
          .limit(1);
        if (jobRows.length === 0) throw httpError('Job not found.', 404);
        const job = rowToJob(jobRows[0]);
        if (!isRecruiterOwner(job.recruiterId, job.companyId, user, globalSettings.demoMode)) {
          throw httpError('You can only update your own job listings.', 403);
        }
        const allowed = ['draft', 'live', 'paused', 'closed'];
        if (!allowed.includes(payload.status)) {
          throw httpError('Invalid job status.', 400);
        }
        if (payload.status === 'live' && !job.consentAccepted) {
          throw httpError(
            'Complete Step 3 consent verification before making a draft live.',
            400
          );
        }
        if (payload.status === 'live' && job.status !== 'live') {
          await assertRecruiterLiveJobLimit(user, job.id);
        }

        const now = new Date().toISOString();
        const [updated] = await db
          .update(jobs)
          .set({ status: payload.status, updatedAt: now })
          .where(eq(jobs.id, job.id))
          .returning();

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'jobs.toggleStatus',
          'Job',
          job.id,
          `Status set to ${payload.status}`
        );
        return { job: rowToJob(updated) };
      }

      case 'jobs.delete': {
        requireRole(user, ['recruiter', 'admin']);
        const jobId = String(payload.jobId || '').trim();
        if (!jobId) throw httpError('Job ID is required.', 400);
        const jobRows = await db
          .select()
          .from(jobs)
          .where(eq(jobs.id, jobId))
          .limit(1);
        if (jobRows.length === 0) throw httpError('Job not found.', 404);
        const job = rowToJob(jobRows[0]);
        if (!isRecruiterOwner(job.recruiterId, job.companyId, user, globalSettings.demoMode)) {
          throw httpError('You can only delete your own job listings.', 403);
        }

        await db.delete(savedJobs).where(eq(savedJobs.jobId, job.id));
        await db.delete(jobs).where(eq(jobs.id, job.id));

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'jobs.delete',
          'Job',
          job.id,
          `Deleted job "${job.title}" (was ${job.status})`
        );

        const remainingLiveCount =
          user.role === 'recruiter' ? await countRecruiterLiveJobs(user.id) : 0;
        return { deleted: true, jobId: job.id, liveJobCount: remainingLiveCount };
      }

      case 'jobs.quickUpdate': {
        requireRole(user, ['recruiter', 'admin']);
        const jobRows = await db
          .select()
          .from(jobs)
          .where(eq(jobs.id, String(payload.jobId || '')))
          .limit(1);
        if (jobRows.length === 0) throw httpError('Job not found.', 404);
        const existing = rowToJob(jobRows[0]);
        if (
          !isRecruiterOwner(existing.recruiterId, existing.companyId, user, globalSettings.demoMode)
        ) {
          throw httpError('You can only update your own job listings.', 403);
        }

        const nextTitle = String(payload.title ?? existing.title).trim();
        const nextDesignation = String(payload.designation ?? existing.designation).trim();
        if (!nextTitle) throw httpError('Job title cannot be empty.', 400);

        const nextWorkMode = ['On-site', 'Hybrid', 'Remote'].includes(payload.workMode)
          ? payload.workMode
          : existing.workMode;
        const nextEmploymentType = ['Full-time', 'Contract', 'Part-time', 'Internship'].includes(
          payload.employmentType
        )
          ? payload.employmentType
          : existing.employmentType;
        const nextLocations = Array.isArray(payload.locations)
          ? payload.locations.map((l: unknown) => String(l).trim()).filter(Boolean)
          : existing.locations;
        if (nextLocations.length === 0) {
          throw httpError('At least one location is required.', 400);
        }

        const nextOpenings = Math.max(1, Math.min(999, Number(payload.openings ?? existing.openings)));
        const nextMinExp = Math.max(0, Number(payload.minExp ?? existing.minExp));
        const nextMaxExp = Math.max(nextMinExp, Number(payload.maxExp ?? existing.maxExp));
        const nextMinSalary = Math.max(0, Number(payload.minSalary ?? existing.minSalary));
        const nextMaxSalary = Math.max(nextMinSalary, Number(payload.maxSalary ?? existing.maxSalary));
        const nextHideBudget =
          payload.hideBudget !== undefined ? Boolean(payload.hideBudget) : existing.hideBudget;

        let nextStatus = existing.status;
        if (payload.status && ['draft', 'live', 'paused', 'closed'].includes(payload.status)) {
          if (payload.status === 'live' && !existing.consentAccepted) {
            throw httpError(
              'Complete Step 3 consent verification in the wizard before making a draft live.',
              400
            );
          }
          if (payload.status === 'live' && existing.status !== 'live') {
            await assertRecruiterLiveJobLimit(user, existing.id);
          }
          nextStatus = payload.status;
        }

        const coords = inferCoords(nextLocations);
        const now = new Date().toISOString();
        const [updated] = await db
          .update(jobs)
          .set({
            title: nextTitle.slice(0, 160),
            designation: nextDesignation.slice(0, 120),
            workMode: nextWorkMode,
            employmentType: nextEmploymentType,
            locations: nextLocations.slice(0, 8),
            lat: coords.lat,
            lng: coords.lng,
            openings: nextOpenings,
            minExp: nextMinExp,
            maxExp: nextMaxExp,
            minSalary: nextMinSalary,
            maxSalary: nextMaxSalary,
            hideBudget: nextHideBudget,
            status: nextStatus,
            updatedAt: now,
          })
          .where(eq(jobs.id, existing.id))
          .returning();

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'jobs.quickUpdate',
          'Job',
          existing.id,
          `Quick-updated "${nextTitle}" (${nextStatus}, ${nextOpenings} openings)`
        );
        return { job: rowToJob(updated) };
      }

      case 'saved.list': {
        const [savedRows, jobRows, appRows, candProfRows] = await Promise.all([
          db.select().from(savedJobs).where(eq(savedJobs.userId, user.id)),
          db.select().from(jobs).where(eq(jobs.status, 'live')),
          db.select().from(applications),
          db
            .select()
            .from(candidateProfiles)
            .where(eq(candidateProfiles.userId, user.id))
            .limit(1),
        ]);
        const savedIds = new Set(savedRows.map((s) => s.jobId));
        const allApps = appRows.map(rowToApplication);
        const candProfile = candProfRows[0] ? rowToProfile(candProfRows[0]) : null;
        return {
          jobs: jobRows
            .map(rowToJob)
            .filter((j) => savedIds.has(j.id))
            .map((j) =>
              presentJobForViewer(j, user, globalSettings.demoMode, allApps, savedIds, candProfile)
            ),
        };
      }

      case 'saved.toggle': {
        const jobId = String(payload.jobId || '');
        const existing = await db
          .select()
          .from(savedJobs)
          .where(and(eq(savedJobs.userId, user.id), eq(savedJobs.jobId, jobId)))
          .limit(1);
        if (existing.length > 0) {
          await db.delete(savedJobs).where(eq(savedJobs.id, existing[0].id));
          return { saved: false };
        }
        await db.insert(savedJobs).values({
          id: genId('sav'),
          userId: user.id,
          jobId,
          createdAt: new Date().toISOString(),
        });
        return { saved: true };
      }

      case 'applications.list': {
        const [appRows, jobRows, profRows, savedRows, intRows] = await Promise.all([
          db.select().from(applications),
          db.select().from(jobs),
          db.select().from(candidateProfiles),
          db.select().from(savedJobs).where(eq(savedJobs.userId, user.id)),
          db.select().from(interviews),
        ]);

        const allApps = appRows.map(rowToApplication);
        const allJobs = jobRows.map(rowToJob);
        const allProfiles = profRows.map(rowToProfile);
        const allInterviews = intRows.map(rowToInterview);
        const savedIds = new Set(savedRows.map((s) => s.jobId));

        let filtered = allApps;
        if (user.role === 'candidate') {
          filtered = filtered.filter((a) => a.candidateId === user.id);
        } else if (user.role === 'recruiter') {
          filtered = filtered.filter((a) => {
            const job = allJobs.find((j) => j.id === a.jobId);
            return isRecruiterOwner(a.recruiterId, job?.companyId, user, globalSettings.demoMode);
          });
          if (payload.jobId) {
            filtered = filtered.filter((a) => a.jobId === payload.jobId);
          }
        }

        const interviewsByApp = new Map<string, Interview[]>();
        for (const iv of allInterviews) {
          const arr = interviewsByApp.get(iv.applicationId) ?? [];
          arr.push(iv);
          interviewsByApp.set(iv.applicationId, arr);
        }

        const hydrated = filtered
          .map((a) => {
            const job = allJobs.find((j) => j.id === a.jobId);
            const candProfile = allProfiles.find((p) => p.userId === a.candidateId);
            let appliedMatchScore: number | undefined;
            let crossRoleRecommendation;

            if (job && candProfile) {
              appliedMatchScore = computeProfileJobMatch(candProfile, job);
              if (user.role === 'recruiter' || user.role === 'admin') {
                const otherLiveJobs = allJobs.filter(
                  (oj) =>
                    oj.status === 'live' &&
                    oj.id !== job.id &&
                    isRecruiterOwner(oj.recruiterId, oj.companyId, user, globalSettings.demoMode)
                );
                let bestJob: Job | null = null;
                let bestScore = 0;
                for (const oj of otherLiveJobs) {
                  const alreadyApplied = allApps.some(
                    (oa) => oa.jobId === oj.id && oa.candidateId === a.candidateId
                  );
                  if (alreadyApplied) continue;
                  const score = computeProfileJobMatch(candProfile, oj);
                  if (score > bestScore) {
                    bestScore = score;
                    bestJob = oj;
                  }
                }
                if (bestJob && bestScore >= 65 && bestScore - appliedMatchScore >= 15) {
                  const matchedSkills = candProfile.skills.filter((s) =>
                    bestJob!.skills.some((js) => js.toLowerCase() === s.toLowerCase())
                  );
                  crossRoleRecommendation = {
                    jobId: bestJob.id,
                    jobTitle: bestJob.title,
                    appliedMatchScore,
                    recommendedMatchScore: bestScore,
                    reason:
                      matchedSkills.length > 0
                        ? `Strong skill overlap on ${matchedSkills.slice(0, 4).join(', ')}`
                        : `Experience (${candProfile.totalExperience} yrs) aligns closely with ${bestJob.title}`,
                  };
                }
              }
            }

            const appInterviews = (interviewsByApp.get(a.id) ?? []).sort((x, y) =>
              y.updatedAt.localeCompare(x.updatedAt)
            );

            return {
              ...a,
              job: job
                ? presentJobForViewer(
                    job,
                    user,
                    globalSettings.demoMode,
                    allApps,
                    savedIds,
                    candProfile
                  )
                : undefined,
              candidateProfile: candProfile,
              appliedMatchScore,
              crossRoleRecommendation,
              interviews: appInterviews,
            };
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

        return { applications: hydrated };
      }

      case 'applications.apply': {
        requireRole(user, ['candidate', 'admin']);
        const jobRows = await db
          .select()
          .from(jobs)
          .where(and(eq(jobs.id, String(payload.jobId || '')), eq(jobs.status, 'live')))
          .limit(1);
        if (jobRows.length === 0) {
          throw httpError('This job is not open for applications.', 404);
        }
        const job = rowToJob(jobRows[0]);

        const dup = await db
          .select()
          .from(applications)
          .where(and(eq(applications.jobId, job.id), eq(applications.candidateId, user.id)))
          .limit(1);
        if (dup.length > 0) {
          throw httpError('You have already applied to this role.', 409);
        }

        const rawAnswers = Array.isArray(payload.answers) ? payload.answers : [];
        const evaluatedAnswers = job.screeningQuestions.map((q) => {
          const given = rawAnswers.find((a: any) => a.questionId === q.id);
          const answerStr = String(given?.answer ?? '').trim();
          let flaggedMismatch = false;
          if (q.mustHave && q.preferredAnswer) {
            if (q.type === 'number') {
              flaggedMismatch = Number(answerStr || 0) < Number(q.preferredAnswer);
            } else {
              flaggedMismatch = answerStr.toLowerCase() !== q.preferredAnswer.toLowerCase();
            }
          }
          return {
            questionId: q.id,
            prompt: q.prompt,
            answer: answerStr || 'No answer provided',
            mustHave: q.mustHave,
            preferredAnswer: q.preferredAnswer,
            flaggedMismatch,
          };
        });

        const hasMustHaveMismatch = evaluatedAnswers.some((a) => a.flaggedMismatch);
        const now = new Date().toISOString();

        const [appRow] = await db
          .insert(applications)
          .values({
            id: genId('app'),
            jobId: job.id,
            candidateId: user.id,
            recruiterId: job.recruiterId,
            stage: 'applied',
            coverNote: String(payload.coverNote || '').trim(),
            answers: evaluatedAnswers,
            recruiterNotes: '',
            hasMustHaveMismatch,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        const app = rowToApplication(appRow);
        const introBody =
          app.coverNote || `Hi, I just submitted my application for ${job.title}.`;

        const existingThreadRows = await db
          .select()
          .from(threads)
          .where(
            and(
              eq(threads.jobId, job.id),
              eq(threads.candidateId, user.id),
              eq(threads.recruiterId, job.recruiterId)
            )
          )
          .limit(1);

        let thread: Thread;
        if (existingThreadRows.length === 0) {
          const [insThread] = await db
            .insert(threads)
            .values({
              id: genId('thr'),
              jobId: job.id,
              candidateId: user.id,
              recruiterId: job.recruiterId,
              type: 'application',
              lastMessage: introBody,
              lastMessageAt: now,
              lastSenderRole: 'candidate',
              unreadForCandidate: 0,
              unreadForRecruiter: 1,
              createdAt: now,
            })
            .returning();
          thread = rowToThread(insThread);
        } else {
          const tRow = existingThreadRows[0];
          const [updThread] = await db
            .update(threads)
            .set({
              type: 'application',
              lastMessage: introBody,
              lastMessageAt: now,
              lastSenderRole: 'candidate',
              unreadForRecruiter: tRow.unreadForRecruiter + 1,
            })
            .where(eq(threads.id, tRow.id))
            .returning();
          thread = rowToThread(updThread);
        }

        await db.insert(messages).values({
          id: genId('msg'),
          threadId: thread.id,
          senderId: user.id,
          senderName: user.name,
          senderRole: 'candidate',
          body: introBody,
          createdAt: now,
        });

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: job.recruiterId,
          title: `New application: ${job.title}`,
          body: `${user.name} applied${hasMustHaveMismatch ? ' (screening flag noted)' : ''}.`,
          category: 'application',
          read: false,
          linkView: 'pipeline',
          createdAt: now,
        });

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'applications.apply',
          'Application',
          app.id,
          `Applied to ${job.id}`
        );

        return { application: app, thread };
      }

      case 'applications.updateStage': {
        requireRole(user, ['recruiter', 'admin']);
        const appRows = await db
          .select()
          .from(applications)
          .where(eq(applications.id, String(payload.applicationId || '')))
          .limit(1);
        if (appRows.length === 0) throw httpError('Application not found.', 404);
        const app = rowToApplication(appRows[0]);
        const jobRows = await db.select().from(jobs).where(eq(jobs.id, app.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;

        if (!isRecruiterOwner(app.recruiterId, job?.companyId, user, globalSettings.demoMode)) {
          throw httpError('You can only update applicants for your own jobs.', 403);
        }

        const validStages: ApplicationStage[] = [
          'applied',
          'screening',
          'shortlisted',
          'interview',
          'offer',
          'hired',
          'rejected',
        ];
        let nextStage = app.stage;
        if (payload.stage) {
          if (!validStages.includes(payload.stage)) {
            throw httpError('Invalid application stage.', 400);
          }
          nextStage = payload.stage;
        }
        const nextNotes =
          payload.recruiterNotes !== undefined
            ? String(payload.recruiterNotes).slice(0, 2000)
            : app.recruiterNotes;
        const nextTags =
          payload.tags !== undefined ? normalizeTags(payload.tags) : app.tags;

        const now = new Date().toISOString();
        const [updated] = await db
          .update(applications)
          .set({
            stage: nextStage,
            recruiterNotes: nextNotes,
            tags: nextTags,
            updatedAt: now,
          })
          .where(eq(applications.id, app.id))
          .returning();

        if (payload.stage) {
          await db.insert(notifications).values({
            id: genId('notif'),
            userId: app.candidateId,
            title: `Application update: ${job?.title || 'Role'}`,
            body: `Your stage changed to ${nextStage}.`,
            category: 'application',
            read: false,
            linkView: 'applications',
            createdAt: now,
          });
        }

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'applications.updateStage',
          'Application',
          app.id,
          `Stage: ${nextStage}`
        );

        return { application: rowToApplication(updated) };
      }

      case 'applications.updateTags': {
        requireRole(user, ['recruiter', 'admin']);
        const appRows = await db
          .select()
          .from(applications)
          .where(eq(applications.id, String(payload.applicationId || '')))
          .limit(1);
        if (appRows.length === 0) throw httpError('Application not found.', 404);
        const app = rowToApplication(appRows[0]);
        const jobRows = await db.select().from(jobs).where(eq(jobs.id, app.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;

        if (!isRecruiterOwner(app.recruiterId, job?.companyId, user, globalSettings.demoMode)) {
          throw httpError('You can only tag applicants for your own jobs.', 403);
        }

        const nextTags = normalizeTags(payload.tags);
        const now = new Date().toISOString();
        const [updated] = await db
          .update(applications)
          .set({ tags: nextTags, updatedAt: now })
          .where(eq(applications.id, app.id))
          .returning();

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'applications.updateTags',
          'Application',
          app.id,
          `Updated tags (${nextTags.map((t) => t.label).join(', ')})`
        );

        return { application: rowToApplication(updated) };
      }

      case 'applications.shortlistForOtherRole': {
        requireRole(user, ['recruiter', 'admin']);
        const srcAppRows = await db
          .select()
          .from(applications)
          .where(eq(applications.id, String(payload.applicationId || '')))
          .limit(1);
        if (srcAppRows.length === 0) throw httpError('Source application not found.', 404);
        const sourceApp = rowToApplication(srcAppRows[0]);

        const [srcJobRows, targetJobRows] = await Promise.all([
          db.select().from(jobs).where(eq(jobs.id, sourceApp.jobId)).limit(1),
          db
            .select()
            .from(jobs)
            .where(and(eq(jobs.id, String(payload.targetJobId || '')), eq(jobs.status, 'live')))
            .limit(1),
        ]);
        const sourceJob = srcJobRows[0] ? rowToJob(srcJobRows[0]) : null;
        if (targetJobRows.length === 0) throw httpError('Target job must be a live posting.', 404);
        const targetJob = rowToJob(targetJobRows[0]);

        if (
          !isRecruiterOwner(
            sourceApp.recruiterId,
            sourceJob?.companyId,
            user,
            globalSettings.demoMode
          )
        ) {
          throw httpError('Unauthorized access to source application.', 403);
        }
        if (
          !isRecruiterOwner(targetJob.recruiterId, targetJob.companyId, user, globalSettings.demoMode)
        ) {
          throw httpError('You can only shortlist for your own job listings.', 403);
        }

        const now = new Date().toISOString();
        const customMessage =
          String(payload.message || '').trim() ||
          `We reviewed your application for ${sourceJob?.title || 'our team'} and shortlisted your profile for ${targetJob.title}. Let us know if you would like to proceed!`;

        const existingTargetRows = await db
          .select()
          .from(applications)
          .where(
            and(
              eq(applications.jobId, targetJob.id),
              eq(applications.candidateId, sourceApp.candidateId)
            )
          )
          .limit(1);

        let targetApp: Application;
        if (existingTargetRows.length === 0) {
          const [ins] = await db
            .insert(applications)
            .values({
              id: genId('app'),
              jobId: targetJob.id,
              candidateId: sourceApp.candidateId,
              recruiterId: targetJob.recruiterId,
              stage: 'shortlisted',
              coverNote: `Cross-role shortlist from ${sourceJob?.title || 'previous application'}`,
              answers: [],
              recruiterNotes: `Shortlisted after reviewing application for ${sourceJob?.title || sourceApp.jobId}.`,
              hasMustHaveMismatch: false,
              recommendedFromJobTitle: sourceJob?.title ?? null,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          targetApp = rowToApplication(ins);
        } else {
          const [upd] = await db
            .update(applications)
            .set({
              stage: 'shortlisted',
              recommendedFromJobTitle: sourceJob?.title ?? null,
              updatedAt: now,
            })
            .where(eq(applications.id, existingTargetRows[0].id))
            .returning();
          targetApp = rowToApplication(upd);
        }

        const threadRows = await db
          .select()
          .from(threads)
          .where(
            and(
              eq(threads.jobId, targetJob.id),
              eq(threads.candidateId, sourceApp.candidateId),
              eq(threads.recruiterId, targetJob.recruiterId)
            )
          )
          .limit(1);

        let thread: Thread;
        if (threadRows.length === 0) {
          const [insThread] = await db
            .insert(threads)
            .values({
              id: genId('thr'),
              jobId: targetJob.id,
              candidateId: sourceApp.candidateId,
              recruiterId: targetJob.recruiterId,
              type: 'enquiry',
              lastMessage: customMessage,
              lastMessageAt: now,
              lastSenderRole: user.role,
              unreadForCandidate: 1,
              unreadForRecruiter: 0,
              createdAt: now,
            })
            .returning();
          thread = rowToThread(insThread);
        } else {
          const tRow = threadRows[0];
          const [updThread] = await db
            .update(threads)
            .set({
              lastMessage: customMessage,
              lastMessageAt: now,
              lastSenderRole: user.role,
              unreadForCandidate: tRow.unreadForCandidate + 1,
            })
            .where(eq(threads.id, tRow.id))
            .returning();
          thread = rowToThread(updThread);
        }

        await db.insert(messages).values({
          id: genId('msg'),
          threadId: thread.id,
          senderId: user.id,
          senderName: user.name,
          senderRole: user.role,
          body: customMessage,
          createdAt: now,
        });

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: sourceApp.candidateId,
          title: `Shortlisted for ${targetJob.title}`,
          body: `${user.name} reviewed your profile for ${sourceJob?.title || 'another role'} and shortlisted you for ${targetJob.title}.`,
          category: 'application',
          read: false,
          linkView: 'inbox',
          createdAt: now,
        });

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'applications.shortlistForOtherRole',
          'Application',
          targetApp.id,
          `Shortlisted candidate ${sourceApp.candidateId} for ${targetJob.title} from ${sourceJob?.title}`
        );

        return { application: targetApp, thread: await hydrateThreadSingle(thread, user) };
      }

      case 'interviews.list': {
        const [intRows, jobRows] = await Promise.all([
          db.select().from(interviews),
          db.select().from(jobs),
        ]);
        const jobMap = new Map(jobRows.map((j) => [j.id, rowToJob(j)]));
        let list = intRows.map(rowToInterview);

        if (user.role === 'candidate') {
          list = list.filter((i) => i.candidateId === user.id);
        } else if (user.role === 'recruiter') {
          list = list.filter((i) => {
            const job = jobMap.get(i.jobId);
            return isRecruiterOwner(i.recruiterId, job?.companyId, user, globalSettings.demoMode);
          });
        }

        if (payload.jobId) {
          list = list.filter((i) => i.jobId === String(payload.jobId));
        }
        if (payload.applicationId) {
          list = list.filter((i) => i.applicationId === String(payload.applicationId));
        }

        list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return {
          interviews: await hydrateInterviewsList(list, user, globalSettings.demoMode),
        };
      }

      case 'interviews.propose': {
        requireRole(user, ['recruiter', 'admin']);
        const applicationId = String(payload.applicationId || '');
        const appRows = await db
          .select()
          .from(applications)
          .where(eq(applications.id, applicationId))
          .limit(1);
        if (appRows.length === 0) throw httpError('Application not found.', 404);
        const app = rowToApplication(appRows[0]);

        const jobRows = await db.select().from(jobs).where(eq(jobs.id, app.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;
        if (!isRecruiterOwner(app.recruiterId, job?.companyId, user, globalSettings.demoMode)) {
          throw httpError('You can only schedule interviews for your own job listings.', 403);
        }

        const roundTitle = String(payload.roundTitle || '').trim();
        if (!roundTitle) throw httpError('Interview round title is required.', 400);

        const format = (['video', 'phone', 'onsite'].includes(payload.format)
          ? payload.format
          : 'video') as InterviewFormat;
        const durationMinutes = Math.min(240, Math.max(15, Number(payload.durationMinutes || 45)));
        const timezone = String(payload.timezone || 'Asia/Kolkata (IST)').trim().slice(0, 80);
        const meetingLink = format === 'video' ? sanitizeMeetingLink(payload.meetingLink) : null;
        const location =
          format === 'onsite'
            ? String(payload.location || '').trim().slice(0, 240) || null
            : null;
        const notes = String(payload.notes || '').trim().slice(0, 2000);
        const proposedSlots = normalizeSlots(payload.proposedSlots, 8);
        if (proposedSlots.length === 0) {
          throw httpError('Please propose at least one valid interview time slot.', 400);
        }

        const now = new Date().toISOString();
        let savedRow;

        if (payload.interviewId) {
          const existingRows = await db
            .select()
            .from(interviews)
            .where(eq(interviews.id, String(payload.interviewId)))
            .limit(1);
          if (existingRows.length === 0) throw httpError('Interview record not found.', 404);
          const existing = rowToInterview(existingRows[0]);
          if (existing.applicationId !== app.id) {
            throw httpError('Interview does not belong to this application.', 400);
          }
          const validExistingAvail = existing.candidateAvailableSlotIds.filter((sid) =>
            proposedSlots.some((s) => s.id === sid)
          );
          const [upd] = await db
            .update(interviews)
            .set({
              roundTitle: roundTitle.slice(0, 140),
              format,
              durationMinutes,
              timezone,
              meetingLink,
              location,
              notes,
              proposedSlots,
              candidateAvailableSlotIds: validExistingAvail,
              confirmedSlot: null,
              status: 'proposed',
              updatedAt: now,
            })
            .where(eq(interviews.id, existing.id))
            .returning();
          savedRow = upd;
        } else {
          const [ins] = await db
            .insert(interviews)
            .values({
              id: genId('int'),
              applicationId: app.id,
              jobId: app.jobId,
              candidateId: app.candidateId,
              recruiterId: app.recruiterId,
              roundTitle: roundTitle.slice(0, 140),
              format,
              durationMinutes,
              timezone,
              meetingLink,
              location,
              notes,
              proposedSlots,
              candidateAvailableSlotIds: [],
              candidatePreferredSlots: [],
              candidateAvailabilityNote: '',
              confirmedSlot: null,
              status: 'proposed',
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          savedRow = ins;
        }

        if (
          payload.moveToInterviewStage !== false &&
          ['applied', 'screening', 'shortlisted'].includes(app.stage)
        ) {
          await db
            .update(applications)
            .set({ stage: 'interview', updatedAt: now })
            .where(eq(applications.id, app.id));
        }

        const slotSummary = proposedSlots
          .slice(0, 3)
          .map((s) =>
            new Date(s.startIso).toLocaleString('en-IN', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })
          )
          .join(', ');

        if (payload.notifyInThread !== false) {
          const msgBody = `Interview invitation: "${roundTitle}" (${durationMinutes} min ${format}) for ${job?.title || 'this role'}. Proposed times: ${slotSummary}${proposedSlots.length > 3 ? ` (+${proposedSlots.length - 3} more)` : ''}. Please mark your availability in Applications Tracker.`;
          const threadRows = await db
            .select()
            .from(threads)
            .where(
              and(
                eq(threads.jobId, app.jobId),
                eq(threads.candidateId, app.candidateId),
                eq(threads.recruiterId, app.recruiterId)
              )
            )
            .limit(1);
          let threadId: string;
          if (threadRows.length === 0) {
            const [insThr] = await db
              .insert(threads)
              .values({
                id: genId('thr'),
                jobId: app.jobId,
                candidateId: app.candidateId,
                recruiterId: app.recruiterId,
                type: 'application',
                lastMessage: msgBody,
                lastMessageAt: now,
                lastSenderRole: user.role,
                unreadForCandidate: 1,
                unreadForRecruiter: 0,
                createdAt: now,
              })
              .returning();
            threadId = insThr.id;
          } else {
            const tRow = threadRows[0];
            threadId = tRow.id;
            await db
              .update(threads)
              .set({
                lastMessage: msgBody,
                lastMessageAt: now,
                lastSenderRole: user.role,
                unreadForCandidate: tRow.unreadForCandidate + 1,
              })
              .where(eq(threads.id, threadId));
          }
          await db.insert(messages).values({
            id: genId('msg'),
            threadId,
            senderId: user.id,
            senderName: user.name,
            senderRole: user.role,
            body: msgBody,
            createdAt: now,
          });
        }

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: app.candidateId,
          title: `Interview times proposed: ${job?.title || 'Role'}`,
          body: `${roundTitle} — ${proposedSlots.length} slot option(s) awaiting your availability.`,
          category: 'application',
          read: false,
          linkView: 'applications',
          createdAt: now,
        });

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'interviews.propose',
          'Interview',
          savedRow.id,
          `Proposed ${proposedSlots.length} slot(s) for ${roundTitle}`
        );

        const [hydrated] = await hydrateInterviewsList(
          [rowToInterview(savedRow)],
          user,
          globalSettings.demoMode
        );
        return { interview: hydrated };
      }

      case 'interviews.respondAvailability': {
        requireRole(user, ['candidate', 'admin']);
        const interviewId = String(payload.interviewId || '');
        const rows = await db
          .select()
          .from(interviews)
          .where(eq(interviews.id, interviewId))
          .limit(1);
        if (rows.length === 0) throw httpError('Interview invitation not found.', 404);
        const existing = rowToInterview(rows[0]);

        if (existing.candidateId !== user.id && user.role !== 'admin') {
          throw httpError('You can only respond to your own interview invitations.', 403);
        }
        if (existing.status === 'cancelled') {
          throw httpError('This interview has been cancelled.', 400);
        }

        const proposedIdSet = new Set(existing.proposedSlots.map((s) => s.id));
        const selectedIds = Array.isArray(payload.availableSlotIds)
          ? Array.from(
              new Set(
                payload.availableSlotIds
                  .map((id: unknown) => String(id))
                  .filter((id: string) => proposedIdSet.has(id))
              )
            )
          : [];
        const preferredSlots = normalizeSlots(payload.preferredSlots || [], 5);
        const availabilityNote = String(payload.note || '').trim().slice(0, 1000);

        if (selectedIds.length === 0 && preferredSlots.length === 0 && !availabilityNote) {
          throw httpError(
            'Select at least one proposed slot or suggest an alternative availability window.',
            400
          );
        }

        const now = new Date().toISOString();
        const nextStatus: InterviewStatus =
          existing.status === 'confirmed' ? 'confirmed' : 'availability_submitted';

        const [upd] = await db
          .update(interviews)
          .set({
            candidateAvailableSlotIds: selectedIds,
            candidatePreferredSlots: preferredSlots,
            candidateAvailabilityNote: availabilityNote,
            status: nextStatus,
            updatedAt: now,
          })
          .where(eq(interviews.id, existing.id))
          .returning();

        const jobRows = await db.select().from(jobs).where(eq(jobs.id, existing.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: existing.recruiterId,
          title: `Candidate availability received: ${user.name}`,
          body: `${selectedIds.length} proposed slot(s) marked available${preferredSlots.length ? ` + ${preferredSlots.length} alternative window(s)` : ''} for ${job?.title || existing.roundTitle}.`,
          category: 'application',
          read: false,
          linkView: 'pipeline',
          createdAt: now,
        });

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'interviews.respondAvailability',
          'Interview',
          existing.id,
          `Submitted availability (${selectedIds.length} matching, ${preferredSlots.length} alternate)`
        );

        const [hydrated] = await hydrateInterviewsList(
          [rowToInterview(upd)],
          user,
          globalSettings.demoMode
        );
        return { interview: hydrated };
      }

      case 'interviews.confirm': {
        requireRole(user, ['recruiter', 'admin']);
        const interviewId = String(payload.interviewId || '');
        const rows = await db
          .select()
          .from(interviews)
          .where(eq(interviews.id, interviewId))
          .limit(1);
        if (rows.length === 0) throw httpError('Interview record not found.', 404);
        const existing = rowToInterview(rows[0]);

        const jobRows = await db.select().from(jobs).where(eq(jobs.id, existing.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;
        if (
          !isRecruiterOwner(existing.recruiterId, job?.companyId, user, globalSettings.demoMode)
        ) {
          throw httpError('You can only confirm interviews for your own jobs.', 403);
        }

        const allCandidateAndProposed = [
          ...existing.proposedSlots,
          ...existing.candidatePreferredSlots,
        ];
        const chosen = allCandidateAndProposed.find((s) => s.id === String(payload.slotId || ''));
        if (!chosen) {
          throw httpError('Selected interview slot was not found on this invitation.', 400);
        }

        const now = new Date().toISOString();
        const meetingLink =
          payload.meetingLink !== undefined
            ? sanitizeMeetingLink(payload.meetingLink)
            : existing.meetingLink ?? null;

        const [upd] = await db
          .update(interviews)
          .set({
            confirmedSlot: chosen,
            meetingLink,
            status: 'confirmed',
            updatedAt: now,
          })
          .where(eq(interviews.id, existing.id))
          .returning();

        await db
          .update(applications)
          .set({ stage: 'interview', updatedAt: now })
          .where(eq(applications.id, existing.applicationId));

        const formattedWhen = new Date(chosen.startIso).toLocaleString('en-IN', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: existing.candidateId,
          title: `Interview confirmed: ${existing.roundTitle}`,
          body: `Confirmed for ${formattedWhen} (${existing.timezone}) for ${job?.title || 'your application'}.`,
          category: 'application',
          read: false,
          linkView: 'applications',
          createdAt: now,
        });

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'interviews.confirm',
          'Interview',
          existing.id,
          `Confirmed slot ${chosen.startIso} for ${existing.roundTitle}`
        );

        const [hydrated] = await hydrateInterviewsList(
          [rowToInterview(upd)],
          user,
          globalSettings.demoMode
        );
        return { interview: hydrated };
      }

      case 'interviews.moveSlot': {
        requireRole(user, ['recruiter', 'admin']);
        const interviewId = String(payload.interviewId || '');
        const slotId = String(payload.slotId || '');
        const newStartIsoRaw = String(payload.newStartIso || '');

        const rows = await db
          .select()
          .from(interviews)
          .where(eq(interviews.id, interviewId))
          .limit(1);
        if (rows.length === 0) throw httpError('Interview record not found.', 404);
        const existing = rowToInterview(rows[0]);

        const jobRows = await db.select().from(jobs).where(eq(jobs.id, existing.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;
        if (
          !isRecruiterOwner(existing.recruiterId, job?.companyId, user, globalSettings.demoMode)
        ) {
          throw httpError('You can only reschedule interviews for your own jobs.', 403);
        }

        if (existing.status === 'cancelled' || existing.status === 'completed') {
          throw httpError('Cannot move slots on a cancelled or completed interview.', 400);
        }

        const startDate = new Date(newStartIsoRaw);
        if (Number.isNaN(startDate.getTime())) {
          throw httpError('Invalid target date or time.', 400);
        }
        const duration = Math.min(
          240,
          Math.max(15, Number(payload.durationMinutes || existing.durationMinutes || 45))
        );
        const endDate = new Date(startDate.getTime() + duration * 60 * 1000);
        const movedSlot = {
          id: slotId,
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
        };

        let foundInProposed = false;
        const nextProposedSlots = existing.proposedSlots.map((s) => {
          if (s.id === slotId) {
            foundInProposed = true;
            return { ...s, ...movedSlot };
          }
          return s;
        });

        let foundInPreferred = false;
        const nextPreferredSlots = existing.candidatePreferredSlots.map((s) => {
          if (s.id === slotId) {
            foundInPreferred = true;
            return { ...s, ...movedSlot };
          }
          return s;
        });

        const isConfirmedSlot = existing.confirmedSlot?.id === slotId;
        if (!foundInProposed && !foundInPreferred && !isConfirmedSlot) {
          throw httpError('Target interview slot was not found.', 404);
        }

        const now = new Date().toISOString();
        const nextConfirmedSlot = isConfirmedSlot
          ? { ...(existing.confirmedSlot as any), ...movedSlot }
          : existing.confirmedSlot ?? null;

        const nextAvailIds = isConfirmedSlot
          ? existing.candidateAvailableSlotIds
          : existing.candidateAvailableSlotIds.filter((id) => id !== slotId);

        let nextStatus: InterviewStatus = existing.status;
        if (
          !isConfirmedSlot &&
          existing.status === 'availability_submitted' &&
          nextAvailIds.length === 0 &&
          nextPreferredSlots.length === 0
        ) {
          nextStatus = 'proposed';
        }

        const [upd] = await db
          .update(interviews)
          .set({
            proposedSlots: nextProposedSlots,
            candidatePreferredSlots: nextPreferredSlots,
            candidateAvailableSlotIds: nextAvailIds,
            confirmedSlot: nextConfirmedSlot,
            status: nextStatus,
            updatedAt: now,
          })
          .where(eq(interviews.id, existing.id))
          .returning();

        const formattedWhen = startDate.toLocaleString('en-IN', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: existing.candidateId,
          title: isConfirmedSlot
            ? `Interview rescheduled: ${existing.roundTitle}`
            : `Interview slot updated: ${existing.roundTitle}`,
          body: `${job?.title || 'Interview'} time updated to ${formattedWhen} (${existing.timezone}).`,
          category: 'application',
          read: false,
          linkView: 'applications',
          createdAt: now,
        });

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'interviews.moveSlot',
          'Interview',
          existing.id,
          `Moved slot ${slotId} to ${movedSlot.startIso}`
        );

        const [hydrated] = await hydrateInterviewsList(
          [rowToInterview(upd)],
          user,
          globalSettings.demoMode
        );
        return { interview: hydrated };
      }

      case 'interviews.cancel': {
        requireRole(user, ['recruiter', 'admin']);
        const interviewId = String(payload.interviewId || '');
        const rows = await db
          .select()
          .from(interviews)
          .where(eq(interviews.id, interviewId))
          .limit(1);
        if (rows.length === 0) throw httpError('Interview record not found.', 404);
        const existing = rowToInterview(rows[0]);

        const jobRows = await db.select().from(jobs).where(eq(jobs.id, existing.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;
        if (
          !isRecruiterOwner(existing.recruiterId, job?.companyId, user, globalSettings.demoMode)
        ) {
          throw httpError('You can only manage interviews for your own jobs.', 403);
        }

        const now = new Date().toISOString();
        const nextNotes = payload.reason
          ? `${existing.notes ? existing.notes + '\n' : ''}Cancelled: ${String(payload.reason).trim().slice(0, 400)}`
          : existing.notes;

        const [upd] = await db
          .update(interviews)
          .set({
            status: 'cancelled',
            notes: nextNotes,
            updatedAt: now,
          })
          .where(eq(interviews.id, existing.id))
          .returning();

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: existing.candidateId,
          title: `Interview cancelled: ${existing.roundTitle}`,
          body: `${job?.title || 'Interview'} schedule was cancelled by the recruiter.`,
          category: 'application',
          read: false,
          linkView: 'applications',
          createdAt: now,
        });

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'interviews.cancel',
          'Interview',
          existing.id,
          `Cancelled interview ${existing.roundTitle}`
        );

        const [hydrated] = await hydrateInterviewsList(
          [rowToInterview(upd)],
          user,
          globalSettings.demoMode
        );
        return { interview: hydrated };
      }

      case 'interviews.submitFeedback': {
        requireRole(user, ['recruiter', 'admin']);
        const interviewId = String(payload.interviewId || '');
        const rows = await db
          .select()
          .from(interviews)
          .where(eq(interviews.id, interviewId))
          .limit(1);
        if (rows.length === 0) throw httpError('Interview record not found.', 404);
        const existing = rowToInterview(rows[0]);

        const jobRows = await db.select().from(jobs).where(eq(jobs.id, existing.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;
        if (
          !isRecruiterOwner(existing.recruiterId, job?.companyId, user, globalSettings.demoMode)
        ) {
          throw httpError('You can only log feedback for your own jobs.', 403);
        }
        if (existing.status === 'cancelled') {
          throw httpError('Cannot submit feedback for a cancelled interview.', 400);
        }

        const clampRating = (val: unknown, fallback = 3) => {
          const n = Math.round(Number(val ?? fallback));
          return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : fallback;
        };
        const validRecs: InterviewRecommendation[] = [
          'strong_hire',
          'hire',
          'leaning_no',
          'no_hire',
        ];
        const recommendation: InterviewRecommendation = validRecs.includes(payload.recommendation)
          ? payload.recommendation
          : 'hire';

        const now = new Date().toISOString();
        const feedback: InterviewFeedback = {
          overallRating: clampRating(payload.overallRating, 4),
          technicalRating: clampRating(payload.technicalRating, 4),
          communicationRating: clampRating(payload.communicationRating, 4),
          problemSolvingRating: clampRating(payload.problemSolvingRating, 4),
          cultureFitRating: clampRating(payload.cultureFitRating, 4),
          recommendation,
          strengths: String(payload.strengths || '').trim().slice(0, 1500),
          concerns: String(payload.concerns || '').trim().slice(0, 1500),
          structuredNotes: String(payload.structuredNotes || '').trim().slice(0, 3000),
          submittedBy: user.name,
          submittedAt: now,
        };

        const markCompleted = payload.markCompleted !== false;
        const nextInterviewStatus: InterviewStatus = markCompleted
          ? 'completed'
          : existing.status;

        const [upd] = await db
          .update(interviews)
          .set({
            feedback,
            status: nextInterviewStatus,
            updatedAt: now,
          })
          .where(eq(interviews.id, existing.id))
          .returning();

        const validStages: ApplicationStage[] = [
          'applied',
          'screening',
          'shortlisted',
          'interview',
          'offer',
          'hired',
          'rejected',
        ];
        let updatedStage: ApplicationStage | undefined;
        if (payload.nextStage && validStages.includes(payload.nextStage)) {
          updatedStage = payload.nextStage as ApplicationStage;
          await db
            .update(applications)
            .set({ stage: updatedStage, updatedAt: now })
            .where(eq(applications.id, existing.applicationId));
          await db.insert(notifications).values({
            id: genId('notif'),
            userId: existing.candidateId,
            title: `Application update: ${job?.title || 'Role'}`,
            body: `Your stage changed to ${updatedStage}.`,
            category: 'application',
            read: false,
            linkView: 'applications',
            createdAt: now,
          });
        }

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'interviews.submitFeedback',
          'Interview',
          existing.id,
          `Logged feedback (${feedback.overallRating}/5 · ${feedback.recommendation}) for ${existing.roundTitle}`
        );

        const [hydrated] = await hydrateInterviewsList(
          [rowToInterview(upd)],
          user,
          globalSettings.demoMode
        );
        return { interview: hydrated, applicationStage: updatedStage };
      }

      case 'talent.search': {
        requireRole(user, ['recruiter', 'admin']);
        const q = String(payload.query || '').trim().toLowerCase();
        const mncQuery = String(payload.mncQuery || '').trim().toLowerCase();
        const laidOffOnly = Boolean(payload.laidOffOnly);
        const rawMaxNotice = payload.maxNotice;
        const parsedMaxNotice =
          rawMaxNotice !== undefined && rawMaxNotice !== null && rawMaxNotice !== ''
            ? Number(rawMaxNotice)
            : 180;
        const maxNotice = Number.isFinite(parsedMaxNotice) ? parsedMaxNotice : 180;
        const minExp = payload.minExp ? Number(payload.minExp) : 0;
        const requiredSkills: string[] = Array.isArray(payload.skills)
          ? payload.skills.map((s: unknown) => String(s).trim()).filter(Boolean)
          : [];

        const profRows = await db.select().from(candidateProfiles);
        const profiles = profRows
          .map(rowToProfile)
          .filter((p) => p.visibility !== 'hidden')
          .filter((p) => (!laidOffOnly ? true : Boolean(p.isLaidOff)))
          .filter((p) => (p.noticePeriodDays ?? 0) <= maxNotice)
          .filter((p) => (p.totalExperience ?? 0) >= minExp)
          .filter((p) => {
            if (!mncQuery) return true;
            const prevMatch = (p.previousMnc || '').toLowerCase().includes(mncQuery);
            const expMatch = (p.experience || []).some((e) =>
              (e.company || '').toLowerCase().includes(mncQuery)
            );
            return prevMatch || expMatch;
          })
          .filter((p) => {
            if (!q && requiredSkills.length === 0) return true;
            const matchesQuery =
              !q ||
              p.fullName.toLowerCase().includes(q) ||
              p.headline.toLowerCase().includes(q) ||
              p.summary.toLowerCase().includes(q) ||
              p.city.toLowerCase().includes(q) ||
              (p.previousMnc || '').toLowerCase().includes(q) ||
              p.skills.some((s) => s.toLowerCase().includes(q));
            const matchesAnySkill =
              requiredSkills.length === 0 ||
              requiredSkills.some((rs) =>
                p.skills.some((ps) => ps.toLowerCase().includes(rs.toLowerCase()))
              );
            return matchesQuery || matchesAnySkill;
          })
          .map((p) => {
            if (requiredSkills.length === 0 && !q) return p;
            const jdMatchScore = computeProfileJobMatch(p, {
              title: String(payload.query || ''),
              skills: requiredSkills,
              minExp,
              maxExp: Number(payload.maxExp || minExp + 6),
            });
            return { ...p, jdMatchScore };
          })
          .sort((a, b) => {
            const scoreDiff = (b.jdMatchScore ?? 0) - (a.jdMatchScore ?? 0);
            if (scoreDiff !== 0) return scoreDiff;
            const laidOffDiff = Number(Boolean(b.isLaidOff)) - Number(Boolean(a.isLaidOff));
            if (laidOffDiff !== 0) return laidOffDiff;
            const noticeDiff = (a.noticePeriodDays ?? 30) - (b.noticePeriodDays ?? 30);
            if (noticeDiff !== 0) return noticeDiff;
            return (b.availabilityConfirmedAt || '').localeCompare(
              a.availabilityConfirmedAt || ''
            );
          });

        return { profiles };
      }

      case 'threads.list':
      case 'inbox.quick': {
        const [threadRows, jobRows] = await Promise.all([
          db.select().from(threads),
          db.select().from(jobs),
        ]);
        const jobMap = new Map(jobRows.map((j) => [j.id, rowToJob(j)]));
        const userThreads = threadRows.map(rowToThread).filter((t) => {
          if (t.candidateId === user.id || t.recruiterId === user.id) return true;
          const job = jobMap.get(t.jobId);
          return (
            user.role === 'recruiter' &&
            isRecruiterOwner(t.recruiterId, job?.companyId, user, globalSettings.demoMode)
          );
        });

        let list = userThreads;
        if (payload.jobId && payload.jobId !== 'all') {
          list = list.filter((t) => t.jobId === payload.jobId);
        }
        if (payload.unreadOnly) {
          list = list.filter((t) =>
            user.id === t.candidateId ? t.unreadForCandidate > 0 : t.unreadForRecruiter > 0
          );
        }
        list.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

        const hydrated = await hydrateThreadsList(list, user);
        const totalUnread = userThreads.reduce(
          (sum, t) =>
            sum + (user.id === t.candidateId ? t.unreadForCandidate : t.unreadForRecruiter),
          0
        );
        return { threads: hydrated, totalUnread };
      }

      case 'threads.startEnquiry': {
        const jobRows = await db
          .select()
          .from(jobs)
          .where(eq(jobs.id, String(payload.jobId || '')))
          .limit(1);
        if (jobRows.length === 0) throw httpError('Job not found.', 404);
        const job = rowToJob(jobRows[0]);

        const candidateId =
          user.role === 'candidate' ? user.id : String(payload.candidateId || '');
        const recruiterId = user.role === 'candidate' ? job.recruiterId : user.id;
        if (!candidateId) throw httpError('Target candidate is required.', 400);

        const existingRows = await db
          .select()
          .from(threads)
          .where(
            and(
              eq(threads.jobId, job.id),
              eq(threads.candidateId, candidateId),
              eq(threads.recruiterId, recruiterId)
            )
          )
          .limit(1);

        const now = new Date().toISOString();
        const firstMessage = String(payload.initialMessage || '').trim();
        let thread: Thread;

        if (existingRows.length === 0) {
          const [ins] = await db
            .insert(threads)
            .values({
              id: genId('thr'),
              jobId: job.id,
              candidateId,
              recruiterId,
              type: 'enquiry',
              lastMessage: firstMessage || `Enquiry regarding ${job.title}`,
              lastMessageAt: now,
              lastSenderRole: user.role,
              unreadForCandidate: user.id === recruiterId && firstMessage ? 1 : 0,
              unreadForRecruiter: user.id === candidateId && firstMessage ? 1 : 0,
              createdAt: now,
            })
            .returning();
          thread = rowToThread(ins);
        } else {
          thread = rowToThread(existingRows[0]);
        }

        if (firstMessage) {
          await db.insert(messages).values({
            id: genId('msg'),
            threadId: thread.id,
            senderId: user.id,
            senderName: user.name,
            senderRole: user.role,
            body: firstMessage,
            createdAt: now,
          });
          const nextUnreadCand =
            user.id === candidateId ? thread.unreadForCandidate : thread.unreadForCandidate + 1;
          const nextUnreadRec =
            user.id === candidateId ? thread.unreadForRecruiter + 1 : thread.unreadForRecruiter;
          const [upd] = await db
            .update(threads)
            .set({
              lastMessage: firstMessage,
              lastMessageAt: now,
              lastSenderRole: user.role,
              unreadForCandidate: nextUnreadCand,
              unreadForRecruiter: nextUnreadRec,
            })
            .where(eq(threads.id, thread.id))
            .returning();
          thread = rowToThread(upd);

          const recipientId = user.id === candidateId ? recruiterId : candidateId;
          await db.insert(notifications).values({
            id: genId('notif'),
            userId: recipientId,
            title: `New message regarding ${job.title}`,
            body: `${user.name}: ${firstMessage.slice(0, 90)}`,
            category: 'message',
            read: false,
            linkView: 'inbox',
            createdAt: now,
          });
        }

        return { thread: await hydrateThreadSingle(thread, user) };
      }

      case 'messages.list': {
        const threadRows = await db
          .select()
          .from(threads)
          .where(eq(threads.id, String(payload.threadId || '')))
          .limit(1);
        if (threadRows.length === 0) throw httpError('Conversation not found.', 404);
        let thread = rowToThread(threadRows[0]);
        const jobRows = await db.select().from(jobs).where(eq(jobs.id, thread.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;

        const hasAccess =
          thread.candidateId === user.id ||
          thread.recruiterId === user.id ||
          isRecruiterOwner(thread.recruiterId, job?.companyId, user, globalSettings.demoMode);
        if (!hasAccess) throw httpError('Unauthorized access to conversation.', 403);

        const nextUnreadCand = user.id === thread.candidateId ? 0 : thread.unreadForCandidate;
        const nextUnreadRec = user.id !== thread.candidateId ? 0 : thread.unreadForRecruiter;

        const [updThread] = await db
          .update(threads)
          .set({
            unreadForCandidate: nextUnreadCand,
            unreadForRecruiter: nextUnreadRec,
          })
          .where(eq(threads.id, thread.id))
          .returning();
        thread = rowToThread(updThread);

        const msgRows = await db
          .select()
          .from(messages)
          .where(eq(messages.threadId, thread.id));
        const msgList = msgRows.map(rowToMessage).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

        return { thread: await hydrateThreadSingle(thread, user), messages: msgList };
      }

      case 'messages.send': {
        const threadRows = await db
          .select()
          .from(threads)
          .where(eq(threads.id, String(payload.threadId || '')))
          .limit(1);
        if (threadRows.length === 0) throw httpError('Conversation not found.', 404);
        let thread = rowToThread(threadRows[0]);
        const jobRows = await db.select().from(jobs).where(eq(jobs.id, thread.jobId)).limit(1);
        const job = jobRows[0] ? rowToJob(jobRows[0]) : null;

        const hasAccess =
          thread.candidateId === user.id ||
          thread.recruiterId === user.id ||
          isRecruiterOwner(thread.recruiterId, job?.companyId, user, globalSettings.demoMode);
        if (!hasAccess) throw httpError('Unauthorized access to conversation.', 403);

        const body = String(payload.body || '').trim();
        if (!body) throw httpError('Message text cannot be empty.', 400);

        const now = new Date().toISOString();
        const [msgRow] = await db
          .insert(messages)
          .values({
            id: genId('msg'),
            threadId: thread.id,
            senderId: user.id,
            senderName: user.name,
            senderRole: user.role,
            body: body.slice(0, 4000),
            attachmentName: payload.attachmentName
              ? String(payload.attachmentName).slice(0, 120)
              : null,
            createdAt: now,
          })
          .returning();

        const isCandidateSender = user.id === thread.candidateId;
        const [updThread] = await db
          .update(threads)
          .set({
            lastMessage: msgRow.body,
            lastMessageAt: now,
            lastSenderRole: user.role,
            unreadForRecruiter: isCandidateSender
              ? thread.unreadForRecruiter + 1
              : thread.unreadForRecruiter,
            unreadForCandidate: isCandidateSender
              ? thread.unreadForCandidate
              : thread.unreadForCandidate + 1,
          })
          .where(eq(threads.id, thread.id))
          .returning();
        thread = rowToThread(updThread);

        const recipientId = isCandidateSender ? thread.recruiterId : thread.candidateId;
        await db.insert(notifications).values({
          id: genId('notif'),
          userId: recipientId,
          title: `Message from ${user.name}`,
          body: `${job?.title || 'Thread'}: ${msgRow.body.slice(0, 80)}`,
          category: 'message',
          read: false,
          linkView: 'inbox',
          createdAt: now,
        });

        return {
          message: rowToMessage(msgRow),
          thread: await hydrateThreadSingle(thread, user),
        };
      }

      case 'notifications.list': {
        const rows = await db
          .select()
          .from(notifications)
          .where(eq(notifications.userId, user.id));
        const list = rows
          .map(rowToNotification)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        return {
          notifications: list,
          unreadCount: list.filter((n) => !n.read).length,
        };
      }

      case 'notifications.markRead': {
        if (payload.id) {
          await db
            .update(notifications)
            .set({ read: true })
            .where(and(eq(notifications.userId, user.id), eq(notifications.id, String(payload.id))));
        } else {
          await db
            .update(notifications)
            .set({ read: true })
            .where(eq(notifications.userId, user.id));
        }
        return { ok: true };
      }

      case 'company.get': {
        requireRole(user, ['recruiter', 'admin']);
        const targetCompanyId = String(payload.companyId || user.companyId || '');
        if (!targetCompanyId) return { company: null };
        const rows = await db
          .select()
          .from(companies)
          .where(eq(companies.id, targetCompanyId))
          .limit(1);
        return { company: rows[0] ? rowToCompany(rows[0]) : null };
      }

      case 'company.update': {
        requireRole(user, ['recruiter', 'admin']);
        const targetCompanyId = String(payload.id || user.companyId || '');
        const rows = await db
          .select()
          .from(companies)
          .where(eq(companies.id, targetCompanyId))
          .limit(1);
        if (rows.length === 0) throw httpError('Company record not found.', 404);
        const existing = rowToCompany(rows[0]);
        const [updated] = await db
          .update(companies)
          .set({
            name: String(payload.name ?? existing.name).trim(),
            industry: String(payload.industry ?? existing.industry).trim(),
            size: String(payload.size ?? existing.size).trim(),
            website: String(payload.website ?? existing.website).trim(),
            headquarters: String(payload.headquarters ?? existing.headquarters).trim(),
            description: String(payload.description ?? existing.description).trim(),
            updatedAt: new Date().toISOString(),
          })
          .where(eq(companies.id, existing.id))
          .returning();
        return { company: rowToCompany(updated) };
      }

      case 'recruiter.stats': {
        requireRole(user, ['recruiter', 'admin']);
        const filterJobId = payload?.jobId ? String(payload.jobId) : '';
        const [jobRows, appRows, threadRows, userRows, creditRows, interviewRows] =
          await Promise.all([
            db.select().from(jobs),
            db.select().from(applications),
            db.select().from(threads),
            db.select().from(users),
            db.select().from(credits).where(eq(credits.userId, user.id)).limit(1),
            db.select().from(interviews),
          ]);

        const allJobs = jobRows.map(rowToJob);
        const myJobs = allJobs.filter((j) =>
          isRecruiterOwner(j.recruiterId, j.companyId, user, globalSettings.demoMode)
        );
        const scopedJobs = filterJobId
          ? myJobs.filter((j) => j.id === filterJobId)
          : myJobs;
        const myJobIds = new Set(myJobs.map((j) => j.id));
        const scopedJobIds = new Set(scopedJobs.map((j) => j.id));

        const myApps = appRows
          .map(rowToApplication)
          .filter((a) => myJobIds.has(a.jobId) || a.recruiterId === user.id);
        const scopedApps = filterJobId
          ? myApps.filter((a) => scopedJobIds.has(a.jobId))
          : myApps;

        const myThreads = threadRows
          .map(rowToThread)
          .filter((t) => myJobIds.has(t.jobId) || t.recruiterId === user.id);

        const myInterviews = interviewRows
          .map(rowToInterview)
          .filter((iv) =>
            filterJobId
              ? scopedJobIds.has(iv.jobId)
              : myJobIds.has(iv.jobId) || iv.recruiterId === user.id
          );

        const unreadMessages = myThreads.reduce((sum, t) => sum + t.unreadForRecruiter, 0);
        const creditBalance = creditRows[0]?.balance ?? 0;

        const stageCounts = {
          applied: myApps.filter((a) => a.stage === 'applied').length,
          screening: myApps.filter((a) => a.stage === 'screening').length,
          shortlisted: myApps.filter((a) => a.stage === 'shortlisted').length,
          interview: myApps.filter((a) => a.stage === 'interview').length,
          offer: myApps.filter((a) => a.stage === 'offer').length,
          hired: myApps.filter((a) => a.stage === 'hired').length,
          rejected: myApps.filter((a) => a.stage === 'rejected').length,
        };

        const userMap = new Map(userRows.map((u) => [u.id, rowToUser(u)]));
        const jobMap = new Map(allJobs.map((j) => [j.id, j]));

        // Compute Interview Metrics (time-to-hire, stage velocity, conversion funnel, interviewer load)
        const nowMs = Date.now();
        const next7DaysMs = nowMs + 7 * 86400 * 1000;
        const appById = new Map(scopedApps.map((a) => [a.id, a]));

        const hiredApps = scopedApps.filter((a) => a.stage === 'hired');
        const avgTimeToHireDays =
          hiredApps.length > 0
            ? Number(
                (
                  hiredApps.reduce((sum, a) => {
                    const diffDays = Math.max(
                      0.1,
                      (new Date(a.updatedAt).getTime() - new Date(a.createdAt).getTime()) /
                        86400000
                    );
                    return sum + diffDays;
                  }, 0) / hiredApps.length
                ).toFixed(1)
              )
            : null;

        const activePipelineApps = scopedApps.filter((a) => a.stage !== 'rejected');
        const avgPipelineAgeDays =
          activePipelineApps.length > 0
            ? Number(
                (
                  activePipelineApps.reduce((sum, a) => {
                    const diffDays = Math.max(
                      0.1,
                      (nowMs - new Date(a.createdAt).getTime()) / 86400000
                    );
                    return sum + diffDays;
                  }, 0) / activePipelineApps.length
                ).toFixed(1)
              )
            : 0;

        const activeInterviews = myInterviews.filter((iv) => iv.status !== 'cancelled');
        const timeToInterviewSamples: number[] = [];
        const turnaroundHourSamples: number[] = [];

        for (const iv of activeInterviews) {
          const app = appById.get(iv.applicationId);
          if (app) {
            const diffDays =
              (new Date(iv.createdAt).getTime() - new Date(app.createdAt).getTime()) / 86400000;
            if (Number.isFinite(diffDays) && diffDays >= 0) {
              timeToInterviewSamples.push(Math.max(0.1, diffDays));
            }
          }
          if (iv.status === 'availability_submitted' || iv.status === 'confirmed' || iv.status === 'completed') {
            const diffHrs =
              (new Date(iv.updatedAt).getTime() - new Date(iv.createdAt).getTime()) / 3600000;
            if (Number.isFinite(diffHrs) && diffHrs >= 0) {
              turnaroundHourSamples.push(Math.max(0.5, diffHrs));
            }
          }
        }

        const avgTimeToInterviewDays =
          timeToInterviewSamples.length > 0
            ? Number(
                (
                  timeToInterviewSamples.reduce((s, v) => s + v, 0) /
                  timeToInterviewSamples.length
                ).toFixed(1)
              )
            : null;

        const avgResponseTurnaroundHours =
          turnaroundHourSamples.length > 0
            ? Number(
                (
                  turnaroundHourSamples.reduce((s, v) => s + v, 0) /
                  turnaroundHourSamples.length
                ).toFixed(1)
              )
            : null;

        // Cumulative funnel conversion counts
        const totalScopedApps = scopedApps.length;
        const screenedPlus = scopedApps.filter((a) =>
          ['screening', 'shortlisted', 'interview', 'offer', 'hired'].includes(a.stage)
        ).length;
        const shortlistedPlus = scopedApps.filter((a) =>
          ['shortlisted', 'interview', 'offer', 'hired'].includes(a.stage)
        ).length;
        const interviewPlus = scopedApps.filter((a) =>
          ['interview', 'offer', 'hired'].includes(a.stage)
        ).length;
        const offerPlus = scopedApps.filter((a) => ['offer', 'hired'].includes(a.stage)).length;
        const hiredTotal = hiredApps.length;

        const pct = (num: number, den: number) =>
          den > 0 ? Math.round((num / den) * 100) : 0;

        const confirmedOrCompleted = activeInterviews.filter(
          (iv) => iv.status === 'confirmed' || iv.status === 'completed'
        ).length;
        const slotConfirmationRate = pct(confirmedOrCompleted, activeInterviews.length);

        const funnel = [
          {
            key: 'applied',
            label: 'Applied',
            count: totalScopedApps,
            pctOfTotal: totalScopedApps > 0 ? 100 : 0,
            stepConversionPct: 100,
          },
          {
            key: 'screening',
            label: 'Screened+',
            count: screenedPlus,
            pctOfTotal: pct(screenedPlus, totalScopedApps),
            stepConversionPct: pct(screenedPlus, totalScopedApps),
          },
          {
            key: 'shortlisted',
            label: 'Shortlisted+',
            count: shortlistedPlus,
            pctOfTotal: pct(shortlistedPlus, totalScopedApps),
            stepConversionPct: pct(shortlistedPlus, screenedPlus),
          },
          {
            key: 'interview',
            label: 'Interview+',
            count: interviewPlus,
            pctOfTotal: pct(interviewPlus, totalScopedApps),
            stepConversionPct: pct(interviewPlus, shortlistedPlus),
          },
          {
            key: 'offer',
            label: 'Offer+',
            count: offerPlus,
            pctOfTotal: pct(offerPlus, totalScopedApps),
            stepConversionPct: pct(offerPlus, interviewPlus),
          },
          {
            key: 'hired',
            label: 'Hired',
            count: hiredTotal,
            pctOfTotal: pct(hiredTotal, totalScopedApps),
            stepConversionPct: pct(hiredTotal, offerPlus),
          },
        ];

        // Interviewer Load (grouped by recruiterId)
        const interviewerLoadMap = new Map<
          string,
          {
            interviewerId: string;
            name: string;
            email: string;
            activeInterviews: number;
            confirmedCount: number;
            readyToConfirmCount: number;
            awaitingCandidateCount: number;
            totalMinutes: number;
            upcoming7dCount: number;
          }
        >();

        for (const iv of activeInterviews) {
          const rec = userMap.get(iv.recruiterId);
          const entry = interviewerLoadMap.get(iv.recruiterId) || {
            interviewerId: iv.recruiterId,
            name: rec?.name || 'Hiring Lead',
            email: rec?.email || '',
            activeInterviews: 0,
            confirmedCount: 0,
            readyToConfirmCount: 0,
            awaitingCandidateCount: 0,
            totalMinutes: 0,
            upcoming7dCount: 0,
          };
          entry.activeInterviews += 1;
          entry.totalMinutes += iv.durationMinutes || 45;
          if (iv.status === 'confirmed' || iv.status === 'completed') {
            entry.confirmedCount += 1;
          } else if (iv.status === 'availability_submitted') {
            entry.readyToConfirmCount += 1;
          } else if (iv.status === 'proposed') {
            entry.awaitingCandidateCount += 1;
          }

          const relevantSlot = iv.confirmedSlot || iv.proposedSlots[0];
          if (relevantSlot) {
            const slotMs = new Date(relevantSlot.startIso).getTime();
            if (slotMs >= nowMs && slotMs <= next7DaysMs) {
              entry.upcoming7dCount += 1;
            }
          }
          interviewerLoadMap.set(iv.recruiterId, entry);
        }

        // Also ensure recruiters owning scoped jobs appear even if 0 interviews yet
        for (const j of scopedJobs) {
          if (!interviewerLoadMap.has(j.recruiterId)) {
            const rec = userMap.get(j.recruiterId);
            if (rec) {
              interviewerLoadMap.set(j.recruiterId, {
                interviewerId: j.recruiterId,
                name: rec.name,
                email: rec.email,
                activeInterviews: 0,
                confirmedCount: 0,
                readyToConfirmCount: 0,
                awaitingCandidateCount: 0,
                totalMinutes: 0,
                upcoming7dCount: 0,
              });
            }
          }
        }

        const interviewerLoad = Array.from(interviewerLoadMap.values()).sort(
          (a, b) => b.totalMinutes - a.totalMinutes || b.activeInterviews - a.activeInterviews
        );

        // Role Mandate Load Breakdown
        const roleLoad = scopedJobs
          .filter((j) => j.status === 'live' || scopedApps.some((a) => a.jobId === j.id))
          .map((j) => {
            const roleApps = scopedApps.filter((a) => a.jobId === j.id);
            const roleInts = activeInterviews.filter((iv) => iv.jobId === j.id);
            const roleShortPlus = roleApps.filter((a) =>
              ['shortlisted', 'interview', 'offer', 'hired'].includes(a.stage)
            ).length;
            const roleMinutes = roleInts.reduce((s, iv) => s + (iv.durationMinutes || 45), 0);
            return {
              jobId: j.id,
              title: j.title,
              applicants: roleApps.length,
              shortlistedPlus: roleShortPlus,
              activeInterviews: roleInts.length,
              confirmedInterviews: roleInts.filter((iv) => iv.status === 'confirmed').length,
              totalMinutes: roleMinutes,
              conversionPct: pct(roleShortPlus, roleApps.length),
            };
          })
          .sort((a, b) => b.activeInterviews - a.activeInterviews || b.applicants - a.applicants)
          .slice(0, 6);

        const formatBreakdown = {
          video: activeInterviews.filter((iv) => iv.format === 'video').length,
          phone: activeInterviews.filter((iv) => iv.format === 'phone').length,
          onsite: activeInterviews.filter((iv) => iv.format === 'onsite').length,
        };

        // Structured Interview Feedback Aggregations
        const feedbackEntries = activeInterviews
          .map((iv) => iv.feedback)
          .filter((f): f is InterviewFeedback => Boolean(f));
        const fbCount = feedbackEntries.length;
        const avgFb = (pick: (f: InterviewFeedback) => number) =>
          fbCount > 0
            ? Number((feedbackEntries.reduce((s, f) => s + pick(f), 0) / fbCount).toFixed(1))
            : null;
        const recommendationCounts = {
          strong_hire: feedbackEntries.filter((f) => f.recommendation === 'strong_hire').length,
          hire: feedbackEntries.filter((f) => f.recommendation === 'hire').length,
          leaning_no: feedbackEntries.filter((f) => f.recommendation === 'leaning_no').length,
          no_hire: feedbackEntries.filter((f) => f.recommendation === 'no_hire').length,
        };
        const hireSignalRate = pct(
          recommendationCounts.strong_hire + recommendationCounts.hire,
          fbCount
        );

        const activity = [
          ...myApps.map((a) => {
            const cand = userMap.get(a.candidateId);
            const job = jobMap.get(a.jobId);
            return {
              id: a.id,
              type: 'application' as const,
              title: `${cand?.name || 'Candidate'} applied for ${job?.title || 'Role'}`,
              subtitle: `Stage: ${a.stage}${a.hasMustHaveMismatch ? ' · Screening flag' : ''}`,
              timestamp: a.updatedAt,
              jobId: a.jobId,
            };
          }),
          ...myThreads
            .filter((t) => t.lastSenderRole === 'candidate')
            .map((t) => {
              const cand = userMap.get(t.candidateId);
              const job = jobMap.get(t.jobId);
              return {
                id: t.id,
                type: t.type,
                title: `${cand?.name || 'Candidate'} messaged on ${job?.title || 'Role'}`,
                subtitle: t.lastMessage.slice(0, 90),
                timestamp: t.lastMessageAt,
                threadId: t.id,
              };
            }),
        ]
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
          .slice(0, 10);

        return {
          liveJobs: myJobs.filter((j) => j.status === 'live').length,
          draftJobs: myJobs.filter((j) => j.status === 'draft').length,
          totalApplicants: myApps.length,
          shortlistedCount: stageCounts.shortlisted + stageCounts.interview + stageCounts.offer,
          unreadMessages,
          creditBalance,
          stageCounts,
          activity,
          jobsFilterOptions: myJobs
            .filter((j) => j.status === 'live' || myApps.some((a) => a.jobId === j.id))
            .map((j) => ({ id: j.id, title: j.title })),
          interviewMetrics: {
            avgTimeToHireDays,
            avgPipelineAgeDays,
            avgTimeToInterviewDays,
            avgResponseTurnaroundHours,
            hiredCount: hiredTotal,
            totalApplications: totalScopedApps,
            activeInterviewsCount: activeInterviews.length,
            confirmedInterviewsCount: confirmedOrCompleted,
            readyToConfirmCount: activeInterviews.filter(
              (iv) => iv.status === 'availability_submitted'
            ).length,
            awaitingCandidateCount: activeInterviews.filter((iv) => iv.status === 'proposed')
              .length,
            cancelledCount: myInterviews.filter((iv) => iv.status === 'cancelled').length,
            totalScheduledHours: Number(
              (
                activeInterviews.reduce((s, iv) => s + (iv.durationMinutes || 45), 0) / 60
              ).toFixed(1)
            ),
            applyToShortlistRate: pct(shortlistedPlus, totalScopedApps),
            shortlistToInterviewRate: pct(interviewPlus, shortlistedPlus),
            interviewToOfferRate: pct(offerPlus, interviewPlus),
            overallHireRate: pct(hiredTotal, totalScopedApps),
            slotConfirmationRate,
            funnel,
            interviewerLoad,
            roleLoad,
            formatBreakdown,
            feedbackCount: fbCount,
            avgOverallRating: avgFb((f) => f.overallRating),
            avgTechnicalRating: avgFb((f) => f.technicalRating),
            avgCommunicationRating: avgFb((f) => f.communicationRating),
            avgProblemSolvingRating: avgFb((f) => f.problemSolvingRating),
            avgCultureFitRating: avgFb((f) => f.cultureFitRating),
            hireSignalRate,
            recommendationCounts,
          },
        };
      }

      case 'queries.list': {
        const rows =
          user.role === 'admin'
            ? await db.select().from(supportQueries)
            : await db.select().from(supportQueries).where(eq(supportQueries.userId, user.id));
        return {
          queries: rows
            .map(rowToQuery)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        };
      }

      case 'queries.create': {
        const subject = String(payload.subject || '').trim();
        const message = String(payload.message || '').trim();
        if (!subject || !message) {
          throw httpError('Subject and message are required.', 400);
        }
        const now = new Date().toISOString();
        const [ins] = await db
          .insert(supportQueries)
          .values({
            id: genId('qry'),
            userId: user.id,
            userName: user.name,
            userEmail: user.email,
            userRole: user.role,
            subject: subject.slice(0, 180),
            category: payload.category || 'other',
            message: message.slice(0, 2000),
            status: 'open',
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'queries.create',
          'SupportQuery',
          ins.id,
          ins.subject
        );
        return { query: rowToQuery(ins) };
      }

      case 'queries.reply': {
        requireRole(user, ['admin']);
        const rows = await db
          .select()
          .from(supportQueries)
          .where(eq(supportQueries.id, String(payload.id || '')))
          .limit(1);
        if (rows.length === 0) throw httpError('Support query not found.', 404);
        const now = new Date().toISOString();
        const nextReply = String(payload.adminReply || '').trim();
        const nextStatus = payload.status || 'resolved';

        const [upd] = await db
          .update(supportQueries)
          .set({ adminReply: nextReply, status: nextStatus, updatedAt: now })
          .where(eq(supportQueries.id, rows[0].id))
          .returning();

        await db.insert(notifications).values({
          id: genId('notif'),
          userId: rows[0].userId,
          title: `Support ticket ${nextStatus}`,
          body: nextReply || `Your query "${rows[0].subject}" was updated.`,
          category: 'system',
          read: false,
          linkView: 'support',
          createdAt: now,
        });
        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'queries.reply',
          'SupportQuery',
          rows[0].id,
          `Status: ${nextStatus}`
        );
        return { query: rowToQuery(upd) };
      }

      case 'admin.overview': {
        requireRole(user, ['admin']);
        const filterJobId = payload?.jobId ? String(payload.jobId) : '';
        const [uRows, jRows, aRows, mRows, qRows, ivRows] = await Promise.all([
          db.select().from(users),
          db.select().from(jobs),
          db.select().from(applications),
          db.select().from(messages),
          db.select().from(supportQueries),
          db.select().from(interviews),
        ]);
        const allJobs = jRows.map(rowToJob);
        const allApps = aRows.map(rowToApplication);
        const allInterviews = ivRows.map(rowToInterview);
        const userMap = new Map(uRows.map((u) => [u.id, rowToUser(u)]));

        const scopedJobs = filterJobId
          ? allJobs.filter((j) => j.id === filterJobId)
          : allJobs;
        const scopedJobIds = new Set(scopedJobs.map((j) => j.id));
        const scopedApps = filterJobId
          ? allApps.filter((a) => scopedJobIds.has(a.jobId))
          : allApps;
        const scopedInterviews = filterJobId
          ? allInterviews.filter((iv) => scopedJobIds.has(iv.jobId))
          : allInterviews;

        return {
          stats: {
            totalUsers: uRows.length,
            candidates: uRows.filter((u) => u.role === 'candidate').length,
            recruiters: uRows.filter((u) => u.role === 'recruiter').length,
            liveJobs: allJobs.filter((j) => j.status === 'live').length,
            totalJobs: allJobs.length,
            totalApplications: allApps.length,
            totalMessages: mRows.length,
            openQueries: qRows.filter((q) => q.status !== 'resolved').length,
          },
          jobsFilterOptions: allJobs
            .filter((j) => j.status === 'live' || allApps.some((a) => a.jobId === j.id))
            .map((j) => ({ id: j.id, title: j.title })),
          interviewMetrics: computeInterviewMetrics({
            scopedJobs,
            scopedApps,
            scopedInterviews,
            userMap,
          }),
        };
      }

      case 'admin.users.list': {
        requireRole(user, ['admin']);
        const [uRows, cRows] = await Promise.all([db.select().from(users), db.select().from(credits)]);
        const creditMap = new Map(cRows.map((c) => [c.userId, c.balance]));
        return {
          users: uRows.map((u) => ({
            ...rowToUser(u),
            creditBalance: creditMap.get(u.id) ?? 0,
          })),
        };
      }

      case 'admin.users.update': {
        requireRole(user, ['admin']);
        const targetRows = await db
          .select()
          .from(users)
          .where(eq(users.id, String(payload.userId || '')))
          .limit(1);
        if (targetRows.length === 0) throw httpError('User not found.', 404);
        const target = rowToUser(targetRows[0]);
        if (target.id === user.id && (payload.role || payload.status === 'suspended')) {
          throw httpError('Admins cannot change their own role or suspend themselves.', 400);
        }

        const nextStatus = payload.status || target.status;
        const nextRole = payload.role || target.role;
        const nowIso = new Date().toISOString();
        const nextLeftAt =
          nextStatus === 'suspended'
            ? target.leftAt || nowIso
            : nextStatus === 'active' || nextStatus === 'onboarding'
            ? ''
            : target.leftAt || '';

        const [upd] = await db
          .update(users)
          .set({ status: nextStatus, role: nextRole, leftAt: nextLeftAt })
          .where(eq(users.id, target.id))
          .returning();

        if (typeof payload.creditDelta === 'number') {
          const cRows = await db
            .select()
            .from(credits)
            .where(eq(credits.userId, target.id))
            .limit(1);
          const now = new Date().toISOString();
          if (cRows.length === 0) {
            await db.insert(credits).values({
              userId: target.id,
              balance: Math.max(0, payload.creditDelta),
              updatedAt: now,
            });
          } else {
            await db
              .update(credits)
              .set({
                balance: Math.max(0, cRows[0].balance + payload.creditDelta),
                updatedAt: now,
              })
              .where(eq(credits.userId, target.id));
          }
        }

        const statusNote =
          nextStatus !== target.status
            ? `Status ${target.status} -> ${nextStatus}${nextStatus === 'suspended' ? ' (left/deactivated)' : ''}`
            : 'Updated user credits/role';

        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'admin.users.update',
          'User',
          target.id,
          `${target.email}: ${statusNote}`
        );
        return { user: rowToUser(upd) };
      }

      case 'admin.jobs.list': {
        requireRole(user, ['admin']);
        const rows = await db.select().from(jobs);
        return { jobs: rows.map(rowToJob) };
      }

      case 'admin.jobs.moderate': {
        requireRole(user, ['admin']);
        const rows = await db
          .select()
          .from(jobs)
          .where(eq(jobs.id, String(payload.jobId || '')))
          .limit(1);
        if (rows.length === 0) throw httpError('Job not found.', 404);
        const [upd] = await db
          .update(jobs)
          .set({ status: payload.status, updatedAt: new Date().toISOString() })
          .where(eq(jobs.id, rows[0].id))
          .returning();
        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'admin.jobs.moderate',
          'Job',
          rows[0].id,
          `Moderated status -> ${payload.status}`
        );
        return { job: rowToJob(upd) };
      }

      case 'admin.audit.list': {
        requireRole(user, ['admin']);
        const rows = await db
          .select()
          .from(auditLogs)
          .orderBy(desc(auditLogs.createdAt))
          .limit(200);
        return { auditLog: rows.map(rowToAudit) };
      }

      case 'admin.settings.get': {
        requireRole(user, ['admin']);
        return { settings: rowToSettings(globalSettings) };
      }

      case 'admin.settings.update': {
        requireRole(user, ['admin']);
        const [upd] = await db
          .update(settings)
          .set({
            demoMode: payload.demo_mode ?? globalSettings.demoMode,
            assistantEnabled: payload.assistant_enabled ?? globalSettings.assistantEnabled,
            emailAlertsEnabled: payload.email_alerts_enabled ?? globalSettings.emailAlertsEnabled,
            premiumCreditsDefault:
              typeof payload.premium_credits_default === 'number'
                ? Math.max(0, payload.premium_credits_default)
                : globalSettings.premiumCreditsDefault,
            adminEmails:
              typeof payload.admin_emails === 'string'
                ? payload.admin_emails
                : globalSettings.adminEmails,
          })
          .where(eq(settings.id, 'global'))
          .returning();
        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'admin.settings.update',
          'Settings',
          'global',
          'Updated platform settings'
        );
        return { settings: rowToSettings(upd) };
      }

      case 'admin.reminders.run': {
        requireRole(user, ['admin']);
        const result = await runWeeklyAvailabilityReminderSweep('manual_admin');
        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'admin.reminders.run',
          'EmailLog',
          'weekly_sweep',
          `Checked ${result.checkedCount} candidates, found ${result.staleCount} stale (>=7d), dispatched ${result.sentCount} reminders`
        );
        return result;
      }

      case 'admin.emailLogs.list': {
        requireRole(user, ['admin']);
        const [logRows, profRows] = await Promise.all([
          db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(100),
          db.select().from(candidateProfiles),
        ]);
        const nowMs = Date.now();
        const staleCandidates = profRows
          .map(rowToProfile)
          .filter((p) => {
            const ref = p.availabilityConfirmedAt || p.updatedAt || p.createdAt;
            const parsed = Date.parse(ref);
            const ageDays = Number.isFinite(parsed)
              ? (nowMs - parsed) / (24 * 60 * 60 * 1000)
              : 99;
            return ageDays >= 7;
          })
          .map((p) => ({
            id: p.id,
            fullName: p.fullName,
            email: p.email,
            previousMnc: p.previousMnc,
            noticePeriodDays: p.noticePeriodDays,
            lastWorkingDay: p.lastWorkingDay,
            availabilityConfirmedAt: p.availabilityConfirmedAt,
            lastReminderSentAt: p.lastReminderSentAt,
          }));
        return {
          emailLogs: logRows.map(rowToEmailLog),
          staleCandidates,
        };
      }

      case 'admin.data.tables': {
        requireRole(user, ['admin']);
        // Raw rows are NEVER returned to the frontend UI — export only via MFA-gated download endpoints.
        const [u, c, p, j, a, t, m, q, aud, el] = await Promise.all([
          db.select({ id: users.id }).from(users),
          db.select({ id: companies.id }).from(companies),
          db.select({ id: candidateProfiles.id }).from(candidateProfiles),
          db.select({ id: jobs.id }).from(jobs),
          db.select({ id: applications.id }).from(applications),
          db.select({ id: threads.id }).from(threads),
          db.select({ id: messages.id }).from(messages),
          db.select({ id: supportQueries.id }).from(supportQueries),
          db.select({ id: auditLogs.id }).from(auditLogs),
          db.select({ id: emailLogs.id }).from(emailLogs),
        ]);
        return {
          counts: {
            Users: u.length,
            Companies: c.length,
            CandidateProfiles: p.length,
            Jobs: j.length,
            Applications: a.length,
            Threads: t.length,
            Messages: m.length,
            Queries: q.length,
            EmailLogs: el.length,
            AuditLog: aud.length,
          },
          tables: {},
        };
      }

      case 'admin.reset': {
        requireRole(user, ['admin']);
        if (payload.force !== true) {
          throw httpError('Confirmation flag required to reset demo database.', 400);
        }
        await ensureSeeded(true);
        await addAudit(
          { id: user.id, email: user.email, role: user.role },
          'admin.reset',
          'Database',
          'all',
          'Reset workspace to seed state'
        );
        return { reset: true };
      }

      default:
        throw httpError(`Unknown action: ${action}`, 400);
    }
  } catch (error: any) {
    if (typeof error?.statusCode === 'number') {
      throw error;
    }
    console.error(`RPC error on action "${action}":`, error);
    throw httpError('Failed to process database request.', 500);
  }
}
