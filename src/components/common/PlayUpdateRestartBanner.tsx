import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  PlayUpdateSnapshot,
  completePlayFlexibleUpdate,
  dismissPlayRestartBannerForSession,
  getPlayUpdateSnapshot,
  subscribePlayUpdateState
} from '../../services/playInAppUpdateService';

export interface PlayUpdateRestartBannerProps {
  /** Keep hidden while splash screen, onboarding, or maintenance screen is open */
  hidden?: boolean;
}

/**
 * Minimalist dark-mode / glassmorphism floating banner shown ONLY after a Google Play
 * Flexible In-App Update has finished downloading in the background (`InstallStatus.DOWNLOADED`).
 */
export const PlayUpdateRestartBanner: React.FC<PlayUpdateRestartBannerProps> = ({
  hidden = false
}) => {
  const [snapshot, setSnapshot] = useState<PlayUpdateSnapshot>(getPlayUpdateSnapshot);

  useEffect(() => {
    return subscribePlayUpdateState(setSnapshot);
  }, []);

  const isVisible =
    !hidden &&
    !snapshot.sessionDismissed &&
    (snapshot.status === 'downloaded' || snapshot.status === 'restarting');

  if (!isVisible) return null;

  const isRestarting = snapshot.status === 'restarting';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(max(env(safe-area-inset-bottom),0.75rem)+4.75rem)] md:bottom-5 left-0 right-0 px-4 z-[9998] flex justify-center pointer-events-none select-none animate-slide-up"
    >
      <div className="pointer-events-auto flex items-center justify-between gap-3 pl-3.5 pr-2.5 py-2.5 rounded-2xl bg-[var(--modal-bg)]/90 backdrop-blur-xl border border-[var(--card-border)] text-[var(--text-primary)] shadow-2xl max-w-sm w-full">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-500 flex items-center justify-center shrink-0">
            <RefreshCw className={`w-4 h-4 ${isRestarting ? 'animate-spin' : ''}`} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--text-primary)] truncate">
              {isRestarting ? 'Restarting to update…' : 'Update ready'}
            </p>
            <p className="text-[11px] text-[var(--text-secondary)] truncate">
              Restart to apply the latest version
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isRestarting}
            onClick={() => {
              completePlayFlexibleUpdate().catch(() => {});
            }}
            className="px-3.5 py-1.5 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold shadow-xs hover:opacity-90 active:scale-95 transition-all cursor-pointer pressable disabled:opacity-50"
          >
            {isRestarting ? 'Applying' : 'Restart'}
          </button>

          {!isRestarting && (
            <button
              type="button"
              onClick={dismissPlayRestartBannerForSession}
              aria-label="Dismiss update banner"
              className="p-1.5 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default PlayUpdateRestartBanner;
