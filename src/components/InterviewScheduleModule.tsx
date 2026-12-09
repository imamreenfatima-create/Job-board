import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Trash2,
  Video,
  XCircle,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import { InterviewFeedbackSummaryCard } from './InterviewFeedbackModal';
import type { Application, Interview, InterviewFormat, InterviewSlot } from '../types';

export function isSafeHttpUrl(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function formatSlotDisplay(slot: InterviewSlot): { dateStr: string; timeStr: string } {
  const start = new Date(slot.startIso);
  const end = new Date(slot.endIso);
  const dateStr = start.toLocaleDateString('en-IN', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeOpts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };
  const timeStr = `${start.toLocaleTimeString('en-IN', timeOpts)} – ${end.toLocaleTimeString(
    'en-IN',
    timeOpts
  )}`;
  return { dateStr, timeStr };
}

interface EditableSlotRow {
  id: string;
  date: string;
  startTime: string;
}

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toLocalTimeStr(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${min}`;
}

function buildDefaultSlotRows(
  existing?: InterviewSlot[],
  initialSlot?: { date: string; startTime: string } | null
): EditableSlotRow[] {
  if (existing && existing.length > 0) {
    return existing.map((s) => {
      const d = new Date(s.startIso);
      return {
        id: s.id,
        date: toLocalDateStr(d),
        startTime: toLocalTimeStr(d),
      };
    });
  }
  if (initialSlot?.date && initialSlot?.startTime) {
    return [
      {
        id: `slot_new_${Date.now()}_0`,
        date: initialSlot.date,
        startTime: initialSlot.startTime,
      },
    ];
  }
  const rows: EditableSlotRow[] = [];
  const base = new Date();
  let added = 0;
  let offset = 1;
  while (added < 3 && offset < 10) {
    const candidate = new Date(base.getTime() + offset * 86400 * 1000);
    const day = candidate.getDay();
    if (day !== 0 && day !== 6) {
      rows.push({
        id: `slot_new_${Date.now()}_${added}`,
        date: toLocalDateStr(candidate),
        startTime: added === 1 ? '15:00' : '11:00',
      });
      added++;
    }
    offset++;
  }
  return rows;
}

const ROUND_PRESETS = [
  'Introductory Recruiter Screen',
  'Technical Architecture Round',
  'System Design Panel',
  'Hiring Manager Deep-Dive',
  'Final Culture & Leadership Chat',
];

export function InterviewStatusBadge({ status }: { status: Interview['status'] }) {
  const map: Record<
    Interview['status'],
    { label: string; cls: string }
  > = {
    proposed: {
      label: 'Awaiting Candidate',
      cls: 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)]',
    },
    availability_submitted: {
      label: 'Availability Received',
      cls: 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)]',
    },
    confirmed: {
      label: 'Confirmed',
      cls: 'border-[var(--hg-success)] bg-[var(--hg-success-soft)] text-[var(--hg-success)]',
    },
    cancelled: {
      label: 'Cancelled',
      cls: 'border-[var(--hg-border)] bg-[var(--hg-muted)] text-[var(--hg-muted-fg)] line-through',
    },
    completed: {
      label: 'Completed',
      cls: 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)]',
    },
  };
  const cfg = map[status] || map.proposed;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-1 rounded-[3px] border text-[11px] font-semibold whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export function ProposeInterviewModal({
  open,
  onClose,
  applications,
  initialApplicationId,
  initialSlot,
  editingInterview,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  applications: Application[];
  initialApplicationId?: string;
  initialSlot?: { date: string; startTime: string } | null;
  editingInterview?: Interview | null;
  onSaved: () => Promise<void> | void;
}) {
  const { pushToast } = useToast();
  const [applicationId, setApplicationId] = useState(
    editingInterview?.applicationId || initialApplicationId || applications[0]?.id || ''
  );
  const [roundTitle, setRoundTitle] = useState(
    editingInterview?.roundTitle || 'Technical Architecture Round'
  );
  const [format, setFormat] = useState<InterviewFormat>(editingInterview?.format || 'video');
  const [durationMinutes, setDurationMinutes] = useState<number>(
    editingInterview?.durationMinutes || 45
  );
  const [timezone, setTimezone] = useState(
    editingInterview?.timezone || 'Asia/Kolkata (IST)'
  );
  const [meetingLink, setMeetingLink] = useState(
    editingInterview?.meetingLink || 'https://meet.kestrel.example.com/interview-room'
  );
  const [location, setLocation] = useState(
    editingInterview?.location || 'Kestrel Labs HQ, Indiranagar, Bengaluru'
  );
  const [notes, setNotes] = useState(editingInterview?.notes || '');
  const [slotRows, setSlotRows] = useState<EditableSlotRow[]>(() =>
    buildDefaultSlotRows(editingInterview?.proposedSlots, initialSlot)
  );
  const [moveToInterviewStage, setMoveToInterviewStage] = useState(true);
  const [notifyInThread, setNotifyInThread] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setApplicationId(
      editingInterview?.applicationId || initialApplicationId || applications[0]?.id || ''
    );
    setRoundTitle(editingInterview?.roundTitle || 'Technical Architecture Round');
    setFormat(editingInterview?.format || 'video');
    setDurationMinutes(editingInterview?.durationMinutes || 45);
    setTimezone(editingInterview?.timezone || 'Asia/Kolkata (IST)');
    setMeetingLink(
      editingInterview?.meetingLink || 'https://meet.kestrel.example.com/interview-room'
    );
    setLocation(editingInterview?.location || 'Kestrel Labs HQ, Indiranagar, Bengaluru');
    setNotes(editingInterview?.notes || '');
    setSlotRows(buildDefaultSlotRows(editingInterview?.proposedSlots, initialSlot));
  }, [open, initialApplicationId, initialSlot, editingInterview, applications]);

  if (!open) return null;

  const selectedApp = applications.find((a) => a.id === applicationId);

  const addSlotRow = () => {
    const last = slotRows[slotRows.length - 1];
    const baseDate = last?.date ? new Date(`${last.date}T12:00:00`) : new Date();
    const nextDate = new Date(baseDate.getTime() + 86400 * 1000);
    setSlotRows((prev) => [
      ...prev,
      {
        id: `slot_new_${Date.now()}_${prev.length}`,
        date: toLocalDateStr(nextDate),
        startTime: '11:00',
      },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicationId) {
      pushToast({ title: 'Select an applicant first.', variant: 'error' });
      return;
    }
    if (!roundTitle.trim()) {
      pushToast({ title: 'Please enter an interview round title.', variant: 'error' });
      return;
    }
    if (format === 'video' && meetingLink.trim() && !isSafeHttpUrl(meetingLink.trim())) {
      pushToast({
        title: 'Meeting link must start with https:// or http://',
        variant: 'error',
      });
      return;
    }

    const proposedSlots: InterviewSlot[] = [];
    for (const row of slotRows) {
      if (!row.date || !row.startTime) continue;
      const start = new Date(`${row.date}T${row.startTime}:00`);
      if (Number.isNaN(start.getTime())) continue;
      const end = new Date(start.getTime() + durationMinutes * 60 * 1000);
      proposedSlots.push({
        id: row.id,
        startIso: start.toISOString(),
        endIso: end.toISOString(),
      });
    }

    if (proposedSlots.length === 0) {
      pushToast({ title: 'Add at least one valid interview time slot.', variant: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      await callRpc('interviews.propose', {
        interviewId: editingInterview?.id,
        applicationId,
        roundTitle: roundTitle.trim(),
        format,
        durationMinutes,
        timezone,
        meetingLink: format === 'video' ? meetingLink.trim() : undefined,
        location: format === 'onsite' ? location.trim() : undefined,
        notes: notes.trim(),
        proposedSlots,
        moveToInterviewStage,
        notifyInThread,
      });
      pushToast({
        title: editingInterview
          ? 'Interview proposal updated & candidate notified'
          : 'Interview slots proposed & candidate notified',
        variant: 'success',
      });
      await onSaved();
      onClose();
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-5 shadow-float">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--hg-border)] pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--hg-accent)] flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5" />
              {editingInterview ? 'Update Proposed Times' : 'Propose Interview Times'}
            </p>
            <h3 className="font-serif-display text-2xl font-semibold mt-0.5">
              {selectedApp?.candidateProfile?.fullName || 'Schedule Candidate Interview'}
            </h3>
            {selectedApp?.job?.title && (
              <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                Mandate: {selectedApp.job.title}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs cursor-pointer"
          >
            Close
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!initialApplicationId && !editingInterview && (
            <div>
              <label className="block text-xs font-semibold mb-1">Applicant</label>
              <select
                value={applicationId}
                onChange={(e) => setApplicationId(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              >
                {applications.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.candidateProfile?.fullName || 'Candidate'} — {a.job?.title || 'Role'} (
                    {a.stage})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1">Interview Round Title</label>
            <input
              type="text"
              required
              value={roundTitle}
              onChange={(e) => setRoundTitle(e.target.value)}
              placeholder="e.g. Technical Architecture Round"
              className="w-full px-3 py-2 text-sm rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {ROUND_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRoundTitle(preset)}
                  className={`px-2 py-1 text-[11px] rounded-[3px] border cursor-pointer ${
                    roundTitle === preset
                      ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)] text-[var(--hg-accent)] font-semibold'
                      : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)]'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Format</label>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as InterviewFormat)}
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              >
                <option value="video">Video Call</option>
                <option value="phone">Phone Screen</option>
                <option value="onsite">On-site Panel</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Duration</label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              >
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
                <option value={90}>90 minutes</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              >
                <option value="Asia/Kolkata (IST)">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="Europe/London (GMT)">Europe/London (GMT)</option>
                <option value="America/New_York (EST)">America/New_York (EST)</option>
                <option value="Asia/Singapore (SGT)">Asia/Singapore (SGT)</option>
              </select>
            </div>
          </div>

          {format === 'video' && (
            <div>
              <label className="block text-xs font-semibold mb-1">Video Meeting Link (https://)</label>
              <input
                type="url"
                value={meetingLink}
                onChange={(e) => setMeetingLink(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
          )}

          {format === 'onsite' && (
            <div>
              <label className="block text-xs font-semibold mb-1">Office Address / Room</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Office floor, street, city"
                className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
              />
            </div>
          )}

          <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold">Proposed Time Slots ({slotRows.length})</p>
                <p className="text-[11px] text-[var(--hg-muted-fg)]">
                  Offer 2–4 time options so the candidate can mark all slots that fit their calendar.
                </p>
              </div>
              <button
                type="button"
                onClick={addSlotRow}
                disabled={slotRows.length >= 8}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Slot
              </button>
            </div>

            <div className="space-y-2">
              {slotRows.map((row, idx) => {
                const startPreview =
                  row.date && row.startTime ? new Date(`${row.date}T${row.startTime}:00`) : null;
                const endPreview =
                  startPreview && !Number.isNaN(startPreview.getTime())
                    ? new Date(startPreview.getTime() + durationMinutes * 60 * 1000)
                    : null;
                return (
                  <div
                    key={row.id}
                    className="grid grid-cols-1 sm:grid-cols-[1fr_130px_1fr_auto] items-center gap-2 p-2 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
                  >
                    <input
                      aria-label={`Slot ${idx + 1} date`}
                      type="date"
                      value={row.date}
                      onChange={(e) =>
                        setSlotRows((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, date: e.target.value } : r))
                        )
                      }
                      className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                    <input
                      aria-label={`Slot ${idx + 1} start time`}
                      type="time"
                      value={row.startTime}
                      onChange={(e) =>
                        setSlotRows((prev) =>
                          prev.map((r) =>
                            r.id === row.id ? { ...r, startTime: e.target.value } : r
                          )
                        )
                      }
                      className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                    <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] truncate">
                      {endPreview
                        ? `Ends ${endPreview.toLocaleTimeString('en-IN', {
                            hour: 'numeric',
                            minute: '2-digit',
                          })}`
                        : 'Select date & time'}
                    </span>
                    <button
                      type="button"
                      disabled={slotRows.length <= 1}
                      onClick={() =>
                        setSlotRows((prev) => prev.filter((r) => r.id !== row.id))
                      }
                      className="p-1.5 rounded-[3px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer disabled:opacity-40"
                      aria-label="Remove slot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Panel & Preparation Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Interviewer names, topics covered, portfolio instructions..."
              className="w-full px-3 py-2 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-[var(--hg-border)]">
            <div className="space-y-1.5 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={moveToInterviewStage}
                  onChange={(e) => setMoveToInterviewStage(e.target.checked)}
                />
                <span>Move applicant stage to Interview automatically</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyInThread}
                  onChange={(e) => setNotifyInThread(e.target.checked)}
                />
                <span>Send slot invitation in Quick Inbox thread</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <CalendarCheck2 className="w-4 h-4" />
              {submitting
                ? 'Sending Invitation...'
                : editingInterview
                ? 'Update Proposed Times'
                : 'Send Interview Proposal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function InterviewScheduleBoard({
  interviews,
  applications,
  onRefresh,
  onOpenProposeNew,
  onEditProposal,
  onLogFeedback,
  onMessageCandidate,
}: {
  interviews: Interview[];
  applications: Application[];
  onRefresh: () => Promise<void>;
  onOpenProposeNew: () => void;
  onEditProposal: (interview: Interview) => void;
  onLogFeedback?: (interview: Interview) => void;
  onMessageCandidate: (jobId: string, candidateId: string) => void;
}) {
  const { pushToast } = useToast();
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'availability_submitted' | 'proposed' | 'confirmed' | 'cancelled'
  >('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = {
    all: interviews.length,
    availability_submitted: interviews.filter((i) => i.status === 'availability_submitted').length,
    proposed: interviews.filter((i) => i.status === 'proposed').length,
    confirmed: interviews.filter((i) => i.status === 'confirmed').length,
    cancelled: interviews.filter((i) => i.status === 'cancelled').length,
  };

  const visible = interviews.filter((i) =>
    statusFilter === 'all' ? true : i.status === statusFilter
  );

  const handleConfirmSlot = async (interviewId: string, slotId: string) => {
    setBusyId(`${interviewId}:${slotId}`);
    try {
      await callRpc('interviews.confirm', { interviewId, slotId });
      pushToast({ title: 'Interview slot confirmed & candidate notified', variant: 'success' });
      await onRefresh();
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (interviewId: string) => {
    setBusyId(`${interviewId}:cancel`);
    try {
      await callRpc('interviews.cancel', { interviewId });
      pushToast({ title: 'Interview schedule cancelled', variant: 'info' });
      await onRefresh();
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[var(--hg-muted-fg)]">
            Active Schedules
          </p>
          <p className="font-mono-tabular text-2xl font-semibold mt-1">
            {interviews.filter((i) => i.status !== 'cancelled').length}
          </p>
        </div>
        <div className="rounded-[10px] border border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]/50 p-4">
          <p className="text-[11px] uppercase tracking-wider text-[var(--hg-accent)] font-semibold">
            Ready to Confirm
          </p>
          <p className="font-mono-tabular text-2xl font-semibold mt-1 text-[var(--hg-accent)]">
            {counts.availability_submitted}
          </p>
        </div>
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[var(--hg-muted-fg)]">
            Awaiting Candidate
          </p>
          <p className="font-mono-tabular text-2xl font-semibold mt-1">{counts.proposed}</p>
        </div>
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[var(--hg-success)] font-semibold">
            Confirmed Upcoming
          </p>
          <p className="font-mono-tabular text-2xl font-semibold mt-1">{counts.confirmed}</p>
        </div>
      </div>

      {/* Filter Bar + Propose CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All (${counts.all})`],
              ['availability_submitted', `Availability Received (${counts.availability_submitted})`],
              ['proposed', `Awaiting Candidate (${counts.proposed})`],
              ['confirmed', `Confirmed (${counts.confirmed})`],
              ['cancelled', `Cancelled (${counts.cancelled})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 text-xs rounded-[3px] border cursor-pointer transition-colors ${
                statusFilter === key
                  ? 'border-[var(--hg-primary)] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] font-semibold'
                  : 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={applications.length === 0}
          onClick={onOpenProposeNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          Propose Interview Times
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-10 text-center space-y-2">
          <Calendar className="w-7 h-7 mx-auto text-[var(--hg-muted-fg)]" />
          <p className="font-serif-display text-lg">No interview proposals in this view</p>
          <p className="text-xs text-[var(--hg-muted-fg)]">
            Propose interview times for any applicant to track their calendar availability and confirm a slot.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visible.map((iv) => {
            const availSet = new Set(iv.candidateAvailableSlotIds);
            const hasResponded =
              iv.status === 'availability_submitted' ||
              iv.status === 'confirmed' ||
              iv.candidateAvailableSlotIds.length > 0 ||
              iv.candidatePreferredSlots.length > 0 ||
              Boolean(iv.candidateAvailabilityNote);

            return (
              <div
                key={iv.id}
                className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-serif-display text-lg font-semibold">
                          {iv.candidateName || 'Candidate'}
                        </h3>
                        <InterviewStatusBadge status={iv.status} />
                      </div>
                      <p className="text-xs font-semibold text-[var(--hg-fg)] mt-1">
                        {iv.roundTitle}
                      </p>
                      <p className="text-xs text-[var(--hg-muted-fg)]">{iv.jobTitle}</p>
                    </div>
                    <div className="text-right text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] shrink-0 space-y-0.5">
                      <span className="inline-flex items-center gap-1 capitalize">
                        {iv.format === 'video' ? (
                          <Video className="w-3 h-3" />
                        ) : iv.format === 'phone' ? (
                          <Phone className="w-3 h-3" />
                        ) : (
                          <MapPin className="w-3 h-3" />
                        )}
                        {iv.format} · {iv.durationMinutes}m
                      </span>
                      <p>{iv.timezone}</p>
                    </div>
                  </div>

                  {/* Confirmed Slot Highlight */}
                  {iv.confirmedSlot && iv.status === 'confirmed' && (
                    <div className="rounded-[6px] border border-[var(--hg-success)] bg-[var(--hg-success-soft)] p-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs text-[var(--hg-success)] font-semibold">
                        <CalendarCheck2 className="w-4 h-4 shrink-0" />
                        <span>
                          Confirmed: {formatSlotDisplay(iv.confirmedSlot).dateStr} ·{' '}
                          {formatSlotDisplay(iv.confirmedSlot).timeStr}
                        </span>
                      </div>
                      {iv.format === 'video' && isSafeHttpUrl(iv.meetingLink) && (
                        <a
                          href={iv.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hg-accent)] hover:underline"
                        >
                          Join Room
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {iv.format === 'onsite' && iv.location && (
                        <span className="text-[11px] text-[var(--hg-fg)]">{iv.location}</span>
                      )}
                    </div>
                  )}

                  {/* Proposed Slots & Availability Tracking Matrix */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hg-muted-fg)]">
                      Proposed Slots & Candidate Availability
                    </p>
                    <div className="space-y-1.5">
                      {iv.proposedSlots.map((slot) => {
                        const { dateStr, timeStr } = formatSlotDisplay(slot);
                        const isAvail = availSet.has(slot.id);
                        const isConfirmed = iv.confirmedSlot?.id === slot.id;
                        return (
                          <div
                            key={slot.id}
                            className={`flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-[6px] border text-xs ${
                              isConfirmed
                                ? 'border-[var(--hg-success)] bg-[var(--hg-success-soft)]/50'
                                : isAvail
                                ? 'border-[var(--hg-accent)]/60 bg-[var(--hg-accent-soft)]/40'
                                : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <Clock className="w-3.5 h-3.5 text-[var(--hg-muted-fg)] shrink-0" />
                              <div>
                                <span className="font-semibold">{dateStr}</span>
                                <span className="ml-2 font-mono-tabular text-[var(--hg-muted-fg)]">
                                  {timeStr}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {isConfirmed ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hg-success)]">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Confirmed
                                </span>
                              ) : isAvail ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hg-success)]">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Available
                                </span>
                              ) : hasResponded ? (
                                <span className="text-[11px] text-[var(--hg-muted-fg)]">
                                  Unavailable
                                </span>
                              ) : (
                                <span className="text-[11px] text-[var(--hg-muted-fg)]">
                                  Awaiting response
                                </span>
                              )}
                              {iv.status !== 'cancelled' && !isConfirmed && (
                                <button
                                  type="button"
                                  disabled={busyId === `${iv.id}:${slot.id}`}
                                  onClick={() => handleConfirmSlot(iv.id, slot.id)}
                                  className={`px-2.5 py-1 rounded-[3px] text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                                    isAvail
                                      ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)]'
                                      : 'border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)]'
                                  }`}
                                >
                                  {busyId === `${iv.id}:${slot.id}` ? 'Confirming...' : 'Confirm'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Candidate Counter-Proposed Windows */}
                  {iv.candidatePreferredSlots.length > 0 && (
                    <div className="rounded-[6px] border border-[var(--hg-accent)]/50 bg-[var(--hg-accent-soft)]/30 p-3 space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hg-accent)]">
                        Candidate Counter-Proposed Availability
                      </p>
                      {iv.candidatePreferredSlots.map((slot) => {
                        const { dateStr, timeStr } = formatSlotDisplay(slot);
                        const isConfirmed = iv.confirmedSlot?.id === slot.id;
                        return (
                          <div
                            key={slot.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <span>
                              <strong>{dateStr}</strong>{' '}
                              <span className="font-mono-tabular text-[var(--hg-muted-fg)]">
                                {timeStr}
                              </span>
                            </span>
                            {iv.status !== 'cancelled' && !isConfirmed && (
                              <button
                                type="button"
                                disabled={busyId === `${iv.id}:${slot.id}`}
                                onClick={() => handleConfirmSlot(iv.id, slot.id)}
                                className="px-2.5 py-1 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Confirm Candidate Slot
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {iv.candidateAvailabilityNote && (
                    <p className="text-xs text-[var(--hg-fg)] bg-[var(--hg-bg)] p-2.5 rounded-[6px] border border-[var(--hg-border)]">
                      <span className="font-semibold text-[var(--hg-muted-fg)]">
                        Candidate note:{' '}
                      </span>
                      {iv.candidateAvailabilityNote}
                    </p>
                  )}

                  {iv.feedback && (
                    <InterviewFeedbackSummaryCard
                      feedback={iv.feedback}
                      onEdit={onLogFeedback ? () => onLogFeedback(iv) : undefined}
                    />
                  )}
                </div>

                {/* Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--hg-border)]">
                  <div className="flex flex-wrap items-center gap-2">
                    {iv.status !== 'cancelled' && onLogFeedback && (
                      <button
                        type="button"
                        onClick={() => onLogFeedback(iv)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        {iv.feedback ? 'Edit Feedback' : 'Log Feedback'}
                      </button>
                    )}
                    {iv.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => onEditProposal(iv)}
                        className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer hover:border-[var(--hg-accent)] whitespace-nowrap"
                      >
                        Propose New Times
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onMessageCandidate(iv.jobId, iv.candidateId)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer hover:border-[var(--hg-accent)] whitespace-nowrap"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Message
                    </button>
                  </div>
                  {iv.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={busyId === `${iv.id}:cancel`}
                      onClick={() => handleCancel(iv.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[3px] text-xs text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
