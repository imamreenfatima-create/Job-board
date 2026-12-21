import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { staggerContainer, staggerItem } from '../lib/motion';
import {
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  ArrowUpDown,
  Building2,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Columns3,
  Download,
  FileText,
  List,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { callAiEndpoint, callRpc } from '../lib/api';
import { exportCandidateProfilePdf } from '../lib/exportCandidatePdf';
import {
  MatchRing,
  RollingNumber,
  SectionHeader,
  SkeletonRows,
} from '../components/ui/EditorialPrimitives';
import {
  formatSlotDisplay,
  InterviewScheduleBoard,
  InterviewStatusBadge,
  ProposeInterviewModal,
} from '../components/InterviewScheduleModule';
import { InterviewCalendarView } from '../components/InterviewCalendarView';
import { LiveAutoStudio } from '../components/LiveAutoStudio';
import { CandidateComparisonView } from '../components/CandidateComparisonView';
import {
  CandidateTagEditor,
  CandidateTagFilterBar,
} from '../components/CandidateTaggingPanel';
import {
  FEEDBACK_RECOMMENDATION_META,
  InterviewFeedbackModal,
  InterviewFeedbackSummaryCard,
} from '../components/InterviewFeedbackModal';
import type {
  Application,
  ApplicationStage,
  ApplicationTag,
  CandidateProfile,
  Company,
  Interview,
  Job,
  ParsedJdResult,
} from '../types';

async function fileToAiPayload(
  file: File
): Promise<{ rawText?: string; fileBase64?: string; mimeType?: string }> {
  const isPlainText =
    file.type.startsWith('text/') || /\.(txt|md|csv|rtf)$/i.test(file.name);
  if (isPlainText) {
    return { rawText: await file.text() };
  }
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return {
    fileBase64: btoa(binary),
    mimeType: file.type || 'application/pdf',
  };
}

export function RecruiterDashboardPage({
  onNavigate,
  onOpenInboxThread,
  onEditDraft,
}: {
  onNavigate: (view: string) => void;
  onOpenInboxThread: (threadId: string) => void;
  onEditDraft?: (job: Job) => void;
}) {
  const { pushToast } = useToast();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const loadStats = async (initial = false) => {
    if (initial) setLoading(true);
    try {
      const res = await callRpc('recruiter.stats', {});
      setStats(res);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStats(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 space-y-6">
      <SectionHeader
        index="01"
        title="Recruiter Dashboard"
        subtitle="Post local jobs, track applicants, and connect with nearby talent."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('talent')}
              className="px-3.5 py-2 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Find Talent
            </button>
            <button
              type="button"
              onClick={() => onNavigate('post-job')}
              className="px-4 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Post Job
            </button>
          </div>
        }
      />

      <LiveAutoStudio
        onPublished={() => loadStats(false)}
        onOpenWizard={(job) => {
          if (onEditDraft) onEditDraft(job);
          else onNavigate('post-job');
        }}
      />

      {loading || !stats ? (
        <SkeletonRows rows={4} />
      ) : (
        <>
          {/* KPI Strip */}
          <motion.div
            variants={staggerContainer}
            initial="initial"
            animate="animate"
            className="grid grid-cols-2 lg:grid-cols-4 gap-4"
          >
            <motion.button
              type="button"
              variants={staggerItem}
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('my-jobs')}
              className="text-left rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 fancy-card-glow cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
                <span>Live Roles</span>
                <Building2 className="w-4 h-4 text-[var(--hg-primary)]" />
              </div>
              <RollingNumber value={stats.liveJobs} className="text-3xl font-semibold block mt-2" />
              <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                {stats.draftJobs} draft(s) · {stats.creditBalance} credit(s)
              </p>
            </motion.button>

            <motion.button
              type="button"
              variants={staggerItem}
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('pipeline')}
              className="text-left rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 fancy-card-glow cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
                <span>Total Applicants</span>
                <Users className="w-4 h-4 text-[var(--hg-primary)]" />
              </div>
              <RollingNumber
                value={stats.totalApplicants}
                className="text-3xl font-semibold block mt-2"
              />
              <p className="text-xs text-[var(--hg-muted-fg)] mt-1">Across open mandates</p>
            </motion.button>

            <motion.button
              type="button"
              variants={staggerItem}
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('pipeline')}
              className="text-left rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 fancy-card-glow cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
                <span>Shortlisted</span>
                <UserCheck className="w-4 h-4 text-[var(--hg-accent)]" />
              </div>
              <RollingNumber
                value={stats.shortlistedCount}
                className="text-3xl font-semibold block mt-2"
              />
              <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                {stats.interviewMetrics?.confirmedInterviewsCount ?? 0} confirmed interview(s)
              </p>
            </motion.button>

            <motion.button
              type="button"
              variants={staggerItem}
              whileHover={{ y: -2 }}
              onClick={() => onNavigate('inbox')}
              className="text-left rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 fancy-card-glow cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
                <span>Unread Messages</span>
                <MessageSquare className="w-4 h-4 text-[var(--hg-accent)]" />
              </div>
              <RollingNumber
                value={stats.unreadMessages}
                className="text-3xl font-semibold block mt-2"
              />
              <p className="text-xs text-[var(--hg-muted-fg)] mt-1">Candidate enquiries</p>
            </motion.button>
          </motion.div>

          {/* Clean Pipeline Snapshot + Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--hg-border)] pb-3">
                <h3 className="font-serif-display text-lg font-semibold">Hiring Pipeline</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('pipeline')}
                  className="text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
                >
                  Open Pipeline →
                </button>
              </div>
              <div className="space-y-3">
                {Object.entries(stats.stageCounts || {}).map(([stage, count]) => {
                  const total = Math.max(1, stats.totalApplicants);
                  const pct = Math.round(((count as number) / total) * 100);
                  return (
                    <div key={stage} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="capitalize font-medium">{stage}</span>
                        <span className="font-mono-tabular">
                          {count as number} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 bg-[var(--hg-muted)] rounded overflow-hidden">
                        <div
                          className="h-full bg-[var(--hg-primary)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--hg-border)] pb-3">
                <h3 className="font-serif-display text-lg font-semibold">Recent Updates</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('inbox')}
                  className="text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
                >
                  Inbox →
                </button>
              </div>
              {stats.activity.length === 0 ? (
                <p className="text-xs text-[var(--hg-muted-fg)] py-8 text-center">
                  No recent activity yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--hg-border)]">
                  {stats.activity.slice(0, 6).map((item: any) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (item.threadId) onOpenInboxThread(item.threadId);
                        else onNavigate('pipeline');
                      }}
                      className="w-full text-left py-2.5 hover:bg-[var(--hg-muted)]/50 px-2 rounded transition-colors cursor-pointer flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{item.title}</p>
                        <p className="text-xs text-[var(--hg-muted-fg)] truncate">
                          {item.subtitle}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] shrink-0">
                        {new Date(item.timestamp).toLocaleDateString()}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const STATUS_PRIORITY: Record<Job['status'], number> = {
  live: 0,
  draft: 1,
  paused: 2,
  closed: 3,
};

const STATUS_DISPLAY: Record<
  Job['status'],
  { label: string; textClass: string; borderClass: string; bgClass: string }
> = {
  live: {
    label: 'Live',
    textClass: 'text-[var(--hg-accent)]',
    borderClass: 'border-[var(--hg-accent)]/45',
    bgClass: 'bg-[var(--hg-accent-soft)]',
  },
  draft: {
    label: 'Draft',
    textClass: 'text-[var(--hg-fg)]',
    borderClass: 'border-[var(--hg-border)]',
    bgClass: 'bg-[var(--hg-muted)]',
  },
  paused: {
    label: 'Paused',
    textClass: 'text-[var(--hg-muted-fg)]',
    borderClass: 'border-[var(--hg-border)]',
    bgClass: 'bg-[var(--hg-surface)]',
  },
  closed: {
    label: 'Closed',
    textClass: 'text-[var(--hg-muted-fg)]',
    borderClass: 'border-[var(--hg-border)]',
    bgClass: 'bg-[var(--hg-bg)]',
  },
};

export function RecruiterJobsPage({
  onEditDraft,
  onViewPipeline,
  onPostNewJob,
}: {
  onEditDraft: (job: Job) => void;
  onViewPipeline: (jobId: string) => void;
  onPostNewJob?: () => void;
}) {
  const { pushToast } = useToast();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | Job['status']>('all');
  const [workModeFilter, setWorkModeFilter] = useState<'All' | Job['workMode']>('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'status' | 'applicants' | 'updated' | 'title'>('status');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Inline Quick Edit modal state
  const [quickEditJob, setQuickEditJob] = useState<Job | null>(null);
  const [confirmDeleteJob, setConfirmDeleteJob] = useState<Job | null>(null);
  const [deletingJobId, setDeletingJobId] = useState<string | null>(null);
  const [maxLiveJobs, setMaxLiveJobs] = useState<number>(5);
  const [qeTitle, setQeTitle] = useState('');
  const [qeDesignation, setQeDesignation] = useState('');
  const [qeOpenings, setQeOpenings] = useState(1);
  const [qeWorkMode, setQeWorkMode] = useState<Job['workMode']>('Hybrid');
  const [qeEmploymentType, setQeEmploymentType] = useState<Job['employmentType']>('Full-time');
  const [qeLocations, setQeLocations] = useState('');
  const [qeMinExp, setQeMinExp] = useState(0);
  const [qeMaxExp, setQeMaxExp] = useState(5);
  const [qeMinSalary, setQeMinSalary] = useState(0);
  const [qeMaxSalary, setQeMaxSalary] = useState(0);
  const [qeHideBudget, setQeHideBudget] = useState(false);
  const [qeStatus, setQeStatus] = useState<Job['status']>('live');
  const [savingQuickEdit, setSavingQuickEdit] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [jobsRes, appsRes] = await Promise.all([
        callRpc<{ jobs: Job[]; maxLiveJobs?: number }>('jobs.list', { mineOnly: true }),
        callRpc<{ applications: Application[] }>('applications.list'),
      ]);
      setJobs(jobsRes.jobs);
      if (typeof jobsRes.maxLiveJobs === 'number' && jobsRes.maxLiveJobs > 0) {
        setMaxLiveJobs(jobsRes.maxLiveJobs);
      }
      setApps(appsRes.applications);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStatusChange = async (jobId: string, status: Job['status']) => {
    try {
      const res = await callRpc<{ job: Job }>('jobs.toggleStatus', { jobId, status });
      setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status: res.job.status } : j)));
      pushToast({ title: `Mandate status updated to ${status}`, variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  const handleDeleteJob = async () => {
    if (!confirmDeleteJob) return;
    setDeletingJobId(confirmDeleteJob.id);
    try {
      await callRpc<{ deletedJobId: string; remainingLiveCount: number }>('jobs.delete', {
        jobId: confirmDeleteJob.id,
      });
      setJobs((prev) => prev.filter((j) => j.id !== confirmDeleteJob.id));
      pushToast({
        title: `Deleted "${confirmDeleteJob.title}". A live job slot is now open.`,
        variant: 'success',
      });
      setConfirmDeleteJob(null);
    } catch (err: any) {
      pushToast({ title: err.message || 'Could not delete job', variant: 'error' });
    } finally {
      setDeletingJobId(null);
    }
  };

  const openQuickEdit = (job: Job) => {
    setQuickEditJob(job);
    setQeTitle(job.title);
    setQeDesignation(job.designation || '');
    setQeOpenings(job.openings || 1);
    setQeWorkMode(job.workMode);
    setQeEmploymentType(job.employmentType);
    setQeLocations(job.locations.join(', '));
    setQeMinExp(job.minExp);
    setQeMaxExp(job.maxExp);
    setQeMinSalary(job.minSalary);
    setQeMaxSalary(job.maxSalary);
    setQeHideBudget(job.hideBudget);
    setQeStatus(job.status);
  };

  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickEditJob) return;
    const parsedLocations = qeLocations
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!qeTitle.trim()) {
      pushToast({ title: 'Role title is required.', variant: 'error' });
      return;
    }
    if (parsedLocations.length === 0) {
      pushToast({ title: 'Enter at least one city or location.', variant: 'error' });
      return;
    }
    setSavingQuickEdit(true);
    try {
      const res = await callRpc<{ job: Job }>('jobs.quickUpdate', {
        jobId: quickEditJob.id,
        title: qeTitle.trim(),
        designation: qeDesignation.trim(),
        openings: Number(qeOpenings || 1),
        workMode: qeWorkMode,
        employmentType: qeEmploymentType,
        locations: parsedLocations,
        minExp: Number(qeMinExp || 0),
        maxExp: Number(qeMaxExp || 0),
        minSalary: Number(qeMinSalary || 0),
        maxSalary: Number(qeMaxSalary || 0),
        hideBudget: qeHideBudget,
        status: qeStatus,
      });
      setJobs((prev) =>
        prev.map((j) =>
          j.id === quickEditJob.id ? { ...res.job, applicantCount: j.applicantCount } : j
        )
      );
      pushToast({ title: 'Mandate details updated', variant: 'success' });
      setQuickEditJob(null);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSavingQuickEdit(false);
    }
  };

  // Per-role applicant stage summary computed from real applications
  const summaryByJob = new Map<
    string,
    { total: number; newOrReview: number; shortlistedOrInterview: number; offerOrHired: number }
  >();
  for (const app of apps) {
    const cur = summaryByJob.get(app.jobId) ?? {
      total: 0,
      newOrReview: 0,
      shortlistedOrInterview: 0,
      offerOrHired: 0,
    };
    cur.total += 1;
    if (app.stage === 'applied' || app.stage === 'screening') cur.newOrReview += 1;
    else if (app.stage === 'shortlisted' || app.stage === 'interview') cur.shortlistedOrInterview += 1;
    else if (app.stage === 'offer' || app.stage === 'hired') cur.offerOrHired += 1;
    summaryByJob.set(app.jobId, cur);
  }

  const getRoleSummary = (j: Job) => {
    const s = summaryByJob.get(j.id);
    if (s) return s;
    return {
      total: j.applicantCount ?? 0,
      newOrReview: j.applicantCount ?? 0,
      shortlistedOrInterview: 0,
      offerOrHired: 0,
    };
  };

  const counts = {
    all: jobs.length,
    live: jobs.filter((j) => j.status === 'live').length,
    draft: jobs.filter((j) => j.status === 'draft').length,
    paused: jobs.filter((j) => j.status === 'paused').length,
    closed: jobs.filter((j) => j.status === 'closed').length,
  };

  const liveOpenings = jobs
    .filter((j) => j.status === 'live')
    .reduce((sum, j) => sum + (j.openings || 1), 0);
  const totalApplicantsAll = jobs.reduce((sum, j) => sum + getRoleSummary(j).total, 0);
  const totalActiveShortlisted = jobs.reduce(
    (sum, j) => sum + getRoleSummary(j).shortlistedOrInterview,
    0
  );
  const totalOfferHired = jobs.reduce((sum, j) => sum + getRoleSummary(j).offerOrHired, 0);

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'applicants' || col === 'updated' ? 'desc' : 'asc');
    }
  };

  const filteredJobs = jobs
    .filter((j) => {
      if (statusFilter !== 'all' && j.status !== statusFilter) return false;
      if (workModeFilter !== 'All' && j.workMode !== workModeFilter) return false;
      const q = searchTerm.trim().toLowerCase();
      if (!q) return true;
      return (
        j.title.toLowerCase().includes(q) ||
        j.designation.toLowerCase().includes(q) ||
        j.locations.some((l) => l.toLowerCase().includes(q)) ||
        j.skills.some((s) => s.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1;
      if (sortBy === 'status') {
        const diff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status];
        if (diff !== 0) return diff * dir;
        if (a.postingType !== b.postingType) return a.postingType === 'premium' ? -1 : 1;
        return getRoleSummary(b).total - getRoleSummary(a).total;
      }
      if (sortBy === 'applicants') {
        return (getRoleSummary(a).total - getRoleSummary(b).total) * dir;
      }
      if (sortBy === 'title') {
        return a.title.localeCompare(b.title) * dir;
      }
      return a.updatedAt.localeCompare(b.updatedAt) * dir;
    });

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="02"
        title="My Jobs"
        subtitle="Active jobs, quick edits, and applicant counts."
        action={
          onPostNewJob ? (
            <button
              type="button"
              onClick={onPostNewJob}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Post Job
            </button>
          ) : undefined
        }
      />

      {/* 3-Card Portfolio & Applicant Summary Strip (click to filter) */}
      <motion.div
        variants={staggerContainer}
        initial="initial"
        animate="animate"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        <motion.button
          type="button"
          variants={staggerItem}
          onClick={() => setStatusFilter('live')}
          className="text-left rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 fancy-card-glow cursor-pointer"
        >
          <p className="text-xs text-[var(--hg-muted-fg)]">Active Live Mandates</p>
          <p
            className={`font-mono-tabular text-2xl font-semibold mt-1 ${
              counts.live >= maxLiveJobs ? 'text-[var(--hg-danger)]' : 'text-[var(--hg-success)]'
            }`}
          >
            {counts.live} / {maxLiveJobs}
          </p>
          <p className="text-xs text-[var(--hg-muted-fg)] mt-1 font-mono-tabular">
            {liveOpenings} open headcount · Max {maxLiveJobs} live per account
          </p>
        </motion.button>
        <motion.button
          type="button"
          variants={staggerItem}
          onClick={() => {
            setStatusFilter('all');
            setSortBy('applicants');
            setSortDir('desc');
          }}
          className="text-left rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 fancy-card-glow cursor-pointer"
        >
          <p className="text-xs text-[var(--hg-muted-fg)]">Applicants &amp; Shortlist</p>
          <p className="font-mono-tabular text-2xl font-semibold mt-1 text-[var(--hg-primary)]">
            {totalApplicantsAll}
          </p>
          <p className="text-xs text-[var(--hg-muted-fg)] mt-1 font-mono-tabular">
            {totalActiveShortlisted} shortlisted · {totalOfferHired} offer/hired
          </p>
        </motion.button>
        <motion.button
          type="button"
          variants={staggerItem}
          onClick={() => setStatusFilter('draft')}
          className="text-left rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 fancy-card-glow cursor-pointer"
        >
          <p className="text-xs text-[var(--hg-muted-fg)]">Drafts &amp; Paused</p>
          <p className="font-mono-tabular text-2xl font-semibold mt-1">
            {counts.draft + counts.paused}
          </p>
          <p className="text-xs text-[var(--hg-muted-fg)] mt-1 font-mono-tabular">
            {counts.draft} draft · {counts.paused} paused
          </p>
        </motion.button>
      </motion.div>

      {counts.live >= maxLiveJobs && (
        <div className="rounded-[10px] border border-[var(--hg-danger)]/40 bg-[var(--hg-danger-soft)]/40 px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--hg-fg)]">
          <AlertTriangle className="w-4 h-4 text-[var(--hg-danger)] shrink-0 mt-0.5" />
          <p>
            <span className="font-semibold">Live job limit reached ({counts.live}/{maxLiveJobs}).</span>{' '}
            Each recruiter account can keep up to {maxLiveJobs} live jobs at a time. To post or re-open another job, please pause, close, or delete one of your live mandates below.
          </p>
        </div>
      )}

      {/* Workspace Filter & Search Bar */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-[3px] bg-[var(--hg-muted)]">
          {(
            [
              ['all', 'All', counts.all],
              ['live', 'Live', counts.live],
              ['draft', 'Drafts', counts.draft],
              ['paused', 'Paused', counts.paused],
              ['closed', 'Closed', counts.closed],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-[2px] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                statusFilter === key
                  ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                  : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
              }`}
            >
              {label} <span className="font-mono-tabular ml-1 opacity-75">{count}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
          <select
            aria-label="Filter by work mode"
            value={workModeFilter}
            onChange={(e) => setWorkModeFilter(e.target.value as 'All' | Job['workMode'])}
            className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
          >
            <option value="All">All Modes</option>
            <option value="Hybrid">Hybrid</option>
            <option value="Remote">Remote</option>
            <option value="On-site">On-site</option>
          </select>
          <div className="relative min-w-[220px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--hg-muted-fg)]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search role, city, or skill..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : filteredJobs.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-10 text-center space-y-3">
          <p className="font-serif-display text-lg font-semibold">No matching mandates found</p>
          <p className="text-xs text-[var(--hg-muted-fg)]">
            Adjust your status filter or create a new job posting via JD upload or voice dictation.
          </p>
          {onPostNewJob && (
            <button
              type="button"
              onClick={onPostNewJob}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Mandate
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead className="border-b border-[var(--hg-border)] bg-[var(--hg-muted)]/40 text-xs text-[var(--hg-muted-fg)]">
              <tr>
                <th className="py-3 px-4 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--hg-fg)] whitespace-nowrap"
                  >
                    Status
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('title')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--hg-fg)] whitespace-nowrap"
                  >
                    Role & Terms
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold">Location & Criteria</th>
                <th className="py-3 px-4 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('applicants')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--hg-fg)] whitespace-nowrap"
                  >
                    Applicant Summary
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort('updated')}
                    className="inline-flex items-center gap-1 cursor-pointer hover:text-[var(--hg-fg)] whitespace-nowrap"
                  >
                    Updated
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold text-right">Quick Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--hg-border)]">
              {filteredJobs.map((j) => {
                const summary = getRoleSummary(j);
                const statusStyle = STATUS_DISPLAY[j.status];
                const newPct = summary.total ? (summary.newOrReview / summary.total) * 100 : 0;
                const advPct = summary.total
                  ? (summary.shortlistedOrInterview / summary.total) * 100
                  : 0;
                const offerPct = summary.total ? (summary.offerOrHired / summary.total) * 100 : 0;

                return (
                  <tr
                    key={j.id}
                    className={`transition-colors hover:bg-[var(--hg-muted)]/30 ${
                      j.status === 'live' ? '' : 'opacity-85'
                    }`}
                  >
                    {/* Prioritized Status Column with Quick Status Selector */}
                    <td className="py-3.5 px-4 align-top">
                      <div className="space-y-1.5 min-w-[116px]">
                        <select
                          aria-label={`Status for ${j.title}`}
                          value={j.status}
                          onChange={(e) => handleStatusChange(j.id, e.target.value as Job['status'])}
                          className={`w-full px-2.5 py-1 text-xs font-semibold rounded-[3px] border cursor-pointer ${statusStyle.borderClass} ${statusStyle.bgClass} ${statusStyle.textClass}`}
                        >
                          <option value="live">Live</option>
                          <option value="draft">Draft</option>
                          <option value="paused">Paused</option>
                          <option value="closed">Closed</option>
                        </select>
                        <p className="text-[11px] text-[var(--hg-muted-fg)] font-mono-tabular">
                          {j.consentAccepted ? 'Consent verified' : `Step ${j.draftStep}/3 draft`}
                        </p>
                      </div>
                    </td>

                    {/* Role & Unboxed Metadata */}
                    <td className="py-3.5 px-4 align-top max-w-[320px]">
                      <button
                        type="button"
                        onClick={() => openQuickEdit(j)}
                        className="text-left font-semibold text-[var(--hg-fg)] hover:text-[var(--hg-accent)] transition-colors cursor-pointer"
                      >
                        {j.title}
                      </button>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5 truncate">
                        {j.designation || 'Standard role'}
                        <span aria-hidden="true"> · </span>
                        {j.postingType === 'premium' ? 'Featured' : 'Standard'}
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono-tabular">{j.openings} opening(s)</span>
                      </p>
                    </td>

                    {/* Location, Experience & Compensation */}
                    <td className="py-3.5 px-4 align-top text-xs">
                      <p className="font-medium text-[var(--hg-fg)]">
                        {j.locations.join(', ')}
                        <span aria-hidden="true"> · </span>
                        {j.workMode}
                      </p>
                      <p className="font-mono-tabular text-[var(--hg-muted-fg)] mt-0.5">
                        {j.minExp}–{j.maxExp} yrs
                        <span aria-hidden="true"> · </span>
                        {j.hideBudget ? 'Budget hidden' : `₹${j.minSalary}–${j.maxSalary} LPA`}
                      </p>
                    </td>

                    {/* High-Level Applicant Funnel Summary */}
                    <td className="py-3.5 px-4 align-top min-w-[205px]">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onViewPipeline(j.id)}
                            className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold text-[var(--hg-fg)] hover:text-[var(--hg-accent)] cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                            <span>{summary.total} applicant(s)</span>
                          </button>
                          {summary.shortlistedOrInterview > 0 && (
                            <span className="font-mono-tabular text-[11px] font-semibold text-[var(--hg-accent)]">
                              {summary.shortlistedOrInterview} active
                            </span>
                          )}
                        </div>
                        <div className="h-1.5 w-full rounded bg-[var(--hg-muted)] overflow-hidden flex">
                          {summary.total > 0 && (
                            <>
                              <div
                                className="h-full bg-[var(--hg-border)]"
                                style={{ width: `${newPct}%` }}
                              />
                              <div
                                className="h-full bg-[var(--hg-accent)]"
                                style={{ width: `${advPct}%` }}
                              />
                              <div
                                className="h-full bg-[var(--hg-primary)]"
                                style={{ width: `${offerPct}%` }}
                              />
                            </>
                          )}
                        </div>
                        <p className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)]">
                          {summary.total === 0
                            ? 'No applicants yet'
                            : `${summary.newOrReview} new · ${summary.shortlistedOrInterview} shortlist/int · ${summary.offerOrHired} offer`}
                        </p>
                      </div>
                    </td>

                    {/* Last Updated */}
                    <td className="py-3.5 px-4 align-top font-mono-tabular text-xs text-[var(--hg-muted-fg)] whitespace-nowrap">
                      {new Date(j.updatedAt).toLocaleDateString('en-IN', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </td>

                    {/* Quick Edit & Funnel Actions */}
                    <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {j.status === 'live' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(j.id, 'paused')}
                            title="Pause mandate"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer whitespace-nowrap"
                          >
                            <Pause className="w-3 h-3" />
                            Pause
                          </button>
                        )}
                        {j.status === 'paused' && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(j.id, 'live')}
                            title="Resume mandate"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] border border-[var(--hg-success)] text-xs font-semibold text-[var(--hg-success)] cursor-pointer whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            Re-open
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openQuickEdit(j)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <Pencil className="w-3 h-3" />
                          Quick Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditDraft(j)}
                          className="px-2.5 py-1.5 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          {j.status === 'draft' ? 'Resume Draft' : 'Full Edit'}
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewPipeline(j.id)}
                          className="px-3 py-1.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Pipeline
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteJob(j)}
                          title="Delete job post"
                          aria-label={`Delete ${j.title}`}
                          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold text-[var(--hg-danger)] hover:bg-[var(--hg-danger-soft)]/40 cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Quick Edit Mandate Modal */}
      {quickEditJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5 shadow-float">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--hg-border)] pb-4">
              <div>
                <p className="text-xs font-semibold text-[var(--hg-accent)]">Quick Edit Mandate</p>
                <h3 className="font-serif-display text-xl font-semibold mt-0.5">
                  {quickEditJob.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuickEditJob(null)}
                className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveQuickEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Role Title</label>
                  <input
                    type="text"
                    required
                    value={qeTitle}
                    onChange={(e) => setQeTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Designation</label>
                  <input
                    type="text"
                    value={qeDesignation}
                    onChange={(e) => setQeDesignation(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={qeStatus}
                    onChange={(e) => setQeStatus(e.target.value as Job['status'])}
                    className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] capitalize"
                  >
                    <option value="live">Live</option>
                    <option value="draft">Draft</option>
                    <option value="paused">Paused</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Work Mode</label>
                  <select
                    value={qeWorkMode}
                    onChange={(e) => setQeWorkMode(e.target.value as Job['workMode'])}
                    className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  >
                    <option value="Hybrid">Hybrid</option>
                    <option value="Remote">Remote</option>
                    <option value="On-site">On-site</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Employment Type</label>
                  <select
                    value={qeEmploymentType}
                    onChange={(e) => setQeEmploymentType(e.target.value as Job['employmentType'])}
                    className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  >
                    <option value="Full-time">Full-time</option>
                    <option value="Contract">Contract</option>
                    <option value="Part-time">Part-time</option>
                    <option value="Internship">Internship</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">
                    Locations (comma-separated)
                  </label>
                  <input
                    type="text"
                    required
                    value={qeLocations}
                    onChange={(e) => setQeLocations(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Openings</label>
                  <input
                    type="number"
                    min={1}
                    value={qeOpenings}
                    onChange={(e) => setQeOpenings(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono-tabular rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Min Exp (yrs)</label>
                    <input
                      type="number"
                      min={0}
                      value={qeMinExp}
                      onChange={(e) => setQeMinExp(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono-tabular rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Max Exp (yrs)</label>
                    <input
                      type="number"
                      min={0}
                      value={qeMaxExp}
                      onChange={(e) => setQeMaxExp(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono-tabular rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Min Salary (LPA)</label>
                  <input
                    type="number"
                    min={0}
                    value={qeMinSalary}
                    onChange={(e) => setQeMinSalary(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono-tabular rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Max Salary (LPA)</label>
                  <input
                    type="number"
                    min={0}
                    value={qeMaxSalary}
                    onChange={(e) => setQeMaxSalary(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs font-mono-tabular rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={qeHideBudget}
                  onChange={(e) => setQeHideBudget(e.target.checked)}
                />
                <span>Hide compensation range on public candidate view</span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--hg-border)]">
                <button
                  type="button"
                  onClick={() => {
                    const target = quickEditJob;
                    setQuickEditJob(null);
                    onEditDraft(target);
                  }}
                  className="text-xs font-semibold text-[var(--hg-accent)] hover:underline cursor-pointer"
                >
                  Open Full 3-Step Job Wizard
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickEditJob(null)}
                    className="px-3.5 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingQuickEdit}
                    className="px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingQuickEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* In-Page Delete Job Confirmation Modal */}
      {confirmDeleteJob && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-job-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
        >
          <div className="w-full max-w-md rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-4 shadow-float">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[var(--hg-danger)] shrink-0 mt-0.5" />
              <div>
                <h3 id="delete-job-title" className="text-base font-semibold text-[var(--hg-fg)]">
                  Delete job posting?
                </h3>
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  This will permanently remove <span className="font-semibold text-[var(--hg-fg)]">"{confirmDeleteJob.title}"</span>.
                  {confirmDeleteJob.status === 'live'
                    ? ' Deleting this live post frees up 1 slot so you can publish another job.'
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--hg-border)]">
              <button
                type="button"
                disabled={Boolean(deletingJobId)}
                onClick={() => setConfirmDeleteJob(null)}
                className="px-3.5 py-2 rounded-[4px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(deletingJobId)}
                onClick={handleDeleteJob}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[4px] bg-[var(--hg-danger)] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingJobId ? 'Deleting...' : 'Delete Job'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const PIPELINE_STAGES: ApplicationStage[] = [
  'applied',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
];

export function ApplicantPipelinePage({
  filterJobId,
  onOpenThread,
}: {
  filterJobId?: string;
  onOpenThread: (threadId: string) => void;
}) {
  const { pushToast } = useToast();
  const [apps, setApps] = useState<Application[]>([]);
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [liveJobs, setLiveJobs] = useState<Job[]>([]);
  const [activeJobFilter, setActiveJobFilter] = useState<string>(filterJobId || '');
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'kanban' | 'table' | 'schedule' | 'calendar' | 'compare'>('kanban');
  const [selected, setSelected] = useState<Application | null>(null);
  const [notes, setNotes] = useState('');
  const [compareLeftId, setCompareLeftId] = useState<string>('');
  const [compareRightId, setCompareRightId] = useState<string>('');

  // Tag filtering state
  const [selectedTagFilters, setSelectedTagFilters] = useState<string[]>([]);
  const [tagCategoryFilter, setTagCategoryFilter] = useState<'all' | ApplicationTag['category']>('all');

  // Interview scheduling & feedback modal state
  const [proposeModalOpen, setProposeModalOpen] = useState(false);
  const [proposeAppId, setProposeAppId] = useState<string | undefined>(undefined);
  const [proposeInitialSlot, setProposeInitialSlot] = useState<{
    date: string;
    startTime: string;
  } | null>(null);
  const [editingInterview, setEditingInterview] = useState<Interview | null>(null);
  const [feedbackInterview, setFeedbackInterview] = useState<Interview | null>(null);
  const [confirmingSlotId, setConfirmingSlotId] = useState<string | null>(null);

  // Cross-role shortlist & reach out state
  const [targetRoleId, setTargetRoleId] = useState('');
  const [outreachMsg, setOutreachMsg] = useState('');
  const [shortlistingOther, setShortlistingOther] = useState(false);

  useEffect(() => {
    setActiveJobFilter(filterJobId || '');
  }, [filterJobId]);

  const load = async (jobFilter = activeJobFilter) => {
    setLoading(true);
    try {
      const [appRes, jobsRes, intRes] = await Promise.all([
        callRpc<{ applications: Application[] }>('applications.list', {
          jobId: jobFilter || undefined,
        }),
        callRpc<{ jobs: Job[] }>('jobs.list', { mineOnly: true }),
        callRpc<{ interviews: Interview[] }>('interviews.list', {
          jobId: jobFilter || undefined,
        }),
      ]);
      setApps(appRes.applications);
      setLiveJobs(jobsRes.jobs.filter((j) => j.status === 'live'));
      setInterviews(intRes.interviews);
      setSelected((prev) =>
        prev ? appRes.applications.find((a) => a.id === prev.id) ?? null : null
      );
      if (appRes.applications.length >= 2) {
        const list = appRes.applications;
        setCompareLeftId((prev) =>
          prev && list.some((a) => a.id === prev) ? prev : list[0].id
        );
        setCompareRightId((prev) =>
          prev && list.some((a) => a.id === prev) && prev !== list[0].id
            ? prev
            : list[1].id
        );
      } else {
        setCompareLeftId(appRes.applications[0]?.id || '');
        setCompareRightId('');
      }
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(activeJobFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJobFilter]);

  const openDetailModal = (app: Application) => {
    setSelected(app);
    setNotes(app.recruiterNotes || '');

    const alternativeJobs = liveJobs.filter((j) => j.id !== app.jobId);
    const defaultTarget =
      app.crossRoleRecommendation?.jobId || alternativeJobs[0]?.id || '';
    setTargetRoleId(defaultTarget);
    const targetTitle =
      liveJobs.find((j) => j.id === defaultTarget)?.title ||
      app.crossRoleRecommendation?.jobTitle ||
      'another open role';
    setOutreachMsg(
      `Hi ${app.candidateProfile?.fullName || 'there'}, we reviewed your profile for ${
        app.job?.title || 'your recent application'
      } and have shortlisted you for ${targetTitle}, which closely matches your experience. Please let us know if you would like to proceed.`
    );
  };

  const updateApp = async (
    applicationId: string,
    patch: { stage?: ApplicationStage; recruiterNotes?: string }
  ) => {
    try {
      const res = await callRpc<{ application: Application }>('applications.updateStage', {
        applicationId,
        ...patch,
      });
      setApps((prev) =>
        prev.map((a) => (a.id === applicationId ? { ...a, ...res.application } : a))
      );
      if (selected?.id === applicationId) {
        setSelected((prev) => (prev ? { ...prev, ...res.application } : null));
      }
      pushToast({ title: 'Applicant updated', variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  const handleMessageCandidate = async (app: Application) => {
    try {
      const res = await callRpc<{ thread: { id: string } }>('threads.startEnquiry', {
        jobId: app.jobId,
        candidateId: app.candidateId,
      });
      onOpenThread(res.thread.id);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  const handleCrossRoleShortlist = async () => {
    if (!selected || !targetRoleId) return;
    setShortlistingOther(true);
    try {
      const res = await callRpc<{ application: Application; thread: { id: string } }>(
        'applications.shortlistForOtherRole',
        {
          applicationId: selected.id,
          targetJobId: targetRoleId,
          message: outreachMsg.trim(),
        }
      );
      const targetJobTitle =
        liveJobs.find((j) => j.id === targetRoleId)?.title || 'the recommended role';
      pushToast({
        title: `Shortlisted for ${targetJobTitle} & candidate notified`,
        variant: 'success',
      });
      setSelected(null);
      await load(activeJobFilter);
      onOpenThread(res.thread.id);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setShortlistingOther(false);
    }
  };

  const openProposeForApplication = (
    applicationId?: string,
    editIv?: Interview | null,
    initialSlot?: { date: string; startTime: string } | null
  ) => {
    setEditingInterview(editIv ?? null);
    setProposeAppId(applicationId);
    setProposeInitialSlot(initialSlot ?? null);
    setProposeModalOpen(true);
  };

  const handleConfirmSlotInline = async (interviewId: string, slotId: string) => {
    setConfirmingSlotId(`${interviewId}:${slotId}`);
    try {
      await callRpc('interviews.confirm', { interviewId, slotId });
      pushToast({ title: 'Interview slot confirmed & candidate notified', variant: 'success' });
      await load(activeJobFilter);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setConfirmingSlotId(null);
    }
  };

  const selectedTagLower = selectedTagFilters.map((t) => t.toLowerCase());
  const filteredApps = apps.filter((a) => {
    const appTags = a.tags || [];
    if (selectedTagLower.length > 0) {
      const appTagSet = new Set(appTags.map((t) => t.label.toLowerCase()));
      return selectedTagLower.every((tag) => appTagSet.has(tag));
    }
    if (tagCategoryFilter !== 'all') {
      return appTags.some((t) => t.category === tagCategoryFilter);
    }
    return true;
  });

  const filteredAppIdSet = new Set(filteredApps.map((a) => a.id));
  const filteredInterviews = interviews.filter((iv) => filteredAppIdSet.has(iv.applicationId));

  const crossRecommendationsCount = filteredApps.filter((a) =>
    Boolean(a.crossRoleRecommendation)
  ).length;
  const readyToConfirmCount = filteredInterviews.filter(
    (i) => i.status === 'availability_submitted'
  ).length;
  const activeInterviewsCount = filteredInterviews.filter(
    (i) => i.status !== 'cancelled'
  ).length;
  const confirmedOrDoneCount = filteredInterviews.filter(
    (i) => i.status === 'confirmed' || i.status === 'completed'
  ).length;

  // Live Feedback Metrics Sync across filtered pipeline
  const feedbackItems = filteredInterviews
    .filter((iv) => iv.status !== 'cancelled' && Boolean(iv.feedback))
    .map((iv) => iv.feedback!);
  const feedbackCount = feedbackItems.length;
  const avgFeedbackScore =
    feedbackCount > 0
      ? (
          feedbackItems.reduce((sum, f) => sum + f.overallRating, 0) / feedbackCount
        ).toFixed(1)
      : null;
  const positiveHireSignals = feedbackItems.filter(
    (f) => f.recommendation === 'strong_hire' || f.recommendation === 'hire'
  ).length;
  const hireSignalPct =
    feedbackCount > 0 ? Math.round((positiveHireSignals / feedbackCount) * 100) : 0;

  const toggleTagFilter = (label: string) => {
    setSelectedTagFilters((prev) => {
      const exists = prev.some((t) => t.toLowerCase() === label.toLowerCase());
      return exists
        ? prev.filter((t) => t.toLowerCase() !== label.toLowerCase())
        : [...prev, label];
    });
  };

  const handleApplicationTagsUpdated = (updated: Application) => {
    setApps((prev) =>
      prev.map((a) => (a.id === updated.id ? { ...a, tags: updated.tags } : a))
    );
    if (selected?.id === updated.id) {
      setSelected((prev) => (prev ? { ...prev, tags: updated.tags } : null));
    }
  };

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="04"
        title="Applicant Pipeline"
        subtitle="Move applicants across stages, schedule interviews, and save feedback."
        action={
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            <select
              aria-label="Filter pipeline by job"
              value={activeJobFilter}
              onChange={(e) => setActiveJobFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] w-full sm:w-auto sm:max-w-[230px]"
            >
              <option value="">All Live Jobs</option>
              {liveJobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 p-1 rounded-[6px] bg-[var(--hg-muted)] overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-[4px] cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'kanban'
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                    : 'text-[var(--hg-muted-fg)]'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
                Board
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-[4px] cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'table'
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                    : 'text-[var(--hg-muted-fg)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode('schedule')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-[4px] cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'schedule'
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                    : 'text-[var(--hg-muted-fg)]'
                }`}
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Schedule</span>
                {(readyToConfirmCount > 0 || activeInterviewsCount > 0) && (
                  <span
                    className={`ml-0.5 px-1.5 py-0.2 rounded-[3px] font-mono-tabular text-[10px] ${
                      readyToConfirmCount > 0
                        ? 'bg-[var(--hg-accent)] text-[var(--hg-on-accent)]'
                        : 'bg-[var(--hg-border)] text-[var(--hg-fg)]'
                    }`}
                  >
                    {readyToConfirmCount > 0 ? readyToConfirmCount : activeInterviewsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('calendar')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-[4px] cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'calendar'
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                    : 'text-[var(--hg-muted-fg)]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Calendar</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('compare')}
                className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-[4px] cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'compare'
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                    : 'text-[var(--hg-muted-fg)]'
                }`}
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Compare</span>
              </button>
            </div>
          </div>
        }
      />

      {!loading && (
        <>
          <CandidateTagFilterBar
            applications={apps}
            selectedTags={selectedTagFilters}
            categoryFilter={tagCategoryFilter}
            filteredCount={filteredApps.length}
            onToggleTag={toggleTagFilter}
            onCategoryChange={setTagCategoryFilter}
            onClearAll={() => {
              setSelectedTagFilters([]);
              setTagCategoryFilter('all');
            }}
          />

          {/* 3-Card Pipeline Summary Strip (click to switch detailed view) */}
          <motion.div
            variants={staggerContainer}
            initial="initial"
            animate="animate"
            className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <motion.button
              variants={staggerItem}
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`text-left rounded-[12px] border p-4 fancy-card-glow cursor-pointer transition-colors ${
                viewMode === 'kanban'
                  ? 'border-[var(--hg-primary)] bg-[var(--hg-surface)]'
                  : 'border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Active Candidates
                </p>
                <span className="text-[11px] font-semibold text-[var(--hg-primary)]">Board →</span>
              </div>
              <p className="font-mono-tabular text-2xl font-semibold mt-1">
                {filteredApps.length}
              </p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] font-mono-tabular mt-0.5">
                {apps.length} total across mandate(s)
              </p>
            </motion.button>

            <motion.button
              variants={staggerItem}
              type="button"
              onClick={() => setViewMode('schedule')}
              className={`text-left rounded-[12px] border p-4 fancy-card-glow cursor-pointer transition-colors ${
                viewMode === 'schedule'
                  ? 'border-[var(--hg-primary)] bg-[var(--hg-surface)]'
                  : 'border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Shortlist & Interviews
                </p>
                <span className="text-[11px] font-semibold text-[var(--hg-primary)]">Schedule →</span>
              </div>
              <p className="font-mono-tabular text-2xl font-semibold mt-1">
                {
                  filteredApps.filter(
                    (a) => a.stage === 'shortlisted' || a.stage === 'interview'
                  ).length
                }
              </p>
              <p className="text-[11px] text-[var(--hg-accent)] font-mono-tabular mt-0.5">
                {readyToConfirmCount} slot(s) ready · {confirmedOrDoneCount} scheduled
              </p>
            </motion.button>

            <motion.button
              variants={staggerItem}
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`text-left rounded-[12px] border p-4 fancy-card-glow cursor-pointer transition-colors ${
                viewMode === 'calendar'
                  ? 'border-[var(--hg-primary)] bg-[var(--hg-surface)]'
                  : 'border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-primary)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Feedback Score
                </p>
                <span className="text-[11px] font-semibold text-[var(--hg-primary)]">Calendar →</span>
              </div>
              <p className="font-mono-tabular text-2xl font-semibold mt-1 text-[var(--hg-accent)]">
                {avgFeedbackScore ? `${avgFeedbackScore}/5` : '—'}
              </p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] font-mono-tabular mt-0.5">
                {feedbackCount > 0
                  ? `${feedbackCount} scorecard(s) · ${hireSignalPct}% hire signal`
                  : `${activeInterviewsCount} active round(s)`}
              </p>
            </motion.button>
          </motion.div>
        </>
      )}

      {crossRecommendationsCount > 0 && (
        <div className="rounded-[10px] border border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <Sparkles className="w-4 h-4 text-[var(--hg-accent)] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[var(--hg-fg)]">
                AI Cross-Role Match Alerts Active ({crossRecommendationsCount})
              </p>
              <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                {crossRecommendationsCount} applicant(s) match another open mandate much more strongly than the role they applied for. Click any card below to inspect & shortlist.
              </p>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : viewMode === 'kanban' ? (
        <motion.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          {[
            {
              key: 'intake',
              title: 'Applied & Screening',
              stages: ['applied', 'screening'] as ApplicationStage[],
            },
            {
              key: 'active',
              title: 'Shortlist & Interview',
              stages: ['shortlisted', 'interview'] as ApplicationStage[],
            },
            {
              key: 'decisions',
              title: 'Offer & Decisions',
              stages: ['offer', 'hired', 'rejected'] as ApplicationStage[],
            },
          ].map((col) => {
            const list = filteredApps.filter((a) => col.stages.includes(a.stage));
            return (
              <motion.div
                key={col.key}
                variants={staggerItem}
                className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 space-y-3 min-h-[260px]"
              >
                <div className="flex items-center justify-between border-b border-[var(--hg-border)] pb-2.5">
                  <span className="text-xs font-semibold">{col.title}</span>
                  <span className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-[4px] bg-[var(--hg-muted)] text-[var(--hg-fg)]">
                    {list.length}
                  </span>
                </div>

                {list.length === 0 ? (
                  <p className="text-xs text-[var(--hg-muted-fg)] py-8 text-center">
                    No candidates in this stage group.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {list.map((a) => {
                      const latestIv = (a.interviews || []).find((iv) => iv.status !== 'cancelled');
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => openDetailModal(a)}
                          className={`w-full text-left p-3 rounded-[8px] border space-y-1.5 cursor-pointer transition-colors ${
                            a.crossRoleRecommendation
                              ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]/50 hover:bg-[var(--hg-accent-soft)]'
                              : 'border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-primary)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold truncate">
                                {a.candidateProfile?.fullName || 'Candidate'}
                              </p>
                              <p className="text-xs text-[var(--hg-muted-fg)] truncate">{a.job?.title}</p>
                              {a.candidateProfile && (
                                <p className="text-[11px] font-mono-tabular text-[var(--hg-accent)] truncate mt-0.5">
                                  {a.candidateProfile.isLaidOff
                                    ? a.candidateProfile.previousMnc
                                      ? `Ex-${a.candidateProfile.previousMnc} · `
                                      : 'Laid-Off MNC · '
                                    : ''}
                                  {a.candidateProfile.noticePeriodDays === 0
                                    ? 'Immediate Joiner'
                                    : `${a.candidateProfile.noticePeriodDays}d notice`}
                                  {a.candidateProfile.lastWorkingDay
                                    ? ` · LWD ${a.candidateProfile.lastWorkingDay}`
                                    : ''}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] font-mono-tabular uppercase px-1.5 py-0.5 rounded-[3px] bg-[var(--hg-muted)] text-[var(--hg-muted-fg)]">
                                {a.stage}
                              </span>
                              {typeof a.appliedMatchScore === 'number' && (
                                <span className="font-mono-tabular text-xs font-semibold text-[var(--hg-primary)]">
                                  {a.appliedMatchScore}%
                                </span>
                              )}
                            </div>
                          </div>

                          {(a.tags || []).length > 0 && (
                            <p className="text-[11px] text-[var(--hg-muted-fg)] truncate">
                              {a.tags.slice(0, 3).map((t) => t.label).join(' · ')}
                              {a.tags.length > 3 ? ` +${a.tags.length - 3}` : ''}
                            </p>
                          )}

                          {latestIv && (
                            <div className="pt-0.5 flex flex-wrap items-center justify-between gap-1.5">
                              {latestIv.status === 'confirmed' && latestIv.confirmedSlot ? (
                                <p className="text-[11px] font-semibold text-[var(--hg-success)] flex items-center gap-1">
                                  <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>{formatSlotDisplay(latestIv.confirmedSlot).dateStr}</span>
                                </p>
                              ) : latestIv.status === 'completed' ? (
                                <p className="text-[11px] font-semibold text-[var(--hg-fg)] flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--hg-success)] shrink-0" />
                                  <span>Round completed</span>
                                </p>
                              ) : latestIv.status === 'availability_submitted' ? (
                                <p className="text-[11px] font-semibold text-[var(--hg-accent)] flex items-center gap-1">
                                  <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                                  <span>Availability ready</span>
                                </p>
                              ) : (
                                <p className="text-[11px] text-[var(--hg-muted-fg)] flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                                  <span>{latestIv.proposedSlots.length} slots proposed</span>
                                </p>
                              )}

                              {latestIv.feedback && (
                                <p className="text-[11px] font-mono-tabular font-semibold text-[var(--hg-accent)]">
                                  {latestIv.feedback.overallRating}/5 ·{' '}
                                  {FEEDBACK_RECOMMENDATION_META[latestIv.feedback.recommendation]?.shortLabel}
                                </p>
                              )}
                            </div>
                          )}

                          {a.crossRoleRecommendation && (
                            <div className="p-2 rounded-[6px] bg-[var(--hg-surface)] border border-[var(--hg-accent)]/50 text-[11px] leading-snug">
                              <p className="font-semibold text-[var(--hg-accent)] flex items-center gap-1">
                                <ArrowRightLeft className="w-3 h-3 shrink-0" />
                                <span>
                                  {a.crossRoleRecommendation.recommendedMatchScore}% fit for{' '}
                                  {a.crossRoleRecommendation.jobTitle}
                                </span>
                              </p>
                            </div>
                          )}

                          <div className="flex items-center justify-between pt-1 border-t border-[var(--hg-border)]/70">
                            <span className="text-[11px] text-[var(--hg-muted-fg)]">
                              {a.recommendedFromJobTitle
                                ? 'Cross-shortlisted'
                                : a.hasMustHaveMismatch
                                ? 'Screening flag'
                                : 'Tap for full scorecard'}
                            </span>
                            <span className="text-[11px] font-semibold text-[var(--hg-primary)] inline-flex items-center gap-1">
                              Details <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            );
          })}
        </motion.div>
      ) : viewMode === 'schedule' ? (
        <InterviewScheduleBoard
          interviews={filteredInterviews}
          applications={filteredApps}
          onRefresh={() => load(activeJobFilter)}
          onOpenProposeNew={() => openProposeForApplication(filteredApps[0]?.id, null)}
          onEditProposal={(iv) => openProposeForApplication(iv.applicationId, iv)}
          onLogFeedback={(iv) => setFeedbackInterview(iv)}
          onMessageCandidate={async (jobId, candidateId) => {
            try {
              const res = await callRpc<{ thread: { id: string } }>('threads.startEnquiry', {
                jobId,
                candidateId,
              });
              onOpenThread(res.thread.id);
            } catch (err: any) {
              pushToast({ title: err.message, variant: 'error' });
            }
          }}
        />
      ) : viewMode === 'calendar' ? (
        <InterviewCalendarView
          interviews={filteredInterviews}
          applications={filteredApps}
          onRefresh={() => load(activeJobFilter)}
          onOpenProposeNew={(applicationId, initialSlot) =>
            openProposeForApplication(applicationId || filteredApps[0]?.id, null, initialSlot)
          }
          onEditProposal={(iv) => openProposeForApplication(iv.applicationId, iv)}
          onLogFeedback={(iv) => setFeedbackInterview(iv)}
          onInspectApplication={(app) => openDetailModal(app)}
          onMessageCandidate={async (jobId, candidateId) => {
            try {
              const res = await callRpc<{ thread: { id: string } }>('threads.startEnquiry', {
                jobId,
                candidateId,
              });
              onOpenThread(res.thread.id);
            } catch (err: any) {
              pushToast({ title: err.message, variant: 'error' });
            }
          }}
        />
      ) : viewMode === 'compare' ? (
        <CandidateComparisonView
          applications={filteredApps}
          interviews={filteredInterviews}
          leftAppId={compareLeftId}
          rightAppId={compareRightId}
          onChangeLeftAppId={setCompareLeftId}
          onChangeRightAppId={setCompareRightId}
          onUpdateStage={(appId, stage) => updateApp(appId, { stage })}
          onInspectApplication={(app) => openDetailModal(app)}
          onOpenProposeNew={(appId) => openProposeForApplication(appId, null)}
          onEditProposal={(iv) => openProposeForApplication(iv.applicationId, iv)}
          onLogFeedback={(iv) => setFeedbackInterview(iv)}
          onMessageCandidate={handleMessageCandidate}
          onResetJobFilter={() => {
            setActiveJobFilter('');
            setSelectedTagFilters([]);
            setTagCategoryFilter('all');
          }}
          hasActiveJobFilter={
            Boolean(activeJobFilter) || selectedTagFilters.length > 0 || tagCategoryFilter !== 'all'
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredApps.length >= 2 && (
            <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-surface)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-[var(--hg-muted-fg)]">
                Select two candidates using the checkboxes below to inspect them side by side.
              </span>
              <button
                type="button"
                disabled={!compareLeftId || !compareRightId || compareLeftId === compareRightId}
                onClick={() => setViewMode('compare')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                Compare Selected
              </button>
            </div>
          )}
          <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--hg-border)] text-xs text-[var(--hg-muted-fg)]">
                <tr>
                  <th className="py-3 px-4 font-semibold w-10">Cmp</th>
                  <th className="py-3 px-4 font-semibold">Candidate & Tags</th>
                  <th className="py-3 px-4 font-semibold">Applied Role & Match</th>
                  <th className="py-3 px-4 font-semibold">Interview & Feedback</th>
                  <th className="py-3 px-4 font-semibold">Notice & Exp</th>
                  <th className="py-3 px-4 font-semibold">Stage</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hg-border)]">
                {filteredApps.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 px-4 text-center text-xs text-[var(--hg-muted-fg)]">
                      No applicants match the current tag or job filters.
                    </td>
                  </tr>
                ) : (
                  filteredApps.map((a) => {
                    const latestIv = (a.interviews || []).find((iv) => iv.status !== 'cancelled');
                    const isCompareChecked = a.id === compareLeftId || a.id === compareRightId;
                    return (
                      <tr key={a.id}>
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            aria-label={`Select ${a.candidateProfile?.fullName || 'candidate'} for comparison`}
                            checked={isCompareChecked}
                            onChange={() => {
                              if (a.id === compareLeftId) {
                                if (compareRightId) {
                                  setCompareLeftId(compareRightId);
                                  setCompareRightId('');
                                } else {
                                  setCompareLeftId('');
                                }
                              } else if (a.id === compareRightId) {
                                setCompareRightId('');
                              } else if (!compareLeftId) {
                                setCompareLeftId(a.id);
                              } else if (!compareRightId) {
                                setCompareRightId(a.id);
                              } else {
                                setCompareLeftId(compareRightId);
                                setCompareRightId(a.id);
                              }
                            }}
                            className="cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold">{a.candidateProfile?.fullName}</p>
                          <p className="text-xs text-[var(--hg-muted-fg)]">
                            {a.candidateProfile?.city}
                          </p>
                          {(a.tags || []).length > 0 && (
                            <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5 max-w-[240px] truncate">
                              <span className="font-semibold text-[var(--hg-fg)]">Tags: </span>
                              {a.tags.map((t) => t.label).join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <p className="font-medium">{a.job?.title}</p>
                          {typeof a.appliedMatchScore === 'number' && (
                            <p className="font-mono-tabular text-[var(--hg-muted-fg)]">
                              {a.appliedMatchScore}% match
                              {a.crossRoleRecommendation
                                ? ` · ${a.crossRoleRecommendation.recommendedMatchScore}% fit for ${a.crossRoleRecommendation.jobTitle}`
                                : ''}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {latestIv ? (
                            <div className="space-y-1">
                              <InterviewStatusBadge status={latestIv.status} />
                              <p className="text-[11px] text-[var(--hg-muted-fg)]">
                                {latestIv.confirmedSlot
                                  ? `${formatSlotDisplay(latestIv.confirmedSlot).dateStr} · ${
                                      formatSlotDisplay(latestIv.confirmedSlot).timeStr
                                    }`
                                  : `${latestIv.candidateAvailableSlotIds.length}/${latestIv.proposedSlots.length} proposed slots available`}
                              </p>
                              {latestIv.feedback && (
                                <p className="text-[11px] font-mono-tabular font-semibold text-[var(--hg-accent)]">
                                  {latestIv.feedback.overallRating}/5 ·{' '}
                                  {FEEDBACK_RECOMMENDATION_META[latestIv.feedback.recommendation]?.label}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-[var(--hg-muted-fg)]">Not scheduled</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono-tabular">
                          {a.candidateProfile?.totalExperience ?? 0} yrs ·{' '}
                          {a.candidateProfile?.noticePeriodDays ?? 30}d notice
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={a.stage}
                            onChange={(e) =>
                              updateApp(a.id, { stage: e.target.value as ApplicationStage })
                            }
                            className="px-2 py-1 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] capitalize"
                          >
                            {PIPELINE_STAGES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {latestIv && (
                            <button
                              type="button"
                              onClick={() => setFeedbackInterview(latestIv)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              {latestIv.feedback ? 'Edit Feedback' : 'Feedback'}
                            </button>
                          )}
                          {a.candidateProfile && (
                            <button
                              type="button"
                              onClick={() => {
                                exportCandidateProfilePdf(a.candidateProfile!, { application: a });
                                pushToast({
                                  title: `Downloaded PDF profile for ${a.candidateProfile!.fullName}`,
                                  variant: 'success',
                                });
                              }}
                              title="Download PDF Profile"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              PDF
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openProposeForApplication(a.id, latestIv ?? null)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer"
                          >
                            <CalendarClock className="w-3.5 h-3.5" />
                            {latestIv ? 'Manage' : 'Schedule'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openDetailModal(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer"
                          >
                            <Tag className="w-3 h-3" />
                            Inspect / Tags
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Candidate Detail Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5 shadow-float">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--hg-border)] pb-4">
              <div>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Applied for {selected.job?.title}
                  {typeof selected.appliedMatchScore === 'number'
                    ? ` · ${selected.appliedMatchScore}% Role Match`
                    : ''}
                </p>
                <h3 className="font-serif-display text-2xl font-semibold">
                  {selected.candidateProfile?.fullName}
                </h3>
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  {selected.candidateProfile?.headline}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selected.candidateProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      exportCandidateProfilePdf(selected.candidateProfile!, {
                        application: selected,
                      });
                      pushToast({
                        title: `Downloaded PDF profile for ${selected.candidateProfile!.fullName}`,
                        variant: 'success',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF Profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs cursor-pointer whitespace-nowrap"
                >
                  Close
                </button>
              </div>
            </div>

            {/* Cross-Role AI Recommendation Alert */}
            {selected.crossRoleRecommendation && (
              <div className="rounded-[8px] border border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] p-4 space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--hg-accent)]">
                  <Sparkles className="w-4 h-4 shrink-0" />
                  <span>AI Cross-Role Recommendation Alert</span>
                </div>
                <p className="text-xs text-[var(--hg-fg)]">
                  This profile is a{' '}
                  <strong className="font-mono-tabular">
                    {selected.crossRoleRecommendation.appliedMatchScore}% match
                  </strong>{' '}
                  for <strong>{selected.job?.title}</strong>, but a{' '}
                  <strong className="font-mono-tabular text-[var(--hg-accent)]">
                    {selected.crossRoleRecommendation.recommendedMatchScore}% match
                  </strong>{' '}
                  for <strong>{selected.crossRoleRecommendation.jobTitle}</strong>.
                </p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  {selected.crossRoleRecommendation.reason}
                </p>
              </div>
            )}

            <div className="grid grid-cols-3 gap-4 text-xs font-mono-tabular">
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Experience</span>
                <span className="font-semibold">{selected.candidateProfile?.totalExperience} yrs</span>
              </div>
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Current / Expected</span>
                <span className="font-semibold">
                  ₹{selected.candidateProfile?.currentCtc} → ₹{selected.candidateProfile?.expectedCtc} LPA
                </span>
              </div>
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Notice</span>
                <span className="font-semibold">{selected.candidateProfile?.noticePeriodDays} days</span>
              </div>
            </div>

            {selected.candidateProfile?.skills?.length ? (
              <div className="text-xs">
                <span className="text-[var(--hg-muted-fg)] font-semibold uppercase tracking-wider text-[11px]">
                  Candidate Skills:{' '}
                </span>
                <span>{selected.candidateProfile.skills.join(' · ')}</span>
              </div>
            ) : null}

            <CandidateTagEditor
              application={selected}
              onUpdated={handleApplicationTagsUpdated}
            />

            {/* Shortlist for Another Role & Reach Out Workflow */}
            {liveJobs.filter((j) => j.id !== selected.jobId).length > 0 && (
              <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold flex items-center gap-1.5">
                      <ArrowRightLeft className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                      Shortlist for Another Role & Reach Out
                    </p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5">
                      Move/add this candidate to another live role as Shortlisted and notify them directly so they know you reviewed their profile.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      Select Target Role to Shortlist For
                    </label>
                    <select
                      value={targetRoleId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setTargetRoleId(nextId);
                        const nextTitle =
                          liveJobs.find((j) => j.id === nextId)?.title || 'another role';
                        setOutreachMsg(
                          `Hi ${selected.candidateProfile?.fullName || 'there'}, we reviewed your profile for ${
                            selected.job?.title || 'your recent application'
                          } and have shortlisted you for ${nextTitle}, which closely matches your experience. Please let us know if you would like to proceed.`
                        );
                      }}
                      className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    >
                      {liveJobs
                        .filter((j) => j.id !== selected.jobId)
                        .map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title}
                            {selected.crossRoleRecommendation?.jobId === j.id
                              ? ` (AI Recommended — ${selected.crossRoleRecommendation.recommendedMatchScore}% match)`
                              : ''}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">
                      Editable Reach-Out Message to Candidate
                    </label>
                    <textarea
                      rows={3}
                      value={outreachMsg}
                      onChange={(e) => setOutreachMsg(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={shortlistingOther || !targetRoleId}
                      onClick={handleCrossRoleShortlist}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      {shortlistingOther
                        ? 'Shortlisting & Sending...'
                        : 'Shortlist for Selected Role & Reach Out'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {selected.answers.length > 0 && (
              <div className="space-y-2 border-t border-[var(--hg-border)] pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Screening Responses
                </p>
                {selected.answers.map((ans) => (
                  <div
                    key={ans.questionId}
                    className={`p-3 rounded-[6px] border text-xs ${
                      ans.flaggedMismatch
                        ? 'border-[var(--hg-warning)] bg-[var(--hg-warning-soft)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                    }`}
                  >
                    <p className="font-semibold">{ans.prompt}</p>
                    <p className="mt-1">
                      Answer: <strong>{ans.answer}</strong>
                      {ans.flaggedMismatch && (
                        <span className="ml-2 text-[var(--hg-warning)]">
                          (Preferred: {ans.preferredAnswer})
                        </span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {/* Interview Scheduling & Availability inside Detail Modal */}
            <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                    Interview Schedule & Candidate Availability
                  </p>
                  <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5">
                    Propose time slots and track which windows the candidate confirms.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openProposeForApplication(selected.id, null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Propose Interview Times
                </button>
              </div>

              {(selected.interviews || []).length === 0 ? (
                <p className="text-xs text-[var(--hg-muted-fg)] italic">
                  No interview slots proposed yet for this candidate.
                </p>
              ) : (
                <div className="space-y-3">
                  {(selected.interviews || []).map((iv) => {
                    const availSet = new Set(iv.candidateAvailableSlotIds);
                    return (
                      <div
                        key={iv.id}
                        className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-semibold">{iv.roundTitle}</p>
                            <p className="text-[11px] text-[var(--hg-muted-fg)] capitalize">
                              {iv.format} · {iv.durationMinutes} min · {iv.timezone}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <InterviewStatusBadge status={iv.status} />
                            {iv.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => setFeedbackInterview(iv)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                              >
                                <ClipboardCheck className="w-3 h-3" />
                                {iv.feedback ? 'Edit Feedback' : 'Log Feedback'}
                              </button>
                            )}
                            {iv.status !== 'cancelled' && (
                              <button
                                type="button"
                                onClick={() => openProposeForApplication(selected.id, iv)}
                                className="px-2 py-1 rounded-[3px] border border-[var(--hg-border)] text-[11px] font-semibold cursor-pointer"
                              >
                                Edit Slots
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          {iv.proposedSlots.map((slot) => {
                            const { dateStr, timeStr } = formatSlotDisplay(slot);
                            const isAvail = availSet.has(slot.id);
                            const isConf = iv.confirmedSlot?.id === slot.id;
                            return (
                              <div
                                key={slot.id}
                                className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs"
                              >
                                <span>
                                  <strong>{dateStr}</strong>{' '}
                                  <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
                                    {timeStr}
                                  </span>
                                </span>
                                <div className="flex items-center gap-2">
                                  {isConf ? (
                                    <span className="text-[11px] font-semibold text-[var(--hg-success)]">
                                      Confirmed ✓
                                    </span>
                                  ) : isAvail ? (
                                    <span className="text-[11px] font-semibold text-[var(--hg-success)]">
                                      Candidate Available ✓
                                    </span>
                                  ) : (
                                    <span className="text-[11px] text-[var(--hg-muted-fg)]">
                                      {iv.status === 'proposed' ? 'Awaiting response' : 'Unavailable'}
                                    </span>
                                  )}
                                  {iv.status !== 'cancelled' && !isConf && (
                                    <button
                                      type="button"
                                      disabled={confirmingSlotId === `${iv.id}:${slot.id}`}
                                      onClick={() => handleConfirmSlotInline(iv.id, slot.id)}
                                      className="px-2 py-0.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      Confirm
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {iv.candidatePreferredSlots.length > 0 && (
                          <div className="space-y-1 pt-1 border-t border-[var(--hg-border)]">
                            <p className="text-[11px] font-semibold text-[var(--hg-accent)]">
                              Candidate Counter-Proposed Windows
                            </p>
                            {iv.candidatePreferredSlots.map((slot) => {
                              const { dateStr, timeStr } = formatSlotDisplay(slot);
                              const isConf = iv.confirmedSlot?.id === slot.id;
                              return (
                                <div
                                  key={slot.id}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <span>
                                    {dateStr} ·{' '}
                                    <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
                                      {timeStr}
                                    </span>
                                  </span>
                                  {iv.status !== 'cancelled' && !isConf && (
                                    <button
                                      type="button"
                                      disabled={confirmingSlotId === `${iv.id}:${slot.id}`}
                                      onClick={() => handleConfirmSlotInline(iv.id, slot.id)}
                                      className="px-2 py-0.5 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] text-[11px] font-semibold cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {iv.candidateAvailabilityNote && (
                          <p className="text-[11px] text-[var(--hg-muted-fg)]">
                            Candidate note: {iv.candidateAvailabilityNote}
                          </p>
                        )}

                        {iv.feedback && (
                          <InterviewFeedbackSummaryCard
                            feedback={iv.feedback}
                            onEdit={() => setFeedbackInterview(iv)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-[var(--hg-border)] pt-4">
              <label className="block text-xs font-semibold">Internal Recruiter Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <select
                    value={selected.stage}
                    onChange={(e) =>
                      updateApp(selected.id, { stage: e.target.value as ApplicationStage })
                    }
                    className="px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] capitalize"
                  >
                    {PIPELINE_STAGES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => updateApp(selected.id, { recruiterNotes: notes })}
                    className="px-3.5 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
                  >
                    Save Notes
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    handleMessageCandidate(selected);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Message Candidate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ProposeInterviewModal
        open={proposeModalOpen}
        onClose={() => {
          setProposeModalOpen(false);
          setEditingInterview(null);
          setProposeInitialSlot(null);
        }}
        applications={apps}
        initialApplicationId={proposeAppId}
        initialSlot={proposeInitialSlot}
        editingInterview={editingInterview}
        onSaved={() => load(activeJobFilter)}
      />

      <InterviewFeedbackModal
        open={Boolean(feedbackInterview)}
        interview={feedbackInterview}
        onClose={() => setFeedbackInterview(null)}
        onSaved={() => load(activeJobFilter)}
      />
    </div>
  );
}

export function TalentDirectoryPage({
  onOpenThread,
}: {
  onOpenThread: (threadId: string) => void;
}) {
  const { pushToast } = useToast();
  const [profiles, setProfiles] = useState<CandidateProfile[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState('');
  const [query, setQuery] = useState('');
  const [mncQuery, setMncQuery] = useState('');
  const [laidOffOnly, setLaidOffOnly] = useState(true);
  const [skillsFilter, setSkillsFilter] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [minExp, setMinExp] = useState(0);
  const [maxNotice, setMaxNotice] = useState(90);
  const [loading, setLoading] = useState(true);
  const [jdLoading, setJdLoading] = useState(false);
  const [jdFileName, setJdFileName] = useState('');
  const jdInputRef = useRef<HTMLInputElement | null>(null);

  const search = async (override?: {
    query?: string;
    mncQuery?: string;
    laidOffOnly?: boolean;
    skills?: string[];
    minExp?: number;
    maxNotice?: number;
  }) => {
    setLoading(true);
    try {
      const qVal = override?.query ?? query;
      const mncVal = override?.mncQuery ?? mncQuery;
      const laidOffVal = override?.laidOffOnly ?? laidOffOnly;
      const skillsVal = override?.skills ?? skillsFilter;
      const minExpVal = override?.minExp ?? minExp;
      const maxNoticeVal = override?.maxNotice ?? maxNotice;

      const [talRes, jobRes] = await Promise.all([
        callRpc<{ profiles: CandidateProfile[] }>('talent.search', {
          query: qVal,
          mncQuery: mncVal,
          laidOffOnly: laidOffVal,
          skills: skillsVal,
          minExp: minExpVal,
          maxExp: minExpVal + 6,
          maxNotice: maxNoticeVal,
        }),
        callRpc<{ jobs: Job[] }>('jobs.list', { mineOnly: true }),
      ]);
      setProfiles(talRes.profiles);
      const live = jobRes.jobs.filter((j) => j.status === 'live');
      setJobs(live);
      if (!selectedJobId && live[0]) setSelectedJobId(live[0].id);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleJdUpload = async (file: File) => {
    setJdFileName(file.name);
    setJdLoading(true);
    try {
      const payload = await fileToAiPayload(file);
      const res = await callAiEndpoint<{ parsed: ParsedJdResult }>('/api/ai/parse-jd', payload);
      const p = res.parsed;
      const nextQuery = p.title?.trim() || p.designation?.trim() || '';
      const nextSkills = Array.isArray(p.skills) ? p.skills : [];
      const nextMinExp = typeof p.minExp === 'number' ? p.minExp : 0;

      setQuery(nextQuery);
      setSkillsFilter(nextSkills);
      setMinExp(nextMinExp);

      pushToast({
        title: `JD extracted: ${nextQuery || 'Role'}, ${nextSkills.length} skill(s), ${nextMinExp}+ yrs exp`,
        variant: 'success',
      });
      await search({
        query: nextQuery,
        skills: nextSkills,
        minExp: nextMinExp,
        maxNotice,
      });
    } catch (err: any) {
      pushToast({ title: err.message || 'Could not parse uploaded JD.', variant: 'error' });
    } finally {
      setJdLoading(false);
    }
  };

  const handleMessage = async (candUserId: string) => {
    const targetJob = jobs.find((j) => j.id === selectedJobId) || jobs[0];
    if (!targetJob) {
      pushToast({ title: 'Publish a live job first to message candidates.', variant: 'warning' });
      return;
    }
    try {
      const res = await callRpc<{ thread: { id: string } }>('threads.startEnquiry', {
        jobId: targetJob.id,
        candidateId: candUserId,
        initialMessage: `Hi, we came across your profile and think you would be a strong fit for ${targetJob.title}.`,
      });
      onOpenThread(res.thread.id);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="05"
        title="Find Nearby Talent"
        subtitle="Search local professionals by skills, city, and notice period — or upload a JD."
        action={
          <div className="flex items-center gap-2">
            <input
              ref={jdInputRef}
              type="file"
              accept=".pdf,.txt,.md,.doc,.docx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleJdUpload(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={jdLoading}
              onClick={() => jdInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] border border-[var(--hg-accent)] text-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              {jdLoading ? 'Parsing JD...' : 'Upload JD to Auto-Fill'}
            </button>
          </div>
        }
      />

      {jdFileName && (
        <div className="rounded-[8px] border border-[var(--hg-accent)]/50 bg-[var(--hg-accent-soft)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <FileText className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
            <span>
              Auto-filled search criteria from <strong>{jdFileName}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setJdFileName('');
              setQuery('');
              setMncQuery('');
              setSkillsFilter([]);
              setMinExp(0);
              search({ query: '', mncQuery: '', skills: [], minExp: 0, maxNotice });
            }}
            className="text-[var(--hg-accent)] font-semibold hover:underline cursor-pointer"
          >
            Reset JD Filters
          </button>
        </div>
      )}

      {/* Search Filters Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          search();
        }}
        className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold mb-1">Role Heading / Keywords</label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--hg-muted-fg)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. Data Engineer, Product Designer, Bengaluru..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Previous MNC</label>
            <input
              type="text"
              value={mncQuery}
              onChange={(e) => setMncQuery(e.target.value)}
              placeholder="Microsoft, Amazon..."
              className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Min Exp (yrs)</label>
            <input
              type="number"
              min={0}
              max={30}
              value={minExp}
              onChange={(e) => setMinExp(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold mb-1">Notice Period</label>
            <select
              value={maxNotice}
              onChange={(e) => setMaxNotice(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            >
              <option value={0}>Immediate Joiner (0d)</option>
              <option value={15}>Notice ≤ 15 days</option>
              <option value={30}>Notice ≤ 30 days</option>
              <option value={60}>Notice ≤ 60 days</option>
              <option value={90}>Notice ≤ 90 days</option>
              <option value={180}>Any notice period</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Search Candidates
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={laidOffOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setLaidOffOnly(next);
                search({ laidOffOnly: next });
              }}
            />
            <span>Show Laid-Off MNC Candidates Only</span>
          </label>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setMaxNotice(0);
                search({ maxNotice: 0 });
              }}
              className={`px-2.5 py-1 rounded-[3px] border font-semibold cursor-pointer ${
                maxNotice === 0
                  ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)]'
                  : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
              }`}
            >
              Immediate Joiners (0d)
            </button>
            <button
              type="button"
              onClick={() => {
                setMaxNotice(15);
                search({ maxNotice: 15 });
              }}
              className={`px-2.5 py-1 rounded-[3px] border font-semibold cursor-pointer ${
                maxNotice === 15
                  ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)]'
                  : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
              }`}
            >
              ≤ 15 Days
            </button>
          </div>
        </div>

        {/* Skills Chips Filter */}
        <div className="border-t border-[var(--hg-border)] pt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold shrink-0">Extracted / Required Skills:</label>
            <input
              type="text"
              value={skillInput}
              onChange={(e) => setSkillInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (skillInput.trim() && !skillsFilter.includes(skillInput.trim())) {
                    setSkillsFilter((p) => [...p, skillInput.trim()]);
                    setSkillInput('');
                  }
                }
              }}
              placeholder="Add skill chip & press Enter..."
              className="px-2.5 py-1 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] min-w-[200px]"
            />
            <button
              type="button"
              onClick={() => {
                if (skillInput.trim() && !skillsFilter.includes(skillInput.trim())) {
                  setSkillsFilter((p) => [...p, skillInput.trim()]);
                  setSkillInput('');
                }
              }}
              className="px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer"
            >
              Add Skill
            </button>
          </div>
          {skillsFilter.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {skillsFilter.map((s) => (
                <span
                  key={s}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] bg-[var(--hg-muted)] text-xs font-medium"
                >
                  {s}
                  <button
                    type="button"
                    onClick={() => setSkillsFilter((p) => p.filter((x) => x !== s))}
                    className="text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </form>

      {jobs.length > 1 && (
        <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
          <span className="text-[var(--hg-muted-fg)]">Outreach Role Context:</span>
          <select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            className="px-2.5 py-1.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>
        </div>
      )}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : profiles.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-10 text-center space-y-2">
          <p className="font-serif-display text-lg font-semibold">No candidates matched these filters</p>
          <p className="text-xs text-[var(--hg-muted-fg)]">
            Try lowering the minimum experience requirement or broadening your skills list.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {profiles.map((p) => {
            const confirmedMs = p.availabilityConfirmedAt ? Date.parse(p.availabilityConfirmedAt) : 0;
            const daysSinceConfirm = confirmedMs
              ? Math.max(0, Math.floor((Date.now() - confirmedMs) / (24 * 60 * 60 * 1000)))
              : null;
            const isWeeklyFresh = daysSinceConfirm !== null && daysSinceConfirm < 7;

            return (
              <div
                key={p.id}
                className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-3 fancy-card-glow flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-serif-display text-lg font-semibold truncate">{p.fullName}</h3>
                      <p className="text-xs text-[var(--hg-muted-fg)] truncate">{p.headline}</p>
                      {(p.isLaidOff || p.previousMnc) && (
                        <p className="text-[11px] font-mono-tabular font-semibold text-[var(--hg-accent)] mt-0.5 truncate">
                          {p.previousMnc ? `Ex-${p.previousMnc}` : 'MNC Alumni'}
                          {p.isLaidOff ? ' · Laid-Off' : ''}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <span
                        className={`font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-[4px] ${
                          p.noticePeriodDays === 0
                            ? 'bg-[var(--hg-success-soft)] text-[var(--hg-success)]'
                            : 'bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]'
                        }`}
                      >
                        {p.noticePeriodDays === 0 ? 'Immediate' : `${p.noticePeriodDays}d notice`}
                      </span>
                      {typeof p.jdMatchScore === 'number' && (
                        <MatchRing percentage={p.jdMatchScore} size={46} label="JD Match" />
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[var(--hg-muted-fg)]">
                    {p.city || 'Location flexible'} · {p.totalExperience} yrs exp · Expected ₹{p.expectedCtc} LPA
                  </p>
                  <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                    LWD: {p.lastWorkingDay || 'Ready now'} ·{' '}
                    <span className={isWeeklyFresh ? 'text-[var(--hg-success)] font-semibold' : 'text-[var(--hg-warning)]'}>
                      {isWeeklyFresh
                        ? `Verified ${daysSinceConfirm === 0 ? 'today' : `${daysSinceConfirm}d ago`}`
                        : 'Weekly confirmation pending'}
                    </span>
                  </p>
                  <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                    Trust Score:{' '}
                    <span className="font-semibold text-[var(--hg-fg)]">
                      {p.trustScore ?? 35}/100
                    </span>
                    {' · '}
                    <span
                      className={
                        p.severanceDocStatus === 'document_uploaded' ||
                        p.severanceDocStatus === 'verified'
                          ? 'text-[var(--hg-success)] font-semibold'
                          : p.severanceDocStatus === 'self_confirmed'
                          ? 'text-[var(--hg-accent)] font-semibold'
                          : ''
                      }
                    >
                      {p.severanceDocStatus === 'document_uploaded' ||
                      p.severanceDocStatus === 'verified'
                        ? 'Severance Doc Verified'
                        : p.severanceDocStatus === 'self_confirmed'
                        ? 'Severance Self-Confirmed'
                        : 'Severance Unverified'}
                    </span>
                  </p>
                  <p className="text-xs line-clamp-2">
                    {p.skills.map((s, idx) => {
                      const isMatched = skillsFilter.some((sf) =>
                        s.toLowerCase().includes(sf.toLowerCase())
                      );
                      return (
                        <span
                          key={s}
                          className={isMatched ? 'font-semibold text-[var(--hg-accent)]' : ''}
                        >
                          {s}
                          {idx < p.skills.length - 1 ? ' · ' : ''}
                        </span>
                      );
                    })}
                  </p>
                </div>
              <div className="border-t border-[var(--hg-border)] pt-3 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetJobTitle = jobs.find((j) => j.id === selectedJobId)?.title;
                    exportCandidateProfilePdf(p, { targetJobTitle });
                    pushToast({
                      title: `Downloaded PDF profile for ${p.fullName}`,
                      variant: 'success',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] border border-[var(--hg-border)] hover:border-[var(--hg-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  PDF Profile
                </button>
                <button
                  type="button"
                  onClick={() => handleMessage(p.userId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  Reach Out
                </button>
              </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const SAMPLE_COMPANY_PREVIEW = {
  name: 'Kaveri Cloud Labs',
  industry: 'Cloud Infrastructure & Developer Tools',
  headquarters: 'Indiranagar, Bengaluru',
  website: 'https://kavericloud.example.com',
  description:
    'We build reliable developer infrastructure used by engineering teams across India. Our Indiranagar studio is a 3-minute walk from the Metro station with hybrid Tuesday–Thursday schedules and direct team hiring.',
  verified: true,
};

export function CompanyProfilePage() {
  const { pushToast } = useToast();
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [previewSample, setPreviewSample] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await callRpc<{ company: Company | null }>('company.get');
        setCompany(res.company);
      } catch (err: any) {
        pushToast({ title: err.message, variant: 'error' });
      } finally {
        setLoading(false);
      }
    })();
  }, [pushToast]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setSaving(true);
    try {
      const res = await callRpc<{ company: Company }>('company.update', company);
      setCompany(res.company);
      pushToast({ title: 'Company profile updated', variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[980px] mx-auto px-4 sm:px-6 py-8">
        <SkeletonRows rows={3} />
      </div>
    );
  }

  const display = previewSample || !company ? SAMPLE_COMPANY_PREVIEW : company;

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="06"
        title="Company Profile"
        subtitle="Shown on your public job posts and candidate messages."
        action={
          <button
            type="button"
            onClick={() => setPreviewSample((v) => !v)}
            className="px-4 py-2 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {previewSample ? 'Back to My Company' : 'Preview Example Company'}
          </button>
        }
      />

      {/* Live Public Candidate-Facing Preview Card */}
      <div className="rounded-[14px] border border-[var(--hg-band-border)] bg-[var(--hg-band)] p-5 sm:p-6 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-[10px] bg-[var(--hg-surface)] border border-[var(--hg-band-border)] flex items-center justify-center shrink-0">
              <Building2 className="w-6 h-6 text-[var(--hg-accent)]" />
            </div>
            <div>
              <h3 className="font-serif-display text-xl font-semibold text-[var(--hg-band-fg)]">
                {display.name || 'Your Company Name'}
              </h3>
              <p className="text-xs text-[var(--hg-band-muted)]">
                {display.industry || 'Industry'} · {display.headquarters || 'Neighborhood / City'}
              </p>
            </div>
          </div>
          <span className="px-3 py-1 rounded-[6px] bg-[var(--hg-surface)] text-[var(--hg-accent)] text-xs font-semibold">
            {previewSample || !company
              ? 'Example Preview'
              : company.verified
              ? 'Verified Hiring Organisation'
              : 'Pending Verification'}
          </span>
        </div>
        <p className="text-xs sm:text-sm text-[var(--hg-band-muted)] leading-relaxed max-w-2xl">
          {display.description ||
            'Add a short company overview below so local candidates immediately recognize your team and workspace culture.'}
        </p>
      </div>

      {company && !previewSample && (
        <form
          onSubmit={handleSave}
          className="rounded-[14px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-4 shadow-sm"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Company Name</label>
              <input
                type="text"
                value={company.name}
                onChange={(e) => setCompany({ ...company, name: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-[7px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Industry</label>
              <input
                type="text"
                value={company.industry}
                onChange={(e) => setCompany({ ...company, industry: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-[7px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Headquarters</label>
              <input
                type="text"
                value={company.headquarters}
                onChange={(e) => setCompany({ ...company, headquarters: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-[7px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Website</label>
              <input
                type="url"
                value={company.website}
                onChange={(e) => setCompany({ ...company, website: e.target.value })}
                className="w-full px-3 py-2 text-sm rounded-[7px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">About the Company</label>
            <textarea
              rows={4}
              value={company.description}
              onChange={(e) => setCompany({ ...company, description: e.target.value })}
              className="w-full px-3 py-2 text-sm rounded-[7px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-[8px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Company Profile'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
