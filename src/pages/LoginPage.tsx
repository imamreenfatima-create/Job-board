import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Briefcase,
  Compass,
  HelpCircle,
  KeyRound,
  MapPin,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  TrainFront,
  X,
} from 'lucide-react';
import { ForTeamsShowcase } from '../components/ForTeamsShowcase';
import { HowItWorksShowcase } from '../components/HowItWorksShowcase';
import { JobDescriptionView } from '../components/JobDescriptionView';
import { Logo } from '../components/Logo';
import { SiteFooter } from '../components/SiteFooter';
import { getJobSummarySnippet } from '../lib/jdFormat';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import {
  fetchAdminAuthStatus,
  fetchPublicLandingData,
  type PublicLandingData,
  type PublicLandingJob,
} from '../lib/api';
import { pageVariants } from '../lib/motion';
import type { UserRole } from '../types';

const HERO_IMAGE = '/src/assets/images/website_hero_courtyard_1796971763716.jpg';

const NAV_LINKS = [
  { id: 'jobs', label: 'Jobs' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'neighborhoods', label: 'Neighborhoods' },
  { id: 'for-teams', label: 'For Teams' },
  { id: 'faq', label: 'FAQ' },
] as const;

const FAQ_ITEMS = [
  {
    q: 'How does neighborhood commute matching work?',
    a: 'Set your current neighborhood or pick a transit hub, choose a 5 to 40 km radius, and compare estimated Walk, Bike, Car, and Metro travel times alongside nearby stations before applying.',
  },
  {
    q: 'Why does Hireginie confirm availability every 7 days?',
    a: 'Hiring stalls when notice periods go stale. Every week, active candidates confirm their Notice Period and Last Working Day in one click so local teams only reach out to people truly ready to move.',
  },
  {
    q: 'Can companies hide their name or pay range until shortlisting?',
    a: 'Yes. Recruiters can toggle confidential company or budget flags when creating a job post, showing only neighborhood location, work mode, experience range, and required skills publicly.',
  },
  {
    q: 'How do I get started on Hireginie AI?',
    a: 'Browse live local roles right on this page, click any job to inspect full details, and sign in with Google as a Candidate or Recruiter whenever you are ready to apply or post a role.',
  },
] as const;

function formatSalaryLpa(minSalary: number, maxSalary: number, hideBudget: boolean): string {
  if (hideBudget || (!minSalary && !maxSalary)) {
    return 'Compensation shared at shortlist';
  }
  const toLpa = (val: number) =>
    val >= 100000 ? `${Math.round((val / 100000) * 10) / 10}` : `${val}`;
  return `₹${toLpa(minSalary)}–${toLpa(maxSalary)} LPA`;
}

