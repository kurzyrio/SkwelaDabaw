/**
 * SkwelaDabaw Interactive Coach Marks & Spotlight Tour Catalog
 *
 * Versioning Guide for Future App Updates:
 * - Never bump a screen's `version` unless you add a brand-new step or materially change a feature on that screen.
 * - When adding or updating a step on an existing screen:
 *     1. Increment that screen's `version` (e.g. 1 -> 2).
 *     2. Set `version: 2` ONLY on the new or modified step(s); leave unchanged steps at their original `version` (1).
 *   Returning users who completed v1 will ONLY see the newly added/updated step(s), while fresh installs see all steps.
 */

export type CoachMarkShape = 'rounded' | 'circle' | 'pill';
export type CoachMarkPlacement = 'auto' | 'top' | 'bottom';

export type CoachMarkScreenId =
  | 'schedule'
  | 'tasks'
  | 'tools'
  | 'jeep_hub'
  | 'jeep_map'
  | 'jeep_routes'
  | 'jeep_saved'
  | 'jeep_campuses'
  | 'jeep_fare'
  | 'jeep_safety'
  | 'chat'
  | 'community'
  | 'announcements'
  | 'calendar'
  | 'gpa'
  | 'spots'
  | 'budget'
  | 'emergency'
  | 'weather'
  | 'settings'
  | 'import_schedule'
  | 'about'
  | 'changelog'
  | 'feedback';

export interface CoachMarkStep {
  /** Unique step key within the screen */
  id: string;
  /** Matches `data-coachmark="<id>"` (or first visible match when an array is provided) */
  targetId: string | string[];
  /** Short, scannable heading */
  title: string;
  /** Concise 1–2 sentence explanation of what the control does */
  description: string;
  /** Spotlight cutout contour */
  shape?: CoachMarkShape;
  /** Extra breathing room around target bounds in pixels */
  padding?: number;
  /** Preferred tooltip anchor side */
  placement?: CoachMarkPlacement;
  /** Step revision for incremental update tours (defaults to screen tour version) */
  version?: number;
}

export interface CoachMarkScreenTour {
  screenId: CoachMarkScreenId;
  label: string;
  /** Increment ONLY when adding or updating steps on this screen */
  version: number;
  /** App versionCode when this tour revision was introduced */
  introducedInVersionCode: number;
  steps: CoachMarkStep[];
}

