import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Columns3,
  Download,
  Edit3,
  ExternalLink,
  List,
  MessageSquare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import { exportCandidateProfilePdf } from '../lib/exportCandidatePdf';
import { clearSnooze, getAvailabilityFreshness } from '../lib/availabilityScheduler';
import { LayoffVerificationSection } from '../components/LayoffVerificationSection';
import { ResumeParserPanel, type ResumeApplyOptions } from '../components/ResumeParserPanel';
import { MatchRing, SectionHeader, SkeletonRows } from '../components/ui/EditorialPrimitives';
import {
  formatSlotDisplay,
  InterviewStatusBadge,
  isSafeHttpUrl,
} from '../components/InterviewScheduleModule';
import type {
  Application,
  ApplicationStage,
  CandidateProfile,
  Interview,
  InterviewSlot,
  Job,
  ParsedResumeResult,
  SupportQuery,
} from '../types';

const STAGES: ApplicationStage[] = [
  'applied',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
];

function CandidateInterviewCard({
  interview,
  onSubmitted,
}: {
  interview: Interview;
  onSubmitted: () => Promise<void>;
}) {
  const { pushToast } = useToast();
  const [selectedIds, setSelectedIds] = useState<string[]>(
    interview.candidateAvailableSlotIds || []
  );
  const [note, setNote] = useState(interview.candidateAvailabilityNote || '');
  const [altRows, setAltRows] = useState<{ id: string; date: string; startTime: string }[]>(() =>
    (interview.candidatePreferredSlots || []).map((s) => {
      const d = new Date(s.startIso);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return { id: s.id, date: `${y}-${m}-${day}`, startTime: `${hh}:${mm}` };
    })
  );
  const [saving, setSaving] = useState(false);

  const toggleSlot = (slotId: string) => {
    setSelectedIds((prev) =>
      prev.includes(slotId) ? prev.filter((id) => id !== slotId) : [...prev, slotId]
    );
  };

  const addAltSlot = () => {
    const tomorrow = new Date(Date.now() + 86400 * 1000);
    const y = tomorrow.getFullYear();
    const m = String(tomorrow.getMonth() + 1).padStart(2, '0');
    const day = String(tomorrow.getDate()).padStart(2, '0');
    setAltRows((prev) => [
      ...prev,
      { id: `cand_pref_${Date.now()}_${prev.length}`, date: `${y}-${m}-${day}`, startTime: '17:00' },
    ]);
  };

  const handleSubmitAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    const preferredSlots: InterviewSlot[] = [];
    for (const r of altRows) {
      if (!r.date || !r.startTime) continue;
      const start = new Date(`${r.date}T${r.startTime}:00`);
      if (Number.isNaN(start.getTime())) continue;
      const end = new Date(start.getTime() + interview.durationMinutes * 60 * 1000);
      preferredSlots.push({
        id: r.id,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
      });
    }
    setSaving(true);
    try {
      await callRpc('interviews.respondAvailability', {
        interviewId: interview.id,
        availableSlotIds: selectedIds,
        preferredSlots,
        note: note.trim(),
      });
      pushToast({ title: 'Your interview availability has been sent to the recruiter', variant: 'success' });
      await onSubmitted();
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold flex items-center gap-1.5">
            <CalendarClock className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
            {interview.roundTitle}
          </p>
          <p className="text-[11px] text-[var(--hg-muted-fg)] capitalize mt-0.5">
            {interview.format} · {interview.durationMinutes} min · {interview.timezone}
          </p>
        </div>
        <InterviewStatusBadge status={interview.status} />
      </div>

      {interview.notes && (
        <p className="text-xs text-[var(--hg-muted-fg)]">{interview.notes}</p>
      )}

      {interview.status === 'confirmed' && interview.confirmedSlot ? (
        <div className="rounded-[6px] border border-[var(--hg-success)] bg-[var(--hg-success-soft)] p-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--hg-success)]">
            <CalendarCheck2 className="w-4 h-4 shrink-0" />
            <span>
              Confirmed: {formatSlotDisplay(interview.confirmedSlot).dateStr} ·{' '}
              {formatSlotDisplay(interview.confirmedSlot).timeStr}
            </span>
          </div>
          {interview.format === 'video' && isSafeHttpUrl(interview.meetingLink) && (
            <a
              href={interview.meetingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hg-accent)] hover:underline"
            >
              Join Video Call
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {interview.format === 'onsite' && interview.location && (
            <span className="text-xs text-[var(--hg-fg)]">Location: {interview.location}</span>
          )}
        </div>
      ) : interview.status === 'cancelled' ? (
        <p className="text-xs text-[var(--hg-muted-fg)]">This interview invitation was cancelled.</p>
      ) : (
        <form onSubmit={handleSubmitAvailability} className="space-y-3">
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
              Select all proposed times that work for you
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {interview.proposedSlots.map((slot) => {
                const { dateStr, timeStr } = formatSlotDisplay(slot);
                const checked = selectedIds.includes(slot.id);
                return (
                  <label
                    key={slot.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-[6px] border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]/50'
                        : 'border-[var(--hg-border)] bg-[var(--hg-surface)]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSlot(slot.id)}
                    />
                    <div>
                      <p className="font-semibold">{dateStr}</p>
                      <p className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)]">
                        {timeStr}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold text-[var(--hg-muted-fg)]">
                Suggest alternative time windows (optional)
              </p>
              <button
                type="button"
                onClick={addAltSlot}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hg-accent)] cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                Add Window
              </button>
            </div>
            {altRows.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={row.date}
                  onChange={(e) =>
                    setAltRows((prev) =>
                      prev.map((r) => (r.id === row.id ? { ...r, date: e.target.value } : r))
                    )
                  }
                  className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                />
                <input
                  type="time"
                  value={row.startTime}
                  onChange={(e) =>
                    setAltRows((prev) =>
                      prev.map((r) => (r.id === row.id ? { ...r, startTime: e.target.value } : r))
                    )
                  }
                  className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                />
                <button
                  type="button"
                  onClick={() => setAltRows((prev) => prev.filter((r) => r.id !== row.id))}
                  className="p-1.5 rounded-[3px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] cursor-pointer"
                  aria-label="Remove window"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional availability note for the recruiter..."
              className="flex-1 px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {saving ? 'Sending...' : 'Submit Availability'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

const SAMPLE_APPLICATIONS_PREVIEW: Array<{
  id: string;
  companyName: string;
  workMode: string;
  appliedDate: string;
  title: string;
  stage: ApplicationStage;
  coverNote: string;
  interviewNote?: string;
}> = [
  {
    id: 'sample_app_1',
    companyName: 'Kaveri Cloud Labs',
    workMode: 'Hybrid · Indiranagar',
    appliedDate: '2 days ago',
    title: 'Senior React & TypeScript Engineer',
    stage: 'interview',
    coverNote: 'Built design systems and low-latency dashboards; 18 min metro commute.',
    interviewNote: 'Technical Round confirmed · Thu, 4:00 PM IST (Video)',
  },
  {
    id: 'sample_app_2',
    companyName: 'Sahyadri Fintech',
    workMode: 'On-site · Koramangala',
    appliedDate: '4 days ago',
    title: 'Product Designer — Growth',
    stage: 'shortlisted',
    coverNote: '4 years shipping consumer mobile & web onboarding flows.',
  },
  {
    id: 'sample_app_3',
    companyName: 'Deccan Mobility Systems',
    workMode: 'Hybrid · Whitefield',
    appliedDate: '1 week ago',
    title: 'Full-Stack Software Engineer',
    stage: 'screening',
    coverNote: 'Node.js, PostgreSQL, and React experience; immediate joiner.',
  },
];

export function ApplicationsPage({ onOpenInbox }: { onOpenInbox: () => void }) {
  const { pushToast } = useToast();
  const [apps, setApps] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [showSample, setShowSample] = useState(true);

  const load = async () => {
    try {
      const res = await callRpc<{ applications: Application[] }>('applications.list');
      setApps(res.applications);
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

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="03"
        title="My Applications"
        subtitle="Track your applications and reply to interview invites."
        action={
          <div className="flex items-center gap-1 p-1 rounded-[3px] bg-[var(--hg-muted)]">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[2px] cursor-pointer ${
                viewMode === 'list' ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]' : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[2px] cursor-pointer ${
                viewMode === 'kanban' ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]' : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              Board
            </button>
          </div>
        }
      />

      {loading ? (
        <SkeletonRows rows={3} />
      ) : apps.length === 0 ? (
        <div className="space-y-5">
          <div className="rounded-[14px] border border-[var(--hg-band-border)] bg-[var(--hg-band)] p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-serif-display text-lg font-semibold text-[var(--hg-band-fg)]">
                No real applications yet
              </p>
              <p className="text-xs text-[var(--hg-band-muted)] mt-1">
                Apply to any neighborhood job on Discover to track it here. Below is an example of how your tracker will look.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSample((v) => !v)}
              className="px-4 py-2 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {showSample ? 'Hide Example Preview' : 'Show Example Preview'}
            </button>
          </div>

          {showSample && (
            <div className="space-y-3">
              <p className="text-xs font-semibold text-[var(--hg-accent)]">
                Example Preview (sample layout — not your live applications)
              </p>
              {viewMode === 'list' ? (
                <div className="rounded-[14px] border border-[var(--hg-border)] bg-[var(--hg-surface)] divide-y divide-[var(--hg-border)] shadow-sm">
                  {SAMPLE_APPLICATIONS_PREVIEW.map((sample) => (
                    <div key={sample.id} className="p-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <p className="text-xs text-[var(--hg-muted-fg)]">
                            {sample.companyName} · {sample.workMode} · Applied {sample.appliedDate}
                          </p>
                          <h3 className="font-serif-display text-lg font-semibold text-[var(--hg-fg)]">
                            {sample.title}
                          </h3>
                          <p className="text-xs text-[var(--hg-muted-fg)]">{sample.coverNote}</p>
                        </div>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="px-3 py-1.5 rounded-[6px] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)] font-mono-tabular text-xs font-semibold capitalize">
                            {sample.stage}
                          </span>
                          <button
                            type="button"
                            onClick={onOpenInbox}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[7px] soft-slate-btn text-xs font-semibold cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Messages
                          </button>
                        </div>
                      </div>
                      {sample.interviewNote && (
                        <div className="rounded-[8px] border border-[var(--hg-success)]/40 bg-[var(--hg-success-soft)] px-3.5 py-2.5 flex items-center gap-2 text-xs font-semibold text-[var(--hg-success)]">
                          <CalendarCheck2 className="w-4 h-4 shrink-0" />
                          <span>{sample.interviewNote}</span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {[
                    { key: 'intake', title: 'Applied & Review', stages: ['applied', 'screening'] },
                    { key: 'active', title: 'Shortlist & Interview', stages: ['shortlisted', 'interview'] },
                    { key: 'decision', title: 'Offer & Decisions', stages: ['offer', 'hired', 'rejected'] },
                  ].map((group) => {
                    const items = SAMPLE_APPLICATIONS_PREVIEW.filter((a) => group.stages.includes(a.stage));
                    return (
                      <div
                        key={group.key}
                        className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 space-y-3 min-h-[180px]"
                      >
                        <div className="flex items-center justify-between border-b border-[var(--hg-border)] pb-2">
                          <span className="text-xs font-semibold">{group.title}</span>
                          <span className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-[4px] bg-[var(--hg-muted)] text-[var(--hg-fg)]">
                            {items.length}
                          </span>
                        </div>
                        {items.length === 0 ? (
                          <p className="text-xs text-[var(--hg-muted-fg)] py-4 text-center">No examples in this stage</p>
                        ) : (
                          items.map((a) => (
                            <div
                              key={a.id}
                              className="p-3 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] space-y-1"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-xs font-semibold">{a.title}</p>
                                <span className="font-mono-tabular text-[10px] capitalize text-[var(--hg-accent)] shrink-0">
                                  {a.stage}
                                </span>
                              </div>
                              <p className="text-[11px] text-[var(--hg-muted-fg)]">{a.companyName}</p>
                            </div>
                          ))
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : viewMode === 'list' ? (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] divide-y divide-[var(--hg-border)]">
          {apps.map((a) => (
            <div key={a.id} className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-[var(--hg-muted-fg)]">
                    {a.job?.companyName || 'Company'} · {a.job?.workMode || 'Hybrid'} · Applied{' '}
                    {new Date(a.createdAt).toLocaleDateString()}
                  </p>
                  <h3 className="font-serif-display text-lg font-semibold">
                    {a.job?.title || 'Role'}
                  </h3>
                  {a.coverNote && (
                    <p className="text-xs text-[var(--hg-muted-fg)] line-clamp-1">{a.coverNote}</p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="px-3 py-1 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular text-xs font-semibold capitalize">
                    {a.stage}
                  </span>
                  <button
                    type="button"
                    onClick={onOpenInbox}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Messages
                  </button>
                </div>
              </div>
              {(a.interviews || []).map((iv) => (
                <CandidateInterviewCard key={iv.id} interview={iv} onSubmitted={load} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { key: 'intake', title: 'Applied & Review', stages: ['applied', 'screening'] },
            { key: 'active', title: 'Shortlist & Interview', stages: ['shortlisted', 'interview'] },
            { key: 'decision', title: 'Offer & Decisions', stages: ['offer', 'hired', 'rejected'] },
          ].map((group) => {
            const items = apps.filter((a) => group.stages.includes(a.stage));
            return (
              <div
                key={group.key}
                className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 space-y-3 min-h-[240px]"
              >
                <div className="flex items-center justify-between border-b border-[var(--hg-border)] pb-2">
                  <span className="text-xs font-semibold">{group.title}</span>
                  <span className="font-mono-tabular text-xs font-semibold px-2 py-0.5 rounded-[4px] bg-[var(--hg-muted)] text-[var(--hg-fg)]">
                    {items.length}
                  </span>
                </div>
                {items.length === 0 ? (
                  <p className="text-xs text-[var(--hg-muted-fg)] py-6 text-center">No applications</p>
                ) : (
                  items.map((a) => {
                    const activeIv = (a.interviews || []).find((iv) => iv.status !== 'cancelled');
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setViewMode('list')}
                        className="w-full text-left p-3 rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-primary)] space-y-1 cursor-pointer transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold line-clamp-2">{a.job?.title}</p>
                          <span className="font-mono-tabular text-[10px] capitalize text-[var(--hg-muted-fg)] shrink-0">
                            {a.stage}
                          </span>
                        </div>
                        <p className="text-[11px] text-[var(--hg-muted-fg)]">{a.job?.companyName}</p>
                        {activeIv && (
                          <p className="text-[10px] font-semibold text-[var(--hg-accent)] flex items-center gap-1 pt-0.5">
                            <CalendarClock className="w-3 h-3 shrink-0" />
                            <span>
                              {activeIv.status === 'confirmed'
                                ? 'Interview Confirmed'
                                : 'Interview Proposed'}
                            </span>
                          </p>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CandidateProfilePage({
  onLaunchBuilder,
  onOpenLwdModal,
}: {
  onLaunchBuilder: (step: number) => void;
  onOpenLwdModal?: () => void;
}) {
  const { profile, setProfile } = useAuth();
  const { pushToast } = useToast();
  const [editing, setEditing] = useState(false);
  const [headline, setHeadline] = useState(profile?.headline || '');
  const [summary, setSummary] = useState(profile?.summary || '');
  const [city, setCity] = useState(profile?.city || '');
  const [mobile, setMobile] = useState(profile?.mobile || '');
  const [visibility, setVisibility] = useState<'public' | 'recruiters_only' | 'hidden'>(
    profile?.visibility || 'public'
  );
  const [isLaidOff, setIsLaidOff] = useState(profile?.isLaidOff ?? true);
  const [previousMnc, setPreviousMnc] = useState(profile?.previousMnc || '');
  const [noticePeriodDays, setNoticePeriodDays] = useState(profile?.noticePeriodDays ?? 0);
  const [lastWorkingDay, setLastWorkingDay] = useState(profile?.lastWorkingDay || '');
  const [saving, setSaving] = useState(false);
  const [previewSample, setPreviewSample] = useState(false);

  useEffect(() => {
    if (profile) {
      setHeadline(profile.headline || '');
      setSummary(profile.summary || '');
      setCity(profile.city || '');
      setMobile(profile.mobile || '');
      setVisibility(profile.visibility || 'public');
      setIsLaidOff(profile.isLaidOff ?? true);
      setPreviousMnc(profile.previousMnc || '');
      setNoticePeriodDays(profile.noticePeriodDays ?? 0);
      setLastWorkingDay(profile.lastWorkingDay || '');
    }
  }, [profile]);

  const handleSaveInline = async () => {
    setSaving(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile }>('profile.saveStep', {
        step: 3,
        finalize: true,
        data: {
          headline,
          summary,
          city,
          mobile,
          visibility,
          isLaidOff,
          previousMnc: previousMnc.trim(),
          noticePeriodDays,
          servingNotice: noticePeriodDays > 0,
          lastWorkingDay,
          confirmAvailability: true,
        },
      });
      clearSnooze(res.profile.userId);
      setProfile(res.profile);
      setEditing(false);
      pushToast({ title: 'Profile & weekly availability updated', variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleApplyResumeToProfile = async (
    parsed: ParsedResumeResult,
    options: ResumeApplyOptions
  ) => {
    if (!profile) return;
    const isReplace = options.mode === 'replace';

    // Merge or replace skills
    const incomingSkills = parsed.skills.value
      .map((s) => s.trim())
      .filter(Boolean);
    const mergedSkills = (() => {
      const base = isReplace ? [] : [...(profile.skills || [])];
      const seen = new Set(base.map((s) => s.toLowerCase()));
      for (const s of incomingSkills) {
        if (!seen.has(s.toLowerCase())) {
          seen.add(s.toLowerCase());
          base.push(s);
        }
      }
      return base.slice(0, 35);
    })();

    // Merge or replace employment history
    const mappedExp = parsed.experience.value.map((e, i) => ({
      id: `exp_resume_${Date.now()}_${i}`,
      ...e,
      source: 'resume' as const,
    }));
    const mergedExperience = isReplace
      ? mappedExp
      : (() => {
          const base = [...(profile.experience || [])];
          const existingKeys = new Set(
            base.map((x) => `${x.role.toLowerCase()}::${x.company.toLowerCase()}`)
          );
          for (const item of mappedExp) {
            const key = `${item.role.toLowerCase()}::${item.company.toLowerCase()}`;
            if (!existingKeys.has(key)) {
              existingKeys.add(key);
              base.push(item);
            }
          }
          return base;
        })();

    // Merge or replace education
    const mappedEdu = parsed.education.value.map((e, i) => ({
      id: `edu_resume_${Date.now()}_${i}`,
      ...e,
    }));
    const mergedEducation = isReplace
      ? mappedEdu
      : (() => {
          const base = [...(profile.education || [])];
          const keys = new Set(
            base.map((x) => `${x.degree.toLowerCase()}::${x.institution.toLowerCase()}`)
          );
          for (const item of mappedEdu) {
            const key = `${item.degree.toLowerCase()}::${item.institution.toLowerCase()}`;
            if (!keys.has(key)) {
              keys.add(key);
              base.push(item);
            }
          }
          return base;
        })();

    // Merge or replace projects
    const mappedProj = parsed.projects.value.map((p, i) => ({
      id: `proj_resume_${Date.now()}_${i}`,
      ...p,
      source: 'resume' as const,
    }));
    const mergedProjects = isReplace
      ? mappedProj
      : (() => {
          const base = [...(profile.projects || [])];
          const titles = new Set(base.map((x) => x.title.toLowerCase()));
          for (const item of mappedProj) {
            if (!titles.has(item.title.toLowerCase())) {
              titles.add(item.title.toLowerCase());
              base.push(item);
            }
          }
          return base;
        })();

    const hasNoticeExtracted =
      options.includeNoticePeriod &&
      (parsed.noticePeriodDays?.confidence > 0 ||
        parsed.servingNotice?.confidence > 0 ||
        Boolean(parsed.noticeSummary?.value) ||
        Boolean(parsed.lastWorkingDay?.value));

    const nextNoticeDays = hasNoticeExtracted
      ? parsed.noticePeriodDays.value
      : profile.noticePeriodDays;
    const nextServingNotice = hasNoticeExtracted
      ? parsed.servingNotice.confidence > 0
        ? parsed.servingNotice.value
        : parsed.noticePeriodDays.value > 0
      : profile.servingNotice;
    const nextLwd =
      options.includeNoticePeriod && parsed.lastWorkingDay?.value
        ? parsed.lastWorkingDay.value
        : profile.lastWorkingDay;

    // Infer latest MNC employer if missing
    const inferredMnc =
      !profile.previousMnc && mappedExp[0]?.company ? mappedExp[0].company : profile.previousMnc;

    const payloadData: Record<string, any> = {
      skills: mergedSkills,
      experience: mergedExperience,
      education: mergedEducation,
      projects: mergedProjects,
      previousMnc: inferredMnc,
      noticePeriodDays: nextNoticeDays,
      servingNotice: nextServingNotice,
      lastWorkingDay: nextLwd,
      autofillSources: {
        ...(profile.autofillSources || {}),
        skills: 'resume',
        experience: 'resume',
        ...(options.includeSummary && parsed.headline.value ? { headline: 'resume' } : {}),
        ...(options.includeSummary && parsed.summary.value ? { summary: 'resume' } : {}),
      },
    };

    if (options.includeIdentity) {
      if (parsed.fullName.value) payloadData.fullName = parsed.fullName.value;
      if (parsed.mobile.value && (isReplace || !profile.mobile)) {
        payloadData.mobile = parsed.mobile.value;
      }
      if (parsed.city.value) payloadData.city = parsed.city.value;
    }

    if (options.includeSummary) {
      if (parsed.headline.value) payloadData.headline = parsed.headline.value;
      if (parsed.summary.value) payloadData.summary = parsed.summary.value;
      if (parsed.totalExperience.value > 0) {
        payloadData.totalExperience = parsed.totalExperience.value;
      }
    }

    if (hasNoticeExtracted) {
      payloadData.confirmAvailability = true;
    }

    try {
      const res = await callRpc<{ profile: CandidateProfile }>('profile.saveStep', {
        step: 3,
        finalize: true,
        data: payloadData,
      });
      if (hasNoticeExtracted) clearSnooze(res.profile.userId);
      setProfile(res.profile);
      pushToast({
        title: `Resume synced to profile (${mergedExperience.length} roles · ${mergedSkills.length} skills)`,
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({
        title: err?.message || 'Could not save parsed resume to profile',
        variant: 'error',
      });
    }
  };

  if (!profile) return null;

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="04"
        title="Candidate Profile"
        subtitle="Upload your resume, edit your details, or verify your layoff notice."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPreviewSample((v) => !v)}
              className="px-3.5 py-2 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {previewSample ? 'Back to My Profile' : 'Preview Example'}
            </button>
            <button
              type="button"
              onClick={() => {
                exportCandidateProfilePdf(profile);
                pushToast({
                  title: `Downloaded PDF profile for ${profile.fullName}`,
                  variant: 'success',
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF Profile
            </button>
            <button
              type="button"
              onClick={() => onLaunchBuilder(1)}
              className="px-3.5 py-2 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Re-run 3-Step Autofill
            </button>
            <button
              type="button"
              onClick={() => {
                setPreviewSample(false);
                setEditing((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] fancy-gradient-btn text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Edit3 className="w-3.5 h-3.5" />
              {editing ? 'Cancel Edit' : 'Edit Inline'}
            </button>
          </div>
        }
      />

      {previewSample && (
        <div className="rounded-[12px] border border-[var(--hg-accent)]/35 bg-[var(--hg-accent-soft)] px-4 py-3 text-xs text-[var(--hg-accent)] font-medium">
          Showing an example completed Candidate Profile so you can preview how recruiters see your page. Your saved profile is untouched.
        </div>
      )}

      <ResumeParserPanel onApplyParsed={handleApplyResumeToProfile} />

      <div className="rounded-[14px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-hidden shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--hg-band-border)] bg-[var(--hg-band)] p-6">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-full border-2 border-[var(--hg-surface)] bg-[var(--hg-surface)] overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
              {!previewSample && profile.photoDataUrl ? (
                <img src={profile.photoDataUrl} alt={profile.fullName} className="w-full h-full object-cover" />
              ) : (
                <span className="font-serif-display text-lg font-semibold text-[var(--hg-accent)]">
                  {(previewSample ? 'PN' : profile.fullName.slice(0, 2)).toUpperCase()}
                </span>
              )}
            </div>
            <div>
              <h2 className="font-serif-display text-2xl font-semibold text-[var(--hg-band-fg)]">
                {previewSample ? 'Priya Nair' : profile.fullName}
              </h2>
              <p className="text-sm text-[var(--hg-band-muted)]">
                {previewSample
                  ? 'Senior Frontend Engineer · React, TypeScript & Design Systems'
                  : profile.headline || 'No headline added yet'}
              </p>
              <p className="text-xs font-mono-tabular text-[var(--hg-band-muted)] mt-1">
                {previewSample
                  ? 'priya.nair@example.com · +91 98450 12345 · Indiranagar, Bengaluru'
                  : `${profile.email} · ${profile.mobile || 'Mobile missing'} · ${profile.city || 'City unset'}`}
              </p>
            </div>
          </div>
          <MatchRing percentage={previewSample ? 94 : profile.completeness} size={62} label="Completeness" />
        </div>
        <div className="p-6 space-y-6">

        {editing ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Mobile</label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Profile Visibility</label>
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as any)}
                  className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                >
                  <option value="public">Public to Verified Recruiters</option>
                  <option value="recruiters_only">Only Applied Jobs</option>
                  <option value="hidden">Hidden</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Headline</label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Summary</label>
                <textarea
                  rows={3}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[var(--hg-border)]">
                <div>
                  <label className="block text-xs font-semibold mb-1">Previous MNC</label>
                  <input
                    type="text"
                    value={previousMnc}
                    onChange={(e) => setPreviousMnc(e.target.value)}
                    placeholder="e.g. Microsoft, Amazon"
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Notice Period</label>
                  <select
                    value={noticePeriodDays}
                    onChange={(e) => setNoticePeriodDays(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  >
                    <option value={0}>Immediate Joiner (0 days)</option>
                    <option value={15}>15 Days</option>
                    <option value={30}>30 Days</option>
                    <option value={45}>45 Days</option>
                    <option value={60}>60 Days</option>
                    <option value={90}>90 Days</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Last Working Day</label>
                  <input
                    type="date"
                    value={lastWorkingDay}
                    onChange={(e) => setLastWorkingDay(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={isLaidOff}
                  onChange={(e) => setIsLaidOff(e.target.checked)}
                />
                Impacted by an MNC layoff
              </label>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveInline}
                  className="px-5 py-2.5 rounded-[8px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save & Confirm Weekly Availability'}
                </button>
              </div>
            </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 space-y-5">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Summary
                </h3>
                <p className="text-sm mt-1.5 leading-relaxed">
                  {previewSample
                    ? 'Product-focused frontend engineer with 5+ years building fast, accessible web apps for fintech and SaaS teams in Bengaluru. Looking for hybrid roles within a 20-minute metro ride of Indiranagar.'
                    : profile.summary || 'No summary provided yet.'}
                </p>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Skills
                </h3>
                <p className="text-sm mt-1.5">
                  {previewSample
                    ? 'React · TypeScript · Tailwind CSS · Next.js · Node.js · GraphQL · Testing Library'
                    : profile.skills.length > 0
                    ? profile.skills.join(' · ')
                    : 'None listed'}
                </p>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Employment History
                </h3>
                {previewSample ? (
                  <div className="mt-2 divide-y divide-[var(--hg-border)]">
                    <div className="py-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-[var(--hg-fg)]">
                          Senior Frontend Engineer <span className="font-normal text-[var(--hg-muted-fg)]">at Nimbus Pay</span>
                        </p>
                        <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">2023 – 2026</span>
                      </div>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5 leading-relaxed">
                        Led the merchant checkout dashboard serving 40k daily users; cut initial load time by 38%.
                      </p>
                    </div>
                    <div className="py-2.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-sm font-semibold text-[var(--hg-fg)]">
                          Software Engineer <span className="font-normal text-[var(--hg-muted-fg)]">at Asterisk Cloud</span>
                        </p>
                        <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">2020 – 2023</span>
                      </div>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5 leading-relaxed">
                        Built reusable React component primitives and automated visual regression tests.
                      </p>
                    </div>
                  </div>
                ) : profile.experience.length === 0 ? (
                  <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                    No employment history yet — upload or sync your resume above to auto-populate.
                  </p>
                ) : (
                  <div className="mt-2 divide-y divide-[var(--hg-border)]">
                    {profile.experience.map((exp) => (
                      <div key={exp.id} className="py-2.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <p className="text-sm font-semibold text-[var(--hg-fg)]">
                            {exp.role}{' '}
                            <span className="font-normal text-[var(--hg-muted-fg)]">
                              at {exp.company}
                            </span>
                          </p>
                          {exp.period && (
                            <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                              {exp.period}
                            </span>
                          )}
                        </div>
                        {exp.summary && (
                          <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5 leading-relaxed">
                            {exp.summary}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                  Projects
                </h3>
                {previewSample ? (
                  <div className="mt-2 divide-y divide-[var(--hg-border)]">
                    <div className="py-2.5">
                      <p className="text-sm font-semibold">
                        Commute Pulse Map <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">(example)</span>
                      </p>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                        Interactive transit ring visualizer built with React, SVG, and live station lookup.
                      </p>
                    </div>
                  </div>
                ) : profile.projects.length === 0 ? (
                  <p className="text-xs text-[var(--hg-muted-fg)] mt-1">No projects added yet.</p>
                ) : (
                  <div className="mt-2 divide-y divide-[var(--hg-border)]">
                    {profile.projects.map((p) => (
                      <div key={p.id} className="py-2.5">
                        <p className="text-sm font-semibold">
                          {p.title}{' '}
                          <span className="text-[11px] font-mono-tabular text-[var(--hg-accent)]">
                            ({p.source})
                          </span>
                        </p>
                        <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">{p.description}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4 border-t md:border-t-0 md:border-l border-[var(--hg-border)] pt-4 md:pt-0 md:pl-6 text-xs">
              <div>
                <span className="text-[var(--hg-muted-fg)] block">MNC Layoff Status</span>
                <span className="font-semibold text-[var(--hg-accent)]">
                  {profile.isLaidOff
                    ? profile.previousMnc
                      ? `Laid-Off · Ex-${profile.previousMnc}`
                      : 'Laid-Off MNC Talent'
                    : profile.previousMnc || 'Standard Candidate'}
                </span>
              </div>
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Notice Period &amp; LWD</span>
                <span className="font-mono-tabular text-sm font-semibold block">
                  {profile.noticePeriodDays === 0 ? 'Immediate Joiner' : `${profile.noticePeriodDays} days`}
                  {profile.servingNotice ? ' (Serving Notice)' : ''}
                </span>
                {profile.lastWorkingDay && (
                  <span className="font-mono-tabular text-[11px] text-[var(--hg-muted-fg)]">
                    Last Working Day: {profile.lastWorkingDay}
                  </span>
                )}
              </div>
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Weekly Verification</span>
                {(() => {
                  const freshness = getAvailabilityFreshness(profile);
                  return (
                    <div className="space-y-1">
                      <span className="font-mono-tabular font-semibold block">
                        {profile.availabilityConfirmedAt
                          ? `Confirmed ${new Date(profile.availabilityConfirmedAt).toLocaleDateString()}`
                          : 'Confirmation due'}
                      </span>
                      <span
                        className={`font-mono-tabular text-[11px] block ${
                          freshness.isDue ? 'text-[var(--hg-warning)] font-semibold' : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        {freshness.isDue
                          ? '7-day LWD update due now'
                          : `Next prompt in ${freshness.daysUntilNextCheckIn}d`}
                      </span>
                      {onOpenLwdModal && (
                        <button
                          type="button"
                          onClick={onOpenLwdModal}
                          className="text-[11px] font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
                        >
                          Update Last Working Day
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Compensation</span>
                <span className="font-mono-tabular text-sm font-semibold">
                  ₹{profile.currentCtc} → ₹{profile.expectedCtc} LPA
                </span>
              </div>
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Work Preferences</span>
                <span className="font-medium">
                  {profile.preferredModes.join(', ')} · {profile.preferredCities.join(', ')}
                </span>
              </div>
              <div>
                <span className="text-[var(--hg-muted-fg)] block">Visibility</span>
                <span className="font-mono-tabular font-semibold capitalize">
                  {profile.visibility.replace('_', ' ')}
                </span>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      <LayoffVerificationSection
        profile={profile}
        onProfileUpdated={(nextProfile) => setProfile(nextProfile)}
      />
    </div>
  );
}

export function SavedJobsPage({ onSelectJob }: { onSelectJob: (job: Job) => void }) {
  const { pushToast } = useToast();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await callRpc<{ jobs: Job[] }>('saved.list');
      setJobs(res.jobs);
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

  const handleUnsave = async (jobId: string) => {
    await callRpc('saved.toggle', { jobId });
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
  };

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="05"
        title="Saved Jobs"
        subtitle="Jobs you saved to review or apply later."
      />
      {loading ? (
        <SkeletonRows rows={3} />
      ) : jobs.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-10 text-center">
          <p className="font-serif-display text-lg">No saved jobs yet</p>
          <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
            Save jobs on Discover to view them here later.
          </p>
        </div>
      ) : (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] divide-y divide-[var(--hg-border)]">
          {jobs.map((j) => (
            <div key={j.id} className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  {j.companyName} · {j.locations.join(', ')} · {j.workMode}
                </p>
                <h3 className="font-serif-display text-lg font-semibold mt-0.5">{j.title}</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleUnsave(j.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[7px] soft-slate-btn text-xs font-semibold cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  Remove
                </button>
                <button
                  type="button"
                  onClick={() => onSelectJob(j)}
                  className="px-3.5 py-1.5 rounded-[7px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
                >
                  Inspect
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SupportPage() {
  const { pushToast } = useToast();
  const [queries, setQueries] = useState<SupportQuery[]>([]);
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<'account' | 'posting' | 'billing' | 'technical' | 'other'>('technical');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    try {
      const res = await callRpc<{ queries: SupportQuery[] }>('queries.list');
      setQueries(res.queries);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setSubmitting(true);
    try {
      const res = await callRpc<{ query: SupportQuery }>('queries.create', {
        subject,
        category,
        message,
      });
      setQueries((prev) => [res.query, ...prev]);
      setSubject('');
      setMessage('');
      pushToast({ title: 'Support ticket submitted', variant: 'success' });
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <SectionHeader
        index="06"
        title="Support"
        subtitle="Need help? Send a quick message to our team."
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4 h-fit"
        >
          <h3 className="font-serif-display text-lg font-semibold">Open New Ticket</h3>
          <div>
            <label className="block text-xs font-semibold mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as any)}
              className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            >
              <option value="technical">Technical Issue</option>
              <option value="account">Account & Profile</option>
              <option value="posting">Job Posting & Consent</option>
              <option value="billing">Premium Credits</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of request..."
              className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Details</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe what happened or what allocation you need..."
              className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            {submitting ? 'Submitting...' : 'Submit Ticket'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] divide-y divide-[var(--hg-border)]">
          {queries.length === 0 ? (
            <div className="p-8 text-center text-xs text-[var(--hg-muted-fg)]">
              No support tickets filed yet.
            </div>
          ) : (
            queries.map((q) => (
              <div key={q.id} className="p-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular uppercase text-[var(--hg-accent)]">
                    {q.category} · {q.status}
                  </span>
                  <span className="text-xs text-[var(--hg-muted-fg)]">
                    {new Date(q.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <h4 className="font-serif-display text-base font-semibold">{q.subject}</h4>
                <p className="text-xs text-[var(--hg-muted-fg)]">{q.message}</p>
                {q.adminReply && (
                  <div className="mt-2 p-3 rounded-[6px] bg-[var(--hg-muted)] text-xs flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[var(--hg-success)] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold block">Admin Response:</span>
                      <span>{q.adminReply}</span>
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
