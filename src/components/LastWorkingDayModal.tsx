import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Briefcase, CalendarClock, CheckCircle2, Clock, X, Zap } from 'lucide-react';
import { callRpc } from '../lib/api';
import { modalVariants } from '../lib/motion';
import { useToast } from '../context/ToastContext';
import type { AvailabilityFreshness } from '../lib/availabilityScheduler';
import type { CandidateProfile } from '../types';

interface LastWorkingDayModalProps {
  open: boolean;
  profile: CandidateProfile | null;
  freshness: AvailabilityFreshness;
  onClose: () => void;
  onSnooze: (hours?: number) => void;
  onConfirmed: (updatedProfile: CandidateProfile) => void;
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function snapNoticeBucket(days: number): number {
  if (days <= 0) return 0;
  if (days <= 15) return 15;
  if (days <= 30) return 30;
  if (days <= 45) return 45;
  if (days <= 60) return 60;
  return 90;
}

export function LastWorkingDayModal({
  open,
  profile,
  freshness,
  onClose,
  onSnooze,
  onConfirmed,
}: LastWorkingDayModalProps) {
  const { pushToast } = useToast();
  const [lastWorkingDay, setLastWorkingDay] = useState(profile?.lastWorkingDay || '');
  const [noticePeriodDays, setNoticePeriodDays] = useState(
    profile?.noticePeriodDays && profile.noticePeriodDays > 0 ? profile.noticePeriodDays : 30
  );
  const [previousMnc, setPreviousMnc] = useState(profile?.previousMnc || '');
  const [mode, setMode] = useState<'none' | 'mnc'>(
    profile?.isLaidOff && (profile?.previousMnc || profile?.lastWorkingDay) ? 'mnc' : 'none'
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && profile) {
      setLastWorkingDay(profile.lastWorkingDay || '');
      setNoticePeriodDays(
        profile.noticePeriodDays && profile.noticePeriodDays > 0 ? profile.noticePeriodDays : 30
      );
      setPreviousMnc(profile.previousMnc || '');
      setMode(
        profile.isLaidOff && (profile.previousMnc || profile.lastWorkingDay) ? 'mnc' : 'none'
      );
    }
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!profile) return null;

  const handleLwdChange = (nextDate: string) => {
    setLastWorkingDay(nextDate);
    if (!nextDate) return;
    const targetMs = Date.parse(`${nextDate}T00:00:00`);
    const todayMs = Date.parse(`${todayIsoDate()}T00:00:00`);
    if (Number.isFinite(targetMs) && Number.isFinite(todayMs)) {
      const diffDays = Math.ceil((targetMs - todayMs) / 86_400_000);
      setNoticePeriodDays(diffDays <= 0 ? 0 : snapNoticeBucket(diffDays));
    }
  };

