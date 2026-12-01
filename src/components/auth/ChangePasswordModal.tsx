import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Mail, X } from 'lucide-react';
import { confirmPasswordWithEmailOtp, sendEmailAuthOtp } from '../../services/authService';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useProcessingOverlay } from '../../contexts/ProcessingOverlayContext';

export interface ChangePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  email: string;
  hasPassword: boolean;
  onSuccess: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  onClose,
  email,
  hasPassword,
  onSuccess
}) => {
  const { withProcessing } = useProcessingOverlay();
  const [step, setStep] = useState<'request' | 'verify'>('request');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('request');
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setIsBusy(false);
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [isOpen]);

  const handleClose = () => {
    if (isBusy) return;
    onClose();
  };

  useBackHandler(isOpen, handleClose, BackPriority.MODAL, 'settings_change_password_modal');
  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  const cleanEmail = email.trim().toLowerCase();

  const handleSendOtp = async () => {
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Your account does not have a valid email address linked.');
      return;
    }

    setIsBusy(true);
    try {
      const res = await withProcessing(
        {
          message: 'Sending Email Code',
          submessage: 'Dispatching 6-digit verification OTP',
          minVisibleMs: 250
        },
        () => sendEmailAuthOtp(cleanEmail, 'password_change')
      );
      if (!res.success) {
        setErrorMsg(res.error || res.message || 'Unable to send verification code.');
        return;
      }
      setStep('verify');
      setOtpCode('');
      setInfoMsg(res.message || `6-digit code sent to ${cleanEmail}.`);
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Network error sending email code.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setErrorMsg('Enter the 6-digit verification code sent to your email.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }

    setIsBusy(true);
    try {
      const res = await withProcessing(
        {
          message: 'Updating Password • Please wait',
          submessage: 'Verifying OTP and securing your account',
          minVisibleMs: 250
        },
        () => confirmPasswordWithEmailOtp(cleanEmail, cleanOtp, newPassword)
      );
      if (!res.success) {
        setErrorMsg(res.error || res.message || 'Could not update password. Check your verification code.');
        return;
      }
      try {
        localStorage.setItem('skwela_password_set', 'true');
      } catch {}
      onSuccess();
      onClose();
    } catch (err: unknown) {
      setErrorMsg((err as { message?: string })?.message || 'Unable to update password right now.');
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
        aria-labelledby="change-password-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[var(--modal-bg)] border border-[var(--card-border)] shadow-2xl overflow-hidden flex flex-col max-h-[88vh] sheet-enter-spring"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--card-border)] bg-[var(--nested-bg)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="change-password-modal-title" className="text-sm font-bold text-[var(--text-primary)] truncate">
                {hasPassword ? 'Change Password' : 'Set Account Password'}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                Verified via 6-digit email OTP
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            aria-label="Close Password Modal"
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center gap-2.5 text-xs">
            <Mail className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)] block">
                Account Email
              </span>
              <span className="font-semibold text-[var(--text-primary)] truncate block">
                {cleanEmail || 'No email linked'}
              </span>
            </div>
          </div>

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

          {step === 'request' ? (
            <div className="space-y-4">
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                To protect your account, we will send a 6-digit verification code to your registered email address before {hasPassword ? 'changing' : 'setting'} your password.
              </p>

              <button
                type="button"
                onClick={handleSendOtp}
                disabled={isBusy || !cleanEmail}
                className="w-full py-3 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-50"
              >
                {isBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isBusy ? 'Sending 6-Digit Code...' : 'Send 6-Digit Email Code'}</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleConfirmPassword} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  6-Digit Verification Code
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
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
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
                  name="confirm-password"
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
                <span>{isBusy ? 'Saving Password...' : (hasPassword ? 'Update Password' : 'Set Account Password')}</span>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={handleSendOtp}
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
