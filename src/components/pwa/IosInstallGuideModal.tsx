import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Compass, Copy, ExternalLink, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import {
  getIosInAppBrowserName,
  isIpadDevice,
  isIosDevice,
  isIosSafariBrowser,
  isStandalonePwa
} from '../../utils/platform';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';

const IOS_INSTALL_SNOOZE_KEY = 'skweladabaw_ios_install_snoozed_until';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function isIosInstallGuideSnoozed(): boolean {
  try {
    const raw = localStorage.getItem(IOS_INSTALL_SNOOZE_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

export function snoozeIosInstallGuide(days = 7): void {
  try {
    const durationMs = Math.max(1, days) * 24 * 60 * 60 * 1000;
    localStorage.setItem(IOS_INSTALL_SNOOZE_KEY, String(Date.now() + durationMs));
  } catch {
    // ignore storage errors
  }
}

export function clearIosInstallGuideSnooze(): void {
  try {
    localStorage.removeItem(IOS_INSTALL_SNOOZE_KEY);
  } catch {
    // ignore storage errors
  }
}

export interface IosInstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  forceShow?: boolean;
}

export const IosInstallGuideModal: React.FC<IosInstallGuideModalProps> = ({
  isOpen,
  onClose,
  forceShow = false
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  useBackHandler(isOpen, onClose, BackPriority.MODAL, 'ios_install_guide_modal');
  useBodyScrollLock(isOpen);

  if (!isOpen) return null;
  if (!forceShow && isIosInstallGuideSnoozed()) return null;

  const isStandalone = isStandalonePwa();
  const isIos = isIosDevice();
  const isIpad = isIpadDevice();
  const inAppBrowser = getIosInAppBrowserName();
  const isSafari = isIosSafariBrowser();

  const isRestrictedInApp =
    inAppBrowser === 'Messenger' ||
    inAppBrowser === 'Facebook' ||
    inAppBrowser === 'Instagram' ||
    inAppBrowser === 'TikTok';
  const isThirdPartyIosBrowser =
    inAppBrowser === 'Chrome' || inAppBrowser === 'Firefox' || inAppBrowser === 'Edge';

  const handleCopyCurrentUrl = async () => {
    try {
      const targetUrl = typeof window !== 'undefined' ? window.location.origin : 'https://skweladabaw.web.app';
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSnoozeSevenDays = () => {
    snoozeIosInstallGuide(7);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm sheet-backdrop-enter select-none"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ios-install-guide-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[var(--modal-bg)] border border-[var(--card-border)] shadow-2xl overflow-hidden flex flex-col max-h-[88vh] sheet-enter-spring"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--card-border)] bg-[var(--nested-bg)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3
                id="ios-install-guide-title"
                className="text-sm font-bold text-[var(--text-primary)] truncate"
              >
                {isStandalone ? 'App Already Installed' : 'Install SkwelaDabaw App'}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                {isRestrictedInApp
                  ? `Opened in ${inAppBrowser} in-app browser`
                  : isIpad
                    ? 'iPadOS Home Screen Setup'
                    : isIos
                      ? 'iPhone Home Screen Setup'
                      : 'Add to Home Screen for offline access'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Install Guide"
            className="w-11 h-11 rounded-2xl flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          {isStandalone ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-500 font-semibold flex items-center gap-2.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>SkwelaDabaw is running as an installed Home Screen app with full PWA capabilities.</span>
            </div>
          ) : isRestrictedInApp ? (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                <p className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <ExternalLink className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Open in Safari to Install</span>
                </p>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {inAppBrowser} disables Home Screen app installation and Class Reminder Push Alerts inside its built-in browser.
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-[var(--text-primary)]">
                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <p className="leading-relaxed">
                    Tap the <strong>•••</strong> or <strong>Share</strong> menu in {inAppBrowser} and choose <strong>Open in Safari</strong> (or <strong>Open in Browser</strong>).
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <p className="leading-relaxed">
                    In Safari, tap <strong>Share</strong> and select <strong>Add to Home Screen</strong>.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyCurrentUrl}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-bold text-[var(--text-primary)] flex items-center justify-center gap-2 pressable cursor-pointer"
              >
                {copiedUrl ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copiedUrl ? 'App Link Copied — Paste in Safari' : 'Copy App Link for Safari'}</span>
              </button>
            </div>
          ) : isThirdPartyIosBrowser ? (
            <div className="space-y-3">
              <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-1.5">
                <p className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <Compass className="w-4 h-4 text-sky-500 shrink-0" />
                  <span>You are using {inAppBrowser} on {isIpad ? 'iPad' : 'iPhone'}</span>
                </p>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  For the most reliable offline transit cache and Class Reminder Push Alerts, open SkwelaDabaw in Safari, or use {inAppBrowser}&rsquo;s Share menu.
                </p>
              </div>

              <div className="space-y-2.5 text-xs text-[var(--text-primary)]">
                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <p className="leading-relaxed">
                    Tap the <strong>Share</strong> icon in the top-right address bar of {inAppBrowser} (or open this link in <strong>Safari</strong>).
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[var(--card-bg)] border border-[var(--card-border)] font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <p className="leading-relaxed">
                    Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyCurrentUrl}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-bold text-[var(--text-primary)] flex items-center justify-center gap-2 pressable cursor-pointer"
              >
                {copiedUrl ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                <span>{copiedUrl ? 'Link Copied' : 'Copy Link to Open in Safari'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Install SkwelaDabaw on your {isIpad ? 'iPad' : isIos ? 'iPhone' : 'device'} for full-screen access, offline Davao jeepney maps, and Class Reminder Alerts.
              </p>

              <div className="space-y-2.5 text-xs text-[var(--text-primary)]">
                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center shrink-0">
                    <Share className="w-4 h-4 text-sky-500" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="font-bold">1. Tap the Share button</p>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {isIpad
                        ? 'Look in the top-right toolbar of Safari next to the address bar.'
                        : isSafari || isIos
                          ? 'Look in the bottom toolbar at the center of Safari.'
                          : 'Open your browser menu or Share button.'}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center shrink-0">
                    <PlusSquare className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="font-bold">2. Choose &ldquo;Add to Home Screen&rdquo;</p>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      Scroll down the Share sheet, tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong> in the top-right corner.
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-start gap-3">
                  <div className="w-7 h-7 rounded-xl bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4 text-[var(--text-primary)]" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="font-bold">3. Launch from Home Screen</p>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      Open the SkwelaDabaw icon from your Home Screen to unlock Class Reminder Web Push alerts.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-4 border-t border-[var(--card-border)] bg-[var(--nested-bg)] flex items-center justify-between gap-2">
          {!isStandalone ? (
            <button
              type="button"
              onClick={handleSnoozeSevenDays}
              className="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] transition-colors cursor-pointer"
            >
              Remind in 7 Days
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold shadow-xs pressable cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export { SEVEN_DAYS_MS };
