import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../context/ToastContext';
import type { CandidateProfile, User } from '../types';

export const LWD_REFRESH_INTERVAL_DAYS = 7;
export const LWD_REFRESH_INTERVAL_MS = LWD_REFRESH_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
export const DEFAULT_SNOOZE_HOURS = 12;
const MAX_TIMEOUT_CHUNK_MS = 24 * 60 * 60 * 1000;
const DWELL_BEFORE_AUTO_MODAL_MS = 10_000;
const SNOOZE_STORAGE_PREFIX = 'hirexo:lwd-snooze:';

export interface AvailabilityFreshness {
  isDue: boolean;
  reason: 'never_confirmed' | 'stale_7_days' | 'fresh';
  lastConfirmedAt: string | null;
  daysSinceUpdate: number;
  daysUntilNextCheckIn: number;
  nextCheckInAt: string;
  msUntilDue: number;
  isLwdUnset: boolean;
}

export function getAvailabilityFreshness(
  profile: CandidateProfile | null | undefined,
  nowMs = Date.now()
): AvailabilityFreshness {
  const refStr = profile?.availabilityConfirmedAt || profile?.updatedAt || profile?.createdAt || '';
  const refMs = refStr ? Date.parse(refStr) : NaN;
  const hasExplicitConfirmation = Boolean(profile?.availabilityConfirmedAt);
  const validRefMs = Number.isFinite(refMs) ? refMs : 0;

  if (!hasExplicitConfirmation || validRefMs <= 0) {
    const nextIso = new Date(nowMs).toISOString();
    return {
      isDue: true,
      reason: 'never_confirmed',
      lastConfirmedAt: profile?.availabilityConfirmedAt || null,
      daysSinceUpdate: validRefMs > 0 ? Math.max(7, Math.floor((nowMs - validRefMs) / 86_400_000)) : 7,
      daysUntilNextCheckIn: 0,
      nextCheckInAt: nextIso,
      msUntilDue: 0,
      isLwdUnset: !profile?.lastWorkingDay,
    };
  }

  const ageMs = Math.max(0, nowMs - validRefMs);
  const msUntilDue = Math.max(0, LWD_REFRESH_INTERVAL_MS - ageMs);
  const daysSinceUpdate = Math.floor(ageMs / 86_400_000);
  const daysUntilNextCheckIn = msUntilDue === 0 ? 0 : Math.max(1, Math.ceil(msUntilDue / 86_400_000));
  const nextCheckInAt = new Date(validRefMs + LWD_REFRESH_INTERVAL_MS).toISOString();
  const isDue = ageMs >= LWD_REFRESH_INTERVAL_MS;

  return {
    isDue,
    reason: isDue ? 'stale_7_days' : 'fresh',
    lastConfirmedAt: profile?.availabilityConfirmedAt || null,
    daysSinceUpdate,
    daysUntilNextCheckIn,
    nextCheckInAt,
    msUntilDue,
    isLwdUnset: !profile?.lastWorkingDay,
  };
}

export function getSnoozeUntilMs(userId: string): number {
  if (!userId || typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(`${SNOOZE_STORAGE_PREFIX}${userId}`);
    if (!raw) return 0;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > Date.now() ? parsed : 0;
  } catch {
    return 0;
  }
}

