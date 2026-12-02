import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Compass, Settings, RotateCw, ShieldAlert, Radio } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import {
  LocationAcquisitionStatus,
  promptEnableDeviceLocation,
  requestAppLocationPermissions,
  requestDeviceLocationOn
} from '../../services/locationService';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';

export interface LocationPromptState {
  isOpen: boolean;
  status: Exclude<LocationAcquisitionStatus, 'ok'>;
  title?: string;
  message?: string;
}

interface LocationPromptModalProps {
  state: LocationPromptState | null;
  onClose: () => void;
  onRetry: () => void;
  onOpenedSettings?: () => void;
}

export const LocationPromptModal: React.FC<LocationPromptModalProps> = ({
  state,
  onClose,
  onRetry,
  onOpenedSettings
}) => {
  const [isBusy, setIsBusy] = useState(false);
  const isOpen = Boolean(state?.isOpen);
  const isNative = Capacitor.isNativePlatform();

  useBackHandler(isOpen, onClose, BackPriority.MODAL, 'location_prompt_modal');

  if (!isOpen || !state || typeof document === 'undefined') return null;

  const isPermissionIssue = state.status === 'denied' || state.status === 'permanently_denied';
  const isGpsOff = state.status === 'gps_off';
  const isTimeout = state.status === 'timeout';

  const defaultTitle = isPermissionIssue
    ? 'Location Permission Needed'
    : isGpsOff
      ? 'Turn On Device Location'
      : isTimeout
        ? 'Weak GPS Signal'
        : 'Location Unavailable';

  const defaultMessage = isPermissionIssue
    ? isNative
      ? 'Allow location access so SkwelaDabaw can pinpoint your spot and find nearby jeeps.'
      : 'Allow location access in your browser site settings, then tap Try Again.'
    : isGpsOff
      ? isNative
        ? 'Your phone’s Location (GPS) is turned off. Turn it on to detect your current position.'
        : 'Device Location appears to be turned off. Enable Location on your device, then tap Try Again.'
      : isTimeout
        ? 'Could not lock onto a GPS signal indoors. Move near a window or outdoors and try again.'
        : 'Location services are unavailable on this browser.';

  const primaryLabel = (() => {
    if (isTimeout || state.status === 'unsupported') return 'Try Again';
    if (!isNative) return 'Try Again';
    if (state.status === 'denied') return 'Allow Location';
    if (state.status === 'permanently_denied') return 'Open App Settings';
    return 'Turn On Location';
  })();

  const handlePrimaryAction = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      if (isTimeout || state.status === 'unsupported' || !isNative) {
        onClose();
        onRetry();
        return;
      }

      if (state.status === 'denied') {
        const granted = await requestAppLocationPermissions(false);
        onClose();
        if (granted) {
          onRetry();
        }
        return;
      }

      if (state.status === 'permanently_denied') {
        onOpenedSettings?.();
        onClose();
        await requestAppLocationPermissions(true);
        return;
      }

      if (isGpsOff) {
        // Try authentic 1-tap Google Play Services system popup first; fall back to Settings
        const res = await promptEnableDeviceLocation();
        if (res.enabled) {
          onClose();
          onRetry();
          return;
        }
        onOpenedSettings?.();
        onClose();
        await requestDeviceLocationOn();
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleOpenSettingsFallback = async () => {
    onOpenedSettings?.();
    onClose();
    if (isPermissionIssue) {
      await requestAppLocationPermissions(true);
    } else {
      await requestDeviceLocationOn();
    }
  };

  const Icon = isPermissionIssue ? ShieldAlert : isTimeout ? Radio : Compass;

  return createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm sheet-backdrop-enter select-none"
      onClick={onClose}
    >
      <div
        className="bg-[var(--card-bg)] w-full max-w-sm rounded-3xl border border-[var(--card-border)] shadow-2xl p-6 text-center space-y-4 sheet-enter-spring"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center">
          <Icon className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h4 className="font-bold text-base text-[var(--text-primary)]">
            {state.title || defaultTitle}
          </h4>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            {state.message || defaultMessage}
          </p>
        </div>

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={handlePrimaryAction}
            className="w-full py-2.5 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm pressable hover:opacity-95 disabled:opacity-60 flex items-center justify-center gap-2"
          >
            {isBusy && <RotateCw className="w-3.5 h-3.5 animate-spin" />}
            <span>{primaryLabel}</span>
          </button>

          {isNative && isGpsOff && (
            <button
              type="button"
              onClick={handleOpenSettingsFallback}
              className="w-full py-2 px-4 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 transition-opacity pressable flex items-center justify-center gap-1.5"
            >
              <Settings className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
              <span>Open Location Settings</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 px-4 rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors pressable"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default LocationPromptModal;
