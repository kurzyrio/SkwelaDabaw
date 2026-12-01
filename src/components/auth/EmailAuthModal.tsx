import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  X
} from 'lucide-react';
import {
  confirmPasswordWithEmailOtp,
  createAccountWithEmailPassword,
  sendEmailAuthOtp,
  signInWithEmailPassword,
  StudentAuthSession
} from '../../services/authService';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useProcessingOverlay } from '../../contexts/ProcessingOverlayContext';

export interface EmailAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  campusId?: string;
  deferGuestMigration?: boolean;
  initialMode?: 'signin' | 'signup';
  onAuthenticated: (session: StudentAuthSession, meta?: { authMode: 'signin' | 'signup' }) => void | Promise<void>;
}

type AuthMode = 'signin' | 'signup' | 'forgot';

export const EmailAuthModal: React.FC<EmailAuthModalProps> = ({
  isOpen,
  onClose,
  campusId,
  deferGuestMigration,
  initialMode = 'signin',
  onAuthenticated
}) => {
  const { withProcessing } = useProcessingOverlay();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [signupStep, setSignupStep] = useState<'credentials' | 'otp'>('credentials');
  const [forgotStep, setForgotStep] = useState<'email' | 'otp'>('email');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setSignupStep('credentials');
      setForgotStep('email');
      setPassword('');
      setConfirmPassword('');
      setOtpCode('');
      setErrorMsg(null);
      setInfoMsg(null);
      setIsBusy(false);
    }
  }, [isOpen, initialMode]);

  const handleClose = () => {
    if (isBusy) return;
    onClose();
  };

  useBackHandler(isOpen, handleClose, BackPriority.MODAL, 'email_auth_modal');
  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  const switchMode = (next: AuthMode) => {
    if (isBusy) return;
    setMode(next);
    setSignupStep('credentials');
    setForgotStep('email');
    setOtpCode('');
    setPassword('');
    setConfirmPassword('');
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const validateEmail = (raw: string): string | null => {
    const clean = raw.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return 'Please enter a valid email address.';
    }
    return null;
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMsg(emailErr);
      return;
    }
    if (!password) {
      setErrorMsg('Please enter your password.');
      return;
    }

    setIsBusy(true);
    try {
      await withProcessing(
        {
          message: 'Signing In • Please wait',
          submessage: 'Verifying your account and restoring data',
          minVisibleMs: 250
        },
        async () => {
          const session = await signInWithEmailPassword(
            email.trim().toLowerCase(),
            password,
            campusId || '',
            { deferGuestMigration }
          );
          await onAuthenticated(session, { authMode: 'signin' });
        }
      );
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Unable to sign in. Please check your email and password.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSendSignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMsg(emailErr);
      return;
    }
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsBusy(true);
    try {
      const res = await withProcessing(
        {
          message: 'Sending Verification Code',
          submessage: 'Dispatching 6-digit OTP to your email',
          minVisibleMs: 250
        },
        () => sendEmailAuthOtp(email.trim().toLowerCase(), 'signup')
      );
      if (!res.success) {
        setErrorMsg(res.error || res.message || 'Could not send verification code.');
        return;
      }
      setOtpCode('');
      setSignupStep('otp');
      setInfoMsg(res.message || `We sent a 6-digit code to ${email.trim().toLowerCase()}.`);
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Network error sending verification code.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleVerifySignupOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setErrorMsg('Enter the 6-digit verification code sent to your email.');
      return;
    }

    setIsBusy(true);
    try {
      await withProcessing(
        {
          message: 'Creating Account • Please wait',
          submessage: 'Verifying code and setting up your student profile',
          minVisibleMs: 250
        },
        async () => {
          const session = await createAccountWithEmailPassword(
            email.trim().toLowerCase(),
            password,
            cleanOtp,
            campusId || '',
            { deferGuestMigration }
          );
          await onAuthenticated(session, { authMode: 'signup' });
        }
      );
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Verification failed. Please check the 6-digit code.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleResendOtp = async (purpose: 'signup' | 'password_change') => {
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);
    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMsg(emailErr);
      return;
    }

    setIsBusy(true);
    try {
      const res = await withProcessing(
        {
          message: 'Resending Code • Please wait',
          submessage: 'Sending a fresh 6-digit code to your email',
          minVisibleMs: 250
        },
        () => sendEmailAuthOtp(email.trim().toLowerCase(), purpose)
      );
      if (res.success) {
        setInfoMsg(res.message || 'A new 6-digit code has been sent to your email.');
      } else {
        setErrorMsg(res.error || res.message || 'Failed to resend code.');
      }
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Failed to resend verification code.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSendForgotOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMsg(emailErr);
      return;
    }

    setIsBusy(true);
    try {
      const res = await withProcessing(
        {
          message: 'Sending Reset Code',
          submessage: 'Dispatching 6-digit password reset code',
          minVisibleMs: 250
        },
        () => sendEmailAuthOtp(email.trim().toLowerCase(), 'password_change')
      );
      if (!res.success) {
        setErrorMsg(res.error || res.message || 'Could not send reset code.');
        return;
      }
      setOtpCode('');
      setPassword('');
      setConfirmPassword('');
      setForgotStep('otp');
      setInfoMsg(res.message || `6-digit reset code sent to ${email.trim().toLowerCase()}.`);
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Unable to send reset code right now.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setErrorMsg('Enter the 6-digit code from your email.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('New password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsBusy(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res = await withProcessing(
        {
          message: 'Updating Password • Please wait',
          submessage: 'Verifying reset code and securing account',
          minVisibleMs: 250
        },
        () => confirmPasswordWithEmailOtp(cleanEmail, cleanOtp, password)
      );
      if (!res.success) {
        setErrorMsg(res.error || res.message || 'Invalid or expired reset code.');
        return;
      }

      try {
        await withProcessing(
          {
            message: 'Signing In • Please wait',
            submessage: 'Logging in with your updated password',
            minVisibleMs: 250
          },
          async () => {
            const session = await signInWithEmailPassword(cleanEmail, password, campusId || '', {
              deferGuestMigration
            });
            await onAuthenticated(session, { authMode: 'signin' });
          }
        );
      } catch {
        setMode('signin');
        setForgotStep('email');
        setOtpCode('');
        setConfirmPassword('');
        setInfoMsg('Password updated! Sign in with your new password.');
      }
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Unable to reset password.');
    } finally {
      setIsBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm sheet-backdrop-enter select-none"
      onClick={handleClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="email-auth-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[var(--modal-bg)] border border-[var(--card-border)] shadow-2xl overflow-hidden flex flex-col max-h-[90vh] sheet-enter-spring"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--card-border)] bg-[var(--nested-bg)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {mode === 'forgot' ? (
              <button
                type="button"
                onClick={() => switchMode('signin')}
                disabled={isBusy}
                aria-label="Back to Sign In"
                className="w-10 h-10 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-10 h-10 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                <Mail className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h3 id="email-auth-modal-title" className="text-sm font-bold text-[var(--text-primary)] truncate">
                {mode === 'forgot'
                  ? 'Reset Password'
                  : mode === 'signup'
                    ? 'Create Email Account'
                    : 'Sign In with Email'}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                {mode === 'forgot'
                  ? 'Verify via 6-digit email code'
                  : 'Sync schedules & tasks across devices'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            aria-label="Close Email Auth"
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {mode !== 'forgot' && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)]">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-500 text-xs font-semibold flex items-start gap-2 animate-fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-snug">{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs font-semibold flex items-start gap-2 animate-fade-in">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-snug">{infoMsg}</span>
            </div>
          )}

          {/* MODE 1: SIGN IN (Email + Password, NO OTP) */}
          {mode === 'signin' && (
            <form onSubmit={handleSignInSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Email Address
                </label>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setForgotStep('email');
                      setPassword('');
                      setConfirmPassword('');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-[11px] font-bold text-sky-500 hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-3 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-50"
              >
                {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isBusy ? 'Signing In...' : 'Sign In'}</span>
              </button>
            </form>
          )}

          {/* MODE 2: CREATE ACCOUNT (Email + Password -> 6-digit Email OTP) */}
          {mode === 'signup' && signupStep === 'credentials' && (
            <form onSubmit={handleSendSignupOtp} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Email Address
                </label>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Create Password (min. 6 characters)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="new-password"
                    autoComplete="new-password"
                    minLength={6}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="confirm-password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-3 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-50"
              >
                {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isBusy ? 'Sending Verification Code...' : 'Send 6-Digit Verification Code'}</span>
              </button>
            </form>
          )}

          {mode === 'signup' && signupStep === 'otp' && (
            <form onSubmit={handleVerifySignupOtp} className="space-y-3.5">
              <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-2 text-xs">
                <span className="text-[var(--text-secondary)] truncate">
                  Code sent to <strong className="text-[var(--text-primary)]">{email.trim().toLowerCase()}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSignupStep('credentials');
                    setOtpCode('');
                    setErrorMsg(null);
                  }}
                  className="text-[11px] font-bold text-sky-500 hover:underline shrink-0 cursor-pointer"
                >
                  Edit
                </button>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  6-Digit Email Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-4 py-3 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] font-mono text-center text-lg tracking-[0.4em] font-bold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy || otpCode.length !== 6}
                className="w-full py-3 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-50"
              >
                {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isBusy ? 'Verifying Account...' : 'Verify & Continue'}</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleResendOtp('signup')}
                className="w-full py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
              >
                Resend 6-digit code
              </button>
            </form>
          )}

          {/* MODE 3: FORGOT PASSWORD (6-digit Email OTP Reset Flow) */}
          {mode === 'forgot' && forgotStep === 'email' && (
            <form onSubmit={handleSendForgotOtp} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Account Email Address
                </label>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy}
                className="w-full py-3 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-50"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>{isBusy ? 'Sending Code...' : 'Send 6-Digit Reset Code'}</span>
              </button>
            </form>
          )}

          {mode === 'forgot' && forgotStep === 'otp' && (
            <form onSubmit={handleConfirmForgotPassword} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  6-Digit Email Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-4 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] font-mono text-center text-base tracking-[0.35em] font-bold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  New Password (min. 6 characters)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="new-password"
                    autoComplete="new-password"
                    minLength={6}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Confirm New Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="confirm-new-password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] text-xs font-semibold focus:outline-hidden focus:border-[var(--btn-primary-bg)]"
                />
              </div>

              <button
                type="submit"
                disabled={isBusy || otpCode.length !== 6}
                className="w-full py-3 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-50"
              >
                {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isBusy ? 'Updating Password...' : 'Reset Password & Sign In'}</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleResendOtp('password_change')}
                className="w-full py-2 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-40"
              >
                Resend 6-digit code
              </button>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
