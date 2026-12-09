import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  CalendarClock,
  CheckCircle2,
  MapPin,
  ScanLine,
  Search,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { callAiEndpoint, callRpc } from '../lib/api';
import { staggerContainer, staggerItem } from '../lib/motion';
import { MatchRing, SectionHeader, SkeletonRows } from '../components/ui/EditorialPrimitives';
import { MicTranscribeButton } from '../components/MicTranscribeButton';
import { clearSnooze, getAvailabilityFreshness } from '../lib/availabilityScheduler';
import type { CandidateProfile, Job, ParsedResumeResult } from '../types';

export function CandidateDiscoverPage({
  onSelectJob,
  onOpenBuilder,
  onNavigate,
}: {
  onSelectJob: (job: Job) => void;
  onOpenBuilder: (step: number) => void;
  onNavigate: (view: string) => void;
}) {
  const { user, profile, setProfile } = useAuth();
  const { pushToast } = useToast();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [query, setQuery] = useState('');
  const [workMode, setWorkMode] = useState('All');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [isLaidOff, setIsLaidOff] = useState(profile?.isLaidOff ?? true);
  const [previousMnc, setPreviousMnc] = useState(profile?.previousMnc || '');
  const [noticeDays, setNoticeDays] = useState(profile?.noticePeriodDays ?? 0);
  const [lastWorkingDay, setLastWorkingDay] = useState(profile?.lastWorkingDay || '');
  const [confirmingAvail, setConfirmingAvail] = useState(false);

  useEffect(() => {
    if (profile) {
      setIsLaidOff(profile.isLaidOff ?? true);
      setPreviousMnc(profile.previousMnc || '');
      setNoticeDays(profile.noticePeriodDays ?? 0);
      setLastWorkingDay(profile.lastWorkingDay || '');
    }
  }, [profile]);

  const fetchJobs = async (qOverride?: string) => {
    setLoading(true);
    try {
      const res = await callRpc<{ jobs: Job[] }>('jobs.list', {
        query: qOverride ?? query,
        workMode,
      });
      setJobs(res.jobs);
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workMode]);

  const handleToggleSave = async (jobId: string) => {
    try {
      const res = await callRpc<{ saved: boolean }>('saved.toggle', { jobId });
      setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, isSaved: res.saved } : j)));
    } catch (err: any) {
      pushToast({ title: err.message, variant: 'error' });
    }
  };

  const applyResumeAndRefresh = async (payload: {
    rawText?: string;
    fileBase64?: string;
    mimeType?: string;
  }) => {
    setScanning(true);
    try {
      const parsed = await callAiEndpoint<ParsedResumeResult>('/api/ai/parse-resume', payload);
      const mergedSkills = Array.from(
        new Set([...(profile?.skills || []), ...(parsed.skills.value || [])])
      ).slice(0, 35);

      const existingExp = profile?.experience || [];
      const existingExpKeys = new Set(
        existingExp.map((x) => `${x.role.toLowerCase()}::${x.company.toLowerCase()}`)
      );
      const freshExp = (parsed.experience.value || [])
        .map((e, i) => ({
          id: `exp_resume_${Date.now()}_${i}`,
          ...e,
          source: 'resume' as const,
        }))
        .filter((e) => !existingExpKeys.has(`${e.role.toLowerCase()}::${e.company.toLowerCase()}`));
      const mergedExperience = [...existingExp, ...freshExp];

      const hasNotice =
        parsed.noticePeriodDays?.confidence > 0 ||
        parsed.servingNotice?.confidence > 0 ||
        Boolean(parsed.noticeSummary?.value) ||
        Boolean(parsed.lastWorkingDay?.value);

      const saved = await callRpc<{ profile: CandidateProfile }>('profile.saveStep', {
        step: profile?.onboardingStep || 1,
        data: {
          headline: parsed.headline.value || profile?.headline || '',
          summary: parsed.summary.value || profile?.summary || '',
          city: parsed.city.value || profile?.city || '',
          totalExperience: parsed.totalExperience.value || profile?.totalExperience || 0,
          skills: mergedSkills,
          experience: mergedExperience,
          ...(hasNotice
            ? {
                noticePeriodDays: parsed.noticePeriodDays.value,
                servingNotice:
                  parsed.servingNotice.confidence > 0
                    ? parsed.servingNotice.value
                    : parsed.noticePeriodDays.value > 0,
                lastWorkingDay: parsed.lastWorkingDay?.value || profile?.lastWorkingDay || '',
                confirmAvailability: true,
              }
            : {}),
        },
      });
      if (hasNotice && user?.id) clearSnooze(user.id);
      setProfile(saved.profile);
      pushToast({
        title: `Synced ${parsed.skills.value.length} skills & ${parsed.experience.value.length} roles`,
        variant: 'success',
      });
      await fetchJobs();
    } catch (err: any) {
      pushToast({ title: err?.message || 'Scan failed', variant: 'error' });
    } finally {
      setScanning(false);
    }
  };

  const handleQuickResumeFile = async (file: File) => {
    const isPlain =
      file.type.startsWith('text/') || /\.(txt|md|csv|rtf)$/i.test(file.name);
    if (isPlain) {
      await applyResumeAndRefresh({ rawText: await file.text() });
      return;
    }
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    await applyResumeAndRefresh({
      fileBase64: btoa(binary),
      mimeType: file.type || 'application/pdf',
    });
  };

  const completeness = profile?.completeness ?? 20;
  const skipped = profile?.skippedSteps ?? [];

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 space-y-6">
      {/* Greeting, Auto Resume Scanner & Completeness */}
      <div className="relative overflow-hidden rounded-[12px] fancy-card-glow p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        {scanning && <div className="ai-scan-beam" aria-hidden="true" />}

        <div className="space-y-3 flex-1">
          <div>
            <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold text-[var(--hg-fg)]">
              Welcome, <span className="fancy-text-gradient">{user?.name?.split(' ')[0]}</span>
            </h1>
            <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
              Fast-track roles for laid-off MNC talent — keep your Notice Period &amp; Last Working
              Day updated weekly for priority recruiter outreach.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.rtf,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleQuickResumeFile(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={scanning}
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[5px] fancy-gradient-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              {scanning ? (
                <ScanLine className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>{scanning ? 'Scanning Resume...' : 'Auto-Scan Resume'}</span>
            </button>

            <MicTranscribeButton
              disabled={scanning}
              label="Voice Search / Profile"
              contextHint="Candidate speaking desired job title, skills, or work history."
              onTranscript={(text) => {
                setQuery(text);
                fetchJobs(text);
              }}
            />

            <button
              type="button"
              onClick={() => onNavigate('nearby')}
              className="px-3 py-2 rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs font-semibold hover:border-[var(--hg-accent)] cursor-pointer whitespace-nowrap"
            >
              Commute Map
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 border-t lg:border-t-0 lg:border-l border-[var(--hg-border)] pt-4 lg:pt-0 lg:pl-6 shrink-0">
          <MatchRing percentage={completeness} size={58} strokeWidth={5} label="Completeness" />
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[var(--hg-fg)]">Profile Score</p>
            <button
              type="button"
              onClick={() => onOpenBuilder(skipped[0] || 1)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--hg-accent)] hover:underline cursor-pointer"
            >
              <span>{completeness < 90 ? 'Complete Profile' : 'Edit Profile'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Weekly Notice Period & Last Working Day Check-In */}
      {(() => {
        const freshness = getAvailabilityFreshness(profile);
        const daysAgo = freshness.daysSinceUpdate;
        const needsWeeklyConfirm = freshness.isDue;

        const handleConfirmAvailability = async (e: React.FormEvent) => {
          e.preventDefault();
          setConfirmingAvail(true);
          try {
            const res = await callRpc<{ profile: CandidateProfile }>(
              'profile.confirmAvailability',
              {
                isLaidOff,
                previousMnc: previousMnc.trim(),
                noticePeriodDays: noticeDays,
                servingNotice: noticeDays > 0,
                lastWorkingDay,
              }
            );
            if (user?.id) clearSnooze(user.id);
            setProfile(res.profile);
            pushToast({
              title: 'Weekly Notice Period & Last Working Day confirmed!',
              variant: 'success',
            });
          } catch (err: any) {
            pushToast({ title: err.message || 'Could not update availability', variant: 'error' });
          } finally {
            setConfirmingAvail(false);
          }
        };

        return (
          <form
            onSubmit={handleConfirmAvailability}
            className={`rounded-[12px] border p-5 space-y-4 ${
              needsWeeklyConfirm
                ? 'border-[var(--hg-warning)] bg-[var(--hg-warning-soft)]/50'
                : 'border-[var(--hg-border)] bg-[var(--hg-surface)]'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {needsWeeklyConfirm ? (
                  <AlertTriangle className="w-5 h-5 text-[var(--hg-warning)] mt-0.5 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-[var(--hg-success)] mt-0.5 shrink-0" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-serif-display text-base sm:text-lg font-semibold text-[var(--hg-fg)]">
                      {needsWeeklyConfirm
                        ? 'Weekly Availability Update Required'
                        : 'Weekly Availability Verified'}
                    </h2>
                    {profile?.isLaidOff && (
                      <span className="px-2 py-0.5 rounded-[4px] border border-[var(--hg-accent)]/40 bg-[var(--hg-accent-soft)] text-[11px] font-mono-tabular font-semibold text-[var(--hg-accent)]">
                        {profile.previousMnc
                          ? `Ex-${profile.previousMnc} · Laid-Off MNC`
                          : 'Laid-Off MNC Talent'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                    {needsWeeklyConfirm
                      ? 'You have not confirmed your Notice Period & Last Working Day in the last 7 days. Update below so recruiters can hire immediate joiners confidently.'
                      : `Confirmed ${daysAgo === 0 ? 'today' : `${daysAgo} day(s) ago`}. Next automatic check-in prompt in ${freshness.daysUntilNextCheckIn} day(s) (${new Date(freshness.nextCheckInAt).toLocaleDateString()}).`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono-tabular text-[var(--hg-muted-fg)] shrink-0">
                <CalendarClock className="w-4 h-4 text-[var(--hg-accent)]" />
                <span>
                  {noticeDays === 0 ? 'Immediate Joiner' : `${noticeDays}d Notice`}
                  {lastWorkingDay ? ` · LWD ${lastWorkingDay}` : ''}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-1">
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-[var(--hg-muted-fg)] mb-1">
                  Previous MNC / Employer
                </label>
                <input
                  type="text"
                  value={previousMnc}
                  onChange={(e) => setPreviousMnc(e.target.value)}
                  placeholder="e.g. Microsoft, Amazon, Stripe"
                  className="w-full px-3 py-2 text-xs rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-[var(--hg-muted-fg)] mb-1">
                  Notice Period
                </label>
                <select
                  value={noticeDays}
                  onChange={(e) => setNoticeDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                >
                  <option value={0}>Immediate Joiner (0 days)</option>
                  <option value={15}>15 Days</option>
                  <option value={30}>30 Days</option>
                  <option value={45}>45 Days</option>
                  <option value={60}>60 Days</option>
                  <option value={90}>90 Days</option>
                </select>
              </div>

              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-[var(--hg-muted-fg)] mb-1">
                  Last Working Day (LWD)
                </label>
                <input
                  type="date"
                  value={lastWorkingDay}
                  onChange={(e) => setLastWorkingDay(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-[5px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular"
                />
              </div>

              <div className="lg:col-span-3 flex flex-col gap-1.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isLaidOff}
                    onChange={(e) => setIsLaidOff(e.target.checked)}
                  />
                  Impacted by MNC layoff
                </label>
                <button
                  type="submit"
                  disabled={confirmingAvail}
                  className="w-full px-4 py-2 rounded-[5px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold hover:bg-[var(--hg-primary-hover)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {confirmingAvail ? 'Confirming...' : 'Confirm Weekly Availability'}
                </button>
              </div>
            </div>
          </form>
        );
      })()}

      {/* Filter & Search Toolbar */}
      <SectionHeader
        index="01"
        title="Live Roles"
        action={
          <div className="flex items-center gap-1 p-1 rounded-[4px] bg-[var(--hg-muted)]">
            {['All', 'Hybrid', 'On-site', 'Remote'].map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setWorkMode(mode)}
                className={`px-3 py-1 text-xs font-semibold rounded-[3px] whitespace-nowrap cursor-pointer transition-colors ${
                  workMode === mode
                    ? 'bg-[var(--hg-surface)] text-[var(--hg-fg)] shadow-xs'
                    : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        }
      />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          fetchJobs();
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--hg-muted-fg)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Role, skill, or city..."
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)]"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold hover:bg-[var(--hg-primary-hover)] cursor-pointer shrink-0"
        >
          Search
        </button>
      </form>

      {/* Job Feed */}
      {loading ? (
        <SkeletonRows rows={4} />
      ) : jobs.length === 0 ? (
        <div className="rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-10 text-center space-y-2">
          <p className="font-serif-display text-lg">No matching roles</p>
          <p className="text-xs text-[var(--hg-muted-fg)]">
            Try clearing your search or switching work mode filters.
          </p>
        </div>
      ) : (
        <motion.div
          variants={staggerContainer}
          initial="initial"
          animate="animate"
          className="grid grid-cols-1 lg:grid-cols-2 gap-4"
        >
          {jobs.map((job) => {
            const salaryLabel =
              job.hideBudget || (job.minSalary === 0 && job.maxSalary === 0)
                ? 'Confidential'
                : `₹${job.minSalary}–${job.maxSalary} LPA`;
            return (
              <motion.article
                key={job.id}
                variants={staggerItem}
                whileHover={{ y: -2 }}
                className="rounded-[12px] fancy-card-glow p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--hg-muted-fg)]">
                        <span className="font-semibold text-[var(--hg-fg)]">{job.companyName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.workMode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{job.employmentType}</span>
                      </div>
                      <h3
                        onClick={() => onSelectJob(job)}
                        className="font-serif-display text-lg font-semibold text-[var(--hg-fg)] mt-1 hover:text-[var(--hg-primary)] transition-colors cursor-pointer"
                      >
                        {job.title}
                      </h3>
                    </div>
                    {typeof job.matchScore === 'number' && (
                      <MatchRing percentage={job.matchScore} size={46} strokeWidth={4} />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--hg-muted-fg)]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
                      {job.locations.join(', ')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {job.minExp}–{job.maxExp} yrs
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular font-semibold text-[var(--hg-fg)]">
                      {salaryLabel}
                    </span>
                    {typeof job.distanceKm === 'number' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[var(--hg-accent)] font-semibold">
                          {job.distanceKm} km
                          {typeof job.commuteMinutes === 'number'
                            ? ` · ~${job.commuteMinutes} min`
                            : ''}
                        </span>
                      </>
                    )}
                  </div>

                  <p className="text-xs text-[var(--hg-muted-fg)] line-clamp-2 leading-relaxed">
                    {job.description}
                  </p>

                  <p className="text-xs text-[var(--hg-fg)]">
                    {job.skills.slice(0, 4).join(' · ')}
                    {job.skills.length > 4 ? ` · +${job.skills.length - 4}` : ''}
                  </p>
                </div>

                <div className="border-t border-[var(--hg-border)] pt-3 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleToggleSave(job.id)}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
                      job.isSaved ? 'text-[var(--hg-accent)]' : 'text-[var(--hg-muted-fg)]'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    {job.isSaved ? 'Saved' : 'Save'}
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectJob(job)}
                    className="px-4 py-1.5 rounded-[4px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold hover:bg-[var(--hg-primary-hover)] cursor-pointer"
                  >
                    View Details
                  </button>
                </div>
              </motion.article>
            );
          })}
        </motion.div>
      )}
    </div>
  );
}
