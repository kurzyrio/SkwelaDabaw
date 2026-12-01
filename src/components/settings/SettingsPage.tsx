import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  ArrowLeft,
  User, 
  Palette, 
  Database, 
  Download, 
  Upload,
  RefreshCw, 
  Lock, 
  LogOut,
  Trash2,
  Smartphone,
  Building2,
  ChevronRight,
  ChevronDown,
  Shield,
  Info,
  Check,
  CheckSquare,
  AlertTriangle,
  Clock,
  UserCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  School,
  Lightbulb,
  Bus,
  Bug,
  Globe,
  Compass,
  MessageSquare,
  Heart,
  Bell,
  Moon,
  Sun,
  Zap,
  Activity,
  Volume2,
  Wand2,
  GraduationCap,
  FileText,
  ShieldCheck,
  Calendar,
  Wallet,
  LayoutGrid,
  ListOrdered,
  Eye,
  EyeOff,
  KeyRound,
  CheckCheck,
  ExternalLink,
  Bot,
  CloudSun,
  QrCode,
  Mail,
  RotateCcw,
  BookOpen
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { LegalModal } from '../common/LegalModal';
import { SelectWithOther } from '../common/SelectWithOther';
import { CustomSelect } from '../common/CustomSelect';
import { db, clearAllDexieData } from '../../db';
import { DAVAO_CAMPUSES } from '../../data/davaoCampuses';
import { 
  getNativeOverlayState,
  isOverlayPermitted, 
  requestOverlayPerm, 
  startEagleOverlay, 
  stopEagleOverlay, 
  resetEagleBubblePosition,
  setEagleOverlayEnabledPref, 
  isEagleOverlayEnabledPref,
  autoSyncCurrentStateToOverlay 
} from '../../services/eagleOverlayService';
import { flushPendingSync } from '../../services/taskSyncService';
import {
  StudentAuthSession,
  signInWithGoogle,
  signOutUser,
  rollbackFailedAuth,
  setOnboardingCompleted,
  saveSession,
  getSavedSession,
  setDeferredGuestChoicePending,
  checkUserHasFirebasePassword
} from '../../services/authService';
import { isAndroidNative, isIosDevice, isStandalonePwa } from '../../utils/platform';
import {
  getOfflineTransitPackStatus,
  downloadOfflineTransitPack,
  clearOfflineTransitPack
} from '../../services/pwaLifecycle';
import { EmailAuthModal } from '../auth/EmailAuthModal';
import { ChangePasswordModal } from '../auth/ChangePasswordModal';
import { IosInstallGuideModal } from '../pwa/IosInstallGuideModal';
import { PushReminderOptInCard } from '../pwa/PushReminderOptInCard';
import { 
  checkUsernameAvailable, 
  updateUsername, 
  fetchLiveUserProfile, 
  UserAccountRecord, 
  saveUserProfile, 
  checkExistingUserDetailed,
  saveLocalUserRecord,
  updateUserProfileFields,
  deleteUserAccount,
  getPendingGuestDataCounts,
  hasPendingGuestSnapshot,
  restorePendingGuestDataToDexie,
  clearPendingGuestData,
  PendingGuestDataCounts
} from '../../services/userService';
import { syncLocalDataToCloud, queueCloudSync, syncCloudDataBiDirectional, LAST_SYNC_KEY } from '../../services/cloudSyncService';
import { AccountLinkSyncModal } from '../auth/AccountLinkSyncModal';
import { useProcessingOverlay } from '../../contexts/ProcessingOverlayContext';
import { EagleBuddy } from '../common/EagleBuddy';
import { ScheduleImportModal } from '../schedule/ScheduleImportModal';
import { CachedAvatar } from '../common/CachedAvatar';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useAppLanguage, AppLanguage, t } from '../../services/languageService';
import { isAudioEnabled, setAudioEnabled } from '../../utils/audio';
import { CURRENT_APP_VERSION } from '../../services/updateService';
import { 
  sendTestNotification, 
  NOTIFICATION_THEMES, 
  NotificationThemeConfig,
  resolveNotificationTheme,
  updatePersistentNextClassNotification,
  refreshUnremovableClassNotification,
  cancelPersistentNextClassNotification,
  cancelAllAccountReminders,
  requestNotificationPermission,
  checkNotificationPermission,
  scheduleAllClassSchedulesReminders,
  syncIngatNotificationsForLiveToggle
} from '../../services/notificationService';
import { requestBatteryExemption, isBatteryExemptionActive, syncScheduleToWidgets, syncTasksToWidgets, syncRoutinesToWidgets, syncWeatherAlertPreference } from '../../services/widgetService';
import {
  TapEffectStyle,
  TapSoundType,
  getSavedTapEffectStyle,
  getSavedTapSound,
  getSavedTapSpeed,
  isTapEffectEnabled,
  playTapSound,
  notifyTapSettingsChange
} from '../common/ScreenTapEffect';
import {
  AVAILABLE_THEMES,
  ThemeConfig,
  applyTheme,
  getTheme,
  getCustomThemes,
  hydrateCustomThemes,
  deleteCustomThemeAndFallback
} from '../../themes';
import { THEME_PORTAL_BASE_URL } from '../../services/themeDownloadService';
import { ThemeInstallModal } from '../themes/ThemeInstallModal';
import { ThemeQrScannerModal } from '../themes/ThemeQrScannerModal';

export interface UserSession extends StudentAuthSession {
  lastUsernameChange?: string;
  isVerified?: boolean;
  presetTag?: string;
  customTag?: string;
  customTagBg?: string;
  customTagColor?: string;
}

export type SettingsCategory = 
  | 'account'
  | 'theme'
  | 'tap_fx'
  | 'overlay'
  | 'academic'
  | 'notifications'
  | 'sync'
  | 'tasks'
  | 'general'
  | 'tutorials'
  | 'diagnostics'
  | 'about';