export const COACH_MARK_TOURS: Record<CoachMarkScreenId, CoachMarkScreenTour> = {
  schedule: {
    screenId: 'schedule',
    label: 'Class Schedule & Navigation',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'schedule_views',
        targetId: 'schedule-subtabs',
        title: 'Switch Timetable Views',
        description: 'Flip between Today’s classes, your full Weekly grid, and daily Routine alarms anytime.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'schedule_add',
        targetId: 'schedule-add-class',
        title: 'Add a Class',
        description: 'Tap here to add a subject with its room, instructor, schedule days, and custom class alarm.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'schedule_more',
        targetId: 'schedule-more-menu',
        title: 'Share, Import & Sync',
        description: 'Open this menu to share via QR code, scan your COR/portal schedule, manage widgets, or sync to the cloud.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'schedule_days',
        targetId: 'schedule-day-pills',
        title: 'Browse Each Day',
        description: 'Tap any weekday pill to preview that day’s class load and upcoming lecture rooms.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'header_quick_bar',
        targetId: 'header-actions',
        title: 'Weather, 911 & Settings',
        description: 'Check live Davao heat index, dial Central 911 safety tools, or open your profile and theme settings from any tab.',
        shape: 'pill',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'nav_hub_fab',
        targetId: ['nav-hub-mobile', 'nav-hub-desktop'],
        title: 'Student Hub & All Tools',
        description: 'Tap the center Hub button to open Calendar, GPA Calculator, Study Spots, Baon Tracker, Bulletins, and more.',
        shape: 'circle',
        padding: 8,
        placement: 'top',
        version: 1
      }
    ]
  },

  tasks: {
    screenId: 'tasks',
    label: 'Tasks & Deadlines',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'tasks_add',
        targetId: 'tasks-add-btn',
        title: 'Add Assignments & Deadlines',
        description: 'Log quizzes, projects, and exams with subject tags, priority levels, and custom reminder alerts.',
        shape: 'pill',
        padding: 6,
        version: 1
      },
      {
        id: 'tasks_filters',
        targetId: 'tasks-filters',
        title: 'Filter by Priority & Status',
        description: 'Switch between All, Pending, Urgent, and Done tasks so important deliverables never slip past.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  tools: {
    screenId: 'tools',
    label: 'Student Hub',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'hub_academics',
        targetId: 'hub-group-academics',
        title: 'Academic Planning Tools',
        description: 'Jump into your monthly Academic Calendar or compute your semester GWA and QPI honors standing.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'hub_transit',
        targetId: 'hub-group-transit',
        title: 'Commute & Weather Tools',
        description: 'Plan Davao jeepney trips with student fares and check real-time heat index and rain alerts.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'hub_campus',
        targetId: 'hub-group-campusLife',
        title: 'Campus Life Essentials',
        description: 'Explore Student Discussions, nearby Study Spots, your daily Baon Tracker, and official Campus Bulletins.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  jeep_hub: {
    screenId: 'jeep_hub',
    label: 'Jeepney Transit Hub',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'jeep_hub_map',
        targetId: 'jeep-hub-map-card',
        title: 'Interactive Transit Map',
        description: 'Launch the full-screen Davao route planner for step-by-step jeepney rides, walking legs, and student fares.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_hub_network',
        targetId: 'jeep-hub-group-network',
        title: 'Routes, Saved Places & Campuses',
        description: 'Browse all 114 PUJ routes, bookmark your home and campus, or jump straight to any of 55 Davao schools.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_hub_essentials',
        targetId: 'jeep-hub-group-essentials',
        title: 'LTFRB Fares & Safety Rules',
        description: 'Check official student discount fares and review CTTMO flyover and night-commute safety guides.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  jeep_map: {
    screenId: 'jeep_map',
    label: 'Interactive Transit Map',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'jeep_map_origin',
        targetId: 'jeep-map-origin',
        title: 'Set Starting Point or GPS',
        description: 'Tap to search your starting spot, or hit GPS to lock onto your current Davao location automatically.',
        shape: 'rounded',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'jeep_map_destination',
        targetId: 'jeep-map-destination',
        title: 'Pick Your Destination',
        description: 'Search any university campus, mall, or street landmark to compute the fastest jeepney route and student fare.',
        shape: 'rounded',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'jeep_map_pin_tools',
        targetId: 'jeep-map-pin-tools',
        title: 'Swap & Drop Exact Pin',
        description: 'Reverse your trip direction in one tap, or drop a custom pin anywhere on the map.',
        shape: 'rounded',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'jeep_map_controls',
        targetId: 'jeep-map-controls',
        title: 'Recenter, Zoom & Map Style',
        description: 'Snap back to your live GPS position, adjust map zoom, or switch between clean day and dark map themes.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  jeep_routes: {
    screenId: 'jeep_routes',
    label: '114 Routes Directory',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'jeep_routes_search',
        targetId: 'jeep-routes-search',
        title: 'Find Any Davao Route',
        description: 'Search by route number, destination, or corridor such as Toril, Mintal, Buhangin, or Route 10.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_routes_filters',
        targetId: 'jeep-routes-filters',
        title: 'Filter by Transit Type',
        description: 'Narrow results to Traditional Jeepneys, DC Bus corridors, or Provincial lines.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_routes_card',
        targetId: 'jeep-routes-first-card',
        title: 'Bookmark & Track on Map',
        description: 'Save your regular lines for quick access or tap Track on Map to view the full street path.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  jeep_saved: {
    screenId: 'jeep_saved',
    label: 'Saved Places & Favorite Routes',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'jeep_saved_actions',
        targetId: 'jeep-saved-actions',
        title: 'Save Home, Campus & Stops',
        description: 'Pin your boarding house, university, or regular stops once to plan daily commutes in one tap.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_saved_list',
        targetId: 'jeep-saved-places-section',
        title: 'One-Tap Commute Shortcuts',
        description: 'Your pinned places and bookmarked routes stay stored offline so you can route instantly.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  jeep_campuses: {
    screenId: 'jeep_campuses',
    label: 'Davao Campuses Directory',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'jeep_campuses_search',
        targetId: 'jeep-campuses-search',
        title: 'Search Davao Schools',
        description: 'Look up any university, college, or acronym across Davao City to find its exact gate and street.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_campuses_filters',
        targetId: 'jeep-campuses-filters',
        title: 'Filter by Institution Type',
        description: 'Browse Universities, Colleges, Health & Medical schools, Tech institutes, or Seminaries.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_campuses_card',
        targetId: 'jeep-campuses-first-card',
        title: 'Save or Route to Campus',
        description: 'Bookmark your campus or launch turn-by-turn jeepney directions directly to its drop-off point.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  jeep_fare: {
    screenId: 'jeep_fare',
    label: 'LTFRB Student Fare Matrix',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'jeep_fare_slider',
        targetId: 'jeep-fare-calculator',
        title: 'Calculate Exact Student Fare',
        description: 'Slide the distance bar to compare official LTFRB 2026 Student, Regular, and Senior/PWD fares.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_fare_matrix',
        targetId: 'jeep-fare-matrix',
        title: 'Common Campus Fares',
        description: 'Reference verified student fares for popular Davao origin-to-campus trips at a glance.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  jeep_safety: {
    screenId: 'jeep_safety',
    label: 'Commuter Safety & Flyover Guide',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'jeep_safety_directive',
        targetId: 'jeep-safety-directive',
        title: 'CTTMO Flyover Boarding Rules',
        description: 'Learn where stopping or alighting is prohibited so you stay safe and avoid traffic hazards.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'jeep_safety_hazards',
        targetId: 'jeep-safety-hazards',
        title: 'Davao Bridge & Flyover Zones',
        description: 'Review major hazard corridors and designated ground-level waiting areas across the city.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  chat: {
    screenId: 'chat',
    label: 'Student Community Chat',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'chat_channel',
        targetId: 'chat-channel-switcher',
        title: 'Switch Student Lounges',
        description: 'Tap the lounge header to move between campus chatrooms, commute updates, and general discussions.',
        shape: 'rounded',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'chat_rules',
        targetId: 'chat-rules-btn',
        title: 'Safe Spaces & Rules',
        description: 'Review community safety rules and Safe Spaces Act guidelines anytime.',
        shape: 'rounded',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'chat_attach_or_signin',
        targetId: ['chat-attach-btn', 'chat-guest-signin'],
        title: 'Share Media, Routes & Alerts',
        description: 'Attach photos, live jeepney routes, traffic alerts, or study spots—or sign in to join the conversation.',
        shape: 'rounded',
        padding: 6,
        placement: 'top',
        version: 1
      }
    ]
  },

  community: {
    screenId: 'community',
    label: 'Community Discussions',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'community_post',
        targetId: 'community-composer',
        title: 'Start a Campus Discussion',
        description: 'Ask classmates a question, share study reviewers, or post Lost & Found notices.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'community_search',
        targetId: 'community-search',
        title: 'Search Campus Posts',
        description: 'Find printing tips, reviewers, or lost items across Davao schools quickly.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'community_categories',
        targetId: 'community-categories',
        title: 'Filter by Topic or Campus',
        description: 'Switch between your campus feed, Academic Q&A, Lost & Found, and Reviewer Swaps.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  announcements: {
    screenId: 'announcements',
    label: 'Campus Bulletins & Advisories',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'announcements_search',
        targetId: 'announcements-search',
        title: 'Search Official Advisories',
        description: 'Quickly look up class suspensions, DepEd Region XI notices, scholarships, and Davao holidays.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'announcements_categories',
        targetId: 'announcements-categories',
        title: 'Filter & Saved Bulletins',
        description: 'Filter by your campus, suspension alerts, or open your Saved bookmarks offline anytime.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  calendar: {
    screenId: 'calendar',
    label: 'Academic Calendar',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'calendar_controls',
        targetId: 'calendar-controls',
        title: 'Navigate Months & Jump to Today',
        description: 'Browse upcoming months or tap Today to snap right back to the current date.',
        shape: 'pill',
        padding: 6,
        version: 1
      },
      {
        id: 'calendar_grid',
        targetId: 'calendar-grid',
        title: 'Classes & Deadline Dots',
        description: 'Tap any date to inspect its schedule. Green dots mark classes and amber dots mark task deadlines.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'calendar_agenda',
        targetId: 'calendar-agenda',
        title: 'Daily Agenda & Checkoffs',
        description: 'View every lecture and check off due assignments directly for the selected day.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  gpa: {
    screenId: 'gpa',
    label: 'GPA & QPI Calculator',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'gpa_scale',
        targetId: 'gpa-scale-selector',
        title: 'Pick Your University Scale',
        description: 'Toggle between the standard 1.00–5.00 numerical system and the 4.00 QPI honors scale.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'gpa_sync',
        targetId: 'gpa-sync-btn',
        title: 'Import From Your Timetable',
        description: 'Pull all enrolled subjects and units straight from your Class Schedule in one tap.',
        shape: 'pill',
        padding: 6,
        version: 1
      },
      {
        id: 'gpa_simulator',
        targetId: 'gpa-simulator-btn',
        title: 'Final Grade Simulator',
        description: 'Calculate the exact finals exam score you need to pass or reach your target grade.',
        shape: 'pill',
        padding: 6,
        version: 1
      },
      {
        id: 'gpa_add_course',
        targetId: 'gpa-add-course',
        title: 'Add or Edit Courses',
        description: 'Add subjects manually and adjust units or grades to see your honors standing update live.',
        shape: 'pill',
        padding: 6,
        version: 1
      }
    ]
  },

  spots: {
    screenId: 'spots',
    label: 'Study Spots Finder',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'spots_search',
        targetId: 'spots-search',
        title: 'Search Cafes & Libraries',
        description: 'Search Davao study hubs by name, street, or specialty coffee.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'spots_areas',
        targetId: 'spots-areas',
        title: 'Filter by Campus District',
        description: 'Browse verified spaces around Obrero, Jacinto/Roxas, Matina, San Pedro, or Bajada.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'spots_amenities',
        targetId: 'spots-amenities',
        title: 'Match Your Study Needs',
        description: 'Toggle Fast Wi-Fi, Power Outlets, or 24/7 Open for overnight exam reviews.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  budget: {
    screenId: 'budget',
    label: 'Baon & Budget Tracker',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'budget_frequency',
        targetId: 'budget-frequency',
        title: 'Choose Allowance Cycle',
        description: 'Switch between Daily, Weekly, or Monthly baon so your working daily limit calculates automatically.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'budget_amount',
        targetId: 'budget-amount-row',
        title: 'Set Your Baon Amount',
        description: 'Enter your allowance and active class days to track how much remains for meals and jeep fares.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'budget_add',
        targetId: 'budget-add-expense',
        title: 'Record Daily Expenses',
        description: 'Log jeep fares, lunch, coffee, or photocopying in seconds to stay within budget.',
        shape: 'pill',
        padding: 6,
        version: 1
      }
    ]
  },

  emergency: {
    screenId: 'emergency',
    label: 'Emergency Directory & Safety',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'emergency_911',
        targetId: 'emergency-call-911',
        title: 'One-Tap Central 911 Call',
        description: 'Dial Davao City Central 911 immediately for police, fire, or medical emergencies.',
        shape: 'pill',
        padding: 6,
        version: 1
      },
      {
        id: 'emergency_gps',
        targetId: 'emergency-gps-card',
        title: 'Live GPS & Distress SMS',
        description: 'Fetch your exact coordinates to sort nearest stations and copy a ready-to-send distress text.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'emergency_timer',
        targetId: 'emergency-safe-walk',
        title: 'Safe Walk Check-In Timer',
        description: 'Start a 10, 20, or 30-minute safety countdown when walking late from campus to the terminal.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'emergency_tabs',
        targetId: 'emergency-tabs',
        title: 'Police, Hospitals & Hotlines',
        description: 'Switch between Davao police stations, emergency hospitals, and campus safety hotlines.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  weather: {
    screenId: 'weather',
    label: 'Davao City Weather',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'weather_refresh',
        targetId: 'weather-refresh-btn',
        title: 'Refresh Live Forecast',
        description: 'Pull the latest Davao City temperature, rain probability, and heat index updates anytime.',
        shape: 'rounded',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'weather_hero',
        targetId: 'weather-hero-card',
        title: 'Heat Index & Commute Metrics',
        description: 'Check the Init sa Davao heat status, rain chance, humidity, and wind before heading to campus.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  settings: {
    screenId: 'settings',
    label: 'Settings & Personalization',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'settings_profile',
        targetId: 'settings-profile-banner',
        title: 'Manage Your Student Profile',
        description: 'Edit your name, campus, course, avatar, username, and Google or Email account linking here.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'settings_appearance',
        targetId: 'settings-appearance-section',
        title: 'Themes & Visual Experience',
        description: 'Switch color themes, install community wallpapers, or customize tap effects and overlays.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'settings_academic',
        targetId: 'settings-academic-section',
        title: 'Alarms, Sync & Offline Packs',
        description: 'Configure class reminder alerts, schedule defaults, and cloud or offline transit backups.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'settings_replay_tutorials',
        targetId: 'settings-replay-tutorials-row',
        title: 'Replay Walkthroughs Anytime',
        description: 'Skipped a guide or want a quick refresher? Tap here anytime to reset and replay screen tutorials.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  import_schedule: {
    screenId: 'import_schedule',
    label: 'Import Timetable',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'import_modes',
        targetId: 'import-mode-tabs',
        title: 'Choose How to Import',
        description: 'Scan a classmate’s QR code, upload a COR photo, paste portal text, or import JSON/CSV.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'import_status',
        targetId: 'import-scanner-status',
        title: 'Scanner Status Check',
        description: 'Shows whether the online document scanner is ready. QR Code and JSON imports always work offline.',
        shape: 'rounded',
        padding: 6,
        placement: 'bottom',
        version: 1
      }
    ]
  },

  about: {
    screenId: 'about',
    label: 'About SkwelaDabaw',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'about_whats_new',
        targetId: 'about-whats-new-btn',
        title: 'View Latest Updates',
        description: 'Tap What’s New to see recent student features, transit updates, and bug fixes.',
        shape: 'pill',
        padding: 6,
        placement: 'bottom',
        version: 1
      },
      {
        id: 'about_grid',
        targetId: 'about-hub-grid',
        title: 'App Info, Sources & Privacy',
        description: 'Read how offline features work, check verified data sources, or review Data Privacy Act policies.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  changelog: {
    screenId: 'changelog',
    label: "What's New",
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'changelog_latest',
        targetId: 'changelog-latest-banner',
        title: 'Current Release Highlights',
        description: 'See what was added or improved in the version installed on your device.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'changelog_search',
        targetId: 'changelog-search-input',
        title: 'Search Update History',
        description: 'Search across past versions to find specific features or improvements.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  },

  feedback: {
    screenId: 'feedback',
    label: 'Feedback & Survey',
    version: 1,
    introducedInVersionCode: 163,
    steps: [
      {
        id: 'feedback_survey',
        targetId: 'feedback-survey-card',
        title: 'Quick Student Survey',
        description: 'Take a 4-question survey on your daily commute and favorite tools to guide future updates.',
        shape: 'rounded',
        padding: 6,
        version: 1
      },
      {
        id: 'feedback_report',
        targetId: 'feedback-report-card',
        title: 'Report Bugs or Suggest Features',
        description: 'Flag wrong jeepney routes, report glitches, or suggest new campus tools directly to the developer.',
        shape: 'rounded',
        padding: 6,
        version: 1
      }
    ]
  }
};

export const ALL_COACH_MARK_SCREEN_IDS = Object.keys(COACH_MARK_TOURS) as CoachMarkScreenId[];
