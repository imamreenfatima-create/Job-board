import { useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { Logo } from './Logo';
import type { UserRole } from '../types';

type PolicyKey = 'privacy' | 'security' | 'rights' | 'help' | null;

const POLICY_DETAILS: Record<
  Exclude<PolicyKey, null>,
  { title: string; eyebrow: string; summary: string; points: string[] }
> = {
  privacy: {
    eyebrow: 'Privacy & GDPR',
    title: 'Candidate & Recruiter Data Governance',
    summary:
      'Hirexo processes resume uploads, layoff & notice-period confirmations, and hiring scorecards strictly for active immediate-joiner matching inside verified workspaces.',
    points: [
      'Laid-off MNC professionals control profile visibility (Public, Recruiters Only, or Hidden) at any time.',
      'Uploaded JDs and resumes are parsed into structured skills without third-party data resale.',
      'Recruiters can mark mandates confidential to conceal company name and salary bands until shortlist.',
    ],
  },
  security: {
    eyebrow: 'Security Architecture',
    title: 'Workspace Isolation & Transport Protection',
    summary:
      'Every workspace request is authenticated per session with strict role-scoped access checks across recruiter, candidate, and admin views.',
    points: [
      'All client-server communication is encrypted in transit over TLS 1.3.',
      'Document and audio parsing run through authenticated backend endpoints with no exposed client keys.',
      'Interview feedback scorecards and candidate messages remain isolated to authorized hiring participants.',
    ],
  },
  rights: {
    eyebrow: 'Candidate Rights',
    title: 'Weekly Availability & Transparent Matching',
    summary:
      'Every match percentage shown across Discover, Commute Explorer, and Talent Search highlights verified notice periods, last working days, and concrete skill overlap.',
    points: [
      'Automated weekly reminder emails keep Notice Period and Last Working Day accurate without stale profiles.',
      'No black-box rejections: candidates see real-time application stage updates and proposed interview slots.',
      'Direct message threads connect shortlisted immediate joiners and hiring leads without spam.',
    ],
  },
  help: {
    eyebrow: 'Support & Queries',
    title: 'Hirexo Workspace Support',
    summary:
      'Need assistance confirming your Notice Period / Last Working Day, using AI voice/document intake, or filtering immediate-joiner MNC talent?',
    points: [
      'Candidates: Confirm your Notice Period and Last Working Day weekly on Discover so recruiters see your immediate readiness.',
      'Recruiters: Use Find Talent to filter global laid-off MNC professionals by 0–15 day notice and previous employer.',
      'Use Support in the top workspace menu anytime for priority account queries.',
    ],
  },
};

interface FooterLink {
  label: string;
  onClick: () => void;
}

interface SiteFooterProps {
  role?: UserRole | 'guest';
  onNavigate?: (viewId: string) => void;
  onOpenInbox?: () => void;
  onSelectLoginFeature?: (cardId: 'scanner' | 'voice' | 'pipeline') => void;
  onScrollToAuth?: () => void;
}

export function SiteFooter({
  role = 'guest',
  onNavigate,
  onOpenInbox,
  onSelectLoginFeature,
  onScrollToAuth,
}: SiteFooterProps) {
  const [policyModal, setPolicyModal] = useState<PolicyKey>(null);

  const go = (viewId: string) => {
    if (onNavigate) {
      onNavigate(viewId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const platformLinks: FooterLink[] =
    role === 'recruiter'
      ? [
          { label: 'Dashboard', onClick: () => go('recruiter-dashboard') },
          { label: 'My jobs', onClick: () => go('my-jobs') },
          { label: 'Applicants', onClick: () => go('pipeline') },
          { label: 'Talent radar', onClick: () => go('talent') },
        ]
      : role === 'candidate'
      ? [
          { label: 'Discover roles', onClick: () => go('discover') },
          { label: 'Commute map', onClick: () => go('nearby') },
          { label: 'Applications', onClick: () => go('applications') },
          { label: 'My profile', onClick: () => go('profile') },
        ]
      : role === 'admin'
      ? [
          { label: 'Admin overview', onClick: () => go('admin-overview') },
          { label: 'Pending approvals', onClick: () => go('admin-pending') },
          { label: 'Live jobs', onClick: () => go('admin-jobs') },
          { label: 'Users', onClick: () => go('admin-users') },
        ]
      : [
          {
            label: 'AI Document Scanner',
            onClick: () => onSelectLoginFeature?.('scanner'),
          },
          {
            label: 'Hands-Free Voice',
            onClick: () => onSelectLoginFeature?.('voice'),
          },
          {
            label: 'Pipeline & Commute',
            onClick: () => onSelectLoginFeature?.('pipeline'),
          },
          {
            label: 'Sign in',
            onClick: () =>
              onScrollToAuth
                ? onScrollToAuth()
                : window.scrollTo({ top: 0, behavior: 'smooth' }),
          },
        ];

  const roleColumnTitle =
    role === 'candidate'
      ? 'FOR CANDIDATES'
      : role === 'admin'
      ? 'ADMINISTRATION'
      : role === 'guest'
      ? 'CAPABILITIES'
      : 'FOR RECRUITERS';

  const roleLinks: FooterLink[] =
    role === 'recruiter'
      ? [
          { label: 'Post a mandate', onClick: () => go('post-job') },
          { label: 'Shortlisted', onClick: () => go('pipeline') },
          { label: 'Company profile', onClick: () => go('company') },
          {
            label: 'Messages',
            onClick: () => (onOpenInbox ? onOpenInbox() : go('messages')),
          },
        ]
      : role === 'candidate'
      ? [
          { label: 'Resume builder', onClick: () => go('onboarding') },
          { label: 'Saved roles', onClick: () => go('saved') },
          { label: 'Account settings', onClick: () => go('settings') },
          {
            label: 'Messages',
            onClick: () => (onOpenInbox ? onOpenInbox() : go('messages')),
          },
        ]
      : role === 'admin'
      ? [
          { label: 'Employer verification', onClick: () => go('admin-employers') },
          { label: 'Content moderation', onClick: () => go('admin-moderation') },
          { label: 'Support queue', onClick: () => go('admin-support') },
          { label: 'Workspace alerts', onClick: () => go('admin-overview') },
        ]
      : [
          { label: 'Auto Role Creation', onClick: () => onSelectLoginFeature?.('scanner') },
          { label: 'Voice Dictation', onClick: () => onSelectLoginFeature?.('voice') },
          { label: 'Commute Matching', onClick: () => onSelectLoginFeature?.('pipeline') },
          {
            label: 'Workspace Access',
            onClick: () =>
              onScrollToAuth
                ? onScrollToAuth()
                : window.scrollTo({ top: 0, behavior: 'smooth' }),
          },
        ];

  const companyLinks: FooterLink[] = [
    {
      label: 'Help and queries',
      onClick: () => (onNavigate && role !== 'guest' ? go('support') : setPolicyModal('help')),
    },
    {
      label: role === 'guest' ? 'Platform overview' : 'Notifications',
      onClick: () =>
        onNavigate && role !== 'guest'
          ? go(
              role === 'recruiter'
                ? 'recruiter-dashboard'
                : role === 'admin'
                ? 'admin-overview'
                : 'discover'
            )
          : window.scrollTo({ top: 0, behavior: 'smooth' }),
    },
    { label: 'Privacy and GDPR', onClick: () => setPolicyModal('privacy') },
    { label: 'Security audit', onClick: () => setPolicyModal('security') },
  ];

  const activePolicy = policyModal ? POLICY_DETAILS[policyModal] : null;

  return (
    <>
      <footer className="border-t border-[var(--hg-border)] bg-[var(--hg-surface)] text-[var(--hg-fg)]">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 pt-10 sm:pt-12 pb-7">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-6">
            {/* Brand + Mission + Security Badges */}
            <div className="sm:col-span-2 lg:col-span-5 space-y-4">
              <div className="flex items-center">
                <Logo
                  size="md"
                  onClick={() =>
                    onNavigate && role !== 'guest'
                      ? go(
                          role === 'recruiter'
                            ? 'recruiter-dashboard'
                            : role === 'admin'
                            ? 'admin-overview'
                            : 'discover'
                        )
                      : window.scrollTo({ top: 0, behavior: 'smooth' })
                  }
                />
              </div>

              <p className="text-xs sm:text-[13px] text-[var(--hg-muted-fg)] leading-relaxed max-w-sm">
                The dedicated global job network for laid-off MNC professionals and recruiters
                hiring immediate-to-join talent — backed by weekly verified Notice Period &amp; Last
                Working Day updates.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {['SOC-2 TYPE II', 'ISO 27001', 'TLS 1.3'].map((badge) => (
                  <span
                    key={badge}
                    className="px-2.5 py-1 rounded-[4px] border border-[var(--hg-border)] bg-[var(--hg-bg)] font-mono-tabular text-[10px] font-semibold tracking-wider text-[var(--hg-muted-fg)]"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            </div>

            {/* Column 2: PLATFORM */}
            <div className="lg:col-span-2 space-y-3">
              <h4 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[var(--hg-fg)]">
                PLATFORM
              </h4>
              <ul className="space-y-2.5">
                {platformLinks.map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={item.onClick}
                      className="text-xs sm:text-[13px] text-[var(--hg-muted-fg)] hover:text-[var(--hg-primary)] transition-colors cursor-pointer text-left"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 3: FOR RECRUITERS / CANDIDATES */}
            <div className="lg:col-span-3 space-y-3">
              <h4 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[var(--hg-fg)]">
                {roleColumnTitle}
              </h4>
              <ul className="space-y-2.5">
                {roleLinks.map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={item.onClick}
                      className="text-xs sm:text-[13px] text-[var(--hg-muted-fg)] hover:text-[var(--hg-primary)] transition-colors cursor-pointer text-left"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Column 4: COMPANY */}
            <div className="lg:col-span-2 space-y-3">
              <h4 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[var(--hg-fg)]">
                COMPANY
              </h4>
              <ul className="space-y-2.5">
                {companyLinks.map((item) => (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={item.onClick}
                      className="text-xs sm:text-[13px] text-[var(--hg-muted-fg)] hover:text-[var(--hg-primary)] transition-colors cursor-pointer text-left"
                    >
                      {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Bottom Legal & Trust Bar */}
          <div className="mt-10 pt-5 border-t border-[var(--hg-border)] flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-[var(--hg-muted-fg)]">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-2 text-[var(--hg-fg)] font-medium">
                <span className="w-2 h-2 rounded-full bg-[var(--hg-accent)] shrink-0" />
                <span>Encrypted end-to-end · Explainable AI candidate-role intelligence</span>
              </p>
              <p className="text-[11px] text-[var(--hg-muted-fg)]">
                © {new Date().getFullYear()} Hirexo Inc. All rights reserved.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <button
                type="button"
                onClick={() => setPolicyModal('privacy')}
                className="hover:text-[var(--hg-primary)] cursor-pointer transition-colors"
              >
                Privacy and GDPR
              </button>
              <button
                type="button"
                onClick={() => setPolicyModal('security')}
                className="hover:text-[var(--hg-primary)] cursor-pointer transition-colors"
              >
                Security audit
              </button>
              <button
                type="button"
                onClick={() => setPolicyModal('rights')}
                className="hover:text-[var(--hg-primary)] cursor-pointer transition-colors"
              >
                Candidate rights
              </button>
              <button
                type="button"
                onClick={() =>
                  onNavigate && role !== 'guest' ? go('support') : setPolicyModal('help')
                }
                className="hover:text-[var(--hg-primary)] cursor-pointer transition-colors"
              >
                Help and queries
              </button>
            </div>
          </div>
        </div>
      </footer>

      {activePolicy && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPolicyModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] p-6 shadow-float space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--hg-border)] pb-3">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[var(--hg-accent)] mt-0.5 shrink-0" />
                <div>
                  <p className="font-mono-tabular text-[11px] uppercase tracking-wider font-semibold text-[var(--hg-accent)]">
                    {activePolicy.eyebrow}
                  </p>
                  <h3 className="font-serif-display text-lg font-semibold mt-0.5">
                    {activePolicy.title}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-[4px] border border-[var(--hg-border)] text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[var(--hg-muted-fg)] leading-relaxed">
              {activePolicy.summary}
            </p>

            <ul className="space-y-2">
              {activePolicy.points.map((pt) => (
                <li key={pt} className="text-xs text-[var(--hg-fg)] flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--hg-primary)] mt-1.5 shrink-0" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>

            <div className="pt-3 border-t border-[var(--hg-border)] flex justify-end">
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                className="px-4 py-2 rounded-[4px] fancy-gradient-btn text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