  const handleImmediateJoiner = async () => {
    setSubmitting(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile }>('profile.confirmAvailability', {
        lastWorkingDay: '',
        noticePeriodDays: 0,
        servingNotice: false,
        previousMnc: '',
        isLaidOff: false,
      });
      onConfirmed(res.profile);
      pushToast({
        title: 'Marked as Immediate Joiner',
        description: 'Your immediate availability status has been saved for recruiters.',
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({
        title: err?.message || 'Could not save availability',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previousMnc.trim()) {
      pushToast({ title: 'Please enter your company name.', variant: 'error' });
      return;
    }
    if (!lastWorkingDay.trim()) {
      pushToast({ title: 'Please select your last working day.', variant: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile }>('profile.confirmAvailability', {
        lastWorkingDay: lastWorkingDay.trim(),
        noticePeriodDays,
        servingNotice: noticePeriodDays > 0,
        previousMnc: previousMnc.trim(),
        isLaidOff: true,
      });
      onConfirmed(res.profile);
      pushToast({
        title: 'MNC Talent availability confirmed',
        description: `Recruiters now see ${res.profile.previousMnc} · LWD ${res.profile.lastWorkingDay} · ${
          res.profile.noticePeriodDays === 0 ? 'Released' : `${res.profile.noticePeriodDays}d notice`
        }.`,
        variant: 'success',
      });
    } catch (err: any) {
      pushToast({
        title: err?.message || 'Could not save Last Working Day',
        variant: 'error',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const lastConfirmedLabel = freshness.lastConfirmedAt
    ? `${new Date(freshness.lastConfirmedAt).toLocaleDateString()} (${freshness.daysSinceUpdate}d ago)`
    : 'Not confirmed yet';

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            variants={modalVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lwd-checkin-title"
            className="w-full max-w-xl rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-float overflow-hidden"
          >
            {/* Header */}
            <div className="px-6 py-5 border-b border-[var(--hg-border)] flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--hg-muted-fg)]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--hg-warning)]">
                    <CalendarClock className="w-3.5 h-3.5" />
                    Weekly Freshness Check-In
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">Every 7 days</span>
                </div>
                <h2
                  id="lwd-checkin-title"
                  className="font-serif-display text-xl sm:text-2xl font-semibold text-[var(--hg-fg)]"
                >
                  Confirm Your Last Working Day
                </h2>
                <p className="text-xs text-[var(--hg-muted-fg)] leading-relaxed">
                  Recruiters filter Hireginie Job Board for verified immediate joiners. Confirming your Last
                  Working Day and Notice Period keeps your profile active and prioritized.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close check-in dialog"
                className="p-1.5 rounded-[4px] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:bg-[var(--hg-muted)] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Freshness Readout Strip */}
            <div className="px-6 py-3 bg-[var(--hg-muted)]/60 border-b border-[var(--hg-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[var(--hg-muted-fg)]">
                <Clock className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
                <span>
                  Last verified:{' '}
                  <strong className="font-mono-tabular text-[var(--hg-fg)]">
                    {lastConfirmedLabel}
                  </strong>
                </span>
              </div>
              <span className="font-mono-tabular font-semibold text-[var(--hg-warning)]">
                {freshness.isDue
                  ? '7-day refresh due'
                  : `Next prompt in ${freshness.daysUntilNextCheckIn}d`}
              </span>
            </div>

            {/* Body */}
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-[var(--hg-muted-fg)]">
                  Select your joining status
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleImmediateJoiner}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{submitting && mode !== 'mnc' ? 'Saving...' : 'Immediate Joiner'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setMode('mnc')}
                    className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[8px] text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                      mode === 'mnc' ? 'fancy-gradient-btn' : 'soft-slate-btn'
                    }`}
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>MNC Talent</span>
                  </button>
                </div>
                <p className="text-[11px] text-[var(--hg-muted-fg)]">
                  Clicking Immediate Joiner saves right away and closes this prompt. Select MNC Talent to enter your company, notice period, and last working day.
                </p>
              </div>

              {mode === 'mnc' && (
                <div className="space-y-4 pt-3 border-t border-[var(--hg-border)]">
                  <div>
                    <label
                      htmlFor="lwd-modal-mnc"
                      className="block text-xs font-semibold text-[var(--hg-fg)] mb-1.5"
                    >
                      Company Name <span className="text-[var(--hg-primary)]">*</span>
                    </label>
                    <input
                      id="lwd-modal-mnc"
                      type="text"
                      required
                      value={previousMnc}
                      onChange={(e) => setPreviousMnc(e.target.value)}
                      placeholder="e.g. Microsoft, Stripe, Amazon"
                      className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="lwd-modal-notice"
                        className="block text-xs font-semibold text-[var(--hg-fg)] mb-1.5"
                      >
                        Notice Period <span className="text-[var(--hg-primary)]">*</span>
                      </label>
                      <select
                        id="lwd-modal-notice"
                        required
                        value={noticePeriodDays}
                        onChange={(e) => setNoticePeriodDays(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                      >
                        <option value={0}>0 Days (Released)</option>
                        <option value={15}>15 Days</option>
                        <option value={30}>30 Days</option>
                        <option value={45}>45 Days</option>
                        <option value={60}>60 Days</option>
                        <option value={90}>90 Days</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="lwd-modal-date"
                        className="block text-xs font-semibold text-[var(--hg-fg)] mb-1.5"
                      >
                        Last Working Day <span className="text-[var(--hg-primary)]">*</span>
                      </label>
                      <input
                        id="lwd-modal-date"
                        type="date"
                        required
                        value={lastWorkingDay}
                        onChange={(e) => handleLwdChange(e.target.value)}
                        className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular text-[var(--hg-fg)]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-[var(--hg-border)] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSnooze(12)}
                  disabled={submitting}
                  className="px-3.5 py-2 rounded-[6px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  Remind Me in 12 Hours
                </button>

                {mode === 'mnc' && (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[8px] fancy-gradient-btn text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Saving...' : 'Save MNC Details'}</span>
                  </button>
                )}
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
