import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Compass, KeyRound, Mic, Moon, ScanLine, ShieldCheck, Sun, X } from 'lucide-react';
import { Logo } from '../components/Logo';
import { SiteFooter } from '../components/SiteFooter';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { fetchAdminAuthStatus } from '../lib/api';
import { pageVariants, staggerContainer, staggerItem } from '../lib/motion';
import type { UserRole } from '../types';

const FEATURE_CARDS = [
  {
    id: 'scanner',
    index: '01',
    title: 'Weekly Verified Notice',
    summary: 'Auto-updated notice & last working day.',
    detailTitle: 'Weekly Notice Period & Last Working Day Check-Ins',
    detailBody:
      'Laid-off candidates confirm their Notice Period and Last Working Day every 7 days in one click. If not updated, Hirexo automatically emails the candidate to refresh their status so recruiters only see accurate immediate-joiner availability.',
    bullets: [
      'Weekly confirmation keeps Notice Period and Last Working Day current',
      'Automated email reminders fire after 7 days without an update',
      'Recruiters filter 0–15 day immediate joiners with zero guesswork',
    ],
    icon: ScanLine,
  },
  {
    id: 'voice',
    index: '02',
    title: 'Laid-Off MNC Talent',
    summary: 'Global MNC alumni ready to join now.',
    detailTitle: 'Global Laid-Off MNC Candidate Network & AI Intake',
    detailBody:
      'Designed specifically for professionals impacted by global MNC layoffs and recruiters eager to hire vetted MNC engineers, PMs, and operators without lengthy notice delays.',
    bullets: [
      'Tag previous MNC employer, layoff status, and exact Last Working Day',
      'Auto-parse PDF/DOCX resumes or use hands-free voice JD creation',
      'Direct recruiter-to-candidate outreach with transparent match scores',
    ],
    icon: Mic,
  },
  {
    id: 'pipeline',
    index: '03',
    title: 'Pipeline & Commute',
    summary: 'Scheduling, scorecards & maps.',
    detailTitle: 'Integrated Hiring Pipeline & Commute Discovery',
    detailBody:
      'Review shortlisted candidates in structured 3-column boards, drag-and-drop interview slots on the calendar, log panel scorecards, and explore roles by real commute distance.',
    bullets: [
      'Visual interview calendar & structured feedback scorecards',
      'Side-by-side candidate comparison & PDF profile export',
      'Interactive commute distance & transit route explorer',
    ],
    icon: Compass,
  },
] as const;

