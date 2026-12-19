import React, { useState } from 'react';
import { ArrowRight, CalendarClock, ClipboardCheck, Clock, TrendingUp, Users } from 'lucide-react';
import { SectionHeader } from './ui/EditorialPrimitives';

export interface InterviewMetricsData {
  avgTimeToHireDays: number | null;
  avgPipelineAgeDays: number;
  avgTimeToInterviewDays: number | null;
  avgResponseTurnaroundHours: number | null;
  hiredCount: number;
  totalApplications: number;
  activeInterviewsCount: number;
  confirmedInterviewsCount: number;
  readyToConfirmCount: number;
  awaitingCandidateCount: number;
  cancelledCount: number;
  totalScheduledHours: number;
  applyToShortlistRate: number;
  shortlistToInterviewRate: number;
  interviewToOfferRate: number;
  overallHireRate: number;
  slotConfirmationRate: number;
  funnel: {
    key: string;
    label: string;
    count: number;
    pctOfTotal: number;
    stepConversionPct: number;
  }[];
  interviewerLoad: {
    interviewerId: string;
    name: string;
    email: string;
    activeInterviews: number;
    confirmedCount: number;
    readyToConfirmCount: number;
    awaitingCandidateCount: number;
    totalMinutes: number;
    upcoming7dCount: number;
  }[];
  roleLoad: {
    jobId: string;
    title: string;
    applicants: number;
    shortlistedPlus: number;
    activeInterviews: number;
    confirmedInterviews: number;
    totalMinutes: number;
    conversionPct: number;
  }[];
  formatBreakdown: {
    video: number;
    phone: number;
    onsite: number;
  };
  feedbackCount?: number;
  avgOverallRating?: number | null;
  avgTechnicalRating?: number | null;
  avgCommunicationRating?: number | null;
  avgProblemSolvingRating?: number | null;
  avgCultureFitRating?: number | null;
  hireSignalRate?: number;
  recommendationCounts?: {
    strong_hire: number;
    hire: number;
    leaning_no: number;
    no_hire: number;
  };
}