export function LoginPage({
  onSuccess,
}: {
  onSuccess: (needsOnboarding: boolean) => void;
}) {
  const { loginWithGoogle, loginAsAdmin, claimAdminAccess } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();

  const detectAdminRoute = () => {
    if (typeof window === 'undefined') return false;
    const cleanPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    const params = new URLSearchParams(window.location.search);
    return cleanPath === '/admin' || window.location.hash.toLowerCase() === '#admin' || params.has('admin');
  };

  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(detectAdminRoute);
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    source: 'env' | 'claimed' | 'unclaimed';
    email?: string;
  } | null>(null);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [applyingJob, setApplyingJob] = useState<PublicLandingJob | null>(null);
  const [role, setRole] = useState<UserRole>('candidate');
  const [companyName, setCompanyName] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [landingData, setLandingData] = useState<PublicLandingData | null>(null);
  const [loadingLanding, setLoadingLanding] = useState(true);
  const [heroSearchInput, setHeroSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [cityFilter, setCityFilter] = useState<string>('all');
  const [workModeFilter, setWorkModeFilter] = useState<'all' | 'Hybrid' | 'On-site' | 'Remote'>('all');
  const [showAllJobs, setShowAllJobs] = useState(false);
  const [selectedJob, setSelectedJob] = useState<PublicLandingJob | null>(null);
  const [activeHubName, setActiveHubName] = useState<string>('Indiranagar');
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  const [heroImgError, setHeroImgError] = useState(false);

  useEffect(() => {
    const syncRoute = () => setIsAdminRoute(detectAdminRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const originUrl = `${window.location.origin}/`;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', originUrl);
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute('content', originUrl);
  }, []);

  useEffect(() => {
    if (!isAdminRoute) return;
    let active = true;
    fetchAdminAuthStatus()
      .then((res) => {
        if (!active) return;
        setAdminStatus(res);
        if (!res.configured && res.email) {
          setAdminEmail(res.email);
        }
      })
      .catch(() => {
        // Ignore transient status fetch failure
      });
    return () => {
      active = false;
    };
  }, [isAdminRoute]);

  useEffect(() => {
    if (isAdminRoute) return;
    let active = true;
    setLoadingLanding(true);
    fetchPublicLandingData()
      .then((data) => {
        if (!active) return;
        setLandingData(data);
        if (data.hubs.length > 0) {
          setActiveHubName(data.hubs[0].name);
        }
        try {
          const linkedJobId = new URLSearchParams(window.location.search).get('job');
          if (linkedJobId) {
            const match = data.jobs.find((j) => j.id === linkedJobId);
            if (match) setSelectedJob(match);
          }
        } catch {
          // Ignore invalid URL query params
        }
      })
      .catch(() => {
        // Public preview degrades cleanly if DB is warming up
      })
      .finally(() => {
        if (active) setLoadingLanding(false);
      });
    return () => {
      active = false;
    };
  }, [isAdminRoute]);

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const openSignInModal = (preferredRole: UserRole = 'candidate') => {
    setApplyingJob(null);
    setRole(preferredRole);
    setMobileMenuOpen(false);
    setAuthModalOpen(true);
  };

  const openApplySignIn = (job: PublicLandingJob) => {
    setApplyingJob(job);
    setRole('candidate');
    setSelectedJob(null);
    setMobileMenuOpen(false);
    setAuthModalOpen(true);
  };

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(heroSearchInput.trim());
    setCityFilter('all');
    setShowAllJobs(true);
    scrollToSection('jobs');
  };

  const availableCities = useMemo(() => {
    const cities = new Set<string>();
    for (const h of landingData?.hubs || []) {
      if (h.city) cities.add(h.city);
    }
    return Array.from(cities);
  }, [landingData?.hubs]);

  const filteredJobs = useMemo(() => {
    const list = landingData?.jobs || [];
    const q = activeQuery.trim().toLowerCase();
    const cityNeedle = cityFilter === 'all' ? '' : cityFilter.toLowerCase();
    return list.filter((job) => {
      if (workModeFilter !== 'all' && job.workMode.toLowerCase() !== workModeFilter.toLowerCase()) {
        return false;
      }
      if (cityNeedle) {
        const locStr = (job.locations || []).join(' ').toLowerCase();
        if (!locStr.includes(cityNeedle)) return false;
      }
      if (!q) return true;
      const haystack = [
        job.title,
        job.companyName,
        job.function,
        job.industry,
        job.workMode,
        ...(job.locations || []),
        ...(job.skills || []),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [landingData?.jobs, activeQuery, cityFilter, workModeFilter]);

  const visibleJobs = showAllJobs ? filteredJobs : filteredJobs.slice(0, 6);
  const activeHub =
    landingData?.hubs.find((h) => h.name === activeHubName) || landingData?.hubs[0] || null;

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      const res = await loginWithGoogle({
        role,
        companyName: role === 'recruiter' ? companyName.trim() || undefined : undefined,
      });
      setAuthModalOpen(false);
      onSuccess(res.needsOnboarding);
    } catch (err: any) {
      const code = err?.code;
      const msg =
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
          ? 'Google sign-in popup was closed before completing. Please try again.'
          : code === 'auth/popup-blocked'
          ? 'Pop-up was blocked by your browser. Allow pop-ups and try again.'
          : code === 'auth/unauthorized-domain'
          ? `Domain (${window.location.hostname}) needs to be added under Firebase Auth Authorized Domains.`
          : err?.message || 'Google sign-in failed.';
      pushToast({ title: msg, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminEmail.trim() || !adminPassword) {
      pushToast({ title: 'Enter admin email and password.', variant: 'error' });
      return;
    }
    const isSetup = adminStatus && !adminStatus.configured;
    if (isSetup) {
      if (adminPassword.length < 8) {
        pushToast({ title: 'Password must be at least 8 characters.', variant: 'error' });
        return;
      }
      if (adminPassword !== adminConfirm) {
        pushToast({ title: 'Passwords do not match.', variant: 'error' });
        return;
      }
    }
    setBusy(true);
    try {
      const res = isSetup
        ? await claimAdminAccess(adminEmail.trim(), adminPassword)
        : await loginAsAdmin(adminEmail.trim(), adminPassword);
      pushToast({
        title: isSetup ? 'Admin credentials claimed & signed in.' : 'Signed in as Admin.',
        variant: 'success',
      });
      if (window.location.pathname !== '/' || window.location.search || window.location.hash) {
        window.history.replaceState(null, '', '/');
      }
      onSuccess(res.needsOnboarding);
    } catch (err: any) {
      pushToast({ title: err?.message || 'Admin sign-in failed.', variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  /* -------------------------------------------------------------------------- */
  /* PRIVATE ADMIN ROUTE (/admin)                                               */
  /* -------------------------------------------------------------------------- */
  if (isAdminRoute) {
    return (
      <motion.div
        variants={pageVariants}
        initial="initial"
        animate="animate"
        className="min-h-screen bg-[var(--hg-bg)] text-[var(--hg-fg)] paper-grain flex flex-col"
      >
        <header className="w-full border-b border-[var(--hg-border)] bg-[var(--hg-surface)]">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <Logo
              size="md"
              onClick={() => {
                window.history.replaceState(null, '', '/');
                setIsAdminRoute(false);
              }}
            />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs font-medium cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-md rounded-[12px] fancy-card-glow p-6 sm:p-8 space-y-5 shadow-float">
            <div className="border-b border-[var(--hg-border)] pb-3 flex items-center justify-between gap-2">
              <h1 className="font-serif-display text-2xl font-semibold">
                {adminStatus && !adminStatus.configured ? 'Claim Admin Access' : 'Admin Sign in'}
              </h1>
              <button
                type="button"
                onClick={() => {
                  window.history.replaceState(null, '', '/');
                  setIsAdminRoute(false);
                  setAdminPassword('');
                  setAdminConfirm('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                Back to website
              </button>
            </div>

            <form onSubmit={handleAdminSubmit} className="space-y-4">
              {adminStatus && !adminStatus.configured && (
                <p className="text-xs text-[var(--hg-muted-fg)] leading-relaxed rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3">
                  First-run setup: set your admin password
                  {adminStatus.email ? (
                    <>
                      {' '}for <span className="font-semibold text-[var(--hg-fg)]">{adminStatus.email}</span>
                    </>
                  ) : null}{' '}
                  to lock Admin Access.
                </p>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--hg-fg)]">Admin Email</label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="Enter admin email"
                  autoComplete="email"
                  className="w-full px-3 py-2.5 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                  {adminStatus && !adminStatus.configured ? 'Create Admin Password' : 'Password'}
                </label>
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  className="w-full px-3 py-2.5 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                />
              </div>

              {adminStatus && !adminStatus.configured && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    value={adminConfirm}
                    onChange={(e) => setAdminConfirm(e.target.value)}
                    placeholder="Confirm admin password"
                    className="w-full px-3 py-2.5 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] rounded-[6px] fancy-gradient-btn text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                <span>
                  {busy
                    ? 'Authenticating...'
                    : adminStatus && !adminStatus.configured
                    ? 'Claim Admin & Sign In'
                    : 'Sign In as Admin'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-2 border-t border-[var(--hg-border)] flex items-center gap-2 text-[11px] text-[var(--hg-muted-fg)]">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
                <span>Server-verified Admin session</span>
              </div>
            </form>
          </div>
        </main>
      </motion.div>
    );
  }

  /* -------------------------------------------------------------------------- */
  /* PUBLIC WEBSITE LANDING PAGE (Auto-responsive: Mobile / Tablet / Desktop)   */
  /* -------------------------------------------------------------------------- */
  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      className="min-h-screen bg-[var(--hg-bg)] text-[var(--hg-fg)] paper-grain flex flex-col"
    >
      {/* 3-Zone Editorial Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--hg-border)] bg-[var(--hg-surface)]/95 backdrop-blur-md">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 lg:gap-8">
          <div className="shrink-0 flex items-center">
            <Logo size="md" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
          </div>

          {/* Desktop 1024px+ inline navigation */}
          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-7">
            {NAV_LINKS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="text-sm font-medium text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] transition-colors whitespace-nowrap shrink-0 cursor-pointer py-2"
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="inline-flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => openSignInModal('candidate')}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 min-h-[40px] sm:min-h-[38px] rounded-[6px] fancy-gradient-btn text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Sign In</span>
              <ArrowRight className="w-3.5 h-3.5 hidden sm:inline" />
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 sm:w-9 sm:h-9 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Tablet & Mobile Slide-Down Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[var(--hg-border)] bg-[var(--hg-surface)] px-4 sm:px-6 py-4">
            <div className="max-w-[1320px] mx-auto space-y-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                {NAV_LINKS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => scrollToSection(item.id)}
                    className="w-full text-left py-3 text-sm font-medium text-[var(--hg-fg)] border-b border-[var(--hg-border)]/60 cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="pt-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openSignInModal('candidate')}
                  className="flex-1 min-h-[44px] py-2.5 px-4 rounded-[6px] fancy-gradient-btn text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  Candidate Sign In
                </button>
                <button
                  type="button"
                  onClick={() => openSignInModal('recruiter')}
                  className="flex-1 min-h-[44px] py-2.5 px-4 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-xs sm:text-sm font-semibold text-[var(--hg-fg)] cursor-pointer"
                >
                  Post a Local Job
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 lg:pt-16 pb-10 sm:pb-14 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-5 sm:space-y-6">
              <div className="space-y-3 sm:space-y-4">
                <h1
                  style={{ fontSize: 'clamp(2.15rem, 4vw, 3.6rem)' }}
                  className="font-serif-display font-semibold leading-[1.08] tracking-tight text-[var(--hg-fg)] [text-wrap:balance]"
                >
                  Find Neighborhood Jobs.
                </h1>
                <p className="text-sm sm:text-base text-[var(--hg-muted-fg)] leading-relaxed max-w-xl">
                  Browse verified roles within a short walk, bike, or metro commute — paired with
                  live travel times and weekly confirmed availability.
                </p>
              </div>

              {/* Inline Neighborhood / Role Search */}
              <form
                onSubmit={handleHeroSearch}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2 rounded-[10px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-sm"
              >
                <label className="sr-only" htmlFor="hero-job-search">
                  Search role, skill, or neighborhood
                </label>
                <div className="flex-1 flex items-center gap-2.5 px-3 min-h-[44px]">
                  <Search className="w-4 h-4 text-[var(--hg-muted-fg)] shrink-0" />
                  <input
                    id="hero-job-search"
                    type="text"
                    value={heroSearchInput}
                    onChange={(e) => setHeroSearchInput(e.target.value)}
                    placeholder="Role, skill, or area (e.g. Indiranagar, React)"
                    className="w-full py-1.5 bg-transparent text-sm text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 min-h-[44px] rounded-[6px] fancy-gradient-btn text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Search Local Jobs
                </button>
              </form>

              {/* Balanced CTA Row */}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => scrollToSection('jobs')}
                  className="inline-flex items-center justify-center gap-2 px-5 min-h-[44px] rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)] hover:bg-[var(--hg-accent-soft)]/60 text-xs sm:text-sm font-semibold text-[var(--hg-fg)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Browse Open Jobs</span>
                  <ArrowRight className="w-4 h-4 text-[var(--hg-accent)]" />
                </button>
                <button
                  type="button"
                  onClick={() => openSignInModal('recruiter')}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-1 text-xs sm:text-sm font-semibold text-[var(--hg-accent)] hover:text-[var(--hg-primary)] hover:underline whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <span>Post a Local Job</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Hero Editorial Photograph (Pure 16:9 Ratio, No Stretching) */}
            <div className="lg:col-span-6">
              <div className="rounded-[12px] overflow-hidden border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-float">
                <div className="aspect-[16/9] w-full overflow-hidden bg-[var(--hg-muted)]">
                  {!heroImgError ? (
                    <img
                      src={HERO_IMAGE}
                      alt="Sunlit modern timber and glass neighborhood workplace courtyard surrounded by greenery"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="w-full h-full object-cover block"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-zinc-200/70 via-zinc-100 to-zinc-200/50 dark:from-zinc-800/70 dark:via-zinc-900 dark:to-zinc-800/50 flex flex-col items-center justify-center p-8 text-center">
                      <Compass className="w-10 h-10 text-[var(--hg-primary)] mb-3" />
                      <p className="font-serif-display text-lg font-semibold text-[var(--hg-fg)]">
                        Local Tech Corridors
                      </p>
                      <p className="text-xs text-[var(--hg-muted-fg)] mt-1">
                        5–40 km commute rings across Walk, Bike, Car &amp; Metro
                      </p>
                    </div>
                  )}
                </div>

                <div className="border-t border-[var(--hg-border)] bg-[var(--hg-surface)] px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-[var(--hg-fg)] font-medium min-w-0">
                    <TrainFront className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
                    <span className="truncate">
                      Indiranagar · Koramangala · Whitefield · BKC · HITEC City
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollToSection('how-it-works')}
                    className="inline-flex items-center gap-1 font-mono-tabular text-[11px] font-semibold text-[var(--hg-primary)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>See interactive preview</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* GROUNDED LIVE NETWORK METRICS — Midnight Navy Contrast Band */}
        <section className="border-y border-[var(--hg-band-border)] bg-[var(--hg-band)] text-[var(--hg-band-fg)]">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8 grid grid-cols-2 md:grid-cols-4 gap-6">
            <div>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--hg-band-fg)]">
                {loadingLanding ? '—' : landingData?.stats.liveJobs ?? 0}
              </p>
              <p className="text-xs text-[var(--hg-band-muted)] mt-1">Live neighborhood roles</p>
            </div>
            <div>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--hg-band-fg)]">
                {loadingLanding ? '—' : landingData?.stats.companies ?? 0}
              </p>
              <p className="text-xs text-[var(--hg-band-muted)] mt-1">Local hiring teams</p>
            </div>
            <div>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--hg-band-fg)]">
                {loadingLanding ? '—' : landingData?.stats.verifiedProfessionals ?? 0}
              </p>
              <p className="text-xs text-[var(--hg-band-muted)] mt-1">Professionals on network</p>
            </div>
            <div>
              <p className="font-mono-tabular text-2xl sm:text-3xl font-semibold text-[var(--hg-band-fg)]">
                {loadingLanding ? '—' : landingData?.stats.cities ?? 0}
              </p>
              <p className="text-xs text-[var(--hg-band-muted)] mt-1">Neighborhoods &amp; cities</p>
            </div>
          </div>
        </section>

        {/* LIVE NEIGHBORHOOD JOBS SHOWCASE */}
        <section
          id="jobs"
          className="scroll-mt-20 max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-7"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[var(--hg-border)] pb-5">
            <div className="space-y-1.5">
              <p className="font-mono-tabular text-[11px] uppercase tracking-widest font-semibold text-[var(--hg-accent)]">
                Open Now Nearby
              </p>
              <h2 className="font-serif-display text-2xl sm:text-4xl font-semibold text-[var(--hg-fg)] [text-wrap:balance]">
                Live neighborhood jobs
              </h2>
              <p className="text-sm text-[var(--hg-muted-fg)] max-w-2xl">
                Explore active roles directly from our database before creating an account.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter jobs by city"
                value={cityFilter}
                onChange={(e) => {
                  setCityFilter(e.target.value);
                  setShowAllJobs(true);
                }}
                className="px-3 min-h-[40px] sm:min-h-[36px] rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs font-semibold text-[var(--hg-fg)] cursor-pointer"
              >
                <option value="all">All cities</option>
                {availableCities.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>

              {(['all', 'Hybrid', 'On-site', 'Remote'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setWorkModeFilter(mode)}
                  className={`px-3.5 min-h-[40px] sm:min-h-[36px] rounded-[6px] border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    workModeFilter === mode
                      ? 'border-[var(--hg-accent)] bg-[var(--hg-accent)] text-[var(--hg-on-accent)]'
                      : 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:border-[var(--hg-accent)]/50'
                  }`}
                >
                  {mode === 'all' ? 'All modes' : mode}
                </button>
              ))}
              {(activeQuery || cityFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuery('');
                    setHeroSearchInput('');
                    setCityFilter('all');
                  }}
                  className="px-3 min-h-[40px] sm:min-h-[36px] rounded-[6px] border border-[var(--hg-border)] text-xs font-medium text-[var(--hg-primary)] hover:underline cursor-pointer"
                >
                  Clear filter ×
                </button>
              )}
            </div>
          </div>

          {loadingLanding ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
              {[0, 1, 2].map((n) => (
                <div
                  key={n}
                  className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 space-y-4 animate-pulse"
                >
                  <div className="h-3 w-1/3 rounded bg-[var(--hg-muted)]" />
                  <div className="h-5 w-3/4 rounded bg-[var(--hg-muted)]" />
                  <div className="h-3 w-full rounded bg-[var(--hg-muted)]" />
                  <div className="h-3 w-2/3 rounded bg-[var(--hg-muted)]" />
                </div>
              ))}
            </div>
          ) : visibleJobs.length === 0 ? (
            <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-8 text-center space-y-3">
              <p className="font-serif-display text-lg font-semibold text-[var(--hg-fg)]">
                No matching local jobs found
              </p>
              <p className="text-xs sm:text-sm text-[var(--hg-muted-fg)]">
                Try another neighborhood, skill keyword, or reset the work mode filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setActiveQuery('');
                  setHeroSearchInput('');
                  setCityFilter('all');
                  setWorkModeFilter('all');
                }}
                className="px-4 min-h-[42px] rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
              >
                Show all live jobs
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
                {visibleJobs.map((job) => (
                  <article
                    key={job.id}
                    className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-[var(--hg-primary)]/60 transition-colors"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--hg-muted-fg)]">
                        <span className="font-semibold text-[var(--hg-fg)] truncate">
                          {job.companyName}
                        </span>
                        <span className="font-mono-tabular text-[11px] whitespace-nowrap shrink-0">
                          {job.workMode} · {job.openings}{' '}
                          {job.openings === 1 ? 'opening' : 'openings'}
                        </span>
                      </div>

                      <h3 className="font-serif-display text-xl font-semibold text-[var(--hg-fg)] leading-snug">
                        {job.title}
                      </h3>

                      <div className="space-y-1.5 text-xs text-[var(--hg-muted-fg)]">
                        <p className="flex items-center gap-1.5 min-w-0">
                          <MapPin className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
                          <span className="truncate">
                            {job.locations.length
                              ? job.locations.join(', ')
                              : 'Multiple neighborhoods'}
                          </span>
                        </p>
                        <p className="font-mono-tabular text-[11px]">
                          {job.minExp}–{job.maxExp} yrs ·{' '}
                          {formatSalaryLpa(job.minSalary, job.maxSalary, job.hideBudget)}
                        </p>
                      </div>

                      <p className="text-xs text-[var(--hg-muted-fg)] line-clamp-2 leading-relaxed">
                        {getJobSummarySnippet(job.description)}
                      </p>

                      {job.skills.length > 0 && (
                        <p className="font-mono-tabular text-[11px] text-[var(--hg-fg)]/80 pt-1 truncate">
                          {job.skills.slice(0, 4).join(' · ')}
                        </p>
                      )}
                    </div>

                    <div className="pt-3.5 border-t border-[var(--hg-border)] flex items-center justify-between gap-2.5 mt-auto">
                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <span>View details</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openApplySignIn(job)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-[8px] fancy-gradient-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <span>Apply</span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>

              {filteredJobs.length > 6 && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAllJobs((v) => !v)}
                    className="px-5 min-h-[44px] rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs sm:text-sm font-semibold text-[var(--hg-fg)] hover:border-[var(--hg-primary)] cursor-pointer"
                  >
                    {showAllJobs
                      ? 'Show fewer roles'
                      : `Show all ${filteredJobs.length} live roles`}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* COMPACT INTERACTIVE 4-CARD FEATURE SHOWCASE */}
        <HowItWorksShowcase onOpenSignIn={openSignInModal} />

        {/* NEIGHBORHOOD HUBS & DUAL VALUE */}
        <section
          id="neighborhoods"
          className="scroll-mt-20 max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-14"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-4 space-y-3">
              <p className="font-mono-tabular text-[11px] uppercase tracking-widest font-semibold text-[var(--hg-accent)]">
                Neighborhoods &amp; Cities
              </p>
              <h2 className="font-serif-display text-2xl sm:text-4xl font-semibold text-[var(--hg-fg)] [text-wrap:balance]">
                Find jobs by neighborhood and city
              </h2>
              <p className="text-sm text-[var(--hg-muted-fg)] leading-relaxed">
                Pick an area and city below to view matching open jobs right away.
              </p>

              {activeHub && (
                <div className="rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 space-y-3 mt-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-serif-display text-xl font-semibold text-[var(--hg-fg)]">
                      {activeHub.name}, {activeHub.city}
                    </h3>
                    <MapPin className="w-4 h-4 text-[var(--hg-accent)] shrink-0" />
                  </div>
                  <p className="text-xs text-[var(--hg-muted-fg)]">{activeHub.highlight}</p>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--hg-border)]">
                    <div>
                      <p className="font-mono-tabular text-xl font-semibold text-[var(--hg-fg)]">
                        {activeHub.liveRoles}
                      </p>
                      <p className="text-[11px] text-[var(--hg-muted-fg)]">Matching roles</p>
                    </div>
                    <div>
                      <p className="font-mono-tabular text-xl font-semibold text-[var(--hg-fg)]">
                        {activeHub.localCandidates}
                      </p>
                      <p className="text-[11px] text-[var(--hg-muted-fg)]">Local profiles</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const hasAreaMatch = (landingData?.jobs || []).some((j) =>
                        (j.locations || []).some((l) =>
                          l.toLowerCase().includes(activeHub.name.toLowerCase())
                        )
                      );
                      if (hasAreaMatch) {
                        setHeroSearchInput(activeHub.name);
                        setActiveQuery(activeHub.name);
                        setCityFilter('all');
                      } else {
                        setHeroSearchInput('');
                        setActiveQuery('');
                        setCityFilter(activeHub.city);
                      }
                      setShowAllJobs(true);
                      scrollToSection('jobs');
                    }}
                    className="w-full min-h-[42px] px-4 rounded-[6px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
                  >
                    Find jobs in {activeHub.name}, {activeHub.city}
                  </button>
                </div>
              )}
            </div>

            {/* 6 balanced hubs -> 1x6 mobile, 2x3 tablet & desktop */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(landingData?.hubs || []).map((hub) => {
                const isSelected = hub.name === activeHub?.name;
                return (
                  <button
                    key={hub.name}
                    type="button"
                    onClick={() => setActiveHubName(hub.name)}
                    className={`text-left rounded-[10px] border p-4 sm:p-5 transition-all cursor-pointer space-y-1.5 flex flex-col justify-between ${
                      isSelected
                        ? 'border-[var(--hg-accent)]/40 bg-[var(--hg-accent-soft)] shadow-sm'
                        : 'border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)]/35'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-serif-display text-lg font-semibold text-[var(--hg-fg)]">
                        {hub.name}
                      </span>
                      <span
                        className={`font-mono-tabular text-xs font-semibold whitespace-nowrap shrink-0 ${
                          isSelected ? 'text-[var(--hg-accent)]' : 'text-[var(--hg-muted-fg)]'
                        }`}
                      >
                        {hub.liveRoles} roles
                      </span>
                    </div>
                    <p className="text-xs text-[var(--hg-muted-fg)]">{hub.city}</p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">{hub.highlight}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* INTERACTIVE ANIMATED 4-PHOTO FOR CANDIDATES & FOR HIRING TEAMS */}
          <ForTeamsShowcase onOpenSignIn={openSignInModal} />
        </section>

        {/* INTERACTIVE SPLIT FAQ: Question row list on left, animated answer box on right */}
        <section
          id="faq"
          className="scroll-mt-20 border-t border-[var(--hg-border)] bg-[var(--hg-surface)]/65 py-12 sm:py-16"
        >
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="max-w-2xl space-y-1.5">
              <p className="font-mono-tabular text-[11px] uppercase tracking-widest font-semibold text-[var(--hg-accent)]">
                Common Questions
              </p>
              <h2 className="font-serif-display text-2xl sm:text-4xl font-semibold text-[var(--hg-fg)] [text-wrap:balance]">
                Everything you need to know
              </h2>
              <p className="text-sm text-[var(--hg-muted-fg)]">
                Select any question on the left to view the full answer in the box.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-stretch">
              {/* Left: Clickable question rows */}
              <div className="lg:col-span-5 flex flex-col gap-2.5">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = (openFaqIdx >= 0 ? openFaqIdx : 0) === idx;
                  return (
                    <button
                      key={item.q}
                      type="button"
                      aria-pressed={isOpen}
                      onClick={() => setOpenFaqIdx(idx)}
                      className={`w-full px-4 sm:px-5 py-4 min-h-[58px] rounded-[12px] border flex items-center justify-between gap-3 text-left transition-all cursor-pointer ${
                        isOpen
                          ? 'border-[var(--hg-accent)]/50 bg-[var(--hg-accent-soft)] text-[var(--hg-fg)] shadow-sm'
                          : 'border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)]/85 hover:border-[var(--hg-accent)]/35 hover:bg-[var(--hg-bg)]'
                      }`}
                    >
                      <span className="font-semibold text-sm leading-snug">{item.q}</span>
                      <ArrowRight
                        className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                          isOpen
                            ? 'text-[var(--hg-accent)] translate-x-0.5'
                            : 'text-[var(--hg-muted-fg)]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              {/* Right: Animated answer display box */}
              <div className="lg:col-span-7 flex">
                {(() => {
                  const activeIdx = openFaqIdx >= 0 ? openFaqIdx : 0;
                  const activeFaq = FAQ_ITEMS[activeIdx] || FAQ_ITEMS[0];
                  const quickActions = [
                    { label: 'Try commute preview', onClick: () => scrollToSection('how-it-works') },
                    { label: 'Explore open jobs', onClick: () => scrollToSection('jobs') },
                    { label: 'Post a local job', onClick: () => openSignInModal('recruiter') },
                    { label: 'Sign in with Google', onClick: () => openSignInModal('candidate') },
                  ];
                  const action = quickActions[activeIdx] || quickActions[0];
                  return (
                    <div className="w-full rounded-[16px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-6 sm:p-8 shadow-sm flex flex-col justify-between min-h-[240px]">
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={activeFaq.q}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                          className="space-y-4"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--hg-accent)]">
                              <span className="w-8 h-8 rounded-[8px] bg-[var(--hg-accent-soft)] flex items-center justify-center">
                                <HelpCircle className="w-4 h-4" />
                              </span>
                              <span>Answer</span>
                            </span>
                            <span className="font-mono-tabular text-xs font-semibold text-[var(--hg-muted-fg)]">
                              {activeIdx + 1} / {FAQ_ITEMS.length}
                            </span>
                          </div>

                          <h3 className="font-serif-display text-xl sm:text-2xl font-semibold text-[var(--hg-fg)] leading-snug">
                            {activeFaq.q}
                          </h3>

                          <p className="text-sm sm:text-[15px] text-[var(--hg-muted-fg)] leading-relaxed max-w-2xl">
                            {activeFaq.a}
                          </p>
                        </motion.div>
                      </AnimatePresence>

                      <div className="pt-6 mt-6 border-t border-[var(--hg-border)] flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-[var(--hg-muted-fg)]">
                          Still have questions? Explore live roles right away.
                        </span>
                        <button
                          type="button"
                          onClick={action.onClick}
                          className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-[8px] soft-slate-btn text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <span>{action.label}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </section>

        {/* BOTTOM CTA — Soft Blue Anchor Banner */}
        <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14">
          <div className="rounded-[16px] border border-[var(--hg-band-border)] bg-[var(--hg-band)] text-[var(--hg-band-fg)] p-6 sm:p-10 lg:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-float">
            <div className="space-y-2 max-w-xl">
              <h2 className="font-serif-display text-2xl sm:text-3xl font-semibold text-[var(--hg-band-fg)] [text-wrap:balance]">
                Work in your neighborhood. Hire talent nearby.
              </h2>
              <p className="text-sm text-[var(--hg-band-muted)]">
                Sign in with Google to unlock commute maps, resume sync, or local team hiring.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={() => openSignInModal('candidate')}
                className="px-5 min-h-[44px] rounded-[8px] fancy-gradient-btn text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                Find Neighborhood Jobs
              </button>
              <button
                type="button"
                onClick={() => openSignInModal('recruiter')}
                className="px-5 min-h-[44px] rounded-[8px] soft-slate-btn text-sm font-semibold whitespace-nowrap cursor-pointer"
              >
                Post a Job
              </button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter
        role="guest"
        onSelectSection={scrollToSection}
        onScrollToAuth={() => openSignInModal('candidate')}
      />

      {/* PUBLIC JOB PREVIEW MODAL */}
      {selectedJob && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSelectedJob(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-5 sm:p-6 shadow-float space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
              <div>
                <p className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[var(--hg-accent)]">
                  {selectedJob.companyName} · {selectedJob.workMode}
                </p>
                <h3 className="font-serif-display text-xl font-semibold text-[var(--hg-fg)] mt-1">
                  {selectedJob.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                aria-label="Close job preview"
                className="p-2 rounded-[4px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3">
                <p className="text-[11px] text-[var(--hg-muted-fg)]">Locations</p>
                <p className="font-semibold text-[var(--hg-fg)] mt-0.5">
                  {selectedJob.locations.join(', ') || 'Flexible'}
                </p>
              </div>
              <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3">
                <p className="text-[11px] text-[var(--hg-muted-fg)]">Experience &amp; Openings</p>
                <p className="font-mono-tabular font-semibold text-[var(--hg-fg)] mt-0.5">
                  {selectedJob.minExp}–{selectedJob.maxExp} yrs · {selectedJob.openings} open
                </p>
              </div>
            </div>

            <div className="rounded-[8px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3 text-xs">
              <p className="text-[11px] text-[var(--hg-muted-fg)]">Compensation</p>
              <p className="font-mono-tabular font-semibold text-[var(--hg-fg)] mt-0.5">
                {formatSalaryLpa(
                  selectedJob.minSalary,
                  selectedJob.maxSalary,
                  selectedJob.hideBudget
                )}
              </p>
            </div>

            <div className="space-y-1.5">
              <JobDescriptionView
                description={selectedJob.description}
                jobTitle={selectedJob.title}
                showLetterhead
              />
            </div>

            {selectedJob.skills.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[var(--hg-fg)]">Key Skills</p>
                <p className="font-mono-tabular text-xs text-[var(--hg-muted-fg)]">
                  {selectedJob.skills.join(' · ')}
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--hg-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-[11px] text-[var(--hg-muted-fg)]">
                Check exact commute distance after sign-in
              </span>
              <button
                type="button"
                onClick={() => openApplySignIn(selectedJob)}
                className="px-4 min-h-[42px] rounded-[6px] fancy-gradient-btn text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>Apply on Hireginie</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* SIGN-IN MODAL (Streamlined right-here Apply flow OR general Candidate/Recruiter sign-in) */}
      {authModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => {
            setAuthModalOpen(false);
            setApplyingJob(null);
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[12px] fancy-card-glow p-5 sm:p-7 shadow-float space-y-5"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
              <div>
                <h2 className="font-serif-display text-2xl font-semibold text-[var(--hg-fg)]">
                  {applyingJob ? 'Sign in to apply' : 'Sign in to Hireginie'}
                </h2>
                <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                  {applyingJob
                    ? `${applyingJob.title} · ${applyingJob.companyName}`
                    : 'Choose whether you are looking for jobs or hiring nearby.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAuthModalOpen(false);
                  setApplyingJob(null);
                }}
                aria-label="Close sign in"
                className="p-2 rounded-[4px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!applyingJob && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRole('candidate')}
                    className={`px-3.5 py-3 text-left rounded-[6px] border transition-colors cursor-pointer ${
                      role === 'candidate'
                        ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--hg-fg)]">Candidate</p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">Find local jobs</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('recruiter')}
                    className={`px-3.5 py-3 text-left rounded-[6px] border transition-colors cursor-pointer ${
                      role === 'recruiter'
                        ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--hg-fg)]">Recruiter</p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">Hire nearby talent</p>
                  </button>
                </div>

                {role === 'recruiter' && (
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Company name (optional)"
                    className="w-full px-3 py-2.5 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                )}
              </>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 min-h-[46px] rounded-[6px] fancy-gradient-btn text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0">
                <svg className="w-3.5 h-3.5" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              </span>
              <span>{busy ? 'Signing in...' : 'Sign in with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="pt-2 border-t border-[var(--hg-border)] flex items-center gap-2 text-[11px] text-[var(--hg-muted-fg)]">
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--hg-accent)] shrink-0" />
              <span>Secured by Firebase Auth</span>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
