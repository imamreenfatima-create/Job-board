export type UserRole = 'candidate' | 'recruiter' | 'admin';
export type UserStatus = 'active' | 'onboarding' | 'suspended';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  avatarUrl?: string;
  companyId?: string;
  createdAt: string;
  leftAt?: string;
  lastSeenAt: string;
}

export interface Company {
  id: string;
  name: string;
  industry: string;
  size: string;
  website: string;
  headquarters: string;
  description: string;
  logoUrl?: string;
  verified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  techStack: string[];
  url?: string;
  period?: string;
  source: 'manual' | 'github' | 'linkedin' | 'resume';
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  period: string;
  summary: string;
  source?: 'manual' | 'linkedin' | 'resume';
}

export interface EducationItem {
  id: string;
  degree: string;
  institution: string;
  year: string;
}

export interface CandidateProfile {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  mobile: string;
  city: string;
  headline: string;
  summary: string;
  totalExperience: number;
  photoFileId?: string;
  photoDataUrl?: string;
  currentCtc: number;
  expectedCtc: number;
  noticePeriodDays: number;
  servingNotice: boolean;
  lastWorkingDay: string;
  isLaidOff: boolean;
  previousMnc: string;
  availabilityConfirmedAt: string;
  lastReminderSentAt: string;
  severanceDocStatus: 'unverified' | 'self_confirmed' | 'document_uploaded' | 'verified';
  severanceDocName: string;
  severanceDocDataUrl?: string;
  severanceDocSource: 'upload' | 'camera' | 'placeholder' | 'attestation' | '';
  severanceVerifiedAt: string;
  trustScore: number;
  preferredModes: string[];
  preferredCities: string[];
  relocate: boolean;
  skills: string[];
  experience: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  links: { label: string; url: string }[];
  githubUsername: string;
  linkedinUrl: string;
  autofillSources: Record<string, 'resume' | 'github' | 'linkedin' | 'manual'>;
  onboardingStep: number;
  skippedSteps: number[];
  completeness: number;
  visibility: 'public' | 'recruiters_only' | 'hidden';
  createdAt: string;
  updatedAt: string;
  jdMatchScore?: number;
}

export interface CrossRoleRecommendation {
  jobId: string;
  jobTitle: string;
  appliedMatchScore: number;
  recommendedMatchScore: number;
  reason: string;
}

export interface ParsedJdResult {
  title: string;
  designation: string;
  companyName: string;
  function: string;
  industry: string;
  employmentType: 'Full-time' | 'Contract' | 'Part-time' | 'Internship' | '';
  workMode: 'On-site' | 'Hybrid' | 'Remote' | '';
  locations: string[];
  openings: number;
  minExp: number;
  maxExp: number;
  minSalary: number;
  maxSalary: number;
  education: string;
  skills: string[];
  description: string;
  missingFields: string[];
}

export interface CompleteJdlResult {
  title: string;
  designation: string;
  companyName: string;
  hideCompany: boolean;
  hideDesignation: boolean;
  hideBudget: boolean;
  function: string;
  industry: string;
  employmentType: 'Full-time' | 'Contract' | 'Part-time' | 'Internship';
  workMode: 'On-site' | 'Hybrid' | 'Remote';
  locations: string[];
  openings: number;
  minExp: number;
  maxExp: number;
  minSalary: number;
  maxSalary: number;
  education: string;
  skills: string[];
  description: string;
  screeningQuestions: ScreeningQuestion[];
  inferredFields: string[];
  missingFields: string[];
  missingMessage?: string;
  isUnclearOrRandom?: boolean;
}

export type QuestionType = 'short_text' | 'yes_no' | 'single_choice' | 'multiple_choice' | 'number';

export interface ScreeningQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  options?: string[];
  preferredAnswer?: string;
  mustHave: boolean;
}

export type JobStatus = 'draft' | 'live' | 'paused' | 'closed';

export interface Job {
  id: string;
  recruiterId: string;
  companyId: string;
  title: string;
  designation: string;
  hideDesignation: boolean;
  companyName: string;
  hideCompany: boolean;
  function: string;
  industry: string;
  employmentType: 'Full-time' | 'Contract' | 'Part-time' | 'Internship';
  workMode: 'On-site' | 'Hybrid' | 'Remote';
  locations: string[];
  lat: number;
  lng: number;
  openings: number;
  minExp: number;
  maxExp: number;
  minSalary: number;
  maxSalary: number;
  hideBudget: boolean;
  education: string;
  skills: string[];
  description: string;
  postingType: 'standard' | 'premium';
  premiumCreditUsed: boolean;
  screeningQuestions: ScreeningQuestion[];
  status: JobStatus;
  draftStep: number;
  consentAccepted: boolean;
  consentAt?: string;
  consentBy?: string;
  consentVersion?: string;
  createdAt: string;
  updatedAt: string;
  // Computed client presentation fields
  matchScore?: number;
  distanceKm?: number;
  commuteMinutes?: number;
  applicantCount?: number;
  isSaved?: boolean;
}

