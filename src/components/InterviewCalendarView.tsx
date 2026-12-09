import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  ExternalLink,
  GripVertical,
  MapPin,
  MessageSquare,
  Phone,
  Plus,
  Search,
  UserCheck,
  Video,
  XCircle,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { callRpc } from '../lib/api';
import {
  formatSlotDisplay,
  InterviewStatusBadge,
  isSafeHttpUrl,
} from './InterviewScheduleModule';
import type { Application, Interview, InterviewFormat, InterviewSlot } from '../types';

type DragPayload =
  | {
      kind: 'candidate';
      applicationId: string;
      candidateName: string;
    }
  | {
      kind: 'slot';
      interviewId: string;
      slotId: string;
      durationMinutes: number;
      candidateName: string;
    };

interface CalendarEventItem {
  key: string;
  interview: Interview;
  slot: InterviewSlot;
  state: 'confirmed' | 'available' | 'proposed' | 'counter';
  dateKey: string;
  hour: number;
  minute: number;
}

const ROUND_PRESETS = [
  'Technical Architecture Round',
  'Introductory Recruiter Screen',
  'System Design Panel',
  'Hiring Manager Deep-Dive',
  'Final Culture & Leadership Chat',
];

function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 = Sun, 1 = Mon ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatHourLabel(hour: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${suffix}`;
}

function formatTimeCompact(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
}

export function InterviewCalendarView({
  interviews,
  applications,
  onRefresh,
  onOpenProposeNew,
  onEditProposal,
  onLogFeedback,
  onInspectApplication,
  onMessageCandidate,
}: {
  interviews: Interview[];
  applications: Application[];
  onRefresh: () => Promise<void>;
  onOpenProposeNew: (
    applicationId?: string,
    initialSlot?: { date: string; startTime: string }
  ) => void;
  onEditProposal: (interview: Interview) => void;
  onLogFeedback?: (interview: Interview) => void;
  onInspectApplication: (application: Application) => void;
  onMessageCandidate: (jobId: string, candidateId: string) => void;
}) {
  const { pushToast } = useToast();

  // Week navigation state (starts on Monday of current week)
  const [weekStart, setWeekStart] = useState<Date>(() => getMondayOfWeek(new Date()));

  // Quick-drop defaults used when dropping a shortlisted candidate onto an empty calendar slot
  const [quickRound, setQuickRound] = useState<string>('Technical Architecture Round');
  const [quickFormat, setQuickFormat] = useState<InterviewFormat>('video');
  const [quickDuration, setQuickDuration] = useState<number>(45);
  const [autoMoveToInterview, setAutoMoveToInterview] = useState<boolean>(true);

  // Candidate rail filtering
  const [railFilter, setRailFilter] = useState<'ready' | 'shortlisted' | 'all'>('ready');
  const [candidateSearch, setCandidateSearch] = useState<string>('');

  // Drag-and-drop interaction state
  const [dragPayload, setDragPayload] = useState<DragPayload | null>(null);
  const [hoverCellKey, setHoverCellKey] = useState<string | null>(null);
  const [savingCellKey, setSavingCellKey] = useState<string | null>(null);

  // Selected slot quick-inspector modal
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const todayKey = toDateKey(new Date());

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + i);
      return d;
    });
  }, [weekStart]);

  const weekRangeLabel = useMemo(() => {
    const start = weekDays[0];
    const end = weekDays[6];
    const sameMonth = start.getMonth() === end.getMonth();
    const startStr = start.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: sameMonth ? undefined : 'short',
    });
    const endStr = end.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return `${startStr} – ${endStr}`;
  }, [weekDays]);

  // Flatten active interviews into calendar events
  const calendarEvents = useMemo(() => {
    const items: CalendarEventItem[] = [];
    for (const iv of interviews) {
      if (iv.status === 'cancelled') continue;

      if (
        (iv.status === 'confirmed' || iv.status === 'completed') &&
        iv.confirmedSlot
      ) {
        const d = new Date(iv.confirmedSlot.startIso);
        if (!Number.isNaN(d.getTime())) {
          items.push({
            key: `${iv.id}:${iv.confirmedSlot.id}:confirmed`,
            interview: iv,
            slot: iv.confirmedSlot,
            state: 'confirmed',
            dateKey: toDateKey(d),
            hour: d.getHours(),
            minute: d.getMinutes(),
          });
        }
        continue;
      }

      const availSet = new Set(iv.candidateAvailableSlotIds);
      for (const slot of iv.proposedSlots) {
        const d = new Date(slot.startIso);
        if (Number.isNaN(d.getTime())) continue;
        items.push({
          key: `${iv.id}:${slot.id}`,
          interview: iv,
          slot,
          state: availSet.has(slot.id) ? 'available' : 'proposed',
          dateKey: toDateKey(d),
          hour: d.getHours(),
          minute: d.getMinutes(),
        });
      }

      for (const slot of iv.candidatePreferredSlots) {
        const d = new Date(slot.startIso);
        if (Number.isNaN(d.getTime())) continue;
        items.push({
          key: `${iv.id}:${slot.id}:counter`,
          interview: iv,
          slot,
          state: 'counter',
          dateKey: toDateKey(d),
          hour: d.getHours(),
          minute: d.getMinutes(),
        });
      }
    }
    items.sort((a, b) => a.slot.startIso.localeCompare(b.slot.startIso));
    return items;
  }, [interviews]);

  // Dynamic visible hours (always covers at least 09:00..19:00 and expands if any slot falls outside)
  const visibleHours = useMemo(() => {
    let minH = 9;
    let maxH = 19;
    for (const ev of calendarEvents) {
      if (ev.hour < minH) minH = ev.hour;
      if (ev.hour > maxH) maxH = ev.hour;
    }
    const list: number[] = [];
    for (let h = minH; h <= maxH; h++) {
      list.push(h);
    }
    return list;
  }, [calendarEvents]);

  // Group events by `${dateKey}:${hour}`
  const eventsByCell = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of calendarEvents) {
      const k = `${ev.dateKey}:${ev.hour}`;
      const existing = map.get(k) || [];
      existing.push(ev);
      map.set(k, existing);
    }
    return map;
  }, [calendarEvents]);

  // Candidate rail filtering & counts
  const railCounts = useMemo(() => {
    const shortlisted = applications.filter((a) => a.stage === 'shortlisted').length;
    const ready = applications.filter(
      (a) => a.stage === 'shortlisted' || a.stage === 'interview'
    ).length;
    const all = applications.filter((a) => a.stage !== 'rejected' && a.stage !== 'hired').length;
    return { shortlisted, ready, all };
  }, [applications]);

  const railCandidates = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    const base = applications.filter((a) => {
      if (railFilter === 'shortlisted') return a.stage === 'shortlisted';
      if (railFilter === 'ready') return a.stage === 'shortlisted' || a.stage === 'interview';
      return a.stage !== 'rejected' && a.stage !== 'hired';
    });
    const filtered = q
      ? base.filter(
          (a) =>
            (a.candidateProfile?.fullName || '').toLowerCase().includes(q) ||
            (a.job?.title || '').toLowerCase().includes(q)
        )
      : base;

    // Sort shortlisted candidates without interviews first so recruiters see unscheduled shortlisted talent immediately
    return [...filtered].sort((a, b) => {
      const aShort = a.stage === 'shortlisted' ? 0 : 1;
      const bShort = b.stage === 'shortlisted' ? 0 : 1;
      if (aShort !== bShort) return aShort - bShort;
      const aActiveIv = (a.interviews || []).some((iv) => iv.status !== 'cancelled') ? 1 : 0;
      const bActiveIv = (b.interviews || []).some((iv) => iv.status !== 'cancelled') ? 1 : 0;
      if (aActiveIv !== bActiveIv) return aActiveIv - bActiveIv;
      return (b.appliedMatchScore ?? 0) - (a.appliedMatchScore ?? 0);
    });
  }, [applications, railFilter, candidateSearch]);

  const weekSummary = useMemo(() => {
    const weekDateKeys = new Set(weekDays.map(toDateKey));
    const inWeek = calendarEvents.filter((ev) => weekDateKeys.has(ev.dateKey));
    return {
      confirmed: inWeek.filter((e) => e.state === 'confirmed').length,
      available: inWeek.filter((e) => e.state === 'available' || e.state === 'counter').length,
      proposed: inWeek.filter((e) => e.state === 'proposed').length,
    };
  }, [weekDays, calendarEvents]);

  const shiftWeek = (deltaWeeks: number) => {
    setWeekStart((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + deltaWeeks * 7);
      return next;
    });
  };

  const handleDropOnCell = async (e: React.DragEvent, dateKey: string, hour: number) => {
    e.preventDefault();
    setHoverCellKey(null);

    let payload: DragPayload | null = dragPayload;
    try {
      const raw = e.dataTransfer.getData('application/json');
      if (raw) payload = JSON.parse(raw) as DragPayload;
    } catch {
      // Fallback to React state dragPayload
    }
    setDragPayload(null);
    if (!payload) return;

    const cellKey = `${dateKey}:${hour}`;
    const startStr = `${String(hour).padStart(2, '0')}:00`;
    const startDate = new Date(`${dateKey}T${startStr}:00`);
    if (Number.isNaN(startDate.getTime())) return;

    setSavingCellKey(cellKey);
    try {
      if (payload.kind === 'candidate') {
        const app = applications.find((a) => a.id === payload.applicationId);
        if (!app) return;

        // Check if this candidate already has an active non-confirmed proposal we can append a slot to
        const existingProposal = interviews.find(
          (iv) =>
            iv.applicationId === app.id &&
            (iv.status === 'proposed' || iv.status === 'availability_submitted')
        );

        const duration = existingProposal ? existingProposal.durationMinutes : quickDuration;
        const endDate = new Date(startDate.getTime() + duration * 60 * 1000);
        const newSlot: InterviewSlot = {
          id: `slot_cal_${Date.now()}`,
          startIso: startDate.toISOString(),
          endIso: endDate.toISOString(),
        };

        if (existingProposal) {
          if (existingProposal.proposedSlots.length >= 8) {
            pushToast({
              title: 'Maximum 8 proposed slots reached for this round. Edit or confirm an existing slot.',
              variant: 'error',
            });
            return;
          }
          await callRpc('interviews.propose', {
            interviewId: existingProposal.id,
            applicationId: app.id,
            roundTitle: existingProposal.roundTitle,
            format: existingProposal.format,
            durationMinutes: existingProposal.durationMinutes,
            timezone: existingProposal.timezone,
            meetingLink: existingProposal.meetingLink,
            location: existingProposal.location,
            notes: existingProposal.notes,
            proposedSlots: [...existingProposal.proposedSlots, newSlot],
            moveToInterviewStage: autoMoveToInterview,
            notifyInThread: false,
          });
          pushToast({
            title: `Added ${formatHourLabel(hour)} slot to ${app.candidateProfile?.fullName || 'candidate'}'s proposal`,
            variant: 'success',
          });
        } else {
          await callRpc('interviews.propose', {
            applicationId: app.id,
            roundTitle: quickRound,
            format: quickFormat,
            durationMinutes: quickDuration,
            timezone: 'Asia/Kolkata (IST)',
            meetingLink:
              quickFormat === 'video'
                ? 'https://meet.kestrel.example.com/interview-room'
                : undefined,
            location:
              quickFormat === 'onsite' ? 'Kestrel Labs HQ, Indiranagar, Bengaluru' : undefined,
            notes: '',
            proposedSlots: [newSlot],
            moveToInterviewStage: autoMoveToInterview,
            notifyInThread: true,
          });
          pushToast({
            title: `Proposed ${quickRound} for ${app.candidateProfile?.fullName || 'candidate'} at ${formatHourLabel(hour)}`,
            variant: 'success',
          });
        }
        await onRefresh();
      } else if (payload.kind === 'slot') {
        await callRpc('interviews.moveSlot', {
          interviewId: payload.interviewId,
          slotId: payload.slotId,
          newStartIso: startDate.toISOString(),
          durationMinutes: payload.durationMinutes,
        });
        pushToast({
          title: `Rescheduled ${payload.candidateName} to ${startDate.toLocaleDateString('en-IN', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          })} · ${formatHourLabel(hour)}`,
          variant: 'success',
        });
        await onRefresh();
      }
    } catch (err: any) {
      pushToast({ title: err.message || 'Could not update schedule', variant: 'error' });
    } finally {
      setSavingCellKey(null);
    }
  };

  const handleConfirmSelected = async () => {
    if (!selectedEvent) return;
    setActionBusy('confirm');
    try {
      await callRpc('interviews.confirm', {
        interviewId: selectedEvent.interview.id,
        slotId: selectedEvent.slot.id,
      });
      pushToast({ title: 'Interview slot confirmed & candidate notified', variant: 'success' });
      setSelectedEvent(null);
      await onRefresh();
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setActionBusy(null);
    }
  };

  const handleCancelSelected = async () => {
    if (!selectedEvent) return;
    setActionBusy('cancel');
    try {
      await callRpc('interviews.cancel', { interviewId: selectedEvent.interview.id });
      pushToast({ title: 'Interview cancelled', variant: 'info' });
      setSelectedEvent(null);
      await onRefresh();
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setActionBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Week Navigation & Quick-Drop Defaults Bar */}
      <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              aria-label="Previous week"
              className="p-1.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(getMondayOfWeek(new Date()))}
              className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftWeek(1)}
              aria-label="Next week"
              className="p-1.5 rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div>
            <h3 className="font-serif-display text-lg font-semibold leading-tight">
              {weekRangeLabel}
            </h3>
            <p className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
              {weekSummary.confirmed} confirmed · {weekSummary.available} candidate-available ·{' '}
              {weekSummary.proposed} proposed this week
            </p>
          </div>
        </div>

        {/* Quick-Drop Scheduling Settings */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Default round for drag and drop"
            value={quickRound}
            onChange={(e) => setQuickRound(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] max-w-[195px]"
          >
            {ROUND_PRESETS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            aria-label="Default format for drag and drop"
            value={quickFormat}
            onChange={(e) => setQuickFormat(e.target.value as InterviewFormat)}
            className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
          >
            <option value="video">Video</option>
            <option value="phone">Phone</option>
            <option value="onsite">On-site</option>
          </select>
          <select
            aria-label="Default duration for drag and drop"
            value={quickDuration}
            onChange={(e) => setQuickDuration(Number(e.target.value))}
            className="px-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
          >
            <option value={30}>30 min</option>
            <option value={45}>45 min</option>
            <option value={60}>60 min</option>
            <option value={90}>90 min</option>
          </select>
          <button
            type="button"
            disabled={applications.length === 0}
            onClick={() => onOpenProposeNew()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Propose Times
          </button>
        </div>
      </div>

      {/* Main Split Workspace: Left Draggable Shortlisted Candidates + Right 7-Day Time Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-[290px_1fr] gap-4 items-start">
        {/* Left Sidebar: Shortlisted Candidate Drag Queue */}
        <aside className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-4 space-y-3 xl:sticky xl:top-20">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[var(--hg-accent)]" />
                Drag to Schedule
              </p>
              <span className="text-[11px] font-mono-tabular text-[var(--hg-muted-fg)]">
                {railCounts.shortlisted} shortlisted
              </span>
            </div>
            <p className="text-[11px] text-[var(--hg-muted-fg)] leading-relaxed">
              Drag any candidate onto a time slot, or drag existing blocks on the grid to reschedule.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-[3px] bg-[var(--hg-muted)] text-[11px]">
            <button
              type="button"
              onClick={() => setRailFilter('ready')}
              className={`py-1 px-1.5 rounded-[2px] font-semibold cursor-pointer whitespace-nowrap truncate ${
                railFilter === 'ready'
                  ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                  : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              Ready ({railCounts.ready})
            </button>
            <button
              type="button"
              onClick={() => setRailFilter('shortlisted')}
              className={`py-1 px-1.5 rounded-[2px] font-semibold cursor-pointer whitespace-nowrap truncate ${
                railFilter === 'shortlisted'
                  ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                  : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              Shortlist ({railCounts.shortlisted})
            </button>
            <button
              type="button"
              onClick={() => setRailFilter('all')}
              className={`py-1 px-1.5 rounded-[2px] font-semibold cursor-pointer whitespace-nowrap truncate ${
                railFilter === 'all'
                  ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)]'
                  : 'text-[var(--hg-muted-fg)]'
              }`}
            >
              Active ({railCounts.all})
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--hg-muted-fg)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={candidateSearch}
              onChange={(e) => setCandidateSearch(e.target.value)}
              placeholder="Filter candidate or role..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-[3px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
            />
          </div>

          <label className="flex items-center gap-2 text-[11px] text-[var(--hg-muted-fg)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoMoveToInterview}
              onChange={(e) => setAutoMoveToInterview(e.target.checked)}
            />
            <span>Move shortlisted candidate to Interview on drop</span>
          </label>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
            {railCandidates.length === 0 ? (
              <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-4 text-center space-y-1">
                <p className="text-xs font-semibold">No candidates in this filter</p>
                <p className="text-[11px] text-[var(--hg-muted-fg)]">
                  Shortlist candidates in Kanban or switch to Active to schedule anyone.
                </p>
              </div>
            ) : (
              railCandidates.map((app) => {
                const activeIv = (app.interviews || []).find((iv) => iv.status !== 'cancelled');
                const isShortlisted = app.stage === 'shortlisted';
                const name = app.candidateProfile?.fullName || 'Candidate';
                return (
                  <div
                    key={app.id}
                    draggable
                    onDragStart={(e) => {
                      const p: DragPayload = {
                        kind: 'candidate',
                        applicationId: app.id,
                        candidateName: name,
                      };
                      setDragPayload(p);
                      e.dataTransfer.setData('application/json', JSON.stringify(p));
                      e.dataTransfer.effectAllowed = 'copyMove';
                    }}
                    onDragEnd={() => {
                      setDragPayload(null);
                      setHoverCellKey(null);
                    }}
                    className={`rounded-[6px] border p-3 space-y-1.5 cursor-grab active:cursor-grabbing transition-colors ${
                      isShortlisted
                        ? 'border-[var(--hg-accent)]/60 bg-[var(--hg-accent-soft)]/35 hover:border-[var(--hg-accent)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)] hover:border-[var(--hg-accent)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <GripVertical className="w-3.5 h-3.5 text-[var(--hg-muted-fg)] shrink-0" />
                        <p className="text-xs font-semibold truncate">{name}</p>
                      </div>
                      {typeof app.appliedMatchScore === 'number' && (
                        <span className="font-mono-tabular text-[11px] font-semibold text-[var(--hg-muted-fg)] shrink-0">
                          {app.appliedMatchScore}%
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-[var(--hg-muted-fg)] truncate pl-5">
                      {app.job?.title || 'Open Role'} ·{' '}
                      <span className={isShortlisted ? 'text-[var(--hg-accent)] font-semibold capitalize' : 'capitalize'}>
                        {app.stage}
                      </span>
                    </p>

                    <div className="pl-5 text-[10px] font-mono-tabular text-[var(--hg-muted-fg)]">
                      {activeIv ? (
                        activeIv.status === 'confirmed' && activeIv.confirmedSlot ? (
                          <span className="text-[var(--hg-success)] font-semibold">
                            Confirmed {formatSlotDisplay(activeIv.confirmedSlot).dateStr}
                          </span>
                        ) : activeIv.status === 'availability_submitted' ? (
                          <span className="text-[var(--hg-accent)] font-semibold">
                            {activeIv.candidateAvailableSlotIds.length} avail · Ready to confirm
                          </span>
                        ) : (
                          <span>{activeIv.proposedSlots.length} slot(s) proposed</span>
                        )
                      ) : (
                        <span>Unscheduled · Drag onto grid</span>
                      )}
                    </div>

                    <div className="pl-5 pt-1 flex items-center justify-between gap-2 border-t border-[var(--hg-border)]/70">
                      <button
                        type="button"
                        onClick={() => onInspectApplication(app)}
                        className="text-[11px] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer whitespace-nowrap"
                      >
                        Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          activeIv ? onEditProposal(activeIv) : onOpenProposeNew(app.id)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hg-accent)] hover:underline cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        {activeIv ? 'Add / Edit Slots' : 'Propose'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Area: Interactive 7-Day Week Time Grid */}
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] overflow-hidden">
          {/* Legend Strip */}
          <div className="px-4 py-2.5 border-b border-[var(--hg-border)] bg-[var(--hg-bg)] flex flex-wrap items-center justify-between gap-3 text-[11px] text-[var(--hg-muted-fg)]">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] border border-[var(--hg-success)] bg-[var(--hg-success-soft)]" />
                Confirmed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] border border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]" />
                Candidate Available / Counter-Proposed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[2px] border border-[var(--hg-border)] bg-[var(--hg-surface)]" />
                Awaiting Candidate Response
              </span>
            </div>
            <span className="hidden sm:inline">
              Click any empty slot to propose, or drag & drop candidates / blocks directly
            </span>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Day Column Headers */}
              <div className="grid grid-cols-[72px_repeat(7,minmax(0,1fr))] border-b border-[var(--hg-border)] bg-[var(--hg-surface)]">
                <div className="py-2.5 px-2 text-[10px] font-mono-tabular uppercase tracking-wider text-[var(--hg-muted-fg)] border-r border-[var(--hg-border)] flex items-center justify-center">
                  IST
                </div>
                {weekDays.map((day) => {
                  const key = toDateKey(day);
                  const isToday = key === todayKey;
                  const dayLabel = day.toLocaleDateString('en-IN', { weekday: 'short' });
                  const dateLabel = day.toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                  });
                  return (
                    <div
                      key={key}
                      className={`py-2.5 px-2 text-center border-r last:border-r-0 border-[var(--hg-border)] ${
                        isToday ? 'bg-[var(--hg-accent-soft)]/35' : ''
                      }`}
                    >
                      <p
                        className={`text-[11px] font-semibold uppercase tracking-wider ${
                          isToday ? 'text-[var(--hg-accent)]' : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        {dayLabel}
                      </p>
                      <p
                        className={`font-mono-tabular text-xs font-semibold mt-0.5 ${
                          isToday ? 'text-[var(--hg-accent)]' : 'text-[var(--hg-fg)]'
                        }`}
                      >
                        {dateLabel}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Hourly Rows */}
              <div className="divide-y divide-[var(--hg-border)]">
                {visibleHours.map((hour) => (
                  <div
                    key={hour}
                    className="grid grid-cols-[72px_repeat(7,minmax(0,1fr))] min-h-[68px]"
                  >
                    {/* Time Gutter */}
                    <div className="p-2 text-[11px] font-mono-tabular text-[var(--hg-muted-fg)] border-r border-[var(--hg-border)] bg-[var(--hg-bg)]/50 flex items-start justify-end">
                      {formatHourLabel(hour)}
                    </div>

                    {/* 7 Day Cells */}
                    {weekDays.map((day) => {
                      const dateKey = toDateKey(day);
                      const cellKey = `${dateKey}:${hour}`;
                      const cellEvents = eventsByCell.get(cellKey) || [];
                      const isToday = dateKey === todayKey;
                      const isHover = hoverCellKey === cellKey;
                      const isSaving = savingCellKey === cellKey;
                      const startTimeStr = `${String(hour).padStart(2, '0')}:00`;

                      return (
                        <div
                          key={cellKey}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect =
                              dragPayload?.kind === 'slot' ? 'move' : 'copy';
                            if (hoverCellKey !== cellKey) {
                              setHoverCellKey(cellKey);
                            }
                          }}
                          onDragLeave={() => {
                            if (hoverCellKey === cellKey) {
                              setHoverCellKey(null);
                            }
                          }}
                          onDrop={(e) => handleDropOnCell(e, dateKey, hour)}
                          onClick={(e) => {
                            if (e.target !== e.currentTarget || applications.length === 0) return;
                            onOpenProposeNew(undefined, { date: dateKey, startTime: startTimeStr });
                          }}
                          className={`group relative p-1.5 border-r last:border-r-0 border-[var(--hg-border)] space-y-1 transition-colors ${
                            isHover
                              ? 'bg-[var(--hg-accent-soft)]/60 outline-1 outline-dashed outline-[var(--hg-accent)] -outline-offset-2'
                              : isToday
                              ? 'bg-[var(--hg-accent-soft)]/15 hover:bg-[var(--hg-bg)]'
                              : 'hover:bg-[var(--hg-bg)]/70'
                          }`}
                        >
                          {isSaving && (
                            <div className="px-2 py-1 rounded-[4px] border border-[var(--hg-accent)] bg-[var(--hg-surface)] text-[10px] font-semibold text-[var(--hg-accent)]">
                              Saving slot...
                            </div>
                          )}

                          {isHover && !isSaving && (
                            <div className="px-1.5 py-1 rounded-[4px] border border-dashed border-[var(--hg-accent)] bg-[var(--hg-surface)]/90 text-[10px] font-semibold text-[var(--hg-accent)] text-center pointer-events-none">
                              Drop · {formatHourLabel(hour)}
                            </div>
                          )}

                          {cellEvents.map((ev) => {
                            const iv = ev.interview;
                            const cardStyle =
                              ev.state === 'confirmed'
                                ? 'border-[var(--hg-success)] bg-[var(--hg-success-soft)] text-[var(--hg-fg)]'
                                : ev.state === 'available' || ev.state === 'counter'
                                ? 'border-[var(--hg-accent)] bg-[var(--hg-accent-soft)]/70 text-[var(--hg-fg)]'
                                : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] hover:border-[var(--hg-accent)]';

                            return (
                              <button
                                key={ev.key}
                                type="button"
                                draggable={iv.status !== 'completed'}
                                onDragStart={(e) => {
                                  e.stopPropagation();
                                  const p: DragPayload = {
                                    kind: 'slot',
                                    interviewId: iv.id,
                                    slotId: ev.slot.id,
                                    durationMinutes: iv.durationMinutes,
                                    candidateName: iv.candidateName || 'Candidate',
                                  };
                                  setDragPayload(p);
                                  e.dataTransfer.setData('application/json', JSON.stringify(p));
                                  e.dataTransfer.effectAllowed = 'move';
                                }}
                                onDragEnd={() => {
                                  setDragPayload(null);
                                  setHoverCellKey(null);
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedEvent(ev);
                                }}
                                title={`${iv.candidateName || 'Candidate'} — ${iv.roundTitle} (Drag to reschedule or click to inspect)`}
                                className={`w-full text-left p-1.5 rounded-[4px] border text-[11px] leading-tight space-y-0.5 cursor-grab active:cursor-grabbing transition-colors ${cardStyle}`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-mono-tabular text-[10px] font-semibold truncate">
                                    {formatTimeCompact(ev.slot.startIso)} · {iv.durationMinutes}m
                                  </span>
                                  {ev.state === 'confirmed' ? (
                                    <CheckCircle2 className="w-3 h-3 text-[var(--hg-success)] shrink-0" />
                                  ) : ev.state === 'available' ? (
                                    <CalendarCheck2 className="w-3 h-3 text-[var(--hg-accent)] shrink-0" />
                                  ) : ev.state === 'counter' ? (
                                    <Clock className="w-3 h-3 text-[var(--hg-accent)] shrink-0" />
                                  ) : null}
                                </div>
                                <p className="font-semibold truncate">
                                  {iv.candidateName || 'Candidate'}
                                </p>
                                <p className="text-[10px] text-[var(--hg-muted-fg)] truncate">
                                  {ev.state === 'counter' ? 'Counter · ' : ''}
                                  {iv.roundTitle}
                                  {iv.feedback ? ` · ${iv.feedback.overallRating}/5` : ''}
                                </p>
                              </button>
                            );
                          })}

                          {cellEvents.length === 0 && !isHover && !isSaving && applications.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenProposeNew(undefined, {
                                  date: dateKey,
                                  startTime: startTimeStr,
                                })
                              }
                              aria-label={`Schedule interview on ${dateKey} at ${formatHourLabel(hour)}`}
                              className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-full h-full min-h-[44px] flex items-center justify-center text-[10px] font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-accent)] cursor-pointer transition-opacity"
                            >
                              + Slot
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Selected Calendar Event Quick Action Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45">
          <div className="w-full max-w-lg rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-4 shadow-float">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--hg-border)] pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-serif-display text-xl font-semibold">
                    {selectedEvent.interview.candidateName || 'Candidate'}
                  </h3>
                  <InterviewStatusBadge status={selectedEvent.interview.status} />
                </div>
                <p className="text-xs font-semibold text-[var(--hg-fg)] mt-1">
                  {selectedEvent.interview.roundTitle}
                </p>
                <p className="text-xs text-[var(--hg-muted-fg)]">
                  {selectedEvent.interview.jobTitle || 'Role'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="px-3 py-1.5 rounded-[3px] border border-[var(--hg-border)] text-xs cursor-pointer whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>

            <div className="rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold flex items-center gap-1.5">
                  <CalendarClock className="w-4 h-4 text-[var(--hg-accent)]" />
                  {formatSlotDisplay(selectedEvent.slot).dateStr}
                </span>
                <span className="font-mono-tabular font-semibold">
                  {formatSlotDisplay(selectedEvent.slot).timeStr}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--hg-muted-fg)]">
                <span className="inline-flex items-center gap-1 capitalize">
                  {selectedEvent.interview.format === 'video' ? (
                    <Video className="w-3.5 h-3.5" />
                  ) : selectedEvent.interview.format === 'phone' ? (
                    <Phone className="w-3.5 h-3.5" />
                  ) : (
                    <MapPin className="w-3.5 h-3.5" />
                  )}
                  {selectedEvent.interview.format} · {selectedEvent.interview.durationMinutes} min
                </span>
                <span>{selectedEvent.interview.timezone}</span>
                {selectedEvent.state === 'available' && (
                  <span className="text-[var(--hg-success)] font-semibold">
                    Candidate marked available
                  </span>
                )}
                {selectedEvent.state === 'counter' && (
                  <span className="text-[var(--hg-accent)] font-semibold">
                    Candidate counter-proposed window
                  </span>
                )}
                {selectedEvent.state === 'confirmed' && (
                  <span className="text-[var(--hg-success)] font-semibold">Confirmed slot</span>
                )}
              </div>
              {selectedEvent.interview.format === 'video' &&
                isSafeHttpUrl(selectedEvent.interview.meetingLink) && (
                  <a
                    href={selectedEvent.interview.meetingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hg-accent)] hover:underline"
                  >
                    Join Video Room
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              {selectedEvent.interview.format === 'onsite' &&
                selectedEvent.interview.location && (
                  <p className="text-xs text-[var(--hg-muted-fg)]">
                    Location: {selectedEvent.interview.location}
                  </p>
                )}
              {selectedEvent.interview.candidateAvailabilityNote && (
                <p className="pt-1 border-t border-[var(--hg-border)] text-xs">
                  <span className="font-semibold text-[var(--hg-muted-fg)]">Candidate note: </span>
                  {selectedEvent.interview.candidateAvailabilityNote}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--hg-border)]">
              <div className="flex flex-wrap items-center gap-2">
                {selectedEvent.interview.status !== 'confirmed' &&
                  selectedEvent.interview.status !== 'completed' &&
                  selectedEvent.interview.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={actionBusy === 'confirm'}
                      onClick={handleConfirmSelected}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[3px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <CalendarCheck2 className="w-3.5 h-3.5" />
                      {actionBusy === 'confirm' ? 'Confirming...' : 'Confirm This Slot'}
                    </button>
                  )}
                {selectedEvent.interview.status !== 'cancelled' && onLogFeedback && (
                  <button
                    type="button"
                    onClick={() => {
                      const iv = selectedEvent.interview;
                      setSelectedEvent(null);
                      onLogFeedback(iv);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[3px] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    {selectedEvent.interview.feedback ? 'Edit Feedback' : 'Log Feedback'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const iv = selectedEvent.interview;
                    setSelectedEvent(null);
                    onEditProposal(iv);
                  }}
                  className="px-3 py-2 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Edit All Slots
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const app = applications.find(
                      (a) => a.id === selectedEvent.interview.applicationId
                    );
                    setSelectedEvent(null);
                    if (app) onInspectApplication(app);
                  }}
                  className="px-3 py-2 rounded-[3px] border border-[var(--hg-border)] hover:border-[var(--hg-accent)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  Inspect Candidate
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const iv = selectedEvent.interview;
                    setSelectedEvent(null);
                    onMessageCandidate(iv.jobId, iv.candidateId);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[3px] border border-[var(--hg-border)] text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Message
                </button>
                {selectedEvent.interview.status !== 'cancelled' && (
                  <button
                    type="button"
                    disabled={actionBusy === 'cancel'}
                    onClick={handleCancelSelected}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-[3px] text-xs text-[var(--hg-muted-fg)] hover:text-[var(--hg-danger)] cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
