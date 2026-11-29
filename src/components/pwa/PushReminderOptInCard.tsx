import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Loader2, Send, Smartphone, X } from 'lucide-react';
import {
  disableWebPushReminders,
  enableWebPushReminders,
  getWebPushStatus,
  sendTestWebPush,
  WebPushStatus
} from '../../services/webPushService';
import { isIosDevice } from '../../utils/platform';

export interface PushReminderOptInCardProps {
  isLoggedIn: boolean;
  onOpenInstallGuide?: () => void;
  compact?: boolean;
  onDismiss?: () => void;
  onSubscribed?: () => void;
}

export const PushReminderOptInCard: React.FC<PushReminderOptInCardProps> = ({
  isLoggedIn,
  onOpenInstallGuide,
  compact = false,
  onDismiss,
  onSubscribed
}) => {
  const [status, setStatus] = useState<WebPushStatus | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const refreshStatus = useCallback(async () => {
    try {
      const next = await getWebPushStatus();
      setStatus(next);
    } catch {
      // ignore status check errors
    }
  }, []);

  useEffect(() => {
    refreshStatus();
    const handleVisibility = () => {
      if (!document.hidden) {
        refreshStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [refreshStatus, isLoggedIn]);

  const handleTogglePush = async () => {
    if (isBusy) return;
    setIsBusy(true);
    setFeedback(null);

    try {
      if (status?.subscribed) {
        const res = await disableWebPushReminders();
        setFeedback({
          type: res.success ? 'success' : 'error',
          text: res.message || res.error || 'Updated alert settings.'
        });
      } else {
        const res = await enableWebPushReminders();
        setFeedback({
          type: res.success ? 'success' : 'error',
          text: res.message || res.error || 'Unable to enable alerts.'
        });
        if (res.success) {
          onSubscribed?.();
        }
      }
      await refreshStatus();
    } finally {
      setIsBusy(false);
    }
  };

  const handleSendTest = async () => {
    if (isSendingTest) return;
    setIsSendingTest(true);
    setFeedback(null);
    try {
      const res = await sendTestWebPush();
      setFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message || res.error || 'Test push requested.'
      });
      await refreshStatus();
    } finally {
      setIsSendingTest(false);
    }
  };

  const ios = isIosDevice();
  const isStandalone = Boolean(status?.isStandalone);
  const isSupported = Boolean(status?.supported);
  const isSubscribed = Boolean(status?.subscribed);
  const isDenied = status?.permission === 'denied';

  return (
    <div className={`${compact ? 'p-4 rounded-2xl space-y-3' : 'p-5 rounded-3xl space-y-4'} bg-[var(--card-bg)] border border-[var(--card-border)]`}>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
            <Bell className="w-4 h-4 text-[var(--text-primary)] shrink-0" />
            <span>Class Reminder Alerts (Web Push)</span>
          </h4>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {isStandalone
              ? status?.isDeclarative
                ? 'Receive background class and routine reminders via Declarative Web Push.'
                : 'Receive background class and routine reminders even when the app is closed.'
              : ios
                ? 'Install SkwelaDabaw to your iPhone or iPad Home Screen first to enable background Web Push alerts.'
                : 'Available when launched as an installed standalone PWA.'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isSubscribed && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-500">
              <CheckCircle2 className="w-4 h-4" />
              <span>Active</span>
            </span>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss class alert prompt"
              title="Dismiss"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {!isStandalone ? (
        <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[var(--text-secondary)]">
            <Smartphone className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
            <span>
              {ios
                ? 'Open in Safari and choose Share → Add to Home Screen to unlock push notifications.'
                : 'Add SkwelaDabaw to your Home Screen or desktop app to enable push alerts.'}
            </span>
          </div>
          {onOpenInstallGuide && (
            <button
              type="button"
              onClick={onOpenInstallGuide}
              className="px-3.5 py-2 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold shrink-0 pressable cursor-pointer"
            >
              Install App Guide
            </button>
          )}
        </div>
      ) : !isSupported ? (
        <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
          {status?.reason || 'Web Push notifications are not supported in this environment.'}
        </div>
      ) : !isLoggedIn ? (
        <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
          Sign in to your SkwelaDabaw account in Account &amp; Profile to activate server-scheduled class push reminders.
        </div>
      ) : (
        <div className="space-y-3">
          {isDenied && (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-[var(--text-primary)] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <span>
                {ios
                  ? 'Notifications are blocked. Open iOS Settings > SkwelaDabaw > Notifications and toggle Allow Notifications on.'
                  : 'Notification permission is blocked in browser settings.'}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTogglePush}
              disabled={isBusy}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-50 ${
                isSubscribed
                  ? 'bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)]'
                  : 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] shadow-xs'
              }`}
            >
              {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isBusy
                  ? 'Updating...'
                  : isSubscribed
                    ? 'Turn Off Push Alerts'
                    : 'Enable Class Reminder Alerts'}
              </span>
            </button>

            {isSubscribed && (
              <button
                type="button"
                onClick={handleSendTest}
                disabled={isSendingTest}
                className="px-4 py-2.5 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1.5 pressable cursor-pointer disabled:opacity-50"
              >
                {isSendingTest ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{isSendingTest ? 'Sending...' : 'Send Test Push'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3 rounded-2xl text-xs font-medium flex items-center gap-2 animate-fade-in ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-500'
              : 'bg-rose-500/10 border border-rose-500/25 text-rose-500'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </div>
  );
};
