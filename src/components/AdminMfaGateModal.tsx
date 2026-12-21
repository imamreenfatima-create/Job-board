import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import {
  setupAdminMfa,
  verifyAdminMfa,
  type AdminMfaStatus,
} from '../lib/api';

interface AdminMfaGateModalProps {
  open: boolean;
  status: AdminMfaStatus | null;
  actionLabel: string;
  onClose: () => void;
  onVerified: (mfaToken: string, updatedStatus?: AdminMfaStatus) => void;
}

export function AdminMfaGateModal({
  open,
  status,
  actionLabel,
  onClose,
  onVerified,
}: AdminMfaGateModalProps) {
  const [answer1, setAnswer1] = useState('');
  const [answer2, setAnswer2] = useState('');
  const [setupQ1, setSetupQ1] = useState('Who is the backbone of Hireginie?');
  const [setupA1, setSetupA1] = useState('');
  const [setupQ2, setSetupQ2] = useState('What is the date of birth of the CEO?');
  const [setupA2, setSetupA2] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setAnswer1('');
      setAnswer2('');
      setSetupA1('');
      setSetupA2('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const isConfigured = Boolean(status?.configured);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (!isConfigured) {
        const res = await setupAdminMfa({
          q1: setupQ1.trim(),
          a1: setupA1,
          q2: setupQ2.trim(),
          a2: setupA2,
        });
        onVerified(res.mfaToken, {
          configured: true,
          source: 'db',
          q1: res.q1,
          q2: res.q2,
        });
      } else {
        const res = await verifyAdminMfa(answer1, answer2);
        onVerified(res.mfaToken);
      }
    } catch (err: any) {
      setError(err?.message || 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Admin MFA Verification"
        className="w-full max-w-md rounded-[12px] border border-[var(--hg-border)] bg-[var(--hg-surface)] shadow-float overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[var(--hg-border)] flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-[8px] bg-[var(--hg-primary)]/10 text-[var(--hg-primary)] flex items-center justify-center shrink-0 mt-0.5">
              {isConfigured ? (
                <Lock className="w-4 h-4" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-base font-semibold text-[var(--hg-fg)]">
                {isConfigured ? '2-Question Admin MFA' : 'Set Up Export MFA Questions'}
              </h3>
              <p className="text-xs text-[var(--hg-muted-fg)] mt-0.5">
                {isConfigured
                  ? `Answer both security questions correctly to unlock: ${actionLabel}`
                  : 'Create two private security questions required before any data or Excel download.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MFA modal"
            className="p-1 text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {isConfigured ? (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                  Question 1: {status?.q1}
                </label>
                <input
                  type="password"
                  required
                  autoComplete="off"
                  value={answer1}
                  onChange={(e) => setAnswer1(e.target.value)}
                  placeholder="Enter your answer..."
                  className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                  Question 2: {status?.q2}
                </label>
                <input
                  type="password"
                  required
                  autoComplete="off"
                  value={answer2}
                  onChange={(e) => setAnswer2(e.target.value)}
                  placeholder="Enter your answer..."
                  className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                />
              </div>
              <p className="text-[11px] text-[var(--hg-muted-fg)]">
                Answers are checked securely on the server (case-insensitive) and unlock downloads
                for 10 minutes.
              </p>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                  Security Question 1
                </label>
                <input
                  type="text"
                  required
                  value={setupQ1}
                  onChange={(e) => setSetupQ1(e.target.value)}
                  placeholder="e.g. Who is the backbone of Hireginie?"
                  className="w-full px-3 py-2 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={setupA1}
                  onChange={(e) => setSetupA1(e.target.value)}
                  placeholder="Secret answer for Question 1"
                  className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--hg-fg)]">
                  Security Question 2
                </label>
                <input
                  type="text"
                  required
                  value={setupQ2}
                  onChange={(e) => setSetupQ2(e.target.value)}
                  placeholder="e.g. What is the date of birth of the CEO?"
                  className="w-full px-3 py-2 text-xs rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                />
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={setupA2}
                  onChange={(e) => setSetupA2(e.target.value)}
                  placeholder="Secret answer for Question 2"
                  className="w-full px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)]"
                />
              </div>

              <p className="text-[11px] text-[var(--hg-muted-fg)]">
                Only encrypted hashes are stored. Remember both answers carefully—you can update
                them later inside Admin Settings.
              </p>
            </>
          )}

          {error && (
            <p className="text-xs text-[var(--hg-danger)] bg-[var(--hg-danger-soft)] px-3 py-2 rounded-[6px]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--hg-border)]">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-[6px] border border-[var(--hg-border)] text-xs font-semibold text-[var(--hg-muted-fg)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-[6px] bg-[var(--hg-primary)] text-[var(--hg-on-primary)] text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting
                ? 'Verifying...'
                : isConfigured
                ? 'Verify & Download'
                : 'Save MFA & Download'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