export type ApplicationStage =
  | 'applied'
  | 'screening'
  | 'shortlisted'
  | 'interview'
  | 'offer'
  | 'hired'
  | 'rejected';

export interface ScreeningAnswer {
  questionId: string;
  prompt: string;
  answer: string;
  mustHave: boolean;
  preferredAnswer?: string;
  flaggedMismatch?: boolean;
}

export type InterviewFormat = 'video' | 'phone' | 'onsite';
export type InterviewStatus =
  | 'proposed'
  | 'availability_submitted'
  | 'confirmed'
  | 'cancelled'
  | 'completed';

export interface InterviewSlot {
  id: string;
  startIso: string;
  endIso: string;
  label?: string;
}

export type InterviewRecommendation =
  | 'strong_hire'
  | 'hire'
  | 'leaning_no'
  | 'no_hire';

export interface InterviewFeedback {
  overallRating: number;
  technicalRating: number;
  communicationRating: number;
  problemSolvingRating: number;
  cultureFitRating: number;
  recommendation: InterviewRecommendation;
  strengths: string;
  concerns: string;
  structuredNotes: string;
  submittedBy: string;
  submittedAt: string;
}

export interface Interview {
  id: string;
  applicationId: string;
  jobId: string;
  candidateId: string;
  recruiterId: string;
  roundTitle: string;
  format: InterviewFormat;
  durationMinutes: number;
  timezone: string;
  meetingLink?: string;
  location?: string;
  notes: string;
  proposedSlots: InterviewSlot[];
  candidateAvailableSlotIds: string[];
  candidatePreferredSlots: InterviewSlot[];
  candidateAvailabilityNote: string;
  confirmedSlot?: InterviewSlot;
  status: InterviewStatus;
  feedback?: InterviewFeedback | null;
  createdAt: string;
  updatedAt: string;
  // Hydrated fields
  candidateName?: string;
  candidateHeadline?: string;
  jobTitle?: string;
  companyName?: string;
  applicationStage?: ApplicationStage;
}

export interface ApplicationTag {
  label: string;
  category: 'skill' | 'source' | 'custom';
}

export interface Application {
  id: string;
  jobId: string;
  candidateId: string;
  recruiterId: string;
  stage: ApplicationStage;
  coverNote: string;
  answers: ScreeningAnswer[];
  recruiterNotes: string;
  hasMustHaveMismatch: boolean;
  tags: ApplicationTag[];
  createdAt: string;
  updatedAt: string;
  // Hydrated fields
  job?: Job;
  candidateProfile?: CandidateProfile;
  appliedMatchScore?: number;
  crossRoleRecommendation?: CrossRoleRecommendation;
  recommendedFromJobTitle?: string;
  interviews?: Interview[];
}

export interface Thread {
  id: string;
  jobId: string;
  candidateId: string;
  recruiterId: string;
  type: 'application' | 'enquiry';
  lastMessage: string;
  lastMessageAt: string;
  lastSenderRole: UserRole;
  unreadForCandidate: number;
  unreadForRecruiter: number;
  createdAt: string;
  // Hydrated view
  jobTitle?: string;
  companyName?: string;
  otherPartyName?: string;
  otherPartyRole?: UserRole;
  otherPartyHeadline?: string;
  applicationStage?: ApplicationStage;
  applicationId?: string;
}

export interface Message {
  id: string;
  threadId: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  body: string;
  attachmentName?: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'application' | 'message' | 'system' | 'job';
  read: boolean;
  linkView?: string;
  createdAt: string;
}

export interface SupportQuery {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  subject: string;
  category: 'account' | 'posting' | 'billing' | 'technical' | 'other';
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: UserRole | 'system';
  action: string;
  entity: string;
  entityId: string;
  detail: string;
  createdAt: string;
}

export interface SystemSettings {
  admin_emails: string;
  demo_mode: boolean;
  premium_credits_default: number;
  assistant_enabled: boolean;
  email_alerts_enabled: boolean;
  llm_provider: string;
  admin_mfa_configured?: boolean;
  admin_mfa_q1?: string;
  admin_mfa_q2?: string;
}

export interface EmailLogEntry {
  id: string;
  recipientUserId: string;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  body: string;
  status: 'sent' | 'logged' | 'failed';
  provider: string;
  triggerType: 'weekly_auto' | 'manual_admin';
  createdAt: string;
}

export interface ParsedResumeResult {
  fullName: { value: string; confidence: number };
  email: { value: string; confidence: number };
  mobile: { value: string; confidence: number };
  city: { value: string; confidence: number };
  headline: { value: string; confidence: number };
  summary: { value: string; confidence: number };
  totalExperience: { value: number; confidence: number };
  noticePeriodDays: { value: number; confidence: number };
  servingNotice: { value: boolean; confidence: number };
  lastWorkingDay: { value: string; confidence: number };
  noticeSummary: { value: string; confidence: number };
  skills: { value: string[]; confidence: number };
  experience: { value: Omit<ExperienceItem, 'id'>[]; confidence: number };
  education: { value: Omit<EducationItem, 'id'>[]; confidence: number };
  projects: { value: Omit<ProjectItem, 'id'>[]; confidence: number };
}
