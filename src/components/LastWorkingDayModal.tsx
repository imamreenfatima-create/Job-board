import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarClock, CheckCircle2, Clock, X } from 'lucide-react';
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
  const [noticePeriodDays, setNoticePeriodDays] = useState(profile?.noticePeriodDays ?? 0);
  const [previousMnc, setPreviousMnc] = useState(profile?.previousMnc || '');
  const [isLaidOff, setIsLaidOff] = useState(profile?.isLaidOff ?? true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && profile) {
      setLastWorkingDay(profile.lastWorkingDay || '');
      setNoticePeriodDays(profile.noticePeriodDays ?? 0);
      setPreviousMnc(profile.previousMnc || '');
      setIsLaidOff(profile.isLaidOff ?? true);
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

  const handleAlreadyReleased = () => {
    if (!lastWorkingDay) {
      setLastWorkingDay(todayIsoDate());
    }
    setNoticePeriodDays(0);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await callRpc<{ profile: CandidateProfile }>('profile.confirmAvailability', {
        lastWorkingDay: lastWorkingDay.trim(),
        noticePeriodDays,
        servingNotice: noticePeriodDays > 0,
        previousMnc: previousMnc.trim(),
        isLaidOff,
      });
      onConfirmed(res.profile);
      pushToast({
        title: 'Last Working Day confirmed for the next 7 days',
        description: res.profile.lastWorkingDay
          ? `Recruiters now see LWD ${res.profile.lastWorkingDay} · ${
              res.profile.noticePeriodDays === 0
                ? 'Immediate Joiner'
                : `${res.profile.noticePeriodDays}d notice`
            }.`
          : 'Your immediate availability status has been verified for recruiters.',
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
                  Recruiters filter Hirexo for verified immediate joiners. Confirming your Last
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

            {/* Form */}
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--hg-muted-fg)]">
                  Quick status preset
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAlreadyReleased}
                    className={`px-3 py-1.5 rounded-[5px] border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      noticePeriodDays === 0
                        ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                    }`}
                  >
                    Immediate Joiner (Released)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (noticePeriodDays === 0) setNoticePeriodDays(15);
                    }}
                    className={`px-3 py-1.5 rounded-[5px] border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      noticePeriodDays > 0
                        ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)] text-[var(--hg-primary)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                    }`}
                  >
                    Serving Notice
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="lwd-modal-date"
                    className="block text-xs font-semibold text-[var(--hg-fg)] mb-1.5"
                  >
                    Last Working Day (LWD)
                  </label>
                  <input
                    id="lwd-modal-date"
                    type="date"
                    value={lastWorkingDay}
                    onChange={(e) => handleLwdChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular text-[var(--hg-fg)]"
                  />
                  <p className="text-[11px] text-[var(--hg-muted-fg)] mt-1">
                    Leave blank or select a past date if you can start immediately.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="lwd-modal-notice"
                    className="block text-xs font-semibold text-[var(--hg-fg)] mb-1.5"
                  >
                    Notice Period
                  </label>
                  <select
                    id="lwd-modal-notice"
                    value={noticePeriodDays}
                    onChange={(e) => setNoticePeriodDays(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                  >
                    <option value={0}>Immediate Joiner (0 days)</option>
                    <option value={15}>15 Days</option>
                    <option value={30}>30 Days</option>
                    <option value={45}>45 Days</option>
                    <option value={60}>60 Days</option>
                    <option value={90}>90 Days</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div>
                  <label
                    htmlFor="lwd-modal-mnc"
                    className="block text-xs font-semibold text-[var(--hg-fg)] mb-1.5"
                  >
                    Previous MNC / Employer
                  </label>
                  <input
                    id="lwd-modal-mnc"
                    type="text"
                    value={previousMnc}
                    onChange={(e) => setPreviousMnc(e.target.value)}
                    placeholder="e.g. Microsoft, Stripe, Amazon"
                    className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                  />
                </div>

                <div className="sm:pt-5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--hg-fg)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isLaidOff}
                      onChange={(e) => setIsLaidOff(e.target.checked)}
                    />
                    <span>Impacted by an MNC layoff</span>
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--hg-border)] flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSnooze(12)}
                  disabled={submitting}
                  className="px-3.5 py-2 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:border-[var(--hg-accent)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Remind Me in 12 Hours
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[6px] fancy-gradient-btn text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Confirming...' : 'Confirm & Refresh for 7 Days'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
