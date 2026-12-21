import { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { CalendarClock } from 'lucide-react';
import { pageVariants } from './lib/motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { callRpc } from './lib/api';
import { useLastWorkingDayScheduler } from './lib/availabilityScheduler';
import { Header, type NavItem } from './components/Header';
import { QuickInboxDrawer } from './components/QuickInboxDrawer';
import { AiAssistantWidget } from './components/AiAssistantWidget';
import { JobDetailModal } from './components/JobDetailModal';
import { LastWorkingDayModal } from './components/LastWorkingDayModal';
import { SiteFooter } from './components/SiteFooter';
import { LoginPage } from './pages/LoginPage';
import { CandidateBuilderPage } from './pages/CandidateBuilderPage';
import { CandidateDiscoverPage } from './pages/CandidateDiscoverPage';
import { NearbyExplorerPage } from './pages/NearbyExplorerPage';
import {
  ApplicationsPage,
  CandidateProfilePage,
  SavedJobsPage,
  SupportPage,
} from './pages/CandidateSecondaryPages';
import { PostJobWizardPage } from './pages/PostJobWizardPage';
import {
  ApplicantPipelinePage,
  CompanyProfilePage,
  RecruiterDashboardPage,
  RecruiterJobsPage,
  TalentDirectoryPage,
} from './pages/RecruiterPages';
import { AdminConsolePage, type AdminTab } from './pages/AdminConsolePage';
import { MessagesPage } from './pages/MessagesPage';
import type { Job } from './types';

function WorkspaceShell() {
  const { user, profile, setProfile, loading, needsOnboarding } = useAuth();
  const [activeView, setActiveView] = useState<string>('discover');
  const [builderStep, setBuilderStep] = useState<number>(1);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [draftJob, setDraftJob] = useState<Job | null>(null);
  const [pipelineJobFilter, setPipelineJobFilter] = useState<string | undefined>(undefined);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [inboxThreadId, setInboxThreadId] = useState<string | null>(null);
  const [unreadInboxCount, setUnreadInboxCount] = useState(0);

  const lwdScheduler = useLastWorkingDayScheduler({ user, profile });

  const syncJobUrlParam = (jobId: string | null) => {
    try {
      const url = new URL(window.location.href);
      if (jobId) {
        url.searchParams.set('job', jobId);
      } else {
        url.searchParams.delete('job');
      }
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // Ignore history API errors
    }
  };

  const openJobById = async (jobId: string) => {
    const cleanId = jobId.trim();
    if (!cleanId) return;
    try {
      const res = await callRpc<{ job: Job }>('jobs.get', { jobId: cleanId });
      if (res?.job) {
        setSelectedJob(res.job);
        syncJobUrlParam(res.job.id);
      }
    } catch {
      // If job no longer exists or is inaccessible, fall back quietly to discover view
      setActiveView('discover');
    }
  };

  useEffect(() => {
    if (!user) return;
    if (user.role === 'candidate') {
      setActiveView(needsOnboarding ? 'builder' : 'discover');
    } else if (user.role === 'recruiter') {
      setActiveView('recruiter-dashboard');
    } else {
      setActiveView('admin-overview');
    }
  }, [user?.id, user?.role, needsOnboarding]);

  useEffect(() => {
    if (!user) return;
    try {
      const linkedJobId = new URLSearchParams(window.location.search).get('job');
      if (linkedJobId) {
        void openJobById(linkedJobId);
      }
    } catch {
      // Ignore invalid URL query params
    }
  }, [user?.id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center workspace-canvas text-[var(--hg-fg)]">
        <p className="font-serif-display text-xl">Loading Hireginie AI...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onSuccess={(onboardingRequired) => {
          if (onboardingRequired) setActiveView('builder');
        }}
      />
    );
  }

  const candidateNav: NavItem[] = [
    { id: 'discover', label: 'Discover' },
    { id: 'nearby', label: 'Neighborhood' },
    { id: 'applications', label: 'Applications' },
    { id: 'saved', label: 'Saved' },
    { id: 'profile', label: 'Profile' },
  ];

  const recruiterNav: NavItem[] = [
    { id: 'recruiter-dashboard', label: 'Dashboard' },
    { id: 'my-jobs', label: 'My Jobs' },
    { id: 'pipeline', label: 'Applicants' },
    { id: 'talent', label: 'Talent' },
    { id: 'company', label: 'Company' },
  ];

  const adminNav: NavItem[] = [
    { id: 'admin-overview', label: 'Overview' },
    { id: 'admin-users', label: 'Users' },
    { id: 'admin-jobs', label: 'Jobs' },
    { id: 'admin-queries', label: 'Support' },
    { id: 'admin-audit', label: 'Audit' },
  ];

  const navItems =
    user.role === 'candidate'
      ? candidateNav
      : user.role === 'recruiter'
      ? recruiterNav
      : adminNav;

  const primaryAction =
    user.role === 'recruiter'
      ? {
          label: 'Post Job',
          onClick: () => {
            setDraftJob(null);
            setActiveView('post-job');
          },
        }
      : user.role === 'candidate'
      ? {
          label: 'Support',
          onClick: () => setActiveView('support'),
        }
      : {
          label: 'Settings',
          onClick: () => setActiveView('admin-settings'),
        };

  const openThreadInDrawer = (threadId: string) => {
    setInboxThreadId(threadId);
    setInboxOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col workspace-canvas text-[var(--hg-fg)]">
      <Header
        navItems={navItems}
        activeView={activeView}
        onNavigate={(viewId) => {
          setPipelineJobFilter(undefined);
          setActiveView(viewId);
        }}
        unreadInboxCount={unreadInboxCount}
        onOpenInbox={() => {
          setInboxThreadId(null);
          setInboxOpen(true);
        }}
        primaryAction={primaryAction}
        lwdReminderDue={
          lwdScheduler.isEligibleCandidate && lwdScheduler.freshness.isDue
            ? {
                daysSinceUpdate: lwdScheduler.freshness.daysSinceUpdate,
                onOpenLwdModal: lwdScheduler.openModal,
              }
            : null
        }
      />

      {lwdScheduler.isEligibleCandidate && lwdScheduler.reminderBannerOpen && (
        <div
          role="region"
          aria-label="Weekly Last Working Day reminder"
          className="border-b border-[var(--hg-warning)]/40 bg-[var(--hg-warning-soft)]/70"
        >
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[var(--hg-fg)]">
              <CalendarClock className="w-4 h-4 text-[var(--hg-warning)] shrink-0" />
              <span>
                <strong>7-day availability check-in due:</strong>{' '}
                {lwdScheduler.freshness.reason === 'never_confirmed'
                  ? 'Confirm your Last Working Day so recruiters know your earliest start date.'
                  : `Your Last Working Day was last verified ${lwdScheduler.freshness.daysSinceUpdate} day(s) ago.`}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={lwdScheduler.openModal}
                className="px-3.5 py-1.5 rounded-[6px] fancy-gradient-btn font-semibold cursor-pointer whitespace-nowrap"
              >
                Update Last Working Day
              </button>
              <button
                type="button"
                onClick={() => lwdScheduler.snoozeReminder(12)}
                className="px-2.5 py-1 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Snooze 12h
              </button>
            </div>
          </div>
        </div>
      )}

      {user.role === 'admin' && (
        <div className="border-b border-[var(--hg-border)] bg-[var(--hg-surface)]">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-2 flex items-center gap-3 overflow-x-auto text-xs">
            <span className="font-mono-tabular text-[var(--hg-muted-fg)]">Admin Console:</span>
            {[
              ['admin-overview', 'Overview'],
              ['admin-users', 'Users'],
              ['admin-jobs', 'Moderation'],
              ['admin-queries', 'Queries'],
              ['admin-audit', 'Audit Log'],
              ['admin-settings', 'Settings'],
              ['admin-raw', 'Raw Data & CSV'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`px-2.5 py-1 rounded-[3px] whitespace-nowrap cursor-pointer ${
                  activeView === id
                    ? 'bg-[var(--hg-primary)] text-[var(--hg-on-primary)] font-semibold'
                    : 'text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <main className="flex-1 pb-20">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeView}
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            {activeView === 'builder' && (
          <CandidateBuilderPage
            initialStep={builderStep}
            onComplete={() => setActiveView('discover')}
          />
        )}

        {activeView === 'discover' && (
          <CandidateDiscoverPage
            onSelectJob={(job) => {
              setSelectedJob(job);
              syncJobUrlParam(job.id);
            }}
            onOpenBuilder={(step) => {
              setBuilderStep(step);
              setActiveView('builder');
            }}
            onNavigate={(view) => setActiveView(view)}
          />
        )}

        {activeView === 'nearby' && (
          <NearbyExplorerPage
            onSelectJob={(job) => {
              setSelectedJob(job);
              syncJobUrlParam(job.id);
            }}
          />
        )}

        {activeView === 'applications' && (
          <ApplicationsPage onOpenInbox={() => setInboxOpen(true)} />
        )}

        {activeView === 'saved' && (
          <SavedJobsPage
            onSelectJob={(job) => {
              setSelectedJob(job);
              syncJobUrlParam(job.id);
            }}
          />
        )}

        {activeView === 'profile' && (
          <CandidateProfilePage
            onLaunchBuilder={(step) => {
              setBuilderStep(step);
              setActiveView('builder');
            }}
            onOpenLwdModal={lwdScheduler.openModal}
          />
        )}

        {activeView === 'support' && <SupportPage />}

        {activeView === 'messages' && <MessagesPage />}

        {activeView === 'recruiter-dashboard' && (
          <RecruiterDashboardPage
            onNavigate={(v) => {
              setDraftJob(null);
              setActiveView(v);
            }}
            onOpenInboxThread={openThreadInDrawer}
            onEditDraft={(job) => {
              setDraftJob(job);
              setActiveView('post-job');
            }}
          />
        )}

        {activeView === 'post-job' && (
          <PostJobWizardPage
            draftJob={draftJob}
            onDone={() => {
              setDraftJob(null);
              setActiveView('my-jobs');
            }}
          />
        )}

        {activeView === 'my-jobs' && (
          <RecruiterJobsPage
            onEditDraft={(job) => {
              setDraftJob(job);
              setActiveView('post-job');
            }}
            onViewPipeline={(jobId) => {
              setPipelineJobFilter(jobId);
              setActiveView('pipeline');
            }}
            onPostNewJob={() => {
              setDraftJob(null);
              setActiveView('post-job');
            }}
          />
        )}

        {activeView === 'pipeline' && (
          <ApplicantPipelinePage
            filterJobId={pipelineJobFilter}
            onOpenThread={openThreadInDrawer}
          />
        )}

        {activeView === 'talent' && (
          <TalentDirectoryPage onOpenThread={openThreadInDrawer} />
        )}

        {activeView === 'company' && <CompanyProfilePage />}

            {activeView.startsWith('admin-') && (
              <AdminConsolePage
                activeTab={activeView.replace('admin-', '') as AdminTab}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <SiteFooter
        role={user.role}
        onNavigate={(v) => setActiveView(v)}
        onOpenInbox={() => setInboxOpen(true)}
      />

      <QuickInboxDrawer
        open={inboxOpen}
        onClose={() => setInboxOpen(false)}
        initialThreadId={inboxThreadId}
        onUnreadCountChange={setUnreadInboxCount}
        onNavigate={(v) => setActiveView(v)}
      />

      <JobDetailModal
        job={selectedJob}
        onClose={() => {
          setSelectedJob(null);
          syncJobUrlParam(null);
        }}
        onApplied={() => {
          setSelectedJob(null);
          syncJobUrlParam(null);
          setActiveView('applications');
        }}
        onToggleSave={async (jobId) => {
          try {
            const res = await callRpc<{ saved: boolean }>('saved.toggle', { jobId });
            setSelectedJob((prev) => (prev && prev.id === jobId ? { ...prev, isSaved: res.saved } : prev));
          } catch {
            // Ignore
          }
        }}
        onOpenThread={openThreadInDrawer}
      />

      <LastWorkingDayModal
        open={lwdScheduler.modalOpen}
        profile={profile}
        freshness={lwdScheduler.freshness}
        onClose={lwdScheduler.closeModal}
        onSnooze={lwdScheduler.snoozeReminder}
        onConfirmed={(updatedProfile) => {
          setProfile(updatedProfile);
          lwdScheduler.markConfirmed();
        }}
      />

      <AiAssistantWidget onOpenJobById={openJobById} />
    </div>
  );
}

export default function App() {
  const [quotaError, setQuotaError] = useState(false);

  useEffect(() => {
    const handler = () => setQuotaError(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            {quotaError && (
              <div className="sticky top-0 z-50 bg-[var(--hg-surface)] border-b border-[var(--hg-border)] px-4 py-2.5 flex items-center justify-between gap-4 text-xs text-[var(--hg-fg)]">
                <span>
                  Google Maps usage limit reached for this session — interactive map features are
                  paused. You can continue browsing all jobs and commute summaries below.
                </span>
                <button
                  type="button"
                  onClick={() => setQuotaError(false)}
                  className="px-2.5 py-1 rounded-[6px] soft-slate-btn font-semibold cursor-pointer shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}
            <WorkspaceShell />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
