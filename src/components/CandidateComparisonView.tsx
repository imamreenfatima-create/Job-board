import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  MessageSquare,
  Plus,
  Users,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { exportCandidateProfilePdf } from '../lib/exportCandidatePdf';
import { MatchRing } from './ui/EditorialPrimitives';
import { formatSlotDisplay, InterviewStatusBadge } from './InterviewScheduleModule';
import { FEEDBACK_RECOMMENDATION_META } from './InterviewFeedbackModal';
import type { Application, ApplicationStage, Interview, Job } from '../types';

const STAGES: ApplicationStage[] = [
  'applied',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
];

export function CandidateComparisonView({
  applications,
  interviews,
  leftAppId,
  rightAppId,
  onChangeLeftAppId,
  onChangeRightAppId,
  onUpdateStage,
  onInspectApplication,
  onOpenProposeNew,
  onEditProposal,
  onLogFeedback,
  onMessageCandidate,
  onResetJobFilter,
  hasActiveJobFilter,
}: {
  applications: Application[];
  interviews: Interview[];
  leftAppId: string;
  rightAppId: string;
  onChangeLeftAppId: (id: string) => void;
  onChangeRightAppId: (id: string) => void;
  onUpdateStage: (applicationId: string, stage: ApplicationStage) => Promise<void> | void;
  onInspectApplication: (application: Application) => void;
  onOpenProposeNew: (applicationId: string) => void;
  onEditProposal: (interview: Interview) => void;
  onLogFeedback?: (interview: Interview) => void;
  onMessageCandidate: (application: Application) => void;
  onResetJobFilter: () => void;
  hasActiveJobFilter: boolean;
}) {
  const { pushToast } = useToast();

  const leftApp = useMemo(
    () => applications.find((a) => a.id === leftAppId) ?? applications[0] ?? null,
    [applications, leftAppId]
  );

  const rightApp = useMemo(() => {
    const found = applications.find((a) => a.id === rightAppId);
    if (found && found.id !== leftApp?.id) return found;
    return applications.find((a) => a.id !== leftApp?.id) ?? null;
  }, [applications, rightAppId, leftApp]);

  const getActiveInterview = (app: Application | null): Interview | undefined => {
    if (!app) return undefined;
    const fromState = interviews.find(
      (iv) => iv.applicationId === app.id && iv.status !== 'cancelled'
    );
    return (
      fromState ||
      (app.interviews || []).find((iv) => iv.status !== 'cancelled')
    );
  };

  const leftIv = getActiveInterview(leftApp);
  const rightIv = getActiveInterview(rightApp);

  // Skill comparison analytics
  const skillAnalysis = useMemo(() => {
    const leftSkills = leftApp?.candidateProfile?.skills || [];
    const rightSkills = rightApp?.candidateProfile?.skills || [];
    const leftSet = new Set(leftSkills.map((s) => s.toLowerCase()));
    const rightSet = new Set(rightSkills.map((s) => s.toLowerCase()));

    const shared = leftSkills.filter((s) => rightSet.has(s.toLowerCase()));

    const targetJob: Job | undefined =
      leftApp?.jobId === rightApp?.jobId ? leftApp?.job : leftApp?.job || rightApp?.job;
    const reqSkills = targetJob?.skills || [];
    const reqLower = new Set(reqSkills.map((s) => s.toLowerCase()));

    const leftMatchedReq = reqSkills.filter((r) =>
      leftSkills.some(
        (s) =>
          s.toLowerCase().includes(r.toLowerCase()) ||
          r.toLowerCase().includes(s.toLowerCase())
      )
    );
    const rightMatchedReq = reqSkills.filter((r) =>
      rightSkills.some(
        (s) =>
          s.toLowerCase().includes(r.toLowerCase()) ||
          r.toLowerCase().includes(s.toLowerCase())
      )
    );

    return {
      shared,
      leftSet,
      rightSet,
      reqSkills,
      reqLower,
      leftMatchedReq,
      rightMatchedReq,
      sameRole: Boolean(leftApp && rightApp && leftApp.jobId === rightApp.jobId),
    };
  }, [leftApp, rightApp]);

  if (applications.length < 2 || !leftApp || !rightApp) {
    return (
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-10 text-center space-y-3">
        <Users className="w-7 h-7 mx-auto text-[var(--hg-muted-fg)]" />
        <h3 className="font-serif-display text-xl font-semibold">
          Need at least two applicants to compare
        </h3>
        <p className="text-xs text-[var(--hg-muted-fg)] max-w-md mx-auto">
          {hasActiveJobFilter
            ? 'The currently filtered job mandate has fewer than two applicants. Clear the mandate filter to compare candidates across your live roles.'
            : 'Once at least two candidates apply to your live mandates, you can compare their skills, experience, and interview progress side by side.'}
        </p>
        {hasActiveJobFilter && (
          <button
            type="button"
            onClick={onResetJobFilter}
            className="px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Show All Live Mandates
          </button>
        )}
      </div>
    );
  }

  const leftProf = leftApp.candidateProfile;
  const rightProf = rightApp.candidateProfile;

  const handleSwap = () => {
    const prevLeft = leftApp.id;
    const prevRight = rightApp.id;
    onChangeLeftAppId(prevRight);
    onChangeRightAppId(prevLeft);
  };

  const renderCandidateSelector = (
    label: string,
    selectedId: string,
    otherId: string,
    onChange: (id: string) => void
  ) => (
    <div className="flex-1 min-w-0">
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)] mb-1">
        {label}
      </label>
      <select
        aria-label={label}
        value={selectedId}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 text-xs font-medium rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
      >
        {applications.map((a) => (
          <option key={a.id} value={a.id} disabled={a.id === otherId}>
            {a.candidateProfile?.fullName || 'Candidate'} — {a.job?.title || 'Role'} ({a.stage}
            {typeof a.appliedMatchScore === 'number' ? ` · ${a.appliedMatchScore}%` : ''})
          </option>
        ))}
      </select>
    </div>
  );

  const renderHeaderCell = (app: Application) => {
    const prof = app.candidateProfile;
    return (
      <div className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hg-accent)] truncate">
              {app.job?.title || 'Open Mandate'}
            </p>
            <h3 className="font-serif-display text-xl font-semibold mt-0.5 truncate">
              {prof?.fullName || 'Candidate'}
            </h3>
            <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5 line-clamp-2">
              {prof?.headline || 'No headline provided'}
            </p>
            <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] mt-1">
              {prof?.city || 'Location flexible'} · {prof?.email}
            </p>
            {(app.tags || []).length > 0 && (
              <p className="text-[11px] text-[var(--hg-muted-fg)] mt-1 truncate">
                <span className="font-semibold text-[var(--hg-fg)]">Tags: </span>
                {app.tags.map((t) => t.label).join(' · ')}
              </p>
            )}
          </div>
          {typeof app.appliedMatchScore === 'number' && (
            <div className="shrink-0">
              <MatchRing percentage={app.appliedMatchScore} size={54} label="Match" />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--hg-border)]">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[var(--hg-muted-fg)]">Stage:</span>
            <select
              aria-label={`Pipeline stage for ${prof?.fullName || 'candidate'}`}
              value={app.stage}
              onChange={(e) => onUpdateStage(app.id, e.target.value as ApplicationStage)}
              className="px-2 py-1 text-xs font-semibold rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] capitalize"
            >
              {STAGES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {prof && (
              <button
                type="button"
                onClick={() => {
                  exportCandidateProfilePdf(prof, { application: app });
                  pushToast({
                    title: `Downloaded PDF profile for ${prof.fullName}`,
                    variant: 'success',
                  });
                }}
                title="Download PDF Profile"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3 h-3" />
                PDF
              </button>
            )}
            <button
              type="button"
              onClick={() => onInspectApplication(app)}
              className="px-2.5 py-1 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Inspect
            </button>
            <button
              type="button"
              onClick={() => onMessageCandidate(app)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3 h-3" />
              Message
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderInterviewCell = (app: Application, iv?: Interview) => {
    if (!iv) {
      return (
        <div className="p-5 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--hg-muted-fg)]">No interview scheduled</p>
            <p className="text-xs text-[var(--hg-muted-fg)]">
              Current stage: <span className="capitalize font-semibold text-[var(--hg-fg)]">{app.stage}</span>
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => onOpenProposeNew(app.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Propose Interview Times
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <InterviewStatusBadge status={iv.status} />
          <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] capitalize">
            {iv.format} · {iv.durationMinutes} min
          </span>
        </div>
        <p className="text-xs font-semibold">{iv.roundTitle}</p>

        {iv.status === 'confirmed' && iv.confirmedSlot ? (
          <div className="rounded-[6px] border border-[var(--hg-success)] bg-[var(--hg-success-soft)] p-2.5 text-xs text-[var(--hg-success)] font-semibold flex items-center gap-1.5">
            <CalendarCheck2 className="w-4 h-4 shrink-0" />
            <span>
              {formatSlotDisplay(iv.confirmedSlot).dateStr} ·{' '}
              {formatSlotDisplay(iv.confirmedSlot).timeStr}
            </span>
          </div>
        ) : (
          <div className="text-xs text-[var(--hg-muted-fg)] space-y-1">
            <p className="font-mono-tabular flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
              <span>
                {iv.candidateAvailableSlotIds.length}/{iv.proposedSlots.length} proposed slots
                available
                {iv.candidatePreferredSlots.length > 0
                  ? ` · ${iv.candidatePreferredSlots.length} counter-proposed`
                  : ''}
              </span>
            </p>
            {iv.candidateAvailabilityNote && (
              <p className="text-[11px] text-[var(--hg-fg)]">
                Note: {iv.candidateAvailabilityNote}
              </p>
            )}
          </div>
        )}

        {iv.feedback && (
          <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-2.5 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono-tabular font-semibold text-[var(--hg-fg)]">
                Rubric: {iv.feedback.overallRating}/5 Overall
              </span>
              <span className="font-semibold text-[var(--hg-accent)]">
                {FEEDBACK_RECOMMENDATION_META[iv.feedback.recommendation]?.label || iv.feedback.recommendation}
              </span>
            </div>
            {iv.feedback.strengths && (
              <p className="text-[11px] text-[var(--hg-muted-fg)] line-clamp-2">
                {iv.feedback.strengths}
              </p>
            )}
          </div>
        )}

        <div className="pt-1 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onEditProposal(iv)}
            className="text-xs font-semibold text-[var(--hg-accent)] hover:underline cursor-pointer whitespace-nowrap"
          >
            Manage Slots & Confirm →
          </button>
          {onLogFeedback && (
            <button
              type="button"
              onClick={() => onLogFeedback(iv)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hg-fg)] hover:text-[var(--hg-accent)] cursor-pointer whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              {iv.feedback ? 'Edit Feedback' : 'Log Feedback'}
            </button>
          )}
        </div>
      </div>
    );
  };

  const renderSkillCell = (skills: string[], otherSet: Set<string>, reqSkills: string[]) => {
    if (skills.length === 0) {
      return <div className="p-5 text-xs text-[var(--hg-muted-fg)]">No skills listed</div>;
    }
    const matchedReqCount = reqSkills.filter((r) =>
      skills.some(
        (s) =>
          s.toLowerCase().includes(r.toLowerCase()) ||
          r.toLowerCase().includes(s.toLowerCase())
      )
    ).length;

    return (
      <div className="p-5 space-y-2.5">
        {reqSkills.length > 0 && (
          <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
            Role skill coverage:{' '}
            <strong className="text-[var(--hg-fg)]">
              {matchedReqCount}/{reqSkills.length}
            </strong>{' '}
            required skills
          </p>
        )}
        <p className="text-xs leading-relaxed">
          {skills.map((skill, idx) => {
            const isRoleMatch = reqSkills.some(
              (r) =>
                skill.toLowerCase().includes(r.toLowerCase()) ||
                r.toLowerCase().includes(skill.toLowerCase())
            );
            const isShared = otherSet.has(skill.toLowerCase());
            return (
              <span key={skill}>
                <span
                  className={
                    isRoleMatch
                      ? 'font-semibold text-[var(--hg-accent)]'
                      : isShared
                      ? 'font-semibold text-[var(--hg-fg)]'
                      : 'text-[var(--hg-muted-fg)]'
                  }
                >
                  {skill}
                </span>
                {idx < skills.length - 1 ? ' · ' : ''}
              </span>
            );
          })}
        </p>
        <p className="text-[11px] text-[var(--hg-muted-fg)]">
          <span className="text-[var(--hg-accent)] font-semibold">Accent</span> = matches role JD ·{' '}
          <span className="text-[var(--hg-fg)] font-semibold">Bold</span> = shared between both
        </p>
      </div>
    );
  };

  const expDiff = (leftProf?.totalExperience ?? 0) - (rightProf?.totalExperience ?? 0);

  return (
    <div className="space-y-4">
      {/* Selection Strip */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 flex flex-col lg:flex-row lg:items-end gap-3">
        {renderCandidateSelector(
          'Candidate A',
          leftApp.id,
          rightApp.id,
          onChangeLeftAppId
        )}
        <button
          type="button"
          onClick={handleSwap}
          title="Swap candidates"
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] bg-[var(--hg-bg)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          Swap
        </button>
        {renderCandidateSelector(
          'Candidate B',
          rightApp.id,
          leftApp.id,
          onChangeRightAppId
        )}
      </div>

      {/* Side-by-Side Comparison Grid */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-x-auto">
        <div className="min-w-[780px] divide-y divide-[var(--hg-border)]">
          {/* 1. Candidate Profile Headers */}
          <div className="grid grid-cols-[170px_1fr_1fr] divide-x divide-[var(--hg-border)]">
            <div className="p-5 bg-[var(--hg-bg)]/60 flex flex-col justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Comparison Matrix
                </p>
                <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                  {skillAnalysis.sameRole
                    ? 'Comparing two candidates for the same role'
                    : 'Cross-mandate candidate comparison'}
                </p>
              </div>
              <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                {skillAnalysis.shared.length} shared skill(s)
              </p>
            </div>
            {renderHeaderCell(leftApp)}
            {renderHeaderCell(rightApp)}
          </div>

          {/* 2. Current Interview Status */}
          <div className="grid grid-cols-[170px_1fr_1fr] divide-x divide-[var(--hg-border)]">
            <div className="p-5 bg-[var(--hg-bg)]/60">
              <p className="text-xs font-semibold">Interview Status</p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5">
                Round, confirmed time & availability
              </p>
            </div>
            {renderInterviewCell(leftApp, leftIv)}
            {renderInterviewCell(rightApp, rightIv)}
          </div>

          {/* 3. Experience, Compensation & Notice */}
          <div className="grid grid-cols-[170px_1fr_1fr] divide-x divide-[var(--hg-border)]">
            <div className="p-5 bg-[var(--hg-bg)]/60">
              <p className="text-xs font-semibold">Experience & Terms</p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5">
                Years, CTC, notice & work mode
              </p>
            </div>
            {[leftProf, rightProf].map((prof, idx) => {
              const isMoreExp =
                (idx === 0 && expDiff > 0) || (idx === 1 && expDiff < 0);
              return (
                <div key={idx} className="p-5 grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[11px] text-[var(--hg-muted-fg)] block">
                      Total Experience
                    </span>
                    <span
                      className={`font-mono-tabular font-semibold ${
                        isMoreExp ? 'text-[var(--hg-accent)]' : ''
                      }`}
                    >
                      {prof?.totalExperience ?? 0} yrs
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--hg-muted-fg)] block">
                      Notice Period
                    </span>
                    <span className="font-mono-tabular font-semibold">
                      {prof?.noticePeriodDays === 0
                        ? 'Immediate'
                        : `${prof?.noticePeriodDays ?? 30} days`}
                      {prof?.servingNotice ? ' (Serving)' : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--hg-muted-fg)] block">
                      Current / Expected
                    </span>
                    <span className="font-mono-tabular font-semibold">
                      ₹{prof?.currentCtc ?? 0} → ₹{prof?.expectedCtc ?? 0} LPA
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-[var(--hg-muted-fg)] block">
                      Work Mode & Cities
                    </span>
                    <span className="font-medium">
                      {prof?.preferredModes?.join(', ') || 'Flexible'} ·{' '}
                      {prof?.preferredCities?.slice(0, 2).join(', ') || prof?.city || 'Any'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 4. Skills Comparison */}
          <div className="grid grid-cols-[170px_1fr_1fr] divide-x divide-[var(--hg-border)]">
            <div className="p-5 bg-[var(--hg-bg)]/60 space-y-1">
              <p className="text-xs font-semibold">Skills & Overlap</p>
              <p className="text-[11px] text-[var(--hg-muted-fg)]">
                {skillAnalysis.shared.length > 0
                  ? `Shared: ${skillAnalysis.shared.slice(0, 4).join(', ')}${
                      skillAnalysis.shared.length > 4
                        ? ` +${skillAnalysis.shared.length - 4}`
                        : ''
                    }`
                  : 'No overlapping skills'}
              </p>
            </div>
            {renderSkillCell(
              leftProf?.skills || [],
              skillAnalysis.rightSet,
              leftApp.job?.skills || []
            )}
            {renderSkillCell(
              rightProf?.skills || [],
              skillAnalysis.leftSet,
              rightApp.job?.skills || []
            )}
          </div>

          {/* 5. Work History & Education */}
          <div className="grid grid-cols-[170px_1fr_1fr] divide-x divide-[var(--hg-border)]">
            <div className="p-5 bg-[var(--hg-bg)]/60">
              <p className="text-xs font-semibold">Experience & Education</p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5">
                Recent roles & academic pedigree
              </p>
            </div>
            {[leftProf, rightProf].map((prof, idx) => (
              <div key={idx} className="p-5 space-y-3 text-xs">
                {prof?.experience?.length ? (
                  <div className="space-y-2">
                    {prof.experience.slice(0, 3).map((exp) => (
                      <div key={exp.id} className="space-y-0.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-semibold">
                            {exp.role} · {exp.company}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)] shrink-0">
                            {exp.period}
                          </span>
                        </div>
                        {exp.summary && (
                          <p className="text-[11px] text-[var(--hg-muted-fg)] line-clamp-2">
                            {exp.summary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[var(--hg-muted-fg)]">No work history recorded</p>
                )}

                {prof?.education?.length ? (
                  <div className="pt-2 border-t border-[var(--hg-border)] space-y-1">
                    {prof.education.map((edu) => (
                      <p key={edu.id} className="text-[11px] text-[var(--hg-muted-fg)]">
                        <strong className="text-[var(--hg-fg)]">{edu.degree}</strong> ·{' '}
                        {edu.institution} ({edu.year})
                      </p>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>

          {/* 6. Projects & Portfolio Links */}
          <div className="grid grid-cols-[170px_1fr_1fr] divide-x divide-[var(--hg-border)]">
            <div className="p-5 bg-[var(--hg-bg)]/60">
              <p className="text-xs font-semibold">Projects & Links</p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5">
                Verified builds & profiles
              </p>
            </div>
            {[leftProf, rightProf].map((prof, idx) => (
              <div key={idx} className="p-5 space-y-2 text-xs">
                {prof?.projects?.length ? (
                  <div className="space-y-2">
                    {prof.projects.slice(0, 2).map((proj) => (
                      <div key={proj.id}>
                        <p className="font-semibold">
                          {proj.title}{' '}
                          <span className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)] font-normal">
                            ({proj.techStack.slice(0, 3).join(', ')})
                          </span>
                        </p>
                        <p className="text-[11px] text-[var(--hg-muted-fg)] line-clamp-2">
                          {proj.description}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[var(--hg-muted-fg)]">No projects listed</p>
                )}
                {(prof?.githubUsername || prof?.linkedinUrl) && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                    {prof.githubUsername && (
                      <a
                        href={`https://github.com/${prof.githubUsername}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--hg-accent)] hover:underline"
                      >
                        GitHub: @{prof.githubUsername}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {prof.linkedinUrl && (
                      <a
                        href={prof.linkedinUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--hg-accent)] hover:underline"
                      >
                        LinkedIn
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* 7. Screening Fit & Recruiter Notes */}
          <div className="grid grid-cols-[170px_1fr_1fr] divide-x divide-[var(--hg-border)]">
            <div className="p-5 bg-[var(--hg-bg)]/60">
              <p className="text-xs font-semibold">Screening & Notes</p>
              <p className="text-[11px] text-[var(--hg-muted-fg)] mt-0.5">
                Must-have checks & internal notes
              </p>
            </div>
            {[leftApp, rightApp].map((app) => (
              <div key={app.id} className="p-5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  {app.hasMustHaveMismatch ? (
                    <span className="inline-flex items-center gap-1 text-[var(--hg-warning)] font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Must-have screening mismatch
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--hg-success)] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Screening checks clear ({app.answers.length} answered)
                    </span>
                  )}
                </div>

                {app.crossRoleRecommendation && (
                  <p className="text-[11px] text-[var(--hg-accent)] font-semibold">
                    AI Cross-Role Alert: {app.crossRoleRecommendation.recommendedMatchScore}% fit
                    for {app.crossRoleRecommendation.jobTitle}
                  </p>
                )}

                {app.recruiterNotes ? (
                  <p className="text-xs text-[var(--hg-fg)] bg-[var(--hg-bg)] p-2.5 rounded-[4px] border border-[var(--hg-border)]">
                    <span className="text-[var(--hg-muted-fg)] font-semibold">Notes: </span>
                    {app.recruiterNotes}
                  </p>
                ) : (
                  <p className="text-[11px] text-[var(--hg-muted-fg)] italic">
                    No internal recruiter notes yet
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