export function LoginPage({
  onSuccess,
}: {
  onSuccess: (needsOnboarding: boolean) => void;
}) {
  const { loginWithGoogle, loginAsAdmin, claimAdminAccess } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();

  const [role, setRole] = useState<UserRole>('candidate');
  const [companyName, setCompanyName] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);

  const [showAdminMode, setShowAdminMode] = useState(false);
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    source: 'env' | 'claimed' | 'unclaimed';
    email: string;
  } | null>(null);
  const [adminEmail, setAdminEmail] = useState('amreen.fatima@hireginie.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  useEffect(() => {
    if (!showAdminMode) return;
    let active = true;
    fetchAdminAuthStatus()
      .then((res) => {
        if (!active) return;
        setAdminStatus(res);
        setAdminEmail(res.email);
      })
      .catch(() => {
        // Ignore transient status fetch failure
      });
    return () => {
      active = false;
    };
  }, [showAdminMode]);

  const selectedCard = FEATURE_CARDS.find((c) => c.id === activeCardId) || null;

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      const res = await loginWithGoogle({
        role,
        companyName: role === 'recruiter' ? companyName.trim() || undefined : undefined,
      });
      onSuccess(res.needsOnboarding);
    } catch (err: any) {
      const code = err?.code;
      const msg =
        code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
          ? 'Google sign-in popup was closed before completing. If you saw an Access Blocked error, use an approved Test User account or Admin Sign-In.'
          : code === 'auth/popup-blocked'
          ? 'Pop-up was blocked by your browser. Allow pop-ups for this preview and click Continue with Google again.'
          : code === 'auth/unauthorized-domain'
          ? `This preview domain (${window.location.hostname}) is not authorized in Firebase Auth.`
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
      onSuccess(res.needsOnboarding);
    } catch (err: any) {
      pushToast({ title: err?.message || 'Admin sign-in failed.', variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      className="min-h-screen bg-[var(--hg-bg)] text-[var(--hg-fg)] paper-grain flex flex-col"
    >
      <header className="max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-4 flex items-center justify-between border-b border-[var(--hg-border)]">
        <Logo size="md" />
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-surface)] text-xs font-medium cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
        <section className="lg:col-span-7 space-y-7">
          <div className="space-y-3">
            <p className="font-mono-tabular text-[11px] uppercase tracking-widest text-[var(--hg-accent)] font-semibold">
              Global Laid-Off MNC Talent Network
            </p>
            <h1 className="font-serif-display text-3xl sm:text-5xl lg:text-[50px] font-semibold leading-[1.1] tracking-tight text-[var(--hg-fg)] max-w-xl">
              Connecting Laid-Off MNC Talent with{' '}
              <span className="fancy-text-gradient">Global Teams.</span>
            </h1>
            <p className="text-sm text-[var(--hg-muted-fg)] max-w-xl leading-relaxed">
              Built for professionals impacted by MNC layoffs worldwide and recruiters hiring
              verified immediate joiners — with weekly Notice Period &amp; Last Working Day
              updates and automated reminder emails so availability never goes stale.
            </p>
          </div>

          {/* 3 Clickable Feature Cards */}
          <motion.div
            variants={staggerContainer}
            initial="initial"
            animate="animate"
            className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2"
          >
            {FEATURE_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <motion.button
                  key={card.id}
                  type="button"
                  variants={staggerItem}
                  whileHover={{ y: -2 }}
                  onClick={() => setActiveCardId(card.id)}
                  className="text-left rounded-[12px] fancy-card-glow p-4 space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tabular text-xs font-semibold text-[var(--hg-accent)]">
                      {card.index}
                    </span>
                    <Icon className="w-4 h-4 text-[var(--hg-primary)]" />
                  </div>
                  <h3 className="font-serif-display text-base font-semibold text-[var(--hg-fg)]">
                    {card.title}
                  </h3>
                  <p className="text-xs text-[var(--hg-muted-fg)]">{card.summary}</p>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hg-primary)] pt-1">
                    View details <ArrowRight className="w-3 h-3" />
                  </span>
                </motion.button>
              );
            })}
          </motion.div>
        </section>

        <section className="lg:col-span-5">
          <div className="rounded-[12px] fancy-card-glow p-6 sm:p-8 space-y-5 shadow-float">
            <div className="border-b border-[var(--hg-border)] pb-3 flex items-center justify-between gap-2">
              <h2 className="font-serif-display text-2xl font-semibold">
                {showAdminMode
                  ? adminStatus && !adminStatus.configured
                    ? 'Claim Admin Access'
                    : 'Admin Sign in'
                  : 'Sign in'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowAdminMode((v) => !v);
                  setAdminPassword('');
                  setAdminConfirm('');
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {showAdminMode ? 'Back to Google Sign-In' : 'Admin Sign-In'}
              </button>
            </div>

            {showAdminMode ? (
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                {adminStatus && !adminStatus.configured && (
                  <p className="text-xs text-[var(--hg-muted-fg)] leading-relaxed rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] p-3">
                    First-run setup: set your admin password for{' '}
                    <span className="font-semibold text-[var(--hg-fg)]">{adminStatus.email}</span>{' '}
                    to lock Admin Access.
                  </p>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                    Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="amreen.fatima@hireginie.com"
                    className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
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
                    className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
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
                      className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-[6px] fancy-gradient-btn text-sm font-semibold disabled:opacity-50 cursor-pointer"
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
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setRole('candidate')}
                    className={`px-3.5 py-2.5 text-left rounded-[6px] border transition-colors cursor-pointer ${
                      role === 'candidate'
                        ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--hg-fg)]">Candidate</p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">Laid-off MNC talent</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRole('recruiter')}
                    className={`px-3.5 py-2.5 text-left rounded-[6px] border transition-colors cursor-pointer ${
                      role === 'recruiter'
                        ? 'border-[var(--hg-primary)] bg-[var(--hg-primary-soft)]'
                        : 'border-[var(--hg-border)] bg-[var(--hg-bg)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--hg-fg)]">Recruiter</p>
                    <p className="text-[11px] text-[var(--hg-muted-fg)]">Hire immediate joiners</p>
                  </button>
                </div>

                {role === 'recruiter' && (
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Company name (optional)"
                    className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)]"
                  />
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleSignIn}
                  className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 rounded-[6px] fancy-gradient-btn text-sm font-semibold disabled:opacity-50 cursor-pointer"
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
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFooter
        role="guest"
        onSelectLoginFeature={(cardId) => setActiveCardId(cardId)}
      />

      {/* Card Detail Modal */}
      {selectedCard && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setActiveCardId(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 shadow-float space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
              <div>
                <p className="font-mono-tabular text-xs font-semibold text-[var(--hg-accent)]">
                  Feature {selectedCard.index}
                </p>
                <h3 className="font-serif-display text-xl font-semibold mt-0.5">
                  {selectedCard.detailTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveCardId(null)}
                aria-label="Close feature detail"
                className="p-1.5 rounded-[4px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[var(--hg-muted-fg)] leading-relaxed">
              {selectedCard.detailBody}
            </p>
            <ul className="space-y-2 pt-1">
              {selectedCard.bullets.map((b) => (
                <li key={b} className="text-xs text-[var(--hg-fg)] flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--hg-primary)] mt-1.5 shrink-0" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
            <div className="pt-3 border-t border-[var(--hg-border)] flex justify-end">
              <button
                type="button"
                onClick={() => setActiveCardId(null)}
                className="px-4 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
