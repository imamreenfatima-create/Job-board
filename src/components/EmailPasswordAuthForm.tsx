import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, Mail } from 'lucide-react';
import { checkEmailAuth, requestEmailPasswordReset } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { UserRole } from '../types';

type AuthStep =
  | 'email'
  | 'login'
  | 'set_password'
  | 'verify_set_password'
  | 'forgot'
  | 'reset';

interface EmailPasswordAuthFormProps {
  role: UserRole;
  companyName: string;
  onSuccess: (needsOnboarding: boolean) => void;
  onAdminRedirect: (email: string) => void;
}

export function EmailPasswordAuthForm({
  role,
  companyName,
  onSuccess,
  onAdminRedirect,
}: EmailPasswordAuthFormProps) {
  const { loginWithEmail, setupEmailPassword, completeEmailPasswordReset } = useAuth();
  const { pushToast } = useToast();

  const [step, setStep] = useState<AuthStep>('email');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const clearFeedback = () => {
    setError('');
    setNotice('');
  };

  const handleCheckEmail = async (e: FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError('Please enter your email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await checkEmailAuth(trimmed);
      setEmail(trimmed);
      if (res.mode === 'admin_redirect') {
        onAdminRedirect(trimmed);
        return;
      }
      if (res.mode === 'login') {
        setPassword('');
        setStep('login');
      } else if (res.mode === 'verify_set_password') {
        setPassword('');
        setConfirmPassword('');
        setCode('');
        setStep('verify_set_password');
      } else {
        setPassword('');
        setConfirmPassword('');
        setStep('set_password');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not check your email right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setBusy(true);
    try {
      const res = await loginWithEmail(email, password);
      onSuccess(res.needsOnboarding);
    } catch (err: any) {
      setError(err?.message || 'Invalid email or password.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetPassword = async (e: FormEvent, isVerifySet: boolean) => {
    e.preventDefault();
    clearFeedback();
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (isVerifySet && !/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit verification code sent to your email.');
      return;
    }
    setBusy(true);
    try {
      const res = await setupEmailPassword({
        email,
        password,
        confirmPassword,
        name: fullName.trim() || undefined,
        role: role === 'recruiter' ? 'recruiter' : 'candidate',
        companyName: role === 'recruiter' ? companyName.trim() || undefined : undefined,
        code: isVerifySet ? code.trim() : undefined,
      });
      pushToast({ title: 'Password saved! Welcome to Hireginie AI.', variant: 'success' });
      onSuccess(res.needsOnboarding);
    } catch (err: any) {
      setError(err?.message || 'Could not set password.');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestCode = async (purpose: 'reset' | 'verify_set') => {
    clearFeedback();
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError('Please enter your email address.');
      return;
    }
    setBusy(true);
    try {
      const res = await requestEmailPasswordReset(trimmed, purpose);
      setEmail(trimmed);
      setNotice(res.message);
      if (purpose === 'reset') {
        setCode('');
        setPassword('');
        setConfirmPassword('');
        setStep('reset');
      }
    } catch (err: any) {
      setError(err?.message || 'Could not send verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await completeEmailPasswordReset({
        email,
        code: code.trim(),
        newPassword: password,
        confirmPassword,
      });
      pushToast({ title: 'Password updated and signed in.', variant: 'success' });
      onSuccess(res.needsOnboarding);
    } catch (err: any) {
      setError(err?.message || 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  const goBackToEmail = () => {
    clearFeedback();
    setPassword('');
    setConfirmPassword('');
    setCode('');
    setStep('email');
  };

  return (
    <div className="space-y-3">
      {step === 'email' && (
        <form onSubmit={handleCheckEmail} className="space-y-2.5">
          <label className="block text-[11px] font-semibold text-[var(--hg-muted-fg)]">
            Continue with email &amp; password
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-[var(--hg-muted-fg)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
              }}
              placeholder="name@example.com"
              className="w-full pl-9 pr-3 py-2.5 min-h-[42px] text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
            />
          </div>
          {error && <p className="text-xs text-[var(--hg-danger)]">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-[6px] border border-[var(--hg-accent)] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] hover:bg-[var(--hg-accent-hover)] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span>{busy ? 'Checking email...' : 'Continue with Email'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      )}

      {step === 'login' && (
        <form onSubmit={handleLogin} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--hg-muted-fg)] truncate">
              Signing in as <span className="font-semibold text-[var(--hg-fg)]">{email}</span>
            </p>
            <button
              type="button"
              onClick={goBackToEmail}
              className="text-[11px] font-semibold text-[var(--hg-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Change
            </button>
          </div>

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="Enter your password"
              className="w-full pl-3 pr-10 py-2.5 min-h-[42px] text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setStep('forgot');
              }}
              className="text-xs font-semibold text-[var(--hg-primary)] hover:underline cursor-pointer"
            >
              Forgot password?
            </button>
          </div>

          {error && <p className="text-xs text-[var(--hg-danger)]">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-[6px] border border-[var(--hg-accent)] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] hover:bg-[var(--hg-accent-hover)] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span>{busy ? 'Signing in...' : 'Sign In'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      )}

      {(step === 'set_password' || step === 'verify_set_password') && (
        <form
          onSubmit={(e) => handleSetPassword(e, step === 'verify_set_password')}
          className="space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--hg-fg)] truncate">
              {step === 'verify_set_password' ? 'Set a password for your account' : 'First time? Set your password'}
            </p>
            <button
              type="button"
              onClick={goBackToEmail}
              className="text-[11px] font-semibold text-[var(--hg-accent)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Change
            </button>
          </div>
          <p className="text-[11px] text-[var(--hg-muted-fg)]">
            {step === 'verify_set_password'
              ? `${email} already uses Google Sign-In. Sign in with Google above, or verify a 6-digit code to add a password.`
              : `Create a password for ${email} (at least 8 characters).`}
          </p>

          {step === 'verify_set_password' && (
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="6-digit code"
                className="flex-1 px-3 py-2 text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] font-mono-tabular focus:outline-none focus:border-[var(--hg-accent)]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRequestCode('verify_set')}
                className="px-3 py-2 rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-surface)] hover:border-[var(--hg-accent)] text-xs font-semibold text-[var(--hg-fg)] whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                Send code
              </button>
            </div>
          )}

          {step === 'set_password' && (
            <input
              type="text"
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name (optional)"
              className="w-full px-3 py-2 min-h-[40px] text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
            />
          )}

          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
              }}
              placeholder="New password (min 8 chars)"
              className="w-full pl-3 pr-10 py-2 min-h-[40px] text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              if (error) setError('');
            }}
            placeholder="Confirm password"
            className="w-full px-3 py-2 min-h-[40px] text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
          />

          {notice && <p className="text-xs text-[var(--hg-accent)]">{notice}</p>}
          {error && <p className="text-xs text-[var(--hg-danger)]">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-[6px] border border-[var(--hg-accent)] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] hover:bg-[var(--hg-accent-hover)] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span>{busy ? 'Saving password...' : 'Set Password & Continue'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      )}

      {step === 'forgot' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--hg-fg)]">Reset your password</p>
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setStep('login');
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hg-accent)] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back</span>
            </button>
          </div>
          <p className="text-[11px] text-[var(--hg-muted-fg)]">
            We&apos;ll send a 6-digit verification code to{' '}
            <span className="font-semibold text-[var(--hg-fg)]">{email}</span>.
          </p>
          {error && <p className="text-xs text-[var(--hg-danger)]">{error}</p>}
          <button
            type="button"
            disabled={busy}
            onClick={() => handleRequestCode('reset')}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-[6px] border border-[var(--hg-accent)] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] hover:bg-[var(--hg-accent-hover)] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span>{busy ? 'Sending code...' : 'Send Reset Code'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {step === 'reset' && (
        <form onSubmit={handleResetPassword} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--hg-fg)]">Enter code &amp; new password</p>
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setStep('login');
              }}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--hg-accent)] hover:underline cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back</span>
            </button>
          </div>
          {notice && <p className="text-xs text-[var(--hg-accent)]">{notice}</p>}
          <input
            type="text"
            inputMode="numeric"
            required
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit reset code"
            className="w-full px-3 py-2 min-h-[40px] text-sm font-mono-tabular rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
          />
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full pl-3 pr-10 py-2 min-h-[40px] text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] cursor-pointer"
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
          <input
            type={showPassword ? 'text' : 'password'}
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm new password"
            className="w-full px-3 py-2 min-h-[40px] text-sm rounded-[6px] border border-[var(--hg-border)] bg-[var(--hg-bg)] text-[var(--hg-fg)] placeholder:text-[var(--hg-muted-fg)] focus:outline-none focus:border-[var(--hg-accent)]"
          />
          {error && <p className="text-xs text-[var(--hg-danger)]">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 min-h-[42px] rounded-[6px] border border-[var(--hg-accent)] bg-[var(--hg-accent)] text-[var(--hg-on-accent)] hover:bg-[var(--hg-accent-hover)] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            <span>{busy ? 'Updating password...' : 'Reset Password & Sign In'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleRequestCode('reset')}
            className="w-full text-center text-[11px] font-semibold text-[var(--hg-muted-fg)] hover:text-[var(--hg-fg)] hover:underline cursor-pointer"
          >
            Resend reset code
          </button>
        </form>
      )}
    </div>
  );
}