export function setSnoozeUntilMs(userId: string, untilMs: number): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${SNOOZE_STORAGE_PREFIX}${userId}`, String(untilMs));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearSnooze(userId: string): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(`${SNOOZE_STORAGE_PREFIX}${userId}`);
  } catch {
    // Ignore
  }
}

export interface ScheduleLastWorkingDayCheckOptions {
  profile: CandidateProfile | null;
  snoozeUntilMs?: number;
  onDue: (freshness: AvailabilityFreshness) => void;
}

/**
 * Front-end 7-day scheduler for candidate Last Working Day freshness.
 * Schedules an exact timer for the remaining 7-day window (chunked safely for long-lived tabs)
 * and re-evaluates on browser focus / visibility change so sleeping tabs never miss a check-in.
 */
export function scheduleLastWorkingDayCheck({
  profile,
  snoozeUntilMs = 0,
  onDue,
}: ScheduleLastWorkingDayCheckOptions): () => void {
  if (!profile || typeof window === 'undefined') {
    return () => {};
  }

  let timeoutId: number | null = null;
  let cancelled = false;
  let triggered = false;

  const clearTimer = () => {
    if (timeoutId !== null) {
      window.clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  const evaluateAndArm = () => {
    if (cancelled || triggered) return;
    clearTimer();

    const nowMs = Date.now();
    const freshness = getAvailabilityFreshness(profile, nowMs);
    const snoozeRemainingMs = snoozeUntilMs > nowMs ? snoozeUntilMs - nowMs : 0;
    const effectiveDelayMs = freshness.isDue ? snoozeRemainingMs : Math.max(freshness.msUntilDue, snoozeRemainingMs);

    if (effectiveDelayMs <= 0 && freshness.isDue) {
      triggered = true;
      onDue(freshness);
      return;
    }

    const nextChunkMs = Math.min(Math.max(1_000, effectiveDelayMs), MAX_TIMEOUT_CHUNK_MS);
    timeoutId = window.setTimeout(evaluateAndArm, nextChunkMs);
  };

  const handleWake = () => {
    if (document.visibilityState === 'visible') {
      evaluateAndArm();
    }
  };

  evaluateAndArm();
  window.addEventListener('focus', evaluateAndArm);
  document.addEventListener('visibilitychange', handleWake);

  return () => {
    cancelled = true;
    clearTimer();
    window.removeEventListener('focus', evaluateAndArm);
    document.removeEventListener('visibilitychange', handleWake);
  };
}

export function useLastWorkingDayScheduler({
  user,
  profile,
}: {
  user: User | null;
  profile: CandidateProfile | null;
}) {
  const { pushToast } = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [reminderBannerOpen, setReminderBannerOpen] = useState(false);
  const [snoozeVersion, setSnoozeVersion] = useState(0);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const sessionMountedAtRef = useRef<number>(Date.now());
  const notifiedKeyRef = useRef<string | null>(null);
  const autoModalTimerRef = useRef<number | null>(null);
  const openModalRef = useRef<() => void>(() => {});

  const isEligibleCandidate = Boolean(
    user &&
      user.role === 'candidate' &&
      user.status === 'active' &&
      profile &&
      profile.userId === user.id
  );

  const freshness = useMemo(
    () => getAvailabilityFreshness(profile, nowTickMs),
    [profile, nowTickMs]
  );

  const openModal = useCallback(() => {
    if (autoModalTimerRef.current !== null) {
      window.clearTimeout(autoModalTimerRef.current);
      autoModalTimerRef.current = null;
    }
    setModalOpen(true);
  }, []);

  openModalRef.current = openModal;

  const closeModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  const snoozeReminder = useCallback(
    (hours = DEFAULT_SNOOZE_HOURS) => {
      if (!user) return;
      const untilMs = Date.now() + hours * 60 * 60 * 1000;
      setSnoozeUntilMs(user.id, untilMs);
      if (autoModalTimerRef.current !== null) {
        window.clearTimeout(autoModalTimerRef.current);
        autoModalTimerRef.current = null;
      }
      setModalOpen(false);
      setReminderBannerOpen(false);
      setSnoozeVersion((v) => v + 1);
      pushToast({
        title: `Last Working Day reminder snoozed for ${hours} hours`,
        description: 'You can still update it anytime from Discover or your Profile.',
        variant: 'info',
      });
    },
    [pushToast, user]
  );

  const markConfirmed = useCallback(() => {
    if (user) clearSnooze(user.id);
    if (autoModalTimerRef.current !== null) {
      window.clearTimeout(autoModalTimerRef.current);
      autoModalTimerRef.current = null;
    }
    notifiedKeyRef.current = null;
    setModalOpen(false);
    setReminderBannerOpen(false);
    setNowTickMs(Date.now());
    setSnoozeVersion((v) => v + 1);
  }, [user]);

  useEffect(() => {
    if (!isEligibleCandidate || !profile || !user) {
      setModalOpen(false);
      setReminderBannerOpen(false);
      return;
    }

    const snoozeUntilMs = getSnoozeUntilMs(user.id);
    const cleanup = scheduleLastWorkingDayCheck({
      profile,
      snoozeUntilMs,
      onDue: (dueInfo) => {
        setNowTickMs(Date.now());
        setReminderBannerOpen(true);

        const cycleKey = `${user.id}:${dueInfo.lastConfirmedAt || 'none'}:${snoozeVersion}`;
        if (notifiedKeyRef.current !== cycleKey) {
          notifiedKeyRef.current = cycleKey;

          pushToast({
            title: 'Weekly Last Working Day Check-In Due',
            description:
              dueInfo.reason === 'never_confirmed'
                ? 'Confirm your Last Working Day & Notice Period so recruiters see accurate join readiness.'
                : `Last confirmed ${dueInfo.daysSinceUpdate} day(s) ago. Refresh now to keep your profile prioritized.`,
            variant: 'warning',
            durationMs: 12000,
            action: {
              label: 'Update Last Working Day',
              onClick: () => openModalRef.current(),
            },
          });

          const elapsed = Date.now() - sessionMountedAtRef.current;
          const dwellDelay = Math.max(0, DWELL_BEFORE_AUTO_MODAL_MS - elapsed);
          if (autoModalTimerRef.current !== null) {
            window.clearTimeout(autoModalTimerRef.current);
          }
          autoModalTimerRef.current = window.setTimeout(() => {
            autoModalTimerRef.current = null;
            setModalOpen(true);
          }, dwellDelay);
        }
      },
    });

    return () => {
      cleanup();
      if (autoModalTimerRef.current !== null) {
        window.clearTimeout(autoModalTimerRef.current);
        autoModalTimerRef.current = null;
      }
    };
  }, [isEligibleCandidate, profile, user, snoozeVersion, pushToast]);

  return {
    isEligibleCandidate,
    freshness,
    modalOpen,
    reminderBannerOpen,
    openModal,
    closeModal,
    snoozeReminder,
    markConfirmed,
  };
}