export function InterviewMetricsPanel({
  metrics,
  jobOptions,
  selectedJobId,
  loadingFilter,
  onSelectJobId,
  onOpenPipeline,
}: {
  metrics: InterviewMetricsData;
  jobOptions: { id: string; title: string }[];
  selectedJobId: string;
  loadingFilter?: boolean;
  onSelectJobId: (jobId: string) => void;
  onOpenPipeline?: () => void;
}) {
  const [loadTab, setLoadTab] = useState<'interviewer' | 'role'>('interviewer');

  const maxInterviewerMinutes = Math.max(
    60,
    ...metrics.interviewerLoad.map((i) => i.totalMinutes)
  );
  const maxRoleMinutes = Math.max(60, ...metrics.roleLoad.map((r) => r.totalMinutes));

  return (
    <section className="space-y-5 pt-2 border-t border-[var(--hg-border)]">
      <SectionHeader
        index="02"
        title="Platform Hiring & Interview Analytics"
        subtitle="Time-to-hire, panel load, and conversion across all live roles."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter interview metrics by job"
              value={selectedJobId}
              onChange={(e) => onSelectJobId(e.target.value)}
              disabled={loadingFilter}
              className="px-3 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] max-w-[230px] disabled:opacity-60"
            >
              <option value="">All Roles</option>
              {jobOptions.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
            {onOpenPipeline && (
              <button
                type="button"
                onClick={onOpenPipeline}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] bg-[var(--hg-surface)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Open Pipeline</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        }
      />

      {/* 4-Column Interview KPI Strip */}
      <div className="overflow-x-auto no-scrollbar pb-1">
        <div
          className={`grid grid-cols-4 gap-3 sm:gap-4 min-w-[660px] md:min-w-0 transition-opacity ${
            loadingFilter ? 'opacity-60' : 'opacity-100'
          }`}
        >
        <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-1 fancy-card-glow">
          <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
            <span>
              {metrics.avgTimeToHireDays !== null ? 'Time to Hire' : 'Pipeline Age'}
            </span>
            <Clock className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
          </div>
          <p className="font-mono-tabular text-3xl font-semibold">
            {metrics.avgTimeToHireDays !== null
              ? `${metrics.avgTimeToHireDays}d`
              : `${metrics.avgPipelineAgeDays}d`}
          </p>
          <p className="text-xs text-[var(--hg-muted-fg)] font-mono-tabular">
            {metrics.avgTimeToHireDays !== null
              ? `${metrics.hiredCount} hired`
              : `Active avg`}
          </p>
        </div>

        <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-1 fancy-card-glow">
          <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
            <span>1st Interview</span>
            <CalendarClock className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
          </div>
          <p className="font-mono-tabular text-3xl font-semibold">
            {metrics.avgTimeToInterviewDays !== null ? `${metrics.avgTimeToInterviewDays}d` : '—'}
          </p>
          <p className="text-xs text-[var(--hg-muted-fg)] font-mono-tabular">
            {metrics.avgResponseTurnaroundHours !== null
              ? `${metrics.avgResponseTurnaroundHours}h response`
              : 'Apply → invite'}
          </p>
        </div>

        <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-1 fancy-card-glow">
          <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
            <span>Shortlist → Interview</span>
            <TrendingUp className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
          </div>
          <p className="font-mono-tabular text-3xl font-semibold">
            {metrics.shortlistToInterviewRate}%
          </p>
          <p className="text-xs text-[var(--hg-muted-fg)] font-mono-tabular">
            {metrics.applyToShortlistRate}% shortlisted · {metrics.interviewToOfferRate}% offer
          </p>
        </div>

        <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-1 fancy-card-glow">
          <div className="flex items-center justify-between text-xs text-[var(--hg-muted-fg)]">
            <span>Panel Load</span>
            <Users className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
          </div>
          <p className="font-mono-tabular text-3xl font-semibold">
            {metrics.totalScheduledHours}h
          </p>
          <p className="text-xs text-[var(--hg-muted-fg)] font-mono-tabular">
            {metrics.activeInterviewsCount} active · {metrics.confirmedInterviewsCount} confirmed
          </p>
        </div>
        </div>
      </div>

      {/* Two-Column Breakdown: Candidate Conversion Funnel + Interviewer Load */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Candidate Conversion Funnel */}
        <div className="md:col-span-6 rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 flex flex-col justify-between space-y-5 fancy-card-glow">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-serif-display text-lg font-semibold">
                  Candidate Conversion Funnel
                </h3>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Cumulative progression across {metrics.totalApplications} applicant(s)
                </p>
              </div>
              <span className="font-mono-tabular text-xs font-semibold text-[var(--hg-accent)]">
                {metrics.overallHireRate}% overall hire rate
              </span>
            </div>

            {metrics.totalApplications === 0 ? (
              <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-6 text-center space-y-1">
                <p className="text-xs font-semibold">No applicants in this selection yet</p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Publish a live job mandate or switch the filter to All Mandates to view conversion rates.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {metrics.funnel.map((stage, idx) => {
                  const isHired = stage.key === 'hired';
                  return (
                    <div key={stage.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-semibold w-24 shrink-0">{stage.label}</span>
                          <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
                            {stage.count} ({stage.pctOfTotal}%)
                          </span>
                        </div>
                        <span className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)] shrink-0">
                          {idx === 0 ? 'Baseline' : `Step conv: ${stage.stepConversionPct}%`}
                        </span>
                      </div>
                      <div className="h-2 bg-[var(--hg-muted)] rounded-[2px] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isHired ? 'bg-[var(--hg-success)]' : 'bg-[var(--hg-accent)]'
                          }`}
                          style={{ width: `${Math.max(stage.count > 0 ? 4 : 0, stage.pctOfTotal)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--hg-border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--hg-muted-fg)]">
            <span className="font-mono-tabular">
              Slot confirmation rate:{' '}
              <strong className="text-[var(--hg-fg)]">{metrics.slotConfirmationRate}%</strong>
            </span>
            <span className="font-mono-tabular">
              {metrics.formatBreakdown.video} Video · {metrics.formatBreakdown.phone} Phone ·{' '}
              {metrics.formatBreakdown.onsite} On-site
            </span>
          </div>
        </div>

        {/* Interviewer Load & Mandate Capacity */}
        <div className="md:col-span-6 rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 flex flex-col justify-between space-y-5 fancy-card-glow">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif-display text-lg font-semibold">
                  Interviewer Load & Capacity
                </h3>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  Active interview volume, scheduled hours, and upcoming 7-day load
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-[3px] bg-[var(--hg-muted)]">
                <button
                  type="button"
                  onClick={() => setLoadTab('interviewer')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-[2px] cursor-pointer whitespace-nowrap shrink-0 ${
                    loadTab === 'interviewer'
                      ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                      : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  By Interviewer
                </button>
                <button
                  type="button"
                  onClick={() => setLoadTab('role')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-[2px] cursor-pointer whitespace-nowrap shrink-0 ${
                    loadTab === 'role'
                      ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                      : 'text-[var(--hg-muted-fg)]'
                  }`}
                >
                  By Role
                </button>
              </div>
            </div>

            {loadTab === 'interviewer' ? (
              metrics.interviewerLoad.length === 0 ? (
                <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-6 text-center space-y-2">
                  <p className="text-xs font-semibold">No interviewer load recorded yet</p>
                  <p className="text-xs text-[var(--hg-muted-fg)]">
                    Propose interview slots from the Applicant Pipeline calendar to distribute panel load.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--hg-border)]">
                  {metrics.interviewerLoad.map((row) => {
                    const hrs = (row.totalMinutes / 60).toFixed(1);
                    const barPct = Math.round((row.totalMinutes / maxInterviewerMinutes) * 100);
                    return (
                      <div key={row.interviewerId} className="py-3 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{row.name}</p>
                            <p className="text-[11px] text-[var(--hg-muted-fg)] truncate">
                              {row.email || 'Hiring Panel Lead'}
                            </p>
                          </div>
                          <div className="text-right shrink-0 font-mono-tabular">
                            <p className="text-xs font-semibold">{hrs} hrs</p>
                            <p className="text-[11px] text-[var(--hg-muted-fg)]">
                              {row.activeInterviews} interview(s)
                            </p>
                          </div>
                        </div>

                        <div className="h-1.5 bg-[var(--hg-muted)] rounded-[2px] overflow-hidden">
                          <div
                            className="h-full bg-[var(--hg-primary)] transition-all duration-300"
                            style={{ width: `${Math.max(row.totalMinutes > 0 ? 6 : 0, barPct)}%` }}
                          />
                        </div>

                        <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                          <span className="text-[var(--hg-success)] font-semibold">
                            {row.confirmedCount} confirmed
                          </span>{' '}
                          ·{' '}
                          <span className="text-[var(--hg-accent)] font-semibold">
                            {row.readyToConfirmCount} ready to confirm
                          </span>{' '}
                          · {row.awaitingCandidateCount} awaiting · {row.upcoming7dCount} next 7d
                        </p>
                      </div>
                    );
                  })}
                </div>
              )
            ) : metrics.roleLoad.length === 0 ? (
              <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-6 text-center">
                <p className="text-xs text-[var(--hg-muted-fg)]">No active job mandates found.</p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--hg-border)]">
                {metrics.roleLoad.map((role) => {
                  const hrs = (role.totalMinutes / 60).toFixed(1);
                  const barPct = Math.round((role.totalMinutes / maxRoleMinutes) * 100);
                  return (
                    <div key={role.jobId} className="py-3 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold truncate">{role.title}</p>
                        <span className="font-mono-tabular text-xs font-semibold shrink-0">
                          {hrs} hrs · {role.activeInterviews} round(s)
                        </span>
                      </div>
                      <div className="h-1.5 bg-[var(--hg-muted)] rounded-[2px] overflow-hidden">
                        <div
                          className="h-full bg-[var(--hg-accent)] transition-all duration-300"
                          style={{ width: `${Math.max(role.totalMinutes > 0 ? 6 : 0, barPct)}%` }}
                        />
                      </div>
                      <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                        {role.applicants} applicant(s) · {role.shortlistedPlus} shortlisted+ (
                        {role.conversionPct}% conv) · {role.confirmedInterviews} confirmed
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--hg-border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--hg-muted-fg)]">
            <span className="font-mono-tabular">
              {metrics.awaitingCandidateCount} awaiting candidate · {metrics.cancelledCount}{' '}
              cancelled
            </span>
            {onOpenPipeline && (
              <button
                type="button"
                onClick={onOpenPipeline}
                className="text-xs font-semibold text-[var(--hg-accent)] hover:underline cursor-pointer whitespace-nowrap"
              >
                Manage Slots →
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Standardized Interview Feedback & Rubric Calibration */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif-display text-lg font-semibold flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
              Interview Scorecards
            </h3>
            <p className="text-xs text-[var(--hg-muted-fg)]">
              Synced from pipeline feedback.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular">
            <span>
              Scorecards:{' '}
              <strong className="text-[var(--hg-fg)]">{metrics.feedbackCount ?? 0}</strong>
            </span>
            <span>
              Avg:{' '}
              <strong className="text-[var(--hg-accent)]">
                {metrics.avgOverallRating !== null && metrics.avgOverallRating !== undefined
                  ? `${metrics.avgOverallRating}/5`
                  : '—'}
              </strong>
            </span>
            <span>
              Hire Signal:{' '}
              <strong className="text-[var(--hg-success)]">
                {metrics.feedbackCount ? `${metrics.hireSignalRate ?? 0}%` : '—'}
              </strong>
            </span>
          </div>
        </div>

        {!metrics.feedbackCount ? (
          <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[var(--hg-muted-fg)]">
              No scorecards logged yet.
            </span>
            {onOpenPipeline && (
              <button
                type="button"
                onClick={onOpenPipeline}
                className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Log Feedback →
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'Technical / Role Depth', val: metrics.avgTechnicalRating },
                { label: 'Problem Solving', val: metrics.avgProblemSolvingRating },
                { label: 'Communication Clarity', val: metrics.avgCommunicationRating },
                { label: 'Culture & Ownership', val: metrics.avgCultureFitRating },
              ].map((dim) => {
                const score = dim.val ?? 0;
                const pctWidth = Math.round((score / 5) * 100);
                return (
                  <div
                    key={dim.label}
                    className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--hg-fg)]">{dim.label}</span>
                      <span className="font-mono-tabular font-semibold text-[var(--hg-accent)]">
                        {dim.val !== null && dim.val !== undefined ? `${dim.val}/5` : '—'}
                      </span>
                    </div>
                    <div className="h-1.5 bg-[var(--hg-muted)] rounded-[2px] overflow-hidden">
                      <div
                        className="h-full bg-[var(--hg-accent)] transition-all duration-300"
                        style={{ width: `${pctWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 text-xs">
              {(
                [
                  ['Strong Hire', metrics.recommendationCounts?.strong_hire ?? 0, 'text-[var(--hg-success)]'],
                  ['Hire', metrics.recommendationCounts?.hire ?? 0, 'text-[var(--hg-accent)]'],
                  ['Leaning No', metrics.recommendationCounts?.leaning_no ?? 0, 'text-[var(--hg-warning)]'],
                  ['No Hire', metrics.recommendationCounts?.no_hire ?? 0, 'text-[var(--hg-danger)]'],
                ] as const
              ).map(([label, count, colorCls]) => (
                <div
                  key={label}
                  className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3 flex items-center justify-between gap-2"
                >
                  <span className="text-[var(--hg-muted-fg)] font-medium">{label}</span>
                  <span className={`font-mono-tabular text-base font-semibold ${colorCls}`}>
                    {count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