export interface CategoryOption {
  id: SettingsCategory;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const SETTINGS_CATEGORIES: CategoryOption[] = [
  {
    id: 'account',
    label: 'Account & Profile',
    description: 'Name, username, campus, course & Google account',
    icon: User
  },
  {
    id: 'theme',
    label: 'Appearance & Themes',
    description: 'Color themes, dark mode & mascot language',
    icon: Palette
  },
  {
    id: 'tap_fx',
    label: 'Touch Effects & Sound',
    description: 'Particle bursts, audio feedback & tap preview',
    icon: Zap
  },
  {
    id: 'overlay',
    label: 'Eagle Floating Bubble',
    description: 'Optional floating bubble & quick glance',
    icon: Compass
  },
  {
    id: 'academic',
    label: 'Schedule & Timetable',
    description: 'Default view, reminder timing & Baon daily budget',
    icon: Calendar
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'Class alert themes & persistent status bar',
    icon: Bell
  },
  {
    id: 'sync',
    label: 'Tasks & Cloud Sync',
    description: 'Offline Dexie database & cloud account backup',
    icon: CheckSquare
  },
  {
    id: 'tutorials',
    label: 'App Tutorials',
    description: 'Interactive walkthroughs & per-screen replay',
    icon: BookOpen
  },
  {
    id: 'diagnostics',
    label: 'Diagnostics & Privacy',
    description: 'Anonymous crash logs, Wi-Fi data saver & developer assurance',
    icon: Shield
  },
  {
    id: 'about',
    label: 'About & System',
    description: 'App version, update checker & database reset',
    icon: Info
  }
];

const TAP_STYLE_OPTIONS: { id: TapEffectStyle; name: string; desc: string; icon: string }[] = [
  { id: 'feathers', name: 'Eagle Feathers', desc: 'Soft floating Davao eagle plumes', icon: '🦅' },
  { id: 'stars_sparks', name: 'Stars & Sparks', desc: 'Luminous starlight & radiant sparks', icon: '✨' },
  { id: 'cyber_rings', name: 'Cyber Rings', desc: 'Expanding neon sci-fi geometric rings', icon: '⭕' },
  { id: 'hearts_affinity', name: 'Student Hearts', desc: 'Warm floating affinity heart bursts', icon: '💖' },
  { id: 'comic_burst', name: 'Comic Burst', desc: 'Dynamic pop-art comic action sparks', icon: '💥' },
  { id: 'bubble_pop', name: 'Bubble Pop', desc: 'Rising translucent buoyant spheres', icon: '🫧' },
  { id: 'firework_confetti', name: 'Confetti Flares', desc: 'Festive celebratory paper burst', icon: '🎉' },
  { id: 'none', name: 'No Particles', desc: 'Clean touch without visual particles', icon: '🚫' },
];

const TAP_SOUND_OPTIONS: { id: TapSoundType; name: string; desc: string; icon: string }[] = [
  { id: 'auto', name: 'Auto Match', desc: 'Adaptive sound tailored to chosen particles', icon: '🎵' },
  { id: 'chirp', name: 'Eagle Chirp', desc: 'Playful Bayani chirp tone', icon: '🦅' },
  { id: 'pop', name: 'Gentle Pop', desc: 'Subtle clean tactile click', icon: '🔘' },
  { id: 'sparkle', name: 'Sparkle Chime', desc: 'Glinting musical bell tone', icon: '✨' },
  { id: 'laser', name: 'Laser Beam', desc: 'Futuristic synth sweep sound', icon: '⚡' },
  { id: 'heart', name: 'Heart Harmonic', desc: 'Warm melodic chord', icon: '💖' },
  { id: 'bubble', name: 'Bubble Plop', desc: 'Light upward watery droplet', icon: '🫧' },
  { id: 'none', name: 'Silent', desc: 'No sound on tap', icon: '🔇' },
];

const TAP_SPEED_OPTIONS: { id: 'snappy' | 'normal' | 'gentle'; name: string; desc: string }[] = [
  { id: 'snappy', name: 'Snappy', desc: '0.35s rapid burst' },
  { id: 'normal', name: 'Normal', desc: '0.55s balanced drift' },
  { id: 'gentle', name: 'Gentle', desc: '0.85s slow float' },
];

import { DiagnosticsSettingsView } from './DiagnosticsSettingsView';
import { TutorialsSettingsView } from './TutorialsSettingsView';
import { useCoachMarks, useScreenCoachMarks } from '../../contexts/CoachMarkContext';
import type { CoachMarkScreenId } from '../../data/coachMarkTours';

interface SettingsPageProps {
  userSession: UserSession;
  onUpdateSession: (updated: UserSession) => void;
  currentTheme?: string;
  onChangeTheme?: (theme: string) => void;
  onBack: () => void;
  onOpenAbout?: () => void;
  onOpenChangelog?: () => void;
  onOpenFeedback?: () => void;
  onReplayTutorialScreen?: (screenId: CoachMarkScreenId) => void;
  initialCategory?: SettingsCategory;
  onLogout?: () => void;
  onStartFreshOnboarding?: (googleSession: StudentAuthSession) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  userSession,
  onUpdateSession,
  currentTheme = 'bw-light',
  onChangeTheme,
  onBack,
  onOpenAbout,
  onOpenChangelog,
  onOpenFeedback,
  onReplayTutorialScreen,
  initialCategory,
  onLogout,
  onStartFreshOnboarding
}) => {
  const { withProcessing, showProcessing, hideProcessing } = useProcessingOverlay();
  const { replayScreenTutorial, progress: tutorialProgress } = useCoachMarks();
  const [activeCategory, setActiveCategory] = useState<SettingsCategory | null>(initialCategory || null);
  const [isOverlayPermGranted, setIsOverlayPermGranted] = useState<boolean>(false);
  const [taskMetrics, setTaskMetrics] = useState<{ total: number; pending: number; synced: number }>({
    total: 0,
    pending: 0,
    synced: 0
  });
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState<boolean>(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState<boolean>(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [isNotifSettingsModalOpen, setIsNotifSettingsModalOpen] = useState<boolean>(false);
  const [resetSuccessToast, setResetSuccessToast] = useState<boolean>(false);
  const [isEmailAuthOpen, setIsEmailAuthOpen] = useState<boolean>(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState<boolean>(false);
  const [hasAccountPassword, setHasAccountPassword] = useState<boolean>(() => {
    try {
      return localStorage.getItem('skwela_password_set') === 'true';
    } catch {
      return false;
    }
  });
  const [passwordSuccessToast, setPasswordSuccessToast] = useState<string | null>(null);
  const [isIosInstallGuideOpen, setIsIosInstallGuideOpen] = useState<boolean>(false);

  const [transitPackStatus, setTransitPackStatus] = useState<{
    installed: boolean;
    cachedFiles: number;
    totalFiles: number;
    totalBytes: number;
    lastUpdatedAt: string | null;
  } | null>(null);
  const [transitPackProgress, setTransitPackProgress] = useState<{
    completed: number;
    total: number;
    currentAsset: string;
    bytesLoaded: number;
    percent: number;
  } | null>(null);
  const [isDownloadingTransitPack, setIsDownloadingTransitPack] = useState<boolean>(false);
  const [transitPackFeedback, setTransitPackFeedback] = useState<string | null>(null);

  // Eagle Floating Bubble State
  const [eagleOverlayEnabled, setEagleOverlayEnabled] = useState<boolean>(() => {
    return isEagleOverlayEnabledPref();
  });
  const pendingOverlayEnableRef = useRef<boolean>(false);
  const [eagleResetFeedback, setEagleResetFeedback] = useState<string | null>(null);

  // Check overlay state & task metrics
  const checkPerm = useCallback(async () => {
    if (!isAndroidNative()) return;
    const state = await getNativeOverlayState();
    setIsOverlayPermGranted(state.granted);
    if (!pendingOverlayEnableRef.current) {
      setEagleOverlayEnabled(state.enabled);
      setEagleOverlayEnabledPref(state.enabled);
    }
  }, []);

  const refreshTransitPackStatus = useCallback(async () => {
    if (isAndroidNative()) return;
    try {
      const status = await getOfflineTransitPackStatus();
      setTransitPackStatus(status);
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (userSession.isLoggedIn) {
      checkUserHasFirebasePassword().then(setHasAccountPassword).catch(() => {});
    } else {
      setHasAccountPassword(false);
    }
  }, [userSession.isLoggedIn, userSession.uid]);

  useEffect(() => {
    refreshTransitPackStatus();
  }, [refreshTransitPackStatus]);

  const refreshTaskMetrics = useCallback(async () => {
    try {
      const total = await db.tasks.count();
      const pending = await db.tasks
        .where('sync_status')
        .anyOf(['pending_create', 'pending_update', 'pending_delete'])
        .count();
      const synced = await db.tasks
        .where('sync_status')
        .equals('synced')
        .count();
      setTaskMetrics({ total, pending, synced });
    } catch (_) {}
  }, []);

  useEffect(() => {
    checkPerm();
    refreshTaskMetrics();

    const onFocus = () => {
      checkPerm();
      refreshTaskMetrics();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkPerm();
        refreshTaskMetrics();
      }
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [checkPerm, refreshTaskMetrics]);

  // Manual Cloud Sync State
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [cloudSyncFeedback, setCloudSyncFeedback] = useState<string | null>(null);

  // Language & Audio Preference State
  const { language, setLanguage } = useAppLanguage();
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(isAudioEnabled);
  const [selectedTheme, setSelectedTheme] = useState<string>(currentTheme);
  const [customThemes, setCustomThemes] = useState<ThemeConfig[]>(() => getCustomThemes());
  const [pendingInstallThemeId, setPendingInstallThemeId] = useState<string | null>(null);
  const [isThemeQrOpen, setIsThemeQrOpen] = useState<boolean>(false);
  const [confirmDeleteThemeId, setConfirmDeleteThemeId] = useState<string | null>(null);

  useEffect(() => {
    setSelectedTheme(currentTheme);
  }, [currentTheme]);

  useEffect(() => {
    let active = true;
    hydrateCustomThemes()
      .then((list) => {
        if (active) setCustomThemes(list);
      })
      .catch(() => {});

    const onUpdated = () => {
      if (active) setCustomThemes(getCustomThemes());
    };
    const onThemeChanged = (e: Event) => {
      const nextId = (e as CustomEvent)?.detail?.themeId;
      if (active && nextId) setSelectedTheme(nextId);
    };
    window.addEventListener('skweladabaw_custom_themes_updated', onUpdated);
    window.addEventListener('skweladabaw_theme_changed', onThemeChanged);
    return () => {
      active = false;
      window.removeEventListener('skweladabaw_custom_themes_updated', onUpdated);
      window.removeEventListener('skweladabaw_theme_changed', onThemeChanged);
    };
  }, []);

  // Account Deletion State (Google Play Policy Compliance)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState<boolean>(false);
  const [deleteToast, setDeleteToast] = useState<string | null>(null);

  // Username Change State
  const [isEditingUsername, setIsEditingUsername] = useState<boolean>(false);
  const [newUsernameInput, setNewUsernameInput] = useState<string>(userSession.username || '');
  const [isSavingUsername, setIsSavingUsername] = useState<boolean>(false);
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [usernameFeedback, setUsernameFeedback] = useState<string>('');
  const [usernameToast, setUsernameToast] = useState<string | null>(null);
  const [loginErrorToast, setLoginErrorToast] = useState<string | null>(null);

  // Account Link Conflict State
  const prevGuestSessionRef = useRef<StudentAuthSession | null>(null);
  const [isAccountLinkSyncModalOpen, setIsAccountLinkSyncModalOpen] = useState<boolean>(false);
  const [accountLinkMode, setAccountLinkMode] = useState<'existing-account' | 'new-account'>('existing-account');
  const [pendingCloudUser, setPendingCloudUser] = useState<UserAccountRecord | null>(null);
  const [pendingGoogleSession, setPendingGoogleSession] = useState<StudentAuthSession | null>(null);
  const [pendingGuestSessionSnapshot, setPendingGuestSessionSnapshot] = useState<StudentAuthSession | null>(null);
  const [pendingGuestCounts, setPendingGuestCounts] = useState<PendingGuestDataCounts>({
    schedules: 0,
    tasks: 0,
    routines: 0,
    expenses: 0,
    grades: 0,
    total: 0
  });
  const [isResolvingSyncConflict, setIsResolvingSyncConflict] = useState<boolean>(false);

  useEffect(() => {
    return () => {
      setDeferredGuestChoicePending(false);
    };
  }, []);

  // Comprehensive Edit Profile Modal State
  const [isEditProfileOpen, setIsEditProfileOpen] = useState<boolean>(false);
  const [editDisplayName, setEditDisplayName] = useState<string>(userSession.name || '');
  const [editCampusId, setEditCampusId] = useState<string>(userSession.campusId || '');
  const [editYearLevel, setEditYearLevel] = useState<string>(userSession.yearLevel || 'Freshman');
  const [editCourse, setEditCourse] = useState<string>(userSession.course || '');
  const [editAge, setEditAge] = useState<number | string>(userSession.age || 20);
  const [editGender, setEditGender] = useState<string>(userSession.gender || 'Prefer not to say');
  const [editRole, setEditRole] = useState<'student' | 'teacher' | 'admin'>(userSession.role || 'student');
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [profileSuccessToast, setProfileSuccessToast] = useState<string | null>(null);

  // Hardware Back Button Interception for Settings Sub-pages & Modals
  useBackHandler(Boolean(activeCategory), () => setActiveCategory(null), BackPriority.SUBVIEW, 'settings_subpage');
  useBackHandler(isEditProfileOpen, () => setIsEditProfileOpen(false), BackPriority.MODAL, 'settings_edit_profile');
  useBackHandler(isLogoutModalOpen, () => setIsLogoutModalOpen(false), BackPriority.MODAL, 'settings_logout');
  useBackHandler(isResetModalOpen, () => setIsResetModalOpen(false), BackPriority.MODAL, 'settings_reset');
  useBackHandler(isImportModalOpen, () => setIsImportModalOpen(false), BackPriority.MODAL, 'settings_import');
  useBackHandler(isDeleteModalOpen, () => setIsDeleteModalOpen(false), BackPriority.MODAL, 'settings_delete_account');
  useBackHandler(isEditingUsername, () => setIsEditingUsername(false), BackPriority.MODAL, 'settings_edit_username');
  useBackHandler(isNotifSettingsModalOpen, () => setIsNotifSettingsModalOpen(false), BackPriority.MODAL, 'settings_notif_modal');

  // Background Scroll Lock safely managed via reference counting
  // isEditingUsername is an inline card (not a modal)
  const isAnyModalActive = Boolean(
    isLogoutModalOpen ||
    isResetModalOpen ||
    isImportModalOpen ||
    isNotifSettingsModalOpen ||
    isAccountLinkSyncModalOpen ||
    isEditProfileOpen ||
    isDeleteModalOpen ||
    isEmailAuthOpen ||
    isChangePasswordOpen ||
    isIosInstallGuideOpen
  );

  useBodyScrollLock(isAnyModalActive);

  // Re-sync overlay state when returning from Android System Settings or after bubble dismissal
  useEffect(() => {
    if (!isAndroidNative()) return;
    const handleCheckOverlay = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const state = await getNativeOverlayState();
      setIsOverlayPermGranted(state.granted);

      if (pendingOverlayEnableRef.current) {
        pendingOverlayEnableRef.current = false;
        if (state.granted) {
          const started = await startEagleOverlay();
          setEagleOverlayEnabled(started);
          setEagleOverlayEnabledPref(started);
          return;
        }
        setEagleOverlayEnabled(false);
        setEagleOverlayEnabledPref(false);
        return;
      }

      setEagleOverlayEnabled(state.enabled);
      setEagleOverlayEnabledPref(state.enabled);
    };

    handleCheckOverlay();
    window.addEventListener('focus', handleCheckOverlay);
    document.addEventListener('visibilitychange', handleCheckOverlay);
    return () => {
      window.removeEventListener('focus', handleCheckOverlay);
      document.removeEventListener('visibilitychange', handleCheckOverlay);
    };
  }, []);

  // Tap Motion Settings
  const [tapEnabled, setTapEnabled] = useState<boolean>(isTapEffectEnabled());
  const [tapStyle, setTapStyle] = useState<TapEffectStyle>(getSavedTapEffectStyle());
  const [tapSound, setTapSound] = useState<TapSoundType>(getSavedTapSound());
  const [tapSpeed, setTapSpeed] = useState<'snappy' | 'normal' | 'gentle'>(getSavedTapSpeed());

  // Notification Testing
  const [isTestingNotif, setIsTestingNotif] = useState<boolean>(false);
  const [notifTestStatus, setNotifTestStatus] = useState<string | null>(null);

  // Schedule & Routine Preferences
  const [defaultScheduleView, setDefaultScheduleView] = useState<'today' | 'weekly'>(() => {
    const saved = localStorage.getItem('skweladabaw_default_view');
    return (saved === 'weekly' || saved === 'grid') ? 'weekly' : 'today';
  });
  const [defaultReminderTiming, setDefaultReminderTiming] = useState<number>(() => {
    return Number(localStorage.getItem('skweladabaw_reminder_timing')) || 10;
  });
  const [isCustomSettingReminder, setIsCustomSettingReminder] = useState<boolean>(() => {
    const r = Number(localStorage.getItem('skweladabaw_reminder_timing')) || 10;
    return ![0, 10, 15, 30, 60].includes(r);
  });
  const [connectAllowance, setConnectAllowance] = useState<boolean>(() => {
    return localStorage.getItem('skweladabaw_connect_allowance') === 'true';
  });
  const [weatherAlertsEnabled, setWeatherAlertsEnabled] = useState<boolean>(() => {
    return localStorage.getItem('skweladabaw_weather_alerts_enabled') !== 'false';
  });

  // Unremovable Class Notification State & Permissions
  const [persistentNextClass, setPersistentNextClass] = useState<boolean>(() => {
    return localStorage.getItem('skweladabaw_persistent_next_class') === 'true';
  });
  const [persistentTheme, setPersistentTheme] = useState<string>(() => {
    return localStorage.getItem('skweladabaw_persistent_theme') || 'midnight';
  });
  const [hasNotificationPermission, setHasNotificationPermission] = useState<boolean>(true);
  const [isBatteryOptimizedExempt, setIsBatteryOptimizedExempt] = useState<boolean>(true);
  const [isTriggeringLiveNotif, setIsTriggeringLiveNotif] = useState<boolean>(false);
  const [liveNotifFeedback, setLiveNotifFeedback] = useState<string | null>(null);

  useEffect(() => {
    const checkPerms = async () => {
      try {
        const notifGranted = await checkNotificationPermission();
        setHasNotificationPermission(notifGranted);
        if (isAndroidNative()) {
          const battExempt = await isBatteryExemptionActive();
          setIsBatteryOptimizedExempt(battExempt);
        }
      } catch (_) {}
    };
    checkPerms();

    const handleResume = async () => {
      await checkPerms();
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, []);

  const handleRequestNotificationPerm = async () => {
    const granted = await requestNotificationPermission();
    setHasNotificationPermission(granted);
    if (granted) {
      setLiveNotifFeedback('Notification permission granted');
      try {
        const allSchedules = await db.schedules.toArray();
        await refreshUnremovableClassNotification(allSchedules, persistentTheme);
      } catch (_) {}
      setTimeout(() => setLiveNotifFeedback(null), 3000);
    } else {
      setLiveNotifFeedback('Notification settings opened. Please toggle notifications on for SkwelaDabaw.');
      setTimeout(() => setLiveNotifFeedback(null), 4000);
    }
  };

  const handleRequestBatteryExemption = async () => {
    await requestBatteryExemption();
    setLiveNotifFeedback('Battery optimization settings requested. Select Allow or Unrestricted.');
    [1000, 2500, 4500].forEach((delay) => {
      setTimeout(async () => {
        const active = await isBatteryExemptionActive();
        setIsBatteryOptimizedExempt(active);
        if (active) {
          try {
            const allSchedules = await db.schedules.toArray();
            await refreshUnremovableClassNotification(allSchedules, persistentTheme);
          } catch (_) {}
        }
      }, delay);
    });
    setTimeout(() => setLiveNotifFeedback(null), 4000);
  };

  const handleTriggerLiveNotification = async () => {
    setIsTriggeringLiveNotif(true);
    try {
      await withProcessing(
        {
          message: 'Updating Live Notification',
          submessage: 'Refreshing status bar schedule card',
          minVisibleMs: 220
        },
        async () => {
          const allSchedules = await db.schedules.toArray();
          await refreshUnremovableClassNotification(allSchedules, persistentTheme);
        }
      );
      setLiveNotifFeedback('Unremovable notification updated in status bar');
      setTimeout(() => setLiveNotifFeedback(null), 3000);
    } catch (_) {
      setLiveNotifFeedback('Failed to update notification');
      setTimeout(() => setLiveNotifFeedback(null), 3000);
    } finally {
      setIsTriggeringLiveNotif(false);
    }
  };

  const handleTogglePersistentNextClass = async (enabled: boolean) => {
    setPersistentNextClass(enabled);
    localStorage.setItem('skweladabaw_persistent_next_class', enabled ? 'true' : 'false');
    window.dispatchEvent(new Event('skweladabaw_persistent_notif_changed'));
    queueCloudSync();
    if (enabled) {
      try {
        const hasPerm = await checkNotificationPermission();
        if (!hasPerm) {
          await requestNotificationPermission();
        }
        const allSchedules = await db.schedules.toArray();
        await refreshUnremovableClassNotification(allSchedules, persistentTheme);
        await syncIngatNotificationsForLiveToggle(true, allSchedules);
      } catch (_) {}
    } else {
      await cancelPersistentNextClassNotification();
      await syncIngatNotificationsForLiveToggle(false).catch(() => {});
    }
  };

  const handleSelectPersistentTheme = async (themeKey: string) => {
    setPersistentTheme(themeKey);
    localStorage.setItem('skweladabaw_persistent_theme', themeKey);
    queueCloudSync();
    if (persistentNextClass) {
      try {
        const allSchedules = await db.schedules.toArray();
        await refreshUnremovableClassNotification(allSchedules, themeKey);
      } catch (_) {}
    }
  };

  const handleUpdateReminderTiming = async (newVal: number) => {
    setDefaultReminderTiming(newVal);
    localStorage.setItem('skweladabaw_reminder_timing', String(newVal));
    queueCloudSync();
    try {
      const allSchedules = await db.schedules.toArray();
      for (const s of allSchedules) {
        if (s.id) {
          await db.schedules.update(s.id, { reminderMinutes: newVal });
        }
      }
      const updatedSchedules = await db.schedules.toArray();
      await scheduleAllClassSchedulesReminders(updatedSchedules);
      await refreshUnremovableClassNotification(updatedSchedules, persistentTheme);
      await syncScheduleToWidgets(updatedSchedules);
    } catch (e) {
      console.warn('Error applying default reminder to schedules:', e);
    }
  };

  const handleToggleEagleOverlay = async (enabled: boolean) => {
    if (enabled) {
      const permitted = await isOverlayPermitted();
      if (!permitted) {
        pendingOverlayEnableRef.current = true;
        const res = await requestOverlayPerm();
        if (res.granted) {
          pendingOverlayEnableRef.current = false;
          setIsOverlayPermGranted(true);
          const started = await startEagleOverlay();
          setEagleOverlayEnabled(started);
          setEagleOverlayEnabledPref(started);
        } else {
          setEagleOverlayEnabled(false);
          setEagleOverlayEnabledPref(false);
        }
      } else {
        pendingOverlayEnableRef.current = false;
        setIsOverlayPermGranted(true);
        const started = await startEagleOverlay();
        setEagleOverlayEnabled(started);
        setEagleOverlayEnabledPref(started);
      }
    } else {
      pendingOverlayEnableRef.current = false;
      await stopEagleOverlay();
      setEagleOverlayEnabled(false);
      setEagleOverlayEnabledPref(false);
    }
  };

  const handleRequestOverlayPerm = async () => {
    const res = await requestOverlayPerm();
    if (res.granted) {
      setIsOverlayPermGranted(true);
    }
  };

  const handleResetEaglePosition = async () => {
    await resetEagleBubblePosition();
    setEagleResetFeedback('Position reset');
    setTimeout(() => setEagleResetFeedback(null), 2500);
  };

  const handleSyncOverlayNow = async () => {
    await autoSyncCurrentStateToOverlay();
    setEagleResetFeedback('Overlay updated');
    setTimeout(() => setEagleResetFeedback(null), 2500);
  };

  const handleManualCloudSync = async () => {
    setIsSyncingCloud(true);
    try {
      await withProcessing({
        message: 'Syncing Data • Please wait',
        submessage: 'Backing up timetable, tasks, and grades to cloud'
      }, async () => {
        await flushPendingSync();
        if (userSession.isLoggedIn) {
          const res = await syncCloudDataBiDirectional();
          if (res.success) {
            setCloudSyncFeedback('All student data & timetables synchronized to cloud');
          } else {
            setCloudSyncFeedback(res.message || 'Sync completed locally offline');
          }
        } else {
          setCloudSyncFeedback('Local changes preserved offline (Guest mode)');
        }
        await refreshTaskMetrics();
      });
    } catch (err: any) {
      setCloudSyncFeedback('Sync note: ' + (err?.message || 'Check connection'));
    } finally {
      setIsSyncingCloud(false);
      setTimeout(() => setCloudSyncFeedback(null), 3500);
    }
  };

  const currentCampus = DAVAO_CAMPUSES.find((c) => c.id === userSession.campusId) || null;

  // Calculate 7-day cooldown
  const lastChange = userSession.lastUsernameChange;
  const cooldownDays = 7;
  let isUnderCooldown = false;
  let daysRemaining = 0;

  if (lastChange) {
    const lastChangeTime = new Date(lastChange).getTime();
    const cooldownMs = cooldownDays * 24 * 60 * 60 * 1000;
    const diff = Date.now() - lastChangeTime;
    if (diff < cooldownMs) {
      isUnderCooldown = true;
      daysRemaining = Math.ceil((cooldownMs - diff) / (24 * 60 * 60 * 1000));
    }
  }

  const handleOpenEditProfile = () => {
    setEditDisplayName(userSession.name || '');
    setEditCampusId(userSession.campusId || '');
    setEditYearLevel(userSession.yearLevel || 'Freshman');
    setEditCourse(userSession.course || '');
    setEditAge(userSession.age || 20);
    setEditGender(userSession.gender || 'Prefer not to say');
    setEditRole(userSession.role || 'student');
    setIsEditProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      const updated: UserSession = {
        ...userSession,
        name: editDisplayName.trim() || 'Davao Student',
        campusId: editCampusId,
        yearLevel: editYearLevel,
        course: editCourse.trim() || 'Enrolled Student',
        age: Number(editAge) || 20,
        gender: editGender,
        role: editRole
      };
      saveSession(updated);
      onUpdateSession(updated);
      localStorage.setItem('skweladabaw_profile_dirty', 'true');
      localStorage.setItem('skweladabaw_profile_updated_at', String(Date.now()));

      await withProcessing({
        message: 'Updating Profile • Please wait',
        submessage: 'Saving changes to your student account'
      }, async () => {
        await saveUserProfile(updated);
        if (userSession.uid) {
          await updateUserProfileFields(userSession.uid, {
            displayName: updated.name,
            campusId: updated.campusId,
            course: updated.course,
            yearLevel: updated.yearLevel,
            age: updated.age,
            gender: updated.gender
          }).catch(() => {});
        }
        await syncLocalDataToCloud(updated).catch(() => {});
      });

      setIsEditProfileOpen(false);
      setProfileSuccessToast('Profile updated successfully!');
      setTimeout(() => setProfileSuccessToast(null), 3500);
    } catch (err: any) {
      console.error('Failed to update profile:', err);
      setIsEditProfileOpen(false);
      setProfileSuccessToast('Profile saved locally (Offline mode)');
      setTimeout(() => setProfileSuccessToast(null), 3500);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const [liveUserRecord, setLiveUserRecord] = useState<UserAccountRecord | null>(null);
  const [legalModalTab, setLegalModalTab] = useState<'terms' | 'privacy' | null>(null);

  useEffect(() => {
    const clean = newUsernameInput.trim().toLowerCase();
    if (!clean || clean === (userSession.username || '').toLowerCase()) {
      setUsernameStatus('idle');
      setUsernameFeedback('');
      return;
    }

    if (clean.length < 3) {
      setUsernameStatus('taken');
      setUsernameFeedback('Username must be at least 3 characters.');
      return;
    }
    if (!/^[a-z0-9_]+$/.test(clean)) {
      setUsernameStatus('taken');
      setUsernameFeedback('Only letters, numbers, and underscores are allowed.');
      return;
    }

    setUsernameStatus('checking');
    const timer = setTimeout(async () => {
      const result = await checkUsernameAvailable(clean, userSession.uid);
      if (result.available) {
        setUsernameStatus('available');
        setUsernameFeedback(`@${clean} is available!`);
      } else {
        setUsernameStatus('taken');
        setUsernameFeedback(result.reason || 'Username is already taken.');
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [newUsernameInput, userSession.username, userSession.uid]);

  const runBoundedCloudSync = useCallback(async (syncTask: () => Promise<unknown>, maxWaitMs = 8000): Promise<void> => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      await Promise.race([
        syncTask().catch((err) => {
          console.warn('Bounded post-commit cloud sync note:', err);
        }),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, maxWaitMs);
        })
      ]);
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
    }
  }, []);

  const resolvePostAuthLogin = useCallback(async (
    authSession: StudentAuthSession,
    prevSessionBeforeLogin: StudentAuthSession,
    isFromGuest: boolean,
    authMeta?: { authMode?: 'signin' | 'signup' }
  ): Promise<void> => {
    const checkResult = await checkExistingUserDetailed(authSession.uid || '', authSession.email || '');
    if (checkResult.state === 'NETWORK_OR_DB_ERROR') {
      await rollbackFailedAuth(prevSessionBeforeLogin);
      if (isFromGuest && hasPendingGuestSnapshot()) {
        await restorePendingGuestDataToDexie({ markPendingForSync: false }).catch(() => {});
        clearPendingGuestData();
      }
      setLoginErrorToast(checkResult.error || 'Could not reach server to verify account. Check your connection and try again.');
      setTimeout(() => setLoginErrorToast(null), 4000);
      return;
    }

    const existingCloud = checkResult.user;
    let hydratedCloudScheduleCount = 0;
    try {
      hydratedCloudScheduleCount = await db.schedules.count();
    } catch (_) {}

    const isFreshSignup = authMeta?.authMode === 'signup' && !(existingCloud?.isSetupComplete);
    const hasValidCloudUsername = Boolean(
      existingCloud?.username &&
      existingCloud.username.trim().length > 0 &&
      !/^student_[a-f0-9]{6,16}$/i.test(existingCloud.username.trim())
    );
    const hasValidCloudDisplayName = Boolean(
      existingCloud?.displayName &&
      existingCloud.displayName.trim().length > 0 &&
      existingCloud.displayName !== 'Davao Student' &&
      existingCloud.displayName !== 'Student'
    );

    const hasCloudData = !isFreshSignup && Boolean(
      existingCloud &&
      (checkResult.state === 'PROFILE_COMPLETE' ||
       (checkResult.isReturningAccount && (existingCloud.isSetupComplete || (hasValidCloudUsername && hasValidCloudDisplayName))) ||
       existingCloud.isSetupComplete ||
       (hasValidCloudUsername && hasValidCloudDisplayName) ||
       hydratedCloudScheduleCount > 0)
    );

    if (isFromGuest) {
      const guestCounts = getPendingGuestDataCounts();
      if (hasCloudData || guestCounts.total > 0) {
        setPendingGuestCounts(guestCounts);
        setPendingGuestSessionSnapshot(prevSessionBeforeLogin);
        setPendingGoogleSession(authSession);

        if (hasCloudData && existingCloud) {
          setPendingCloudUser(existingCloud);
          setAccountLinkMode('existing-account');
        } else {
          setPendingCloudUser(null);
          setAccountLinkMode('new-account');
        }
        setIsAccountLinkSyncModalOpen(true);
        return;
      }
      clearPendingGuestData();
    }

    setDeferredGuestChoicePending(false);
    if (hasCloudData && existingCloud) {
      clearPendingGuestData();
      await syncCloudDataBiDirectional();
      const restoredSession: StudentAuthSession = {
        isLoggedIn: true,
        uid: existingCloud.uid || authSession.uid,
        name: existingCloud.displayName || authSession.name,
        username: existingCloud.username || authSession.username,
        email: existingCloud.email || authSession.email,
        avatar: existingCloud.avatar || authSession.avatar,
        campusId: existingCloud.campusId || userSession.campusId,
        course: existingCloud.course || userSession.course || 'Enrolled Student',
        yearLevel: existingCloud.yearLevel || userSession.yearLevel || 'College Student',
        role: existingCloud.role || 'student',
        age: existingCloud.age,
        gender: existingCloud.gender
      };
      saveSession(restoredSession);
      saveLocalUserRecord(existingCloud);
      setOnboardingCompleted(true);
      sessionStorage.setItem('skwela_session_checked', 'true');
      onUpdateSession(restoredSession);
      return;
    }

    const cleanName = authSession.name && authSession.name !== 'Davao Student' && authSession.name !== 'Student'
      ? authSession.name
      : '';
    const cleanUsername = authSession.username && !/^student_[a-f0-9]{6,16}$/i.test(authSession.username)
      ? authSession.username
      : '';
    const freshOnboardingSession: StudentAuthSession = {
      isLoggedIn: true,
      uid: authSession.uid,
      name: cleanName,
      username: cleanUsername,
      email: authSession.email || '',
      avatar: authSession.avatar || '',
      campusId: '',
      studentId: '',
      course: '',
      yearLevel: 'Freshman',
      role: 'student',
      age: undefined,
      gender: undefined
    };

    clearPendingGuestData();
    setOnboardingCompleted(false);
    sessionStorage.removeItem('skwela_session_checked');
    saveSession(freshOnboardingSession);
    if (onStartFreshOnboarding) {
      onStartFreshOnboarding(freshOnboardingSession);
    } else {
      onUpdateSession(freshOnboardingSession);
    }
  }, [onStartFreshOnboarding, onUpdateSession, userSession.campusId, userSession.course, userSession.yearLevel]);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    showProcessing('Authenticating • Please wait', 'Connecting securely to SkwelaDabaw cloud');
    setLoginErrorToast(null);
    const prevSessionBeforeLogin = getSavedSession();
    const isFromGuest = !userSession.isLoggedIn;
    prevGuestSessionRef.current = prevSessionBeforeLogin;
    try {
      const googleSession = await signInWithGoogle(userSession.campusId, {
        deferGuestMigration: isFromGuest
      });
      if (!googleSession) {
        setDeferredGuestChoicePending(false);
        setIsLoggingIn(false);
        return;
      }

      await resolvePostAuthLogin(googleSession, prevSessionBeforeLogin, isFromGuest);
    } catch (err: any) {
      console.error('Google login error:', err);
      await rollbackFailedAuth(prevSessionBeforeLogin).catch(() => {});
      if (isFromGuest && hasPendingGuestSnapshot()) {
        await restorePendingGuestDataToDexie({ markPendingForSync: false }).catch(() => {});
        clearPendingGuestData();
      }
      setLoginErrorToast(err?.message || 'Google Sign-in failed or could not connect.');
      setTimeout(() => setLoginErrorToast(null), 4000);
    } finally {
      setIsLoggingIn(false);
      hideProcessing();
    }
  };

  const handleOpenEmailAuth = () => {
    setLoginErrorToast(null);
    prevGuestSessionRef.current = getSavedSession();
    setIsEmailAuthOpen(true);
  };

  const handleEmailAuthSuccess = async (
    emailSession: StudentAuthSession,
    authMeta?: { authMode: 'signin' | 'signup' }
  ) => {
    setIsEmailAuthOpen(false);
    setIsLoggingIn(true);
    showProcessing('Authenticating • Please wait', 'Syncing your SkwelaDabaw account');
    const prevSessionBeforeLogin = prevGuestSessionRef.current || getSavedSession();
    const isFromGuest = !prevSessionBeforeLogin.isLoggedIn;
    try {
      await resolvePostAuthLogin(emailSession, prevSessionBeforeLogin, isFromGuest, authMeta);
      checkUserHasFirebasePassword().then(setHasAccountPassword).catch(() => {});
    } catch (err: any) {
      console.error('Email login error:', err);
      await rollbackFailedAuth(prevSessionBeforeLogin).catch(() => {});
      if (isFromGuest && hasPendingGuestSnapshot()) {
        await restorePendingGuestDataToDexie({ markPendingForSync: false }).catch(() => {});
        clearPendingGuestData();
      }
      setLoginErrorToast(err?.message || 'Email sign-in failed or could not connect.');
      setTimeout(() => setLoginErrorToast(null), 4000);
    } finally {
      setIsLoggingIn(false);
      hideProcessing();
    }
  };

  const handleDownloadTransitPack = async () => {
    if (isDownloadingTransitPack) return;
    setIsDownloadingTransitPack(true);
    setTransitPackFeedback(null);
    setTransitPackProgress({ completed: 0, total: 1, currentAsset: 'Starting...', bytesLoaded: 0, percent: 0 });
    try {
      const nextStatus = await downloadOfflineTransitPack((progress: {
        completed: number;
        total: number;
        currentAsset: string;
        bytesLoaded: number;
        percent: number;
      }) => {
        setTransitPackProgress(progress);
      });
      setTransitPackStatus(nextStatus);
      setTransitPackFeedback('Offline Transit Pack cached for offline commutes.');
      setTimeout(() => setTransitPackFeedback(null), 3500);
    } catch (err: any) {
      setTransitPackFeedback(err?.message || 'Could not download offline transit pack.');
      setTimeout(() => setTransitPackFeedback(null), 4000);
    } finally {
      setIsDownloadingTransitPack(false);
    }
  };

  const handleClearTransitPack = async () => {
    if (isDownloadingTransitPack) return;
    await withProcessing(
      {
        message: 'Clearing Offline Transit Pack',
        submessage: 'Removing cached routes and map tiles',
        minVisibleMs: 250
      },
      async () => {
        await clearOfflineTransitPack().catch(() => {});
        setTransitPackProgress(null);
        await refreshTransitPackStatus();
      }
    );
    setTransitPackFeedback('Offline Transit Pack cache cleared.');
    setTimeout(() => setTransitPackFeedback(null), 3000);
  };

  const handleCancelAccountLink = async () => {
    if (isResolvingSyncConflict) return;
    setIsResolvingSyncConflict(true);
    try {
      await withProcessing({
        message: 'Restoring Guest Session • Please wait',
        submessage: 'Returning to your offline guest workspace',
        minVisibleMs: 250
      }, async () => {
        const prevGuest = prevGuestSessionRef.current || pendingGuestSessionSnapshot || userSession;
        await rollbackFailedAuth(prevGuest);
        if (hasPendingGuestSnapshot()) {
          await restorePendingGuestDataToDexie({ markPendingForSync: false });
        }
        clearPendingGuestData();
        setIsAccountLinkSyncModalOpen(false);
        setPendingCloudUser(null);
        setPendingGoogleSession(null);
        setPendingGuestSessionSnapshot(null);
      });
    } catch (e) {
      console.error('Cancel account link error:', e);
      setDeferredGuestChoicePending(false);
      setIsAccountLinkSyncModalOpen(false);
    } finally {
      setIsResolvingSyncConflict(false);
    }
  };

  const handleKeepGuestNewAccount = async () => {
    if (!pendingGoogleSession || isResolvingSyncConflict) return;
    setIsResolvingSyncConflict(true);
    try {
      await withProcessing({
        message: 'Syncing Guest Data • Please wait',
        submessage: 'Transferring your guest timetable, tasks, and preferences to cloud',
        timeoutMs: 20000,
        minVisibleMs: 300
      }, async () => {
        const guestProfile = prevGuestSessionRef.current || pendingGuestSessionSnapshot || userSession;
        const guestUsername = (guestProfile.username || '').trim().toLowerCase();
        const hasRealUsername = Boolean(
          guestUsername &&
          guestUsername.length >= 3 &&
          guestUsername !== 'guest_student' &&
          !/^student_[a-f0-9]{6,16}$/i.test(guestUsername)
        );
        const resolvedUsername = hasRealUsername ? guestUsername : '';

        const rawGuestName = guestProfile.name && guestProfile.name !== 'Student' && guestProfile.name !== 'Davao Student' ? guestProfile.name : '';
        const rawSessionName = pendingGoogleSession.name && pendingGoogleSession.name !== 'Student' && pendingGoogleSession.name !== 'Davao Student'
          ? pendingGoogleSession.name
          : '';
        const merged: StudentAuthSession = {
          isLoggedIn: true,
          uid: pendingGoogleSession.uid,
          name: rawSessionName || rawGuestName || '',
          username: resolvedUsername,
          email: pendingGoogleSession.email || '',
          avatar: pendingGoogleSession.avatar || guestProfile.avatar || '',
          campusId: guestProfile.campusId || '',
          studentId: guestProfile.studentId || '',
          course: guestProfile.course || '',
          yearLevel: guestProfile.yearLevel || 'Freshman',
          role: guestProfile.role || 'student',
          age: guestProfile.age,
          gender: guestProfile.gender
        };

        await restorePendingGuestDataToDexie({ markPendingForSync: true });

        const needsProfileCompletion = !resolvedUsername || !merged.gender || !merged.age || merged.age <= 0;
        if (needsProfileCompletion) {
          saveSession(merged);
          setOnboardingCompleted(false);
          sessionStorage.removeItem('skwela_session_checked');
          clearPendingGuestData();
          setDeferredGuestChoicePending(false);
          setIsAccountLinkSyncModalOpen(false);
          setPendingCloudUser(null);
          setPendingGoogleSession(null);
          setPendingGuestSessionSnapshot(null);
          if (onStartFreshOnboarding) {
            onStartFreshOnboarding(merged);
          } else {
            onUpdateSession(merged);
          }
          return;
        }

        saveSession(merged);
        setOnboardingCompleted(true);
        sessionStorage.setItem('skwela_session_checked', 'true');

        await runBoundedCloudSync(async () => {
          await saveUserProfile(merged);
          await syncLocalDataToCloud(merged);
        }, 8000);

        clearPendingGuestData();
        setDeferredGuestChoicePending(false);
        setIsAccountLinkSyncModalOpen(false);
        setPendingCloudUser(null);
        setPendingGoogleSession(null);
        setPendingGuestSessionSnapshot(null);
        onUpdateSession(merged);
      });
    } catch (e: any) {
      console.error('Keep guest new account error:', e);
      setLoginErrorToast(e?.message || 'Could not sync guest data to cloud. Please try again.');
      setTimeout(() => setLoginErrorToast(null), 4000);
    } finally {
      setIsResolvingSyncConflict(false);
    }
  };

  const handleStartFreshNewAccount = async () => {
    if (!pendingGoogleSession || isResolvingSyncConflict) return;
    setIsResolvingSyncConflict(true);
    try {
      await withProcessing({
        message: 'Preparing Fresh Onboarding • Please wait',
        submessage: 'Clearing temporary guest data for a fresh start',
        minVisibleMs: 300
      }, async () => {
        clearPendingGuestData();

        await db.transaction(
          'rw',
          [db.schedules, db.tasks, db.dayReminders, db.expenses, db.grades],
          async () => {
            await Promise.all([
              db.schedules.clear(),
              db.tasks.clear(),
              db.dayReminders.clear(),
              db.expenses.clear(),
              db.grades.clear()
            ]);
          }
        );

        const guestCacheKeys = [
          'skweladabaw_cached_schedules_guest',
          'skweladabaw_cached_tasks_guest',
          'skweladabaw_cached_routines_guest',
          'skweladabaw_cached_expenses_guest',
          'skweladabaw_cached_grades_guest',
          'skweladabaw_has_pending_cloud_sync',
          'skweladabaw_pending_sync',
          'skweladabaw_profile_dirty'
        ];
        for (const key of guestCacheKeys) {
          try { localStorage.removeItem(key); } catch (_) {}
        }

        await cancelAllAccountReminders().catch(() => {});
        syncScheduleToWidgets([]);
        syncTasksToWidgets([]);
        syncRoutinesToWidgets([]);

        const freshGoogleSession: StudentAuthSession = {
          isLoggedIn: true,
          uid: pendingGoogleSession.uid,
          name: pendingGoogleSession.name || '',
          username: '',
          email: pendingGoogleSession.email || '',
          avatar: pendingGoogleSession.avatar || '',
          campusId: '',
          studentId: '',
          course: '',
          yearLevel: 'Freshman',
          role: 'student',
          age: undefined,
          gender: undefined
        };

        setOnboardingCompleted(false);
        sessionStorage.removeItem('skwela_session_checked');
        saveSession(freshGoogleSession);
        setDeferredGuestChoicePending(false);

        setIsAccountLinkSyncModalOpen(false);
        setPendingCloudUser(null);
        setPendingGoogleSession(null);
        setPendingGuestSessionSnapshot(null);

        onStartFreshOnboarding?.(freshGoogleSession);
      });
    } catch (e: any) {
      console.error('Start fresh new account error:', e);
      setLoginErrorToast(e?.message || 'Could not start fresh onboarding. Please try again.');
      setTimeout(() => setLoginErrorToast(null), 4000);
    } finally {
      setIsResolvingSyncConflict(false);
    }
  };

  const handleRestoreCloudAccount = async () => {
    if (!pendingCloudUser || !pendingGoogleSession || isResolvingSyncConflict) return;
    setIsResolvingSyncConflict(true);
    try {
      await withProcessing({
        message: 'Restoring Cloud Account • Please wait',
        submessage: 'Loading your saved timetable and preferences from database',
        timeoutMs: 20000,
        minVisibleMs: 300
      }, async () => {
        const restored: StudentAuthSession = {
          isLoggedIn: true,
          uid: pendingCloudUser.uid || pendingGoogleSession.uid,
          name: pendingCloudUser.displayName || pendingGoogleSession.name,
          username: pendingCloudUser.username,
          email: pendingCloudUser.email || pendingGoogleSession.email,
          avatar: pendingCloudUser.avatar || pendingGoogleSession.avatar,
          campusId: pendingCloudUser.campusId || pendingGoogleSession.campusId,
          studentId: '',
          course: pendingCloudUser.course || 'Enrolled Student',
          yearLevel: pendingCloudUser.yearLevel || 'College Student',
          role: pendingCloudUser.role || 'student',
          age: pendingCloudUser.age,
          gender: pendingCloudUser.gender
        };
        saveSession(restored);
        saveLocalUserRecord(pendingCloudUser);
        setOnboardingCompleted(true);
        sessionStorage.setItem('skwela_session_checked', 'true');

        await runBoundedCloudSync(() => syncCloudDataBiDirectional(), 8000);

        clearPendingGuestData();
        setDeferredGuestChoicePending(false);
        setIsAccountLinkSyncModalOpen(false);
        setPendingCloudUser(null);
        setPendingGoogleSession(null);
        setPendingGuestSessionSnapshot(null);
        onUpdateSession(restored);
      });
    } catch (e: any) {
      console.error('Restore cloud account error:', e);
      setLoginErrorToast(e?.message || 'Could not restore cloud account. Please try again.');
      setTimeout(() => setLoginErrorToast(null), 4000);
    } finally {
      setIsResolvingSyncConflict(false);
    }
  };

  const handleSyncGuestProfileToCloud = async () => {
    if (!pendingCloudUser || !pendingGoogleSession || isResolvingSyncConflict) return;
    setIsResolvingSyncConflict(true);
    try {
      await withProcessing({
        message: 'Syncing Guest Data • Please wait',
        submessage: 'Uploading guest data to your linked account',
        timeoutMs: 20000,
        minVisibleMs: 300
      }, async () => {
        const guestProfile = prevGuestSessionRef.current || pendingGuestSessionSnapshot || userSession;
        const targetUid = pendingCloudUser.uid || pendingGoogleSession.uid;

        const merged: StudentAuthSession = {
          isLoggedIn: true,
          uid: targetUid,
          // CRITICAL RULE: Display Name and Username remain strictly locked to existing account database values
          name: pendingCloudUser.displayName || pendingGoogleSession.name,
          username: pendingCloudUser.username || pendingGoogleSession.username,
          email: pendingCloudUser.email || pendingGoogleSession.email,
          avatar: pendingGoogleSession.avatar || pendingCloudUser.avatar || guestProfile.avatar,
          campusId: guestProfile.campusId || pendingCloudUser.campusId,
          studentId: guestProfile.studentId || '',
          course: guestProfile.course || pendingCloudUser.course || 'Enrolled Student',
          yearLevel: guestProfile.yearLevel || pendingCloudUser.yearLevel || 'College Student',
          role: pendingCloudUser.role || 'student',
          age: guestProfile.age ?? pendingCloudUser.age,
          gender: guestProfile.gender ?? pendingCloudUser.gender
        };

        saveSession(merged);
        saveLocalUserRecord({
          ...pendingCloudUser,
          campusId: merged.campusId,
          course: merged.course || pendingCloudUser.course,
          yearLevel: merged.yearLevel || pendingCloudUser.yearLevel,
          age: merged.age,
          gender: merged.gender
        });
        setOnboardingCompleted(true);
        sessionStorage.setItem('skwela_session_checked', 'true');

        await restorePendingGuestDataToDexie({
          markPendingForSync: true,
          tombstoneExistingForUid: targetUid
        });

        await runBoundedCloudSync(async () => {
          await saveUserProfile(merged);
          await syncLocalDataToCloud(merged);
        }, 8000);

        clearPendingGuestData();
        setDeferredGuestChoicePending(false);
        setIsAccountLinkSyncModalOpen(false);
        setPendingCloudUser(null);
        setPendingGoogleSession(null);
        setPendingGuestSessionSnapshot(null);
        onUpdateSession(merged);
      });
    } catch (e: any) {
      console.error('Sync guest profile error:', e);
      setLoginErrorToast(e?.message || 'Could not sync guest data. Please try again.');
      setTimeout(() => setLoginErrorToast(null), 4000);
    } finally {
      setIsResolvingSyncConflict(false);
    }
  };

  const handleConfirmLogout = async () => {
    setIsLogoutModalOpen(false);
    try {
      const reset = await withProcessing({
        message: 'Signing out...',
        submessage: 'Clearing active client session'
      }, async () => {
        return await signOutUser();
      });
      setOnboardingCompleted(false);
      onUpdateSession(reset);
    } catch (err: any) {
      setDeleteToast(err?.message || 'Unable to sign out right now.');
      setTimeout(() => setDeleteToast(null), 4500);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    setIsDeletingAccount(true);
    try {
      const res = await withProcessing({
        message: 'Deleting Account • Please wait',
        submessage: 'Purging student account and cloud records'
      }, async () => {
        return await deleteUserAccount();
      });

      if (res.success) {
        setIsDeleteModalOpen(false);
        setOnboardingCompleted(false);
        const resetSession = getSavedSession();
        onUpdateSession(resetSession);
      } else {
        setDeleteToast(res.message || 'Failed to delete account');
        setTimeout(() => setDeleteToast(null), 4500);
      }
    } catch (err: any) {
      setDeleteToast(err?.message || 'Error deleting account');
      setTimeout(() => setDeleteToast(null), 4500);
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleSaveUsername = async () => {
    if (isUnderCooldown || usernameStatus !== 'available') return;
    setIsSavingUsername(true);

    try {
      const result = await withProcessing({
        message: 'Updating Username • Please wait',
        submessage: 'Verifying availability and registering changes'
      }, async () => {
        return await updateUsername(
          userSession.uid || userSession.email || userSession.name,
          newUsernameInput,
          userSession.lastUsernameChange
        );
      });

      if (result.success) {
        const now = new Date().toISOString();
        const updated = {
          ...userSession,
          username: newUsernameInput.trim().toLowerCase(),
          lastUsernameChange: now
        };
        onUpdateSession(updated);
        setUsernameToast('Username updated successfully!');
        setIsEditingUsername(false);
        setTimeout(() => setUsernameToast(null), 3000);
      } else {
        setUsernameFeedback(result.message);
      }
    } catch (err: any) {
      console.error('Error saving username:', err);
      setUsernameFeedback(err?.message || 'Network error updating username');
    } finally {
      setIsSavingUsername(false);
    }
  };

  const handleExportData = async () => {
    await withProcessing(
      {
        message: 'Exporting Student Backup',
        submessage: 'Packaging schedules, tasks, grades, and expenses',
        minVisibleMs: 250
      },
      async () => {
        const schedules = await db.schedules.toArray();
        const tasks = await db.tasks.toArray();
        const grades = await db.grades.toArray();
        const expenses = await db.expenses.toArray();

        const exportBundle = {
          exportDate: new Date().toISOString(),
          schedules,
          tasks,
          grades,
          expenses
        };

        const blob = new Blob([JSON.stringify(exportBundle, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `SkwelaDabaw_Backup_${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    );
  };

  const handleConfirmReset = async () => {
    setIsResetModalOpen(false);
    try {
      await withProcessing({
        message: 'Deleting Local Data • Please wait',
        submessage: 'Clearing schedules, tasks, and offline cache',
        minVisibleMs: 300
      }, async () => {
        await clearAllDexieData(true);
      });
      setResetSuccessToast(true);
      setTimeout(() => setResetSuccessToast(false), 3000);
    } catch (err) {
      console.error('Reset local data error:', err);
    }
  };

  const handleUpdateTapSettings = (
    style?: TapEffectStyle, 
    sound?: TapSoundType, 
    speed?: 'snappy' | 'normal' | 'gentle', 
    enabled?: boolean
  ) => {
    if (style !== undefined) {
      setTapStyle(style);
      localStorage.setItem('skweladabaw_tap_fx_style', style);
    }
    if (sound !== undefined) {
      setTapSound(sound);
      localStorage.setItem('skweladabaw_tap_fx_sound', sound);
    }
    if (speed !== undefined) {
      setTapSpeed(speed);
      localStorage.setItem('skweladabaw_tap_fx_speed', speed);
    }
    if (enabled !== undefined) {
      setTapEnabled(enabled);
      localStorage.setItem('skweladabaw_tap_fx_enabled', enabled ? 'true' : 'false');
    }
    notifyTapSettingsChange();
    queueCloudSync();
  };

  const handleToggleTheme = (newTheme: string) => {
    setSelectedTheme(newTheme);
    applyTheme(newTheme);
    if (onChangeTheme) {
      onChangeTheme(newTheme);
    }
    queueCloudSync();
  };

  const isVerified = Boolean(liveUserRecord?.isVerified || userSession.isVerified);
  const customTag = liveUserRecord?.customTag || userSession.customTag;
  const customTagBg = liveUserRecord?.customTagBg || userSession.customTagBg || '#F59E0B';
  const customTagColor = liveUserRecord?.customTagColor || userSession.customTagColor || '#000000';

  const isViewingSubpage = activeCategory !== null;
  const activeCategoryOption = activeCategory !== null
    ? (SETTINGS_CATEGORIES.find((c) => c.id === activeCategory) || SETTINGS_CATEGORIES[0])
    : SETTINGS_CATEGORIES[0];
  const ActiveCategoryIcon = activeCategoryOption.icon;

  const handleReplaySettingsTourNow = () => {
    setActiveCategory(null);
    setTimeout(() => {
      replayScreenTutorial('settings', true);
    }, 180);
  };

  useScreenCoachMarks('settings', {
    enabled:
      !isViewingSubpage &&
      !isLogoutModalOpen &&
      !isResetModalOpen &&
      !isImportModalOpen &&
      !isEmailAuthOpen &&
      !isChangePasswordOpen &&
      !isIosInstallGuideOpen &&
      !isEditProfileOpen &&
      !isDeleteModalOpen &&
      !legalModalTab &&
      !isAccountLinkSyncModalOpen
  });

  return (
    <div className="min-h-screen bg-[var(--canvas-bg)] text-[var(--text-primary)] flex flex-col animate-fade-in select-none w-full pb-28">
      {/* Top Header with Discord-Style Navigation */}
      <header className="sticky top-0 z-40 bg-[var(--header-bg)] backdrop-blur-xl border-b border-[var(--card-border)] px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 shadow-xs">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {isViewingSubpage ? (
              <button
                type="button"
                onClick={() => setActiveCategory(null)}
                className="flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-3 py-1.5 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] hover:bg-[var(--nested-bg)] transition-all pressable cursor-pointer shrink-0"
                title="Back to Settings Menu"
              >
                <ArrowLeft className="w-4 h-4 text-[var(--text-primary)]" />
                <span className="text-xs font-bold text-[var(--text-primary)]">Settings</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onBack}
                className="flex items-center justify-center min-w-[44px] min-h-[44px] p-2 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] hover:bg-[var(--nested-bg)] transition-all pressable shrink-0 cursor-pointer"
                title="Back to App"
              >
                <ArrowLeft className="w-5 h-5 text-[var(--text-primary)]" />
              </button>
            )}

            <div className="min-w-0">
              <h1 className="text-base font-bold text-[var(--text-primary)] truncate leading-tight">
                {isViewingSubpage ? activeCategoryOption.label : 'Settings'}
              </h1>
              <p className="text-[10px] text-[var(--text-secondary)] truncate leading-tight mt-0.5">
                {isViewingSubpage ? activeCategoryOption.description : 'Personalization, companion tools & preferences'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenAbout && (
              <button
                type="button"
                onClick={onOpenAbout}
                className="p-2 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] hover:bg-[var(--nested-bg)] text-[var(--text-primary)] transition-all pressable shrink-0 cursor-pointer"
                title="About SkwelaDabaw"
              >
                <Info className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-3xl w-full mx-auto p-4 sm:p-6 space-y-5">
        {resetSuccessToast && (
          <div className="p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] font-semibold text-xs flex items-center justify-between animate-fade-in shadow-sm">
            <span className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#30D158]" />
              <span>Davao campus database reloaded successfully!</span>
            </span>
          </div>
        )}

        {usernameToast && (
          <div className="p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] font-semibold text-xs flex items-center justify-between animate-fade-in shadow-sm">
            <span className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#30D158]" />
              <span>{usernameToast}</span>
            </span>
          </div>
        )}

        {profileSuccessToast && (
          <div className="p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[#30D158] text-[var(--text-primary)] font-semibold text-xs flex items-center justify-between animate-fade-in shadow-sm">
            <span className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#30D158]" />
              <span>{profileSuccessToast}</span>
            </span>
          </div>
        )}

        {passwordSuccessToast && (
          <div className="p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[#30D158] text-[var(--text-primary)] font-semibold text-xs flex items-center justify-between animate-fade-in shadow-sm">
            <span className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#30D158]" />
              <span>{passwordSuccessToast}</span>
            </span>
          </div>
        )}

        {loginErrorToast && (
          <div className="p-3.5 rounded-2xl bg-[var(--card-bg)] border border-[#FF453A] text-[var(--text-primary)] font-semibold text-xs flex items-center justify-between animate-fade-in shadow-sm">
            <span className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-[#FF453A]" />
              <span>{loginErrorToast}</span>
            </span>
          </div>
        )}

        {/* DISCORD-STYLE SETTINGS OVERVIEW MENU */}
        {!isViewingSubpage && (
          <div className="space-y-6 animate-fade-in">
            {/* User Profile Mini Banner */}
            <div 
              data-coachmark="settings-profile-banner"
              onClick={() => setActiveCategory('account')}
              className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--card-hover-border)] transition-all flex items-center justify-between gap-4 cursor-pointer pressable shadow-xs"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-14 h-14 rounded-full p-0.5 border-2 border-[var(--card-border)] shrink-0 overflow-hidden relative">
                  <CachedAvatar
                    src={userSession.avatar}
                    name={userSession.name}
                    username={userSession.username}
                    size="lg"
                    className="w-full h-full"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-base text-[var(--text-primary)] truncate">
                      {userSession.name}
                    </span>
                    {isVerified && (
                      <CheckCircle2 className="w-4 h-4 text-[#30D158] shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] font-medium truncate">
                    @{userSession.username || 'student_user'}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5 opacity-80">
                    {currentCampus ? currentCampus.shortName : 'No Campus Selected'} • {userSession.course || 'Enrolled Student'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline-block text-xs font-semibold text-[var(--text-secondary)]">
                  Account Settings
                </span>
                <div className="w-8 h-8 rounded-xl bg-[var(--nested-bg)] flex items-center justify-center text-[var(--text-secondary)]">
                  <ChevronRight className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Menu Sections (Discord Settings style) */}
            <div className="space-y-4">
              {/* SECTION: USER & PROFILE */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-2">
                  User Settings
                </div>
                <div className="rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] overflow-hidden divide-y divide-[var(--card-border)] shadow-xs">
                  {[
                    SETTINGS_CATEGORIES.find(c => c.id === 'account')!
                  ].map((cat) => {
                    const Icon = cat.icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setActiveCategory(cat.id)}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {cat.label}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                              {cat.description}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SECTION: APP EXPERIENCE & CUSTOMIZATION */}
              <div data-coachmark="settings-appearance-section" className="space-y-2">
                <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-2">
                  Appearance &amp; Experience
                </div>
                <div className="rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] overflow-hidden divide-y divide-[var(--card-border)] shadow-xs">
                  {[
                    SETTINGS_CATEGORIES.find(c => c.id === 'theme')!,
                    SETTINGS_CATEGORIES.find(c => c.id === 'tap_fx')!,
                    ...(isAndroidNative() ? [SETTINGS_CATEGORIES.find(c => c.id === 'overlay')!] : [])
                  ].filter(Boolean).map((cat) => {
                    const Icon = cat.icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setActiveCategory(cat.id)}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {cat.label}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                              {cat.description}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SECTION: WEB & iOS PWA CONTROLS */}
              {!isAndroidNative() && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-2">
                    PWA &amp; Offline Controls
                  </div>
                  <div className="rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] overflow-hidden divide-y divide-[var(--card-border)] shadow-xs">
                    <button
                      type="button"
                      onClick={() => setActiveCategory('sync')}
                      className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                          <Bus className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                            Offline Transit Pack
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                            {transitPackStatus?.installed
                              ? `Saved offline (${(transitPackStatus.totalBytes / (1024 * 1024)).toFixed(1)} MB)`
                              : 'Download jeep routes & campus maps for offline use'}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveCategory('notifications')}
                      className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                          <Bell className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                            Class Reminder Alerts (Web Push)
                          </div>
                          <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                            {isIosDevice() && !isStandalonePwa()
                              ? 'Add to Home Screen to unlock iOS background alerts'
                              : 'Manage Web Push alerts before classes start'}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                    </button>

                    {isIosDevice() && !isStandalonePwa() && (
                      <button
                        type="button"
                        onClick={() => setIsIosInstallGuideOpen(true)}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                            <Smartphone className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                              Install App Guide
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                              Add SkwelaDabaw to your iPhone or iPad Home Screen
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* SECTION: STUDENT TOOLS & SCHEDULE */}
              <div data-coachmark="settings-academic-section" className="space-y-2">
                <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-2">
                  Academic &amp; Student Tools
                </div>
                <div className="rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] overflow-hidden divide-y divide-[var(--card-border)] shadow-xs">
                  {[
                    SETTINGS_CATEGORIES.find(c => c.id === 'academic')!,
                    SETTINGS_CATEGORIES.find(c => c.id === 'notifications')!,
                    SETTINGS_CATEGORIES.find(c => c.id === 'sync')!
                  ].map((cat) => {
                    const Icon = cat.icon;
                    const description = !isAndroidNative() && cat.id === 'notifications'
                      ? 'Web push class alerts & weather advisories'
                      : !isAndroidNative() && cat.id === 'sync'
                        ? 'Offline transit pack, Dexie tasks & cloud backup'
                        : cat.description;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setActiveCategory(cat.id)}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {cat.label}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                              {description}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SECTION: SYSTEM & ABOUT */}
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-2">
                  System &amp; Support
                </div>
                <div className="rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] overflow-hidden divide-y divide-[var(--card-border)] shadow-xs">
                  <button
                    type="button"
                    data-coachmark="settings-replay-tutorials-row"
                    onClick={() => setActiveCategory('tutorials')}
                    className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                        <BookOpen className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                          App Tutorials
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                          Interactive walkthroughs ({tutorialProgress.completed}/{tutorialProgress.total} viewed)
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  </button>

                  {[
                    SETTINGS_CATEGORIES.find(c => c.id === 'diagnostics')!,
                    SETTINGS_CATEGORIES.find(c => c.id === 'about')!
                  ].map((cat) => {
                    const Icon = cat.icon;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setActiveCategory(cat.id)}
                        className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--nested-bg)] transition-colors pressable cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center text-[var(--text-primary)] shrink-0">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {cat.label}
                            </div>
                            <div className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                              {cat.description}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* CATEGORY: ACCOUNT & PROFILE */}
        {(activeCategory === 'account' || activeCategory === 'general') && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              Account &amp; Profile
            </div>

            {/* Clean Student Identity Card */}
            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-[4.5rem] h-[4.5rem] rounded-full p-1 border-2 border-[var(--card-border)] shadow-sm overflow-hidden shrink-0 relative">
                    <CachedAvatar
                      src={userSession.avatar}
                      name={userSession.name}
                      username={userSession.username}
                      className="w-full h-full text-2xl"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-bold text-[var(--text-primary)]">
                        {userSession.name}
                      </h2>
                      {isVerified && (
                        <span title="Verified Davao Student" className="inline-flex items-center">
                          <CheckCircle2 className="w-4 h-4 text-[#30D158] shrink-0" />
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] font-medium">
                      @{userSession.username || 'student_user'}
                    </p>
                  </div>
                </div>

                {/* Account Auth Status / Link Actions */}
                <div className="shrink-0">
                  {!userSession.isLoggedIn ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={handleOpenEmailAuth}
                        disabled={isLoggingIn}
                        className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] hover:border-[var(--card-hover-border)] text-[var(--text-primary)] font-semibold text-xs shadow-xs pressable flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>Continue with Email</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleGoogleLogin}
                        disabled={isLoggingIn}
                        className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-semibold text-xs shadow-xs pressable flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <User className="w-3.5 h-3.5" />
                        <span>{isLoggingIn ? 'Signing In...' : 'Link Google Account'}</span>
                      </button>
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate max-w-[200px]">{userSession.email || 'Account Linked'}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Tags and Badges */}
              <div className="flex items-center gap-2 flex-wrap">
                {/* Campus Badge */}
                <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <School className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  <span>{currentCampus ? `${currentCampus.shortName} • ${currentCampus.name}` : 'No Campus Selected'}</span>
                </span>

                {/* Course or Year */}
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  • {userSession.course ? `${userSession.course} (${userSession.yearLevel || 'Student'})` : (userSession.yearLevel || 'Student')}
                </span>

                {/* Gender Identity */}
                {userSession.gender && userSession.gender !== 'Prefer not to say' && (
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    • {userSession.gender}
                  </span>
                )}

                {/* Custom User Flair Tag */}
                {customTag && (
                  <span 
                    style={{ backgroundColor: customTagBg, color: customTagColor }}
                    className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider"
                  >
                    {customTag}
                  </span>
                )}
              </div>

              {/* Action Buttons: Pure Profile Actions */}
              <div className="pt-3 border-t border-[var(--card-border)] flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleOpenEditProfile}
                  className="px-4 py-2 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-semibold text-xs flex items-center gap-1.5 pressable shadow-xs cursor-pointer"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Edit Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingUsername(!isEditingUsername)}
                  className="px-4 py-2 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 hover:border-[var(--card-hover-border)] pressable cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Change Username</span>
                </button>

                {userSession.isLoggedIn && (
                  <button
                    type="button"
                    onClick={() => setIsChangePasswordOpen(true)}
                    className="px-4 py-2 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5 hover:border-[var(--card-hover-border)] pressable cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{hasAccountPassword ? 'Change Password' : 'Set Account Password'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Change Username Inset Card (Collapsible / Active) */}
            {isEditingUsername && (
              <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3 animate-slide-up">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-[var(--text-primary)]" />
                      <span>Change Unique Username</span>
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      Usernames must be unique. 7-day cooldown period applies between changes.
                    </p>
                  </div>

                  {isUnderCooldown ? (
                    <span className="text-xs font-semibold text-[#FF9F0A] flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF9F0A]" />
                      Cooldown: {daysRemaining}d left
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-[#30D158] flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#30D158]" />
                      Available
                    </span>
                  )}
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] font-bold text-xs">@</span>
                      <input
                        type="text"
                        disabled={isUnderCooldown}
                        value={newUsernameInput}
                        onChange={(e) => setNewUsernameInput(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
                        placeholder="new_username"
                        className="w-full pl-8 pr-10 py-2.5 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] text-xs font-semibold"
                      />
                      {usernameStatus === 'checking' && (
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[var(--text-primary)]">
                          <Loader2 className="w-4 h-4 animate-spin" />
                        </span>
                      )}
                      {usernameStatus === 'available' && !isUnderCooldown && (
                        <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#30D158]">
                          <CheckCircle2 className="w-4 h-4" />
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleSaveUsername}
                      disabled={isUnderCooldown || usernameStatus !== 'available' || isSavingUsername}
                      className="px-5 py-2.5 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-sm pressable disabled:opacity-40 cursor-pointer"
                    >
                      <span>{isSavingUsername ? 'Saving...' : 'Update'}</span>
                    </button>
                  </div>

                  {usernameFeedback && (
                    <p className={`text-xs ${usernameStatus === 'available' ? 'text-[#30D158]' : 'text-[#FF453A]'}`}>
                      {usernameFeedback}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Log Out & Account Deletion at the Very Bottom of Profile */}
            {userSession.isLoggedIn && (
              <div className="pt-6 mt-auto space-y-2">
                <button
                  type="button"
                  onClick={() => setIsLogoutModalOpen(true)}
                  className="w-full py-3.5 px-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] hover:border-red-500/40 text-[var(--text-primary)] font-bold text-xs pressable flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                >
                  <LogOut className="w-4 h-4 text-[var(--text-secondary)]" />
                  <span>Log Out of SkwelaDabaw</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(true)}
                  className="w-full py-3 px-4 rounded-2xl bg-red-500/10 hover:bg-red-500/15 border border-red-500/30 text-[#FF453A] font-bold text-xs pressable flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                >
                  <Trash2 className="w-4 h-4 text-[#FF453A]" />
                  <span>Delete Account &amp; Cloud Data</span>
                </button>
                <p className="text-[11px] text-[var(--text-secondary)] text-center mt-1 opacity-75">
                  Permanently purges all your academic records, timetables, and cloud profile.
                </p>
              </div>
            )}
          </div>
        )}

        {/* CATEGORY: APPEARANCE & THEMES */}
        {activeCategory === 'theme' && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              Appearance &amp; Themes
            </div>

            {/* Interactive Modular Theme Switcher */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
              <div>
                <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Palette className="w-4 h-4 text-[var(--text-primary)]" />
                  <span>Theme &amp; Display Appearance</span>
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Choose your preferred appearance mode for study sessions and campus commutes.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                {AVAILABLE_THEMES.map((t) => {
                  const isSelected = selectedTheme === t.id || (selectedTheme === 'bw-light' && t.id === 'light') || (selectedTheme === 'bw-dark' && t.id === 'dark');
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleToggleTheme(t.id)}
                      className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 pressable cursor-pointer ${
                        isSelected
                          ? 'border-[var(--text-primary)] bg-[var(--card-bg)] shadow-md ring-2 ring-[var(--text-primary)]/20'
                          : 'border-[var(--card-border)] bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shadow-xs"
                          style={{
                            backgroundColor: t.variables['--canvas-bg'],
                            color: t.variables['--text-primary'],
                            border: `1px solid ${t.variables['--card-border']}`
                          }}
                        >
                          {t.isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                        </div>
                        {isSelected && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]">
                            Active
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="text-xs font-bold text-[var(--text-primary)]">{t.name}</div>
                        <div className="text-[10px] text-[var(--text-secondary)] mt-0.5 line-clamp-2">{t.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Downloaded Community Themes Library (Permanent Offline Device Storage) */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <Download className="w-4 h-4 text-[var(--accent-color)]" />
                    <span>Downloaded Community Themes</span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Free themes from theme.kurzyrio.dev stay saved offline on your device.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsThemeQrOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] hover:border-[var(--card-hover-border)] cursor-pointer pressable"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Scan QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.open(THEME_PORTAL_BASE_URL, '_blank', 'noopener,noreferrer')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] cursor-pointer pressable"
                  >
                    <span>Browse Marketplace</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {customThemes.length === 0 ? (
                <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs text-[var(--text-secondary)]">
                  No downloaded themes yet. Open the marketplace to install free community themes.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {customThemes.map((ct) => {
                    const isSelected = selectedTheme === ct.id;
                    const isConfirmingDelete = confirmDeleteThemeId === ct.id;
                    return (
                      <div
                        key={ct.id}
                        className={`p-4 rounded-2xl border text-left transition-all flex flex-col justify-between gap-3 ${
                          isSelected
                            ? 'border-[var(--text-primary)] bg-[var(--card-bg)] shadow-md ring-2 ring-[var(--text-primary)]/20'
                            : 'border-[var(--card-border)] bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTheme(ct.id)}
                          className="w-full text-left space-y-3 cursor-pointer pressable"
                        >
                          <div className="flex items-center justify-between w-full gap-2">
                            <div
                              className="w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs shadow-xs shrink-0"
                              style={{
                                backgroundColor: ct.variables['--canvas-bg'],
                                backgroundImage: ct.variables['--canvas-gradient'] || undefined,
                                color: ct.accentColor,
                                border: `1px solid ${ct.variables['--card-border']}`
                              }}
                            >
                              {ct.isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                            </div>
                            <div className="flex items-center gap-1.5">
                              {isSelected && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]">
                                  Active
                                </span>
                              )}
                            </div>
                          </div>

                          <div>
                            <div className="text-xs font-bold text-[var(--text-primary)] truncate">{ct.name}</div>
                            <div className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5">
                              by {ct.author || 'Community'}
                            </div>
                          </div>
                        </button>

                        <div className="pt-2 border-t border-[var(--card-border)] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            {[ct.variables['--canvas-bg'], ct.variables['--card-bg'], ct.accentColor].map((sw, idx) => (
                              <span
                                key={idx}
                                className="w-3.5 h-3.5 rounded-full border border-[var(--card-border)]"
                                style={{ backgroundColor: sw }}
                              />
                            ))}
                          </div>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteCustomThemeAndFallback(ct.id);
                                  setConfirmDeleteThemeId(null);
                                  if (selectedTheme === ct.id && onChangeTheme) {
                                    onChangeTheme('light');
                                  }
                                }}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-500 text-white cursor-pointer pressable"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteThemeId(null)}
                                className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-[var(--card-bg)] text-[var(--text-secondary)] cursor-pointer pressable"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteThemeId(ct.id)}
                              aria-label={`Delete ${ct.name}`}
                              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer pressable"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <ThemeQrScannerModal
              isOpen={isThemeQrOpen}
              onClose={() => setIsThemeQrOpen(false)}
              onDetectedThemeId={(id) => setPendingInstallThemeId(id)}
            />

            <ThemeInstallModal
              themeId={pendingInstallThemeId}
              onClose={() => setPendingInstallThemeId(null)}
              onThemeEquipped={(id) => {
                setSelectedTheme(id);
                if (onChangeTheme) onChangeTheme(id);
              }}
            />

            {/* Tri-Lingual Language Selector Card */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
              <div>
                <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-500" />
                  <span>{t('settings.langHeading', language)}</span>
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  {t('settings.langDesc', language)}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                {[
                  { id: 'ceb' as AppLanguage, name: 'Davao Bisaya', desc: 'Davao Binisaya', flag: '🦅' },
                  { id: 'tl' as AppLanguage, name: 'Modern Tagalog', desc: 'Filipino', flag: '🇵🇭' },
                  { id: 'en' as AppLanguage, name: 'English', desc: 'Standard', flag: '🌐' }
                ].map((l) => {
                  const isSelected = language === l.id;
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => {
                        setLanguage(l.id);
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all cursor-pointer pressable flex flex-col justify-between ${
                        isSelected
                          ? 'bg-sky-500/10 border-sky-500/60 shadow-xs ring-1 ring-sky-500/30'
                          : 'bg-[var(--nested-bg)] border-[var(--nested-border)] hover:border-[var(--card-hover-border)]'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-base">{l.flag}</span>
                        <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${isSelected ? 'border-sky-500 bg-sky-500 text-white' : 'border-[var(--card-border)]'}`}>
                          {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                        </span>
                      </div>
                      <div className="pt-2">
                        <p className="text-xs font-bold text-[var(--text-primary)] leading-tight">{l.name}</p>
                        <p className="text-[10px] text-[var(--text-secondary)]">{l.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* CATEGORY: TOUCH EFFECTS & SOUND */}
        {activeCategory === 'tap_fx' && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              Touch Effects &amp; Sound
            </div>

            {/* Particle Bursts Section */}
            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                    <Zap className="w-4 h-4 text-amber-500" />
                    <span>Screen Touch Particle Bursts</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Render animated micro-particles on screen tap and gesture touches.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={tapEnabled}
                    onChange={(e) => handleUpdateTapSettings(undefined, undefined, undefined, e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[var(--nested-border)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
                </label>
              </div>

              {tapEnabled && (
                <div className="space-y-4 pt-3 border-t border-[var(--card-border)] animate-fade-in">
                  <div>
                    <label className="text-xs font-bold text-[var(--text-primary)]">
                      Particle Style:
                    </label>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      Select your favorite micro-particle burst theme.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {TAP_STYLE_OPTIONS.map((style) => {
                      const isSelected = tapStyle === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => {
                            handleUpdateTapSettings(style.id);
                            playTapSound(tapSound, style.id);
                          }}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer pressable flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-[var(--text-primary)] bg-[var(--nested-bg)] ring-2 ring-[var(--text-primary)]/20 shadow-xs'
                              : 'border-[var(--card-border)] bg-[var(--card-bg)] hover:border-[var(--card-hover-border)]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-2xl shrink-0">{style.icon}</span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[var(--text-primary)] truncate">{style.name}</p>
                              <p className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5">{style.desc}</p>
                            </div>
                          </div>
                          {isSelected && (
                            <span className="w-2 h-2 rounded-full bg-[var(--text-primary)] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Particle Burst Speed */}
                  <div className="space-y-1.5 pt-2">
                    <label className="text-xs font-bold text-[var(--text-primary)]">
                      Animation Duration &amp; Velocity:
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {TAP_SPEED_OPTIONS.map((speed) => {
                        const isSelected = tapSpeed === speed.id;
                        return (
                          <button
                            key={speed.id}
                            type="button"
                            onClick={() => handleUpdateTapSettings(undefined, undefined, speed.id)}
                            className={`p-2.5 rounded-xl border text-center text-xs transition-all pressable cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold border-[var(--card-border)]'
                                : 'bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <div className="font-bold">{speed.name}</div>
                            <div className="text-[9px] opacity-75 mt-0.5">{speed.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Audio Effects Section */}
            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                    <Volume2 className="w-4 h-4 text-sky-500" />
                    <span>Mascot Audio Chimes &amp; Tap Sounds</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Play responsive synth chimes and audio feedback for tap actions and buttons.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setSoundEnabledState(enabled);
                      setAudioEnabled(enabled);
                      queueCloudSync();
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[var(--nested-border)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
                </label>
              </div>

              {soundEnabled && (
                <div className="space-y-4 pt-3 border-t border-[var(--card-border)] animate-fade-in">
                  <div>
                    <label className="text-xs font-bold text-[var(--text-primary)]">
                      Sound Feedback Type:
                    </label>
                    <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                      Tap a sound option to preview audio feedback.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {TAP_SOUND_OPTIONS.map((snd) => {
                      const isSelected = tapSound === snd.id;
                      return (
                        <button
                          key={snd.id}
                          type="button"
                          onClick={() => {
                            handleUpdateTapSettings(undefined, snd.id);
                            playTapSound(snd.id, tapStyle);
                          }}
                          className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer pressable flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-[var(--text-primary)] bg-[var(--nested-bg)] ring-2 ring-[var(--text-primary)]/20 shadow-xs'
                              : 'border-[var(--card-border)] bg-[var(--card-bg)] hover:border-[var(--card-hover-border)]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-2xl shrink-0">{snd.icon}</span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[var(--text-primary)] truncate">{snd.name}</p>
                              <p className="text-[10px] text-[var(--text-secondary)] truncate mt-0.5">{snd.desc}</p>
                            </div>
                          </div>
                          {isSelected && (
                            <span className="w-2 h-2 rounded-full bg-[var(--text-primary)] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Interactive Tap & Sound Test Arena */}
            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
              <div>
                <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-500" />
                  <span>Interactive Test Arena</span>
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Tap or click repeatedly anywhere inside this arena to test your configured particles and audio tone!
                </p>
              </div>

              <div
                onClick={() => {
                  playTapSound(tapSound, tapStyle);
                }}
                className="w-full h-36 rounded-2xl border-2 border-dashed border-[var(--card-border)] bg-[var(--nested-bg)] hover:border-[var(--text-primary)] transition-all flex flex-col items-center justify-center p-4 cursor-pointer pressable text-center select-none"
              >
                <div className="w-12 h-12 rounded-full bg-[var(--card-bg)] border border-[var(--card-border)] flex items-center justify-center text-2xl shadow-xs mb-2 pointer-events-none">
                  🦅
                </div>
                <p className="text-xs font-bold text-[var(--text-primary)] pointer-events-none">
                  Tap Here to Test Particles &amp; Sounds
                </p>
                <p className="text-[10px] text-[var(--text-secondary)] mt-0.5 pointer-events-none">
                  Active Style: {TAP_STYLE_OPTIONS.find(s => s.id === tapStyle)?.name || 'Feathers'} • Sound: {TAP_SOUND_OPTIONS.find(s => s.id === tapSound)?.name || 'Auto'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* CATEGORY 2: EAGLE FLOATING BUBBLE */}
        {isAndroidNative() && activeCategory === 'overlay' && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              Eagle Floating Bubble
            </div>

            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                      <Compass className="w-4 h-4 text-[var(--btn-primary-bg,#3b82f6)]" />
                      <span>Floating Bubble</span>
                    </h3>
                    {isOverlayPermGranted ? (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#30D158]/15 text-[#30D158] border border-[#30D158]/30 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Allowed</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleRequestOverlayPerm}
                        className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center gap-1 hover:bg-amber-500/25 transition-all pressable cursor-pointer"
                        title="Grant Display Over Other Apps permission"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Allow Permission</span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Lightweight floating bubble for live classes, weather, and quick app jumps. Drag to the bottom to close anytime.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={eagleOverlayEnabled}
                    onChange={(e) => handleToggleEagleOverlay(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[var(--nested-bg)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
                </label>
              </div>

              <div className="pt-4 border-t border-[var(--card-border)] flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleSyncOverlayNow}
                  className="px-4 py-2.5 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] pressable flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[var(--btn-primary-bg,#3b82f6)]" />
                  <span>Sync Now</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetEaglePosition}
                  className="px-4 py-2.5 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] pressable flex items-center justify-center gap-2 cursor-pointer transition-all"
                >
                  <span>Reset Position</span>
                </button>
                {eagleResetFeedback && (
                  <span className="text-xs text-[#30D158] font-medium animate-fade-in">
                    {eagleResetFeedback}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* CATEGORY: TASKS & SYNC */}
        {(activeCategory === 'sync' || activeCategory === 'tasks') && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              Tasks &amp; Sync Engine
            </div>

            {/* Offline-First Dexie Task Engine Metrics */}
            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4">
              <div>
                <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-[var(--btn-primary-bg,#3b82f6)]" />
                  <span>Offline-First Task Management</span>
                </h3>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Instant 0ms latency with IndexedDB Dexie storage and silent background MySQL synchronization.
                </p>
              </div>

              {/* Live Metric Cards Grid */}
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-center space-y-0.5">
                  <div className="text-xl font-black text-[var(--text-primary)]">
                    {taskMetrics.total}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Local Tasks
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-center space-y-0.5">
                  <div className={`text-xl font-black ${taskMetrics.pending > 0 ? 'text-amber-400' : 'text-[#30D158]'}`}>
                    {taskMetrics.pending}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Pending Sync
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-center space-y-0.5">
                  <div className="text-xl font-black text-[#30D158]">
                    {taskMetrics.synced}
                  </div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Cloud Synced
                  </div>
                </div>
              </div>
            </div>

            {/* Silent Background Sync & Cloud Controls */}
            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-[var(--text-primary)]" />
                    <span>Silent Background MySQL Sync</span>
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    Tasks and schedules synchronize automatically when connected. Offline actions never show blocking errors.
                  </p>
                </div>
                {navigator.onLine ? (
                  <span className="text-xs font-semibold text-[#30D158] flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Online</span>
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-amber-400 flex items-center gap-1 shrink-0">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Offline Safe</span>
                  </span>
                )}
              </div>

              <div className="pt-1 flex flex-col sm:flex-row items-center gap-2">
                <button
                  type="button"
                  onClick={handleManualCloudSync}
                  disabled={isSyncingCloud}
                  className="w-full py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-2 transition-all pressable cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
                  <span>{isSyncingCloud ? 'Flushing pending updates...' : 'Sync Local Data to Cloud'}</span>
                </button>
                {cloudSyncFeedback && (
                  <span className="text-xs text-[var(--text-primary)] font-medium animate-fade-in shrink-0">
                    {cloudSyncFeedback}
                  </span>
                )}
                {typeof window !== 'undefined' && localStorage.getItem(LAST_SYNC_KEY) && (
                  <span className="text-[10px] text-[var(--text-secondary)] shrink-0">
                    Last cloud sync: {new Date(localStorage.getItem(LAST_SYNC_KEY)!).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </div>
            </div>

            {/* Offline Database Backup & Restore Card */}
            <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
              <div>
                <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[var(--text-primary)]" />
                  <span>Offline Database Backup &amp; Restore</span>
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Export all your local schedules, tasks, and budgets into a JSON file or restore from backup.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleExportData}
                  className="py-2.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 hover:border-[var(--card-hover-border)] pressable cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Export JSON Backup</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(true)}
                  className="py-2.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 hover:border-[var(--card-hover-border)] pressable cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Import (JSON / QR)</span>
                </button>
              </div>
            </div>

            {/* Offline Transit Pack (Web / iOS PWA) */}
            {!isAndroidNative() && (
              <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
                <div>
                  <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                    <Bus className="w-4 h-4 text-[var(--text-primary)]" />
                    <span>Offline Transit Pack</span>
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                    Cache Davao City jeepney route geometry, stops, and campus map views for no-signal rides.
                  </p>
                </div>

                {transitPackStatus && (
                  <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3 text-xs">
                    <span className="font-medium text-[var(--text-primary)]">
                      {transitPackStatus.installed
                        ? `Cached offline (${transitPackStatus.cachedFiles}/${transitPackStatus.totalFiles} files)`
                        : 'Not downloaded yet'}
                    </span>
                    {transitPackStatus.totalBytes > 0 && (
                      <span className="text-[var(--text-secondary)] font-medium shrink-0">
                        {(transitPackStatus.totalBytes / (1024 * 1024)).toFixed(1)} MB
                      </span>
                    )}
                  </div>
                )}

                {isDownloadingTransitPack && transitPackProgress && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)]">
                      <span className="truncate">{transitPackProgress.currentAsset}</span>
                      <span className="shrink-0">{Math.round(transitPackProgress.percent)}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--nested-bg)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--btn-primary-bg)] transition-all duration-200"
                        style={{ width: `${Math.min(100, Math.max(4, transitPackProgress.percent))}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2.5 flex-wrap pt-1">
                  <button
                    type="button"
                    disabled={isDownloadingTransitPack}
                    onClick={handleDownloadTransitPack}
                    className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-semibold flex items-center justify-center gap-2 pressable cursor-pointer disabled:opacity-60"
                  >
                    {isDownloadingTransitPack ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Download className="w-4 h-4 shrink-0" />
                    )}
                    <span>
                      {isDownloadingTransitPack
                        ? 'Caching Transit Data...'
                        : transitPackStatus?.installed
                          ? 'Refresh Offline Pack'
                          : 'Download Offline Transit Pack'}
                    </span>
                  </button>

                  {transitPackStatus?.installed && (
                    <button
                      type="button"
                      disabled={isDownloadingTransitPack}
                      onClick={handleClearTransitPack}
                      className="py-2.5 px-3.5 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-1.5 hover:border-[var(--card-hover-border)] pressable cursor-pointer disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                {transitPackFeedback && (
                  <div className="text-xs font-medium text-[var(--text-primary)] animate-fade-in">
                    {transitPackFeedback}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* CATEGORY 3: ACADEMIC & SCHEDULE */}
        {activeCategory === 'academic' && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              Academic &amp; Schedule
            </div>

            {/* Timetable & Schedule Preferences Card */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4">
              <div>
                <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[var(--text-primary)]" />
                  <span>Timetable Preferences</span>
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Configure default timetable view, class reminders, and baon budget connection.
                </p>
              </div>

              {/* Default View Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <LayoutGrid className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                  <span>Default Schedule View on Launch</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDefaultScheduleView('today');
                      localStorage.setItem('skweladabaw_default_view', 'today');
                      queueCloudSync();
                    }}
                    className={`p-3 rounded-2xl border text-left text-xs font-semibold transition-all cursor-pointer ${
                      defaultScheduleView === 'today'
                        ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold border-[var(--card-border)]'
                        : 'bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <ListOrdered className="w-4 h-4 mb-1" />
                    <div>Daily Agenda</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDefaultScheduleView('weekly');
                      localStorage.setItem('skweladabaw_default_view', 'weekly');
                      queueCloudSync();
                    }}
                    className={`p-3 rounded-2xl border text-left text-xs font-semibold transition-all cursor-pointer ${
                      defaultScheduleView === 'weekly'
                        ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold border-[var(--card-border)]'
                        : 'bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4 mb-1" />
                    <div>Weekly Grid</div>
                  </button>
                </div>
              </div>

              {/* Default Class Reminder Timing */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                  <span>Default Class Reminder Timing</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { val: 0, label: 'At Start' },
                    { val: 10, label: '10m before' },
                    { val: 15, label: '15m before' },
                    { val: 30, label: '30m before' },
                    { val: 60, label: '1h before' }
                  ].map((item) => {
                    const isSelected = defaultReminderTiming === item.val;
                    return (
                      <button
                        key={item.val}
                        type="button"
                        onClick={() => handleUpdateReminderTiming(item.val)}
                        className={`p-2.5 rounded-xl border text-center text-xs font-semibold transition-all pressable cursor-pointer ${
                          isSelected
                            ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold border-[var(--card-border)]'
                            : 'bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Connect Allowance to Schedule Toggle */}
              <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                    <Wallet className="w-4 h-4 text-[var(--text-primary)]" />
                    <span>Connect Allowance to Schedule</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Show today's remaining baon and quick expense tracking right inside your timetable.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={connectAllowance}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      setConnectAllowance(enabled);
                      localStorage.setItem('skweladabaw_connect_allowance', enabled ? 'true' : 'false');
                      queueCloudSync();
                      try {
                        window.dispatchEvent(new CustomEvent('skweladabaw_allowance_toggled', { detail: { enabled } }));
                      } catch (_) {}
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[var(--nested-border)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* CATEGORY 5: NOTIFICATIONS & ALERTS */}
        {activeCategory === 'notifications' && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              Notifications &amp; Alerts
            </div>

            {/* Individual Class Alarms Info Card */}
            <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                <Bell className="w-3.5 h-3.5 text-[#30D158]" />
                <span>Class Alarms (Per-Subject Custom Choice)</span>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                Class alarms trigger strictly based on the reminder timing configured when adding or editing that subject in your timetable. Classes set to <strong>None</strong> will never ring, preventing duplicate notifications.
              </p>
            </div>

            {/* Web Push Class Reminder Alerts (PWA / iOS / Web) */}
            {!isAndroidNative() && (
              <PushReminderOptInCard
                isLoggedIn={userSession.isLoggedIn}
                onOpenInstallGuide={() => setIsIosInstallGuideOpen(true)}
              />
            )}

            {/* Unremovable Status Bar Card (Android Native Only) */}
            {isAndroidNative() && (
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                    <span>Unremovable Status Bar Card</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Pins an ongoing status card on Android status bar and enables pre- &amp; post-class &ldquo;Ingat&rdquo; commute alerts.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={persistentNextClass}
                    onChange={(e) => handleTogglePersistentNextClass(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[var(--nested-border)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
                </label>
              </div>

              {persistentNextClass && (
                <div className="space-y-4 pt-2 border-t border-[var(--card-border)] animate-fade-in">
                  {!hasNotificationPermission && (
                    <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-amber-500/40 flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Notification Permission Needed</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Grant permission to allow the ongoing card to show on your status bar.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRequestNotificationPerm}
                        className="px-3 py-1.5 rounded-xl bg-amber-400 text-black text-xs font-bold shrink-0 pressable"
                      >
                        Grant
                      </button>
                    </div>
                  )}

                  {/* Android Background Execution / Battery Exemption */}
                  <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-[#30D158]" />
                        <span>Background Execution &amp; Battery Exemption</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {isBatteryOptimizedExempt 
                          ? 'Battery optimization exempt. App can update ongoing card and widgets in background.' 
                          : 'Exempt SkwelaDabaw from battery saver so notification stays pinned without OS stopping it.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestBatteryExemption}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all pressable ${
                        isBatteryOptimizedExempt
                          ? 'bg-[#30D158]/20 text-[#30D158] border border-[#30D158]/40'
                          : 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold'
                      }`}
                    >
                      {isBatteryOptimizedExempt ? 'Exempt' : 'Request'}
                    </button>
                  </div>

                  {/* Notification Theme Selector */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Status Bar Card Theme:
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {Object.values(NOTIFICATION_THEMES).map((theme) => {
                        const isSelected = persistentTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => handleSelectPersistentTheme(theme.id)}
                            className={`p-2.5 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                              isSelected
                                ? 'border-[var(--text-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold shadow-xs'
                                : 'border-[var(--card-border)] bg-[var(--nested-bg)] text-[var(--text-primary)] hover:border-[var(--card-hover-border)]'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: theme.accentHex }}
                            />
                            <span className="text-xs truncate">{theme.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Shade Preview */}
                  <div className="space-y-1.5 pt-1">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Live Status Bar Shade Preview:
                    </label>
                    {(() => {
                      const activeTheme = resolveNotificationTheme(persistentTheme);
                      return (
                        <div
                          className="p-3.5 rounded-2xl border transition-all select-none"
                          style={{
                            backgroundColor: activeTheme.bgHex,
                            borderColor: activeTheme.borderHex,
                            color: activeTheme.textHex
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider"
                                style={{
                                  backgroundColor: `${activeTheme.accentHex}25`,
                                  color: activeTheme.accentHex,
                                  border: `1px solid ${activeTheme.accentHex}50`
                                }}
                              >
                                Next Class
                              </span>
                              <span className="text-xs font-semibold opacity-75">
                                09:00 AM • Lab 402
                              </span>
                            </div>
                            <span className="text-[10px] font-medium opacity-60">Status Bar</span>
                          </div>
                          <div className="mt-2 text-sm font-bold truncate">
                            IT 311 • Systems Integration and Architecture
                          </div>
                          <div className="mt-0.5 text-xs opacity-75 flex items-center gap-2">
                            <span>Finster Hall</span>
                            <span>•</span>
                            <span>Starts in 25 minutes</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Manual Test & Refresh Button */}
                  <div className="pt-1 flex flex-col sm:flex-row items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTriggerLiveNotification}
                      disabled={isTriggeringLiveNotif}
                      className="w-full py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-2 transition-all pressable cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isTriggeringLiveNotif ? 'animate-spin' : ''}`} />
                      <span>{isTriggeringLiveNotif ? 'Updating status bar...' : 'Update Status Bar Notification Now'}</span>
                    </button>
                    {liveNotifFeedback && (
                      <span className="text-xs text-[#30D158] font-medium animate-fade-in shrink-0">
                        {liveNotifFeedback}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Davao Weather & Commuter Advisories Toggle */}
            <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <CloudSun className="w-3.5 h-3.5 text-sky-400" />
                  <span>Davao Weather &amp; Commuter Advisories</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Local notifications for extreme heat index (≥ 40°C) and afternoon commute rainstorms (max 1 alert per day).
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={weatherAlertsEnabled}
                  onChange={(e) => {
                    const val = e.target.checked;
                    setWeatherAlertsEnabled(val);
                    localStorage.setItem('skweladabaw_weather_alerts_enabled', val ? 'true' : 'false');
                    syncWeatherAlertPreference(val);
                    queueCloudSync();
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-[var(--nested-border)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
              </label>
            </div>

            {/* Send Test Notification Button (Android Native) */}
            {isAndroidNative() && (
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2">
              <button
                type="button"
                disabled={isTestingNotif}
                onClick={async () => {
                  setIsTestingNotif(true);
                  setNotifTestStatus(null);
                  try {
                    const res = await withProcessing(
                      {
                        message: 'Sending Test Notification',
                        submessage: 'Verifying device alert channel',
                        minVisibleMs: 220
                      },
                      () => sendTestNotification()
                    );
                    setNotifTestStatus(res.message);
                  } catch (e: any) {
                    setNotifTestStatus(`Error: ${e?.message || 'Failed'}`);
                  } finally {
                    setIsTestingNotif(false);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 pressable cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                <span>{isTestingNotif ? 'Sending Test Notification...' : 'Send Test Notification'}</span>
              </button>
              {notifTestStatus && (
                <div className="mt-2 p-2.5 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-2 animate-fade-in">
                  <CheckCircle2 className="w-4 h-4 text-[#30D158] shrink-0" />
                  <span>{notifTestStatus}</span>
                </div>
              )}
            </div>
            )}
          </div>
        )}

        {/* CATEGORY: APP TUTORIALS */}
        {activeCategory === 'tutorials' && (
          <TutorialsSettingsView
            onReplayScreen={(screenId) => {
              if (onReplayTutorialScreen) {
                onReplayTutorialScreen(screenId);
              } else {
                onBack();
              }
            }}
            onReplaySettingsTour={handleReplaySettingsTourNow}
          />
        )}

        {/* CATEGORY: DIAGNOSTICS & PRIVACY */}
        {activeCategory === 'diagnostics' && (
          <DiagnosticsSettingsView />
        )}

        {/* CATEGORY 6: ABOUT & SYSTEM */}
        {activeCategory === 'about' && (
          <div className="space-y-4 animate-fade-in flex flex-col min-h-[60vh]">
            <div className="text-[11px] font-bold text-[var(--text-secondary)] uppercase tracking-wider px-1">
              About &amp; System
            </div>

            {/* Application Version Card */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-[var(--text-primary)]" />
                </div>
                <div>
                  <h4 className="font-bold text-sm text-[var(--text-primary)]">
                    SkwelaDabaw v{CURRENT_APP_VERSION}
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {isAndroidNative()
                      ? 'Google Play Release • Davao City Student System'
                      : 'Progressive Web App • Davao City Student System'}
                  </p>
                </div>
              </div>
            </div>

            {/* iOS Home Screen Install Guide Card (when non-standalone iOS) */}
            {!isAndroidNative() && isIosDevice() && !isStandalonePwa() && (
              <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="font-bold text-sm text-[var(--text-primary)]">
                    Install SkwelaDabaw on Home Screen
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    Follow the quick Safari setup steps to enable full-screen mode and class alert push notifications on iOS.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsIosInstallGuideOpen(true)}
                  className="px-4 py-2.5 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-semibold shrink-0 pressable cursor-pointer"
                >
                  Open Install Guide
                </button>
              </div>
            )}

            {/* Offline Database & Backup Card */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
              <div>
                <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[var(--text-primary)]" />
                  <span>Offline Database &amp; Backup</span>
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Export all your local schedules, tasks, and budgets into a JSON file or restore default records.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleExportData}
                  className="py-2.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 hover:border-[var(--card-hover-border)] pressable cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Export Backup</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(true)}
                  className="py-2.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 hover:border-[var(--card-hover-border)] pressable cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>Import (JSON / QR)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(true)}
                  className="py-2.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-semibold text-[#FF453A] flex items-center justify-center gap-2 hover:border-[var(--card-hover-border)] pressable cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 shrink-0" />
                  <span>Reset Data</span>
                </button>
              </div>
            </div>

            {/* Support & Community Shortcuts */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
              <div>
                <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-500" />
                  <span>Support &amp; Community</span>
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Help improve SkwelaDabaw or review app release notes.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {onOpenFeedback && (
                  <button
                    type="button"
                    onClick={onOpenFeedback}
                    className="py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between pressable cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <MessageSquare className="w-4 h-4 text-sky-500" />
                      <span>Send Feedback</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
                  </button>
                )}

                {onOpenChangelog && (
                  <button
                    type="button"
                    onClick={onOpenChangelog}
                    className="py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between pressable cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-amber-500" />
                      <span>What's New / Changelog</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
                  </button>
                )}

                {onOpenAbout && (
                  <button
                    type="button"
                    onClick={onOpenAbout}
                    className="py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between pressable cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Info className="w-4 h-4 text-indigo-500" />
                      <span>About SkwelaDabaw</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveCategory('tutorials')}
                  className="py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between pressable cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-sky-500" />
                    <span>App Tutorials</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
                </button>
              </div>
            </div>

            {/* Legal & Privacy Policies Card */}
            <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
              <div>
                <h4 className="font-bold text-sm text-[var(--text-primary)] flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[var(--text-primary)]" />
                  <span>Legal &amp; Privacy Policies</span>
                </h4>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Compliant with RA 10173 Data Privacy Act and RA 11313 Safe Spaces Act
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setLegalModalTab('terms')}
                  className="py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between pressable cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[var(--text-primary)]" />
                    <span>Terms of Service</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
                </button>

                <button
                  type="button"
                  onClick={() => setLegalModalTab('privacy')}
                  className="py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:border-[var(--card-hover-border)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-between pressable cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#30D158]" />
                    <span>Privacy Policy • DPA</span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-[var(--text-secondary)]" />
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Comprehensive Edit Profile Modal */}
      {isEditProfileOpen && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm sheet-backdrop-enter select-none"
          onClick={() => setIsEditProfileOpen(false)}
        >
          <div 
            className="bg-[var(--modal-bg)] w-full max-w-lg rounded-3xl p-6 border border-[var(--card-border)] shadow-2xl space-y-5 sheet-enter-spring max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--card-border)] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text-primary)]">
                    Edit Profile
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsEditProfileOpen(false)}
                className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4 overflow-y-auto pr-1 flex-1">
              {/* Display Name / Nickname */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Display Name
                </label>
                <input
                  type="text"
                  value={editDisplayName}
                  onChange={(e) => setEditDisplayName(e.target.value)}
                  placeholder="e.g. DavaoStudent, EagleWings"
                  required
                  maxLength={30}
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] text-xs font-medium focus:outline-hidden focus:border-[var(--text-primary)] transition-all"
                />
              </div>

              {/* School / Campus Selection with SelectWithOther */}
              <SelectWithOther
                label="School / Campus"
                options={DAVAO_CAMPUSES.map((campus) => ({
                  value: campus.id,
                  label: `${campus.name} • ${campus.shortName}`
                }))}
                value={editCampusId}
                onChange={(val) => setEditCampusId(val)}
                otherPlaceholder="Enter university or campus name"
                otherOptionLabel="Other Campus"
                selectClassName="bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-primary)]"
              />

              {/* Year Level & Academic Role */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <SelectWithOther
                  label="College Year Level"
                  options={[
                    { value: 'Freshman', label: 'Freshman • 1st Year' },
                    { value: 'Sophomore', label: 'Sophomore • 2nd Year' },
                    { value: 'Junior', label: 'Junior • 3rd Year' },
                    { value: 'Senior', label: 'Senior • 4th Year' },
                    { value: '5th Year / Irregular', label: '5th Year / Irregular' },
                    { value: 'Post-Graduate', label: 'Post-Graduate / Law / Med' },
                    { value: 'Faculty Member', label: 'Faculty Member' }
                  ]}
                  value={editYearLevel}
                  onChange={(val) => setEditYearLevel(val)}
                  otherPlaceholder="Enter custom year level"
                  otherOptionLabel="Other Year Level"
                  selectClassName="bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-primary)]"
                />

                <div className="space-y-1.5">
                  <CustomSelect
                    label="Academic Role"
                    value={editRole}
                    onChange={(val) => setEditRole(val as 'student' | 'teacher')}
                    options={[
                      { value: 'student', label: 'Student' },
                      { value: 'teacher', label: 'Faculty / Teacher' }
                    ]}
                    triggerClassName="bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-primary)] rounded-2xl px-4 py-2.5"
                  />
                </div>
              </div>

              {/* Course / Program */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--text-secondary)]">
                  Degree Program / Course
                </label>
                <input
                  type="text"
                  value={editCourse}
                  onChange={(e) => setEditCourse(e.target.value)}
                  placeholder="e.g. BS Computer Science, BS Nursing"
                  maxLength={50}
                  className="w-full px-4 py-2.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] text-xs font-medium focus:outline-hidden focus:border-[var(--text-primary)] transition-all"
                />
              </div>

              {/* Age & Gender Identity (Anti-Impersonation Safeguard) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[var(--text-secondary)]">
                    Age
                  </label>
                  <input
                    type="number"
                    min={12}
                    max={80}
                    value={editAge}
                    onChange={(e) => setEditAge(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] text-xs font-medium focus:outline-hidden focus:border-[var(--text-primary)] transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <CustomSelect
                    label="Gender Identity"
                    value={editGender}
                    onChange={(val) => setEditGender(val)}
                    options={[
                      { value: 'Male', label: 'Male' },
                      { value: 'Female', label: 'Female' },
                      { value: 'Non-binary', label: 'Non-binary' },
                      { value: 'Prefer not to say', label: 'Prefer not to say' }
                    ]}
                    triggerClassName="bg-[var(--nested-bg)] border-[var(--card-border)] text-[var(--text-primary)] rounded-2xl px-4 py-2.5"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--card-border)] shrink-0">
                <button
                  type="button"
                  onClick={() => setIsEditProfileOpen(false)}
                  className="px-4 py-2 rounded-full text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-5 py-2.5 rounded-full text-xs font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:opacity-90 pressable shadow-sm flex items-center gap-1.5"
                >
                  {isSavingProfile ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>Save Changes</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Log Out Confirmation Modal */}
      {isLogoutModalOpen && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm sheet-backdrop-enter select-none"
          onClick={() => setIsLogoutModalOpen(false)}
        >
          <div 
            className="bg-[var(--modal-bg)] w-full max-w-sm rounded-3xl p-6 border border-[var(--card-border)] shadow-2xl space-y-4 sheet-enter-spring max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[#FF453A] flex items-center justify-center shrink-0">
                <LogOut className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[var(--text-primary)]">
                  Sign out of SkwelaDabaw?
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {userSession.email || userSession.name}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--text-secondary)]">
              Your active session will disconnect and clear from the screen. Your account data and local offline backups remain safe so you can switch back anytime.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--card-border)]">
              <button
                type="button"
                onClick={() => setIsLogoutModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmLogout}
                className="px-5 py-2 rounded-full text-xs font-bold bg-[#FF453A] text-white pressable shadow-sm"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Reset Database Modal */}
      {isResetModalOpen && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm sheet-backdrop-enter select-none"
          onClick={() => setIsResetModalOpen(false)}
        >
          <div 
            className="bg-[var(--modal-bg)] w-full max-w-sm rounded-3xl p-6 border border-[var(--card-border)] shadow-2xl space-y-4 sheet-enter-spring max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[#FF9F0A] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[var(--text-primary)]">
                  Reset Davao Database?
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Reload default sample schedules
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--text-secondary)]">
              This will reset local database tables and reload default Davao campus schedules, jeeps, and hotlines.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--card-border)]">
              <button
                type="button"
                onClick={() => setIsResetModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-5 py-2 rounded-full text-xs font-bold bg-[#FF453A] text-white pressable shadow-sm"
              >
                Reset Data
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Permanent Account Deletion Modal (Google Play Policy Compliance) */}
      {isDeleteModalOpen && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm sheet-backdrop-enter select-none"
          onClick={() => !isDeletingAccount && setIsDeleteModalOpen(false)}
        >
          <div 
            className="bg-[var(--modal-bg)] w-full max-w-sm rounded-3xl p-6 border border-red-500/30 shadow-2xl space-y-4 sheet-enter-spring max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-red-500/10 border border-red-500/30 text-[#FF453A] flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[var(--text-primary)]">
                  Delete Account &amp; All Data?
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Permanent &amp; Irreversible
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This action will permanently purge all your cloud schedules, tasks, grades, and profile information from SkwelaDabaw servers, clear your local database, and log you out.
            </p>

            {deleteToast && (
              <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-[#FF453A] font-semibold leading-snug">
                {deleteToast}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--card-border)]">
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={() => setIsDeleteModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingAccount}
                onClick={handleConfirmDeleteAccount}
                className="px-5 py-2 rounded-full text-xs font-bold bg-[#FF453A] hover:bg-red-600 text-white pressable shadow-sm flex items-center gap-2 disabled:opacity-50"
              >
                {isDeletingAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isDeletingAccount ? 'Deleting...' : 'Delete Permanently'}</span>
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Account Error Toast */}
      {deleteToast && createPortal(
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-full bg-red-500/95 text-white text-xs font-bold shadow-xl animate-fade-in pointer-events-none select-none text-center max-w-[90vw]">
          {deleteToast}
        </div>,
        document.body
      )}

      {/* Legal & Privacy Modal */}
      <LegalModal
        isOpen={legalModalTab !== null}
        onClose={() => setLegalModalTab(null)}
        initialTab={legalModalTab || 'terms'}
      />

      {/* Schedule Import Modal (JSON / QR) */}
      <ScheduleImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
      />

      {/* Class Reminders & Status Bar Notification Modal */}
      {isNotifSettingsModalOpen && createPortal(
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm sheet-backdrop-enter select-none"
          onClick={() => setIsNotifSettingsModalOpen(false)}
        >
          <div 
            className="bg-[var(--modal-bg)] w-full max-w-lg rounded-3xl p-6 border border-[var(--card-border)] shadow-2xl space-y-4 sheet-enter-spring max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[var(--card-border)] shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
                  <Bell className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-[var(--text-primary)]">
                    Class Reminders &amp; Status Bar
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Notification alarms and persistent status card
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNotifSettingsModalOpen(false)}
                className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 overflow-y-auto pr-1 flex-1">
              {/* Individual Class Alarms (User Custom / Choice) */}
              <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                  <Bell className="w-3.5 h-3.5 text-[#30D158]" />
                  <span>Class Alarms (Per-Subject Custom Choice)</span>
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  Class alarms trigger strictly based on the reminder timing (e.g. 10m, 15m, 30m, 1h) configured when adding or editing that subject in your timetable. Classes set to <strong>None</strong> will never ring, preventing duplicate notifications.
                </p>
              </div>

              {/* Web Push Class Reminder Alerts (PWA / iOS / Web) */}
              {!isAndroidNative() && (
                <PushReminderOptInCard
                  isLoggedIn={userSession.isLoggedIn}
                  onOpenInstallGuide={() => {
                    setIsNotifSettingsModalOpen(false);
                    setIsIosInstallGuideOpen(true);
                  }}
                />
              )}

              {/* Unremovable Status Bar Card Toggle (Android Native Only) */}
              {isAndroidNative() && (
              <>
              <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                    <span>Unremovable Status Bar Card</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Pins an ongoing status card on Android status bar and enables pre- &amp; post-class &ldquo;Ingat&rdquo; commute alerts.
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={persistentNextClass}
                    onChange={(e) => handleTogglePersistentNextClass(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[var(--nested-border)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
                </label>
              </div>

              {persistentNextClass && (
                <div className="space-y-4 pt-2 border-t border-[var(--card-border)] animate-fade-in">
                  {/* Notification Permission Prompt if not granted */}
                  {!hasNotificationPermission && (
                    <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-amber-500/40 flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Notification Permission Needed</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Grant permission to allow the ongoing card to show on your status bar.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRequestNotificationPerm}
                        className="px-3 py-1.5 rounded-xl bg-amber-400 text-black text-xs font-bold shrink-0 pressable"
                      >
                        Grant
                      </button>
                    </div>
                  )}

                  {/* Android Background Execution / Battery Exemption */}
                  <div className="p-3.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                        <Zap className="w-3.5 h-3.5 text-[#30D158]" />
                        <span>Background Execution &amp; Battery Exemption</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {isBatteryOptimizedExempt 
                          ? 'Battery optimization exempt. App can update ongoing card and widgets in background.' 
                          : 'Exempt SkwelaDabaw from battery saver so notification stays pinned without OS stopping it.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestBatteryExemption}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-all pressable ${
                        isBatteryOptimizedExempt
                          ? 'bg-[#30D158]/20 text-[#30D158] border border-[#30D158]/40'
                          : 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold'
                      }`}
                    >
                      {isBatteryOptimizedExempt ? 'Exempt' : 'Request'}
                    </button>
                  </div>

                  {/* Notification Theme Selector */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Status Bar Card Theme:
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {Object.values(NOTIFICATION_THEMES).map((theme) => {
                        const isSelected = persistentTheme === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => handleSelectPersistentTheme(theme.id)}
                            className={`p-2.5 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                              isSelected
                                ? 'border-[var(--text-primary)] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold shadow-xs'
                                : 'border-[var(--card-border)] bg-[var(--nested-bg)] text-[var(--text-primary)] hover:border-[var(--card-hover-border)]'
                            }`}
                          >
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: theme.accentHex }}
                            />
                            <span className="text-xs truncate">{theme.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Interactive Live Status Card Preview */}
                  <div className="space-y-1.5 pt-1">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      Live Status Bar Shade Preview:
                    </label>
                    {(() => {
                      const activeTheme = resolveNotificationTheme(persistentTheme);
                      return (
                        <div
                          className="p-3.5 rounded-2xl border transition-all select-none"
                          style={{
                            backgroundColor: activeTheme.bgHex,
                            borderColor: activeTheme.borderHex,
                            color: activeTheme.textHex
                          }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider"
                                style={{
                                  backgroundColor: `${activeTheme.accentHex}25`,
                                  color: activeTheme.accentHex,
                                  border: `1px solid ${activeTheme.accentHex}50`
                                }}
                              >
                                Next Class
                              </span>
                              <span className="text-xs font-semibold opacity-75">
                                09:00 AM • Lab 402
                              </span>
                            </div>
                            <span className="text-[10px] font-medium opacity-60">Status Bar</span>
                          </div>
                          <div className="mt-2 text-sm font-bold truncate">
                            IT 311 • Systems Integration and Architecture
                          </div>
                          <div className="mt-0.5 text-xs opacity-75 flex items-center gap-2">
                            <span>Finster Hall</span>
                            <span>•</span>
                            <span>Starts in 25 minutes</span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Manual Test & Refresh Button */}
                  <div className="pt-1 flex flex-col sm:flex-row items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTriggerLiveNotification}
                      disabled={isTriggeringLiveNotif}
                      className="w-full py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] text-xs font-semibold flex items-center justify-center gap-2 transition-all pressable"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isTriggeringLiveNotif ? 'animate-spin' : ''}`} />
                      <span>{isTriggeringLiveNotif ? 'Updating status bar...' : 'Update Status Bar Notification Now'}</span>
                    </button>
                    {liveNotifFeedback && (
                      <span className="text-xs text-[#30D158] font-medium animate-fade-in shrink-0">
                        {liveNotifFeedback}
                      </span>
                    )}
                  </div>
                </div>
              )}
              </>
              )}

              {/* Davao Weather & Commuter Advisories Toggle */}
              <div className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <CloudSun className="w-3.5 h-3.5 text-sky-400" />
                    <span>Davao Weather &amp; Commuter Advisories</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Local notifications for extreme heat index (≥ 40°C) and afternoon commute rainstorms (max 1 alert per day).
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={weatherAlertsEnabled}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setWeatherAlertsEnabled(val);
                      localStorage.setItem('skweladabaw_weather_alerts_enabled', val ? 'true' : 'false');
                      syncWeatherAlertPreference(val);
                      queueCloudSync();
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-[var(--nested-border)] peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[var(--btn-primary-bg)]"></div>
                </label>
              </div>

              {/* Send Test Notification Button (Android Native Only) */}
              {isAndroidNative() && (
              <div className="pt-2 border-t border-[var(--card-border)]">
                <button
                  type="button"
                  disabled={isTestingNotif}
                  onClick={async () => {
                    setIsTestingNotif(true);
                    setNotifTestStatus(null);
                    try {
                      const res = await withProcessing(
                        {
                          message: 'Sending Test Notification',
                          submessage: 'Verifying device alert channel',
                          minVisibleMs: 220
                        },
                        () => sendTestNotification()
                      );
                      setNotifTestStatus(res.message);
                    } catch (e: any) {
                      setNotifTestStatus(`Error: ${e?.message || 'Failed'}`);
                    } finally {
                      setIsTestingNotif(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[var(--nested-bg)] hover:bg-[var(--card-bg)] border border-[var(--card-border)] text-xs font-semibold text-[var(--text-primary)] flex items-center justify-center gap-2 pressable"
                >
                  <Bell className="w-4 h-4" />
                  <span>{isTestingNotif ? 'Sending Test Notification...' : 'Send Test Notification'}</span>
                </button>
                {notifTestStatus && (
                  <div className="mt-2 p-2.5 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-xs font-medium text-[var(--text-primary)] flex items-center gap-2 animate-fade-in">
                    <CheckCircle2 className="w-4 h-4 text-[#30D158] shrink-0" />
                    <span>{notifTestStatus}</span>
                  </div>
                )}
              </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--card-border)] flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsNotifSettingsModalOpen(false)}
                className="px-5 py-2 rounded-full text-xs font-bold bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] pressable"
              >
                Done
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Account Link Choice / Conflict Resolution Modal */}
      {pendingGoogleSession && (accountLinkMode === 'new-account' || pendingCloudUser) && (
        <AccountLinkSyncModal
          isOpen={isAccountLinkSyncModalOpen}
          onClose={handleCancelAccountLink}
          mode={accountLinkMode}
          cloudUser={pendingCloudUser}
          googleSession={pendingGoogleSession}
          guestSession={pendingGuestSessionSnapshot || prevGuestSessionRef.current || userSession}
          localScheduleCount={pendingGuestCounts.schedules}
          guestDataCounts={pendingGuestCounts}
          onRestoreCloud={handleRestoreCloudAccount}
          onSyncGuest={accountLinkMode === 'new-account' ? handleKeepGuestNewAccount : handleSyncGuestProfileToCloud}
          onStartFresh={handleStartFreshNewAccount}
          isProcessing={isResolvingSyncConflict}
        />
      )}

      {/* Email + Password Auth Modal */}
      <EmailAuthModal
        isOpen={isEmailAuthOpen}
        onClose={() => setIsEmailAuthOpen(false)}
        campusId={userSession.campusId}
        deferGuestMigration={!userSession.isLoggedIn}
        onAuthenticated={handleEmailAuthSuccess}
      />

      {/* Change / Set Account Password Modal */}
      <ChangePasswordModal
        isOpen={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        email={userSession.email || ''}
        hasPassword={hasAccountPassword}
        onSuccess={() => {
          setHasAccountPassword(true);
          setPasswordSuccessToast(
            hasAccountPassword
              ? 'Password updated successfully.'
              : 'Account password set successfully.'
          );
          setTimeout(() => setPasswordSuccessToast(null), 4000);
        }}
      />

      {/* iOS Home Screen Install Guide Modal */}
      <IosInstallGuideModal
        isOpen={isIosInstallGuideOpen}
        onClose={() => setIsIosInstallGuideOpen(false)}
        forceShow={true}
      />
    </div>
  );
};
