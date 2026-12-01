import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCheck,
  CheckCircle2,
  Circle,
  Play,
  RotateCcw
} from 'lucide-react';
import {
  ALL_COACH_MARK_SCREEN_IDS,
  COACH_MARK_TOURS,
  CoachMarkScreenId
} from '../../data/coachMarkTours';
import { hasSeenScreenTour } from '../../services/coachMarkService';
import { useCoachMarks } from '../../contexts/CoachMarkContext';
import { useProcessingOverlay } from '../../contexts/ProcessingOverlayContext';

export interface TutorialsSettingsViewProps {
  /** Navigate to the target app screen and launch its walkthrough immediately */
  onReplayScreen: (screenId: CoachMarkScreenId) => void;
  /** Return to the main Settings overview and launch the Settings walkthrough */
  onReplaySettingsTour: () => void;
}

interface TutorialGroup {
  id: string;
  title: string;
  screenIds: CoachMarkScreenId[];
}

const TUTORIAL_GROUPS: TutorialGroup[] = [
  {
    id: 'core',
    title: 'Core Screens',
    screenIds: ['schedule', 'tasks', 'tools', 'import_schedule']
  },
  {
    id: 'transit',
    title: 'Jeepney Transit & Maps',
    screenIds: [
      'jeep_hub',
      'jeep_map',
      'jeep_routes',
      'jeep_saved',
      'jeep_campuses',
      'jeep_fare',
      'jeep_safety'
    ]
  },
  {
    id: 'campus',
    title: 'Student Tools & Campus',
    screenIds: [
      'calendar',
      'gpa',
      'budget',
      'spots',
      'weather',
      'emergency',
      'announcements',
      'community',
      'chat'
    ]
  },
  {
    id: 'system',
    title: 'Settings & Info',
    screenIds: ['settings', 'about', 'changelog', 'feedback']
  }
];

export const TutorialsSettingsView: React.FC<TutorialsSettingsViewProps> = ({
  onReplayScreen,
  onReplaySettingsTour
}) => {
  const {
    progress,
    replayAllTutorials,
    replayScreenTutorial,
    skipAllTours,
    replayGeneration
  } = useCoachMarks();
  const { withProcessing } = useProcessingOverlay();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const completionPct = useMemo(() => {
    if (progress.total <= 0) return 0;
    return Math.min(100, Math.round((progress.completed / progress.total) * 100));
  }, [progress.completed, progress.total]);

  // Include any tour IDs that might ever be added outside the explicit groups above
  const groupedSections = useMemo(() => {
    const listed = new Set<CoachMarkScreenId>(TUTORIAL_GROUPS.flatMap((g) => g.screenIds));
    const extras = ALL_COACH_MARK_SCREEN_IDS.filter((id) => !listed.has(id));
    if (extras.length === 0) return TUTORIAL_GROUPS;
    return [
      ...TUTORIAL_GROUPS,
      { id: 'other', title: 'More Screens', screenIds: extras }
    ];
  }, []);

  const handleReplayAllAndStart = async () => {
    setStatusMessage(null);
    await withProcessing(
      {
        message: 'Preparing App Walkthrough',
        submessage: 'Resetting all screen guides and launching tour',
        minVisibleMs: 320
      },
      async () => {
        replayAllTutorials();
      }
    );
    onReplayScreen('schedule');
  };

  const handleResetAllQuiet = () => {
    replayAllTutorials();
    setStatusMessage('All walkthroughs reset. Guides will show as you visit each screen.');
  };

  const handleMarkAllViewed = () => {
    skipAllTours();
    setStatusMessage('All walkthroughs marked as viewed.');
  };

  const handleLaunchSingle = (screenId: CoachMarkScreenId) => {
    setStatusMessage(null);
    if (screenId === 'settings') {
      onReplaySettingsTour();
      return;
    }
    replayScreenTutorial(screenId, false);
    onReplayScreen(screenId);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Progress & Primary Actions Card */}
      <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                Interactive Walkthroughs
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {progress.completed} of {progress.total} guides viewed
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] shrink-0">
            {completionPct}%
          </span>
        </div>

        {/* Minimal Progress Bar */}
        <div className="w-full h-2 rounded-full bg-[var(--nested-bg)] overflow-hidden border border-[var(--card-border)]">
          <div
            className="h-full rounded-full bg-[var(--btn-primary-bg)] transition-all duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>

        {/* Immediate Action Controls */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleReplayAllAndStart}
            className="w-full py-3 px-4 rounded-2xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold flex items-center justify-center gap-2 shadow-sm pressable cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            <span>Replay All &amp; Start Now</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleResetAllQuiet}
              className="py-2.5 px-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] hover:border-[var(--card-hover-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1.5 pressable cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Reset All</span>
            </button>

            <button
              type="button"
              onClick={handleMarkAllViewed}
              className="py-2.5 px-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] hover:border-[var(--card-hover-border)] text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] flex items-center justify-center gap-1.5 pressable cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Mark All Viewed</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border border-sky-500/30 text-xs font-semibold text-[var(--text-primary)] flex items-center gap-2 animate-fade-in">
            <Check className="w-4 h-4 text-sky-500 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      {/* Per-Screen Walkthrough Directory */}
      <div className="space-y-4" data-replay-gen={replayGeneration}>
        {groupedSections.map((group) => {
          const validIds = group.screenIds.filter((id) => Boolean(COACH_MARK_TOURS[id]));
          if (validIds.length === 0) return null;

          return (
            <div key={group.id} className="space-y-2">
              <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-2">
                {group.title}
              </div>

              <div className="rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] overflow-hidden divide-y divide-[var(--card-border)] shadow-xs">
                {validIds.map((screenId) => {
                  const tour = COACH_MARK_TOURS[screenId];
                  const seen = hasSeenScreenTour(tour.screenId, tour.version);

                  return (
                    <div
                      key={screenId}
                      className="px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="shrink-0 flex items-center justify-center">
                          {seen ? (
                            <CheckCircle2 className="w-4 h-4 text-[#30D158]" />
                          ) : (
                            <Circle className="w-4 h-4 text-sky-500" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {tour.label}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] mt-0.5 flex items-center gap-2">
                            <span>
                              {tour.steps.length} {tour.steps.length === 1 ? 'step' : 'steps'}
                            </span>
                            <span>•</span>
                            <span className={seen ? 'text-[#30D158] font-medium' : 'text-sky-500 font-medium'}>
                              {seen ? 'Viewed' : 'Ready'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleLaunchSingle(screenId)}
                        className="shrink-0 min-w-[84px] py-2 px-3 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--btn-primary-bg)] text-[var(--text-primary)] hover:text-[var(--btn-primary-text)] border border-[var(--card-border)] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors pressable cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current shrink-0" />
                        <span>Replay</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default TutorialsSettingsView;
