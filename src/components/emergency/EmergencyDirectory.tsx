import React, { useState, useEffect, useMemo } from 'react';
import { 
  PhoneCall, 
  ShieldAlert, 
  Hospital, 
  Copy, 
  Check, 
  Search, 
  Navigation, 
  MapPin, 
  Timer, 
  Building2, 
  HeartPulse,
  Compass,
  Layers,
  ExternalLink
} from 'lucide-react';
import { EMERGENCY_CONTACTS } from '../../data/emergencyHotlines';
import { 
  DAVAO_POLICE_LOCATIONS, 
  DAVAO_HOSPITAL_LOCATIONS 
} from '../../data/davaoEmergencyLocations';
import { EmergencyContact, DavaoSector } from '../../types';
import { haversineDistance } from '../../utils/davaoTransitRouter';
import { acquireCurrentLocation } from '../../services/locationService';
import { LocationPromptModal, LocationPromptState } from '../common/LocationPromptModal';
import { PageIntroGuide } from '../common/PageIntroGuide';
import { useScreenCoachMarks } from '../../contexts/CoachMarkContext';

type DirectoryTabMode = 'police' | 'hospital' | 'hotlines';
type SectorFilter = 'all' | DavaoSector;
type HotlineFilter = 'all' | 'safety' | 'medical' | 'campus' | 'utility';

const SECTOR_FILTER_OPTIONS: Array<{ id: SectorFilter; label: string }> = [
  { id: 'all', label: 'All Sectors' },
  { id: 'Poblacion / Downtown', label: 'Downtown / Poblacion' },
  { id: 'South Davao (Talomo / Toril)', label: 'South (Talomo / Toril)' },
  { id: 'North Davao (Buhangin / Bunawan)', label: 'North (Buhangin / Bunawan)' },
  { id: 'West Davao (Tugbok / Calinan / Marilog)', label: 'West (Mintal / Calinan / Marilog)' }
];

const HOTLINE_FILTER_OPTIONS: Array<{ id: HotlineFilter; label: string }> = [
  { id: 'all', label: 'All Hotlines' },
  { id: 'safety', label: '911, Fire & Police' },
  { id: 'medical', label: 'ER & Crisis' },
  { id: 'campus', label: 'Davao Campuses' },
  { id: 'utility', label: 'Transit & Dorm' }
];

const HOTLINE_CATEGORY_GROUPS: Record<Exclude<HotlineFilter, 'all'>, Array<EmergencyContact['category']>> = {
  safety: ['davao_911', 'police'],
  medical: ['medical'],
  campus: ['campus'],
  utility: ['davao_utility']
};

/** Reusable horizontal filter chip row shared across directory tabs. */
function FilterChipRow<T extends string>({
  options,
  activeValue,
  onSelect
}: {
  options: Array<{ id: T; label: string }>;
  activeValue: T;
  onSelect: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onSelect(opt.id)}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all border shrink-0 pressable ${
            activeValue === opt.id
              ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-transparent font-bold shadow-xs'
              : 'bg-[var(--nested-bg)] text-[var(--text-secondary)] border border-[var(--nested-border)] hover:text-[var(--text-primary)]'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/** Strips display formatting so tel: URIs dial reliably across mobile dialers. */
function toDialUri(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

function DialablePhoneList({ numbers }: { numbers: Array<string | undefined> }) {
  const unique = numbers.filter((n, idx, arr): n is string => Boolean(n) && arr.indexOf(n) === idx);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono pt-0.5">
      {unique.map((num, idx) => (
        <React.Fragment key={num}>
          {idx > 0 && <span className="text-[var(--text-secondary)]">•</span>}
          <a
            href={toDialUri(num)}
            className={`hover:underline ${
              idx === 0
                ? 'text-[var(--text-primary)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {num}
          </a>
        </React.Fragment>
      ))}
    </div>
  );
}

export const EmergencyDirectory: React.FC = () => {
  useScreenCoachMarks('emergency');
  const [activeTabMode, setActiveTabMode] = useState<DirectoryTabMode>('police');
  const [activeSector, setActiveSector] = useState<SectorFilter>('all');
  const [activeHotlineFilter, setActiveHotlineFilter] = useState<HotlineFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  
  // Distress Beacon & Geolocation state
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoLoading, setGeoLoading] = useState<boolean>(false);
  const [isFallbackLocation, setIsFallbackLocation] = useState<boolean>(false);
  const [distressCopied, setDistressCopied] = useState<boolean>(false);
  const [locationPrompt, setLocationPrompt] = useState<LocationPromptState | null>(null);

  // Safe Walk Timer state
  const [walkTimerSeconds, setWalkTimerSeconds] = useState<number>(0);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);

  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning && walkTimerSeconds > 0) {
      interval = setInterval(() => {
        setWalkTimerSeconds((prev) => prev - 1);
      }, 1000);
    } else if (walkTimerSeconds === 0 && isTimerRunning) {
      setIsTimerRunning(false);
      alert('Safe Walk Timer finished! Check in with your guardian or friends to let them know you arrived safely.');
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, walkTimerSeconds]);

  const handleFetchDistressLocation = async () => {
    if (geoLoading) return;
    setGeoLoading(true);
    try {
      const res = await acquireCurrentLocation({ promptToEnableGps: true, timeoutMs: 7000 });
      if (res.status === 'ok' && res.lat !== undefined && res.lng !== undefined) {
        setGeoCoords({ lat: res.lat, lng: res.lng });
        setIsFallbackLocation(false);
      } else {
        setGeoCoords({ lat: 7.0707, lng: 125.6087 });
        setIsFallbackLocation(true);
        setLocationPrompt({
          isOpen: true,
          status: res.status === 'ok' ? 'timeout' : res.status,
          message: res.message
        });
      }
    } finally {
      setGeoLoading(false);
    }
  };

  const copyDistressMessage = () => {
    const lat = geoCoords ? geoCoords.lat.toFixed(5) : '7.0707';
    const lng = geoCoords ? geoCoords.lng.toFixed(5) : '125.6087';
    const locNote = !geoCoords || isFallbackLocation ? ' (Approximate Fallback: Davao City Hall — live GPS unavailable)' : '';
    const text = `[SKWELADABAW EMERGENCY DISTRESS ALERT]\nI am currently commuting in Davao City and need assistance.\nLocation: https://maps.google.com/?q=${lat},${lng}${locNote}\nTime: ${new Date().toLocaleTimeString()}\nPlease call Davao Central 911 if I am unreachable!`;
    navigator.clipboard.writeText(text);
    setDistressCopied(true);
    setTimeout(() => setDistressCopied(false), 2500);
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const startWalkTimer = (minutes: number) => {
    setWalkTimerSeconds(minutes * 60);
    setIsTimerRunning(true);
  };

  // Helper to compute distance in km
  const getDistanceKm = (targetLat: number, targetLng: number): number | null => {
    if (!geoCoords) return null;
    const meters = haversineDistance(geoCoords.lat, geoCoords.lng, targetLat, targetLng);
    return Math.round((meters / 1000) * 10) / 10;
  };

  // Filtered & Distance-Sorted Police Facilities
  const filteredPolice = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = DAVAO_POLICE_LOCATIONS.filter((loc) => {
      if (activeSector !== 'all' && loc.sector !== activeSector) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        (loc.stationCode && loc.stationCode.toLowerCase().includes(q)) ||
        loc.address.toLowerCase().includes(q) ||
        loc.area.toLowerCase().includes(q) ||
        loc.nearestLandmark.toLowerCase().includes(q) ||
        loc.servicesOrCoverage.toLowerCase().includes(q)
      );
    });

    if (geoCoords) {
      list = [...list].sort((a, b) => {
        const distA = haversineDistance(geoCoords.lat, geoCoords.lng, a.lat, a.lng);
        const distB = haversineDistance(geoCoords.lat, geoCoords.lng, b.lat, b.lng);
        return distA - distB;
      });
    }

    return list;
  }, [searchQuery, activeSector, geoCoords]);

  // Filtered & Distance-Sorted Hospital Facilities
  const filteredHospitals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = DAVAO_HOSPITAL_LOCATIONS.filter((loc) => {
      if (activeSector !== 'all' && loc.sector !== activeSector) return false;
      if (!q) return true;
      return (
        loc.name.toLowerCase().includes(q) ||
        (loc.stationCode && loc.stationCode.toLowerCase().includes(q)) ||
        loc.address.toLowerCase().includes(q) ||
        loc.area.toLowerCase().includes(q) ||
        loc.nearestLandmark.toLowerCase().includes(q) ||
        loc.servicesOrCoverage.toLowerCase().includes(q) ||
        loc.typeLabel.toLowerCase().includes(q)
      );
    });

    if (geoCoords) {
      list = [...list].sort((a, b) => {
        const distA = haversineDistance(geoCoords.lat, geoCoords.lng, a.lat, a.lng);
        const distB = haversineDistance(geoCoords.lat, geoCoords.lng, b.lat, b.lng);
        return distA - distB;
      });
    }

    return list;
  }, [searchQuery, activeSector, geoCoords]);

  // Filtered Hotlines
  const filteredHotlines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const allowedCategories = activeHotlineFilter === 'all' ? null : HOTLINE_CATEGORY_GROUPS[activeHotlineFilter];
    return EMERGENCY_CONTACTS.filter((c) => {
      if (allowedCategories && !allowedCategories.includes(c.category)) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.agency.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.phoneNumber.toLowerCase().includes(q) ||
        (c.altPhone && c.altPhone.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, activeHotlineFilter]);

  return (
    <div className="space-y-4 pb-20 md:pb-8 animate-fade-in select-none">
      <PageIntroGuide
        pageKey="emergency"
        icon={<ShieldAlert className="w-6 h-6 text-[#FF453A]" />}
        title="Davao City Student Emergency Directory"
        description={`Student-focused Davao City directory of ${DAVAO_POLICE_LOCATIONS.length} DCPO police & 911 facilities and ${DAVAO_HOSPITAL_LOCATIONS.length} emergency & crisis hospitals with GPS proximity routing.`}
        tips={[
          'Tap "Get Location" to sort stations and hospitals by nearest distance to you.',
          'Tap "Navigate" for instant turn-by-turn Google Maps routing.'
        ]}
      />

      {/* 1-TAP NIGHT COMMUTE DISTRESS BEACON CARD */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--nested-bg)] text-[#FF453A] border border-[var(--nested-border)]">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Night Commute Distress Beacon</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Student Emergency Shield
            </h2>
            <p className="text-xs text-[var(--text-secondary)] max-w-lg">
              Commuting late or in distress? Fetch your live GPS coordinates, copy distress SMS, or dial Central 911 directly.
            </p>
          </div>

          <a
            href="tel:911"
            data-coachmark="emergency-call-911"
            className="px-5 py-3 rounded-full text-xs font-bold bg-[#FF453A] text-white flex items-center justify-center gap-2 shrink-0 pressable shadow-sm"
          >
            <PhoneCall className="w-4 h-4" />
            <span>Call 911 Direct</span>
          </a>
        </div>

        {/* GPS Location & Distress Action Grid */}
        <div className="pt-3 border-t border-[var(--card-border)] grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* GPS Coordinates Fetcher */}
          <div data-coachmark="emergency-gps-card" className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--nested-border)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                <span>Live GPS Proximity</span>
              </span>
              <button
                type="button"
                onClick={handleFetchDistressLocation}
                disabled={geoLoading}
                className="px-3 py-1 rounded-full bg-[var(--card-bg)] border border-[var(--nested-border)] text-[var(--text-primary)] text-[11px] font-semibold hover:opacity-90 pressable"
              >
                {geoLoading ? 'Acquiring...' : geoCoords ? 'Refresh GPS' : 'Get Location'}
              </button>
            </div>

            {geoCoords ? (
              <div className="space-y-2">
                {isFallbackLocation ? (
                  <div className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold flex items-start gap-1.5 leading-snug">
                    <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0 mt-1" />
                    <span>
                      GPS unavailable — using fallback: Davao City Hall ({geoCoords.lat.toFixed(4)}, {geoCoords.lng.toFixed(4)})
                    </span>
                  </div>
                ) : (
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 font-mono font-semibold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    <span className="truncate">GPS Active: {geoCoords.lat.toFixed(4)}, {geoCoords.lng.toFixed(4)} (Davao City)</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={copyDistressMessage}
                  className="w-full py-2 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-xs pressable flex items-center justify-center gap-1.5"
                >
                  {distressCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{distressCopied ? 'Distress Message Copied!' : 'Copy Distress SMS Text'}</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                Tap "Get Location" to calculate nearest police stations &amp; hospitals to your exact spot.
              </p>
            )}
          </div>

          {/* Safe Walk Timer */}
          <div data-coachmark="emergency-safe-walk" className="p-4 rounded-2xl bg-[var(--nested-bg)] border border-[var(--nested-border)] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5 text-[var(--text-primary)]" />
                <span>Safe Walk Check-in Timer</span>
              </span>
              {isTimerRunning && (
                <span className="text-xs font-bold font-mono text-[#FF9F0A]">
                  {Math.floor(walkTimerSeconds / 60)}:{(walkTimerSeconds % 60).toString().padStart(2, '0')}
                </span>
              )}
            </div>

            <p className="text-xs text-[var(--text-secondary)]">
              Set a safety countdown for your walk from campus to terminal:
            </p>

            <div className="flex items-center gap-2">
              {[10, 20, 30].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => startWalkTimer(mins)}
                  className="flex-1 py-1.5 rounded-xl bg-[var(--card-bg)] border border-[var(--nested-border)] text-[var(--text-primary)] text-xs font-semibold hover:opacity-90 pressable"
                >
                  {mins} min
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* TOP VIEW MODE SWITCHER (Police, Hospitals, Hotlines) */}
      <div data-coachmark="emergency-tabs" className="grid grid-cols-1 xs:grid-cols-3 gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-[var(--nested-bg)] border border-[var(--nested-border)]">
        <button
          type="button"
          onClick={() => setActiveTabMode('police')}
          className={`py-2 px-2 sm:px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 pressable ${
            activeTabMode === 'police'
              ? 'bg-blue-600 text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Police Stations</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/20 shrink-0">{DAVAO_POLICE_LOCATIONS.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTabMode('hospital')}
          className={`py-2 px-2 sm:px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 pressable ${
            activeTabMode === 'hospital'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Hospital className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Hospitals &amp; ER</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/20 shrink-0">{DAVAO_HOSPITAL_LOCATIONS.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTabMode('hotlines')}
          className={`py-2 px-2 sm:px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1 sm:gap-1.5 min-w-0 pressable ${
            activeTabMode === 'hotlines'
              ? 'bg-[var(--text-primary)] text-[var(--card-bg)] shadow-xs'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <PhoneCall className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Hotlines</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-black/10 dark:bg-white/10 shrink-0">911</span>
        </button>
      </div>

      {/* SEARCH BAR & SECTOR FILTER */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={
              activeTabMode === 'police'
                ? "Search police stations (e.g. 'PS2', 'Talomo', 'San Pedro', 'Toril')..."
                : activeTabMode === 'hospital'
                ? "Search hospitals (e.g. 'SPMC', 'Davao Doctors', 'San Pedro', 'Calinan')..."
                : "Search Davao hotlines (e.g. '911', 'AdDU', 'SPMC', 'LTFRB')..."
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 text-xs rounded-2xl bg-[var(--input-bg)] border border-[var(--card-border)] text-[var(--input-text)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--card-hover-border)]"
          />
        </div>

        {/* Filter Chips */}
        {activeTabMode !== 'hotlines' ? (
          <FilterChipRow
            options={SECTOR_FILTER_OPTIONS}
            activeValue={activeSector}
            onSelect={setActiveSector}
          />
        ) : (
          <FilterChipRow
            options={HOTLINE_FILTER_OPTIONS}
            activeValue={activeHotlineFilter}
            onSelect={setActiveHotlineFilter}
          />
        )}
      </div>

      {/* ─── SECTION 1: POLICE STATIONS DIRECTORY ─────────────────────────── */}
      {activeTabMode === 'police' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] px-1">
            <span className="font-semibold">
              Showing {filteredPolice.length} Police Stations &amp; Security Outposts
            </span>
            {geoCoords && (
              <span className={`text-[11px] font-bold flex items-center gap-1 ${isFallbackLocation ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                <Compass className="w-3 h-3 shrink-0" />
                <span>{isFallbackLocation ? 'Sorted by City Hall Fallback' : 'Sorted by Nearest Distance'}</span>
              </span>
            )}
          </div>

          {filteredPolice.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] text-center space-y-2.5">
              <p className="text-sm font-bold text-[var(--text-primary)]">No matching police stations found</p>
              <p className="text-xs text-[var(--text-secondary)]">Try another area name or clear your search filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveSector('all');
                }}
                className="px-4 py-1.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold pressable"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredPolice.map((loc, idx) => {
              const dist = getDistanceKm(loc.lat, loc.lng);
              const isNearest = idx === 0 && Boolean(geoCoords);

              return (
                <div
                  key={loc.id}
                  className={`p-4 rounded-2xl bg-[var(--card-bg)] border transition-all flex flex-col justify-between gap-3 shadow-xs ${
                    isNearest 
                      ? 'border-blue-500/60 ring-1 ring-blue-500/30' 
                      : 'border-[var(--card-border)] hover:border-[var(--card-hover-border)]'
                  }`}
                >
                  <div className="space-y-2">
                    {/* Header Badges */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 font-bold text-[10px]">
                          {loc.stationCode || 'DCPO'}
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                          {loc.area}
                        </span>
                      </div>

                      {dist !== null && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                          isNearest 
                            ? 'bg-blue-600 text-white' 
                            : 'bg-[var(--nested-bg)] text-[var(--text-secondary)] border border-[var(--nested-border)]'
                        }`}>
                          <Navigation className="w-2.5 h-2.5" />
                          <span>{dist} km {isNearest ? '• Nearest' : 'away'}</span>
                        </span>
                      )}
                    </div>

                    {/* Facility Title */}
                    <div>
                      <h4 className="font-bold text-sm text-[var(--text-primary)] leading-snug">
                        {loc.name}
                      </h4>
                      <p className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1 pt-0.5">
                        <MapPin className="w-3 h-3 text-blue-500 shrink-0 mt-0.5" />
                        <span>{loc.address}</span>
                      </p>
                    </div>

                    {/* Coverage & Services */}
                    <div className="p-2 rounded-xl bg-[var(--nested-bg)] border border-[var(--nested-border)] text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      <span className="font-semibold text-[var(--text-primary)]">Jurisdiction: </span>
                      <span>{loc.servicesOrCoverage}</span>
                    </div>

                    {/* Primary Contact Numbers */}
                    <DialablePhoneList numbers={[loc.phonePrimary, loc.phoneAlt, loc.mobile]} />
                  </div>

                  {/* Actions Bar */}
                  <div className="pt-2 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(loc.address, loc.id)}
                      className="py-1.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--nested-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 pressable"
                    >
                      {copiedId === loc.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === loc.id ? 'Copied' : 'Address'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-1.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--nested-border)] text-[var(--text-primary)] hover:border-blue-500 text-xs font-bold flex items-center gap-1.5 pressable transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5 text-blue-500" />
                        <span>Navigate</span>
                      </a>

                      <a
                        href={toDialUri(loc.phonePrimary)}
                        className="py-1.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 pressable"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Call</span>
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      )}

      {/* ─── SECTION 2: HOSPITALS & MEDICAL CENTERS DIRECTORY ─────────────── */}
      {activeTabMode === 'hospital' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)] px-1">
            <span className="font-semibold">
              Showing {filteredHospitals.length} Davao Emergency &amp; Crisis Hospitals
            </span>
            {geoCoords && (
              <span className={`text-[11px] font-bold flex items-center gap-1 ${isFallbackLocation ? 'text-amber-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                <Compass className="w-3 h-3 shrink-0" />
                <span>{isFallbackLocation ? 'Sorted by City Hall Fallback' : 'Sorted by Nearest Distance'}</span>
              </span>
            )}
          </div>

          {filteredHospitals.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] text-center space-y-2.5">
              <p className="text-sm font-bold text-[var(--text-primary)]">No matching hospitals found</p>
              <p className="text-xs text-[var(--text-secondary)]">Try another hospital name or reset sector filters.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveSector('all');
                }}
                className="px-4 py-1.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold pressable"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredHospitals.map((loc, idx) => {
              const dist = getDistanceKm(loc.lat, loc.lng);
              const isNearest = idx === 0 && Boolean(geoCoords);

              return (
                <div
                  key={loc.id}
                  className={`p-4 rounded-2xl bg-[var(--card-bg)] border transition-all flex flex-col justify-between gap-3 shadow-xs ${
                    isNearest 
                      ? 'border-rose-500/60 ring-1 ring-rose-500/30' 
                      : 'border-[var(--card-border)] hover:border-[var(--card-hover-border)]'
                  }`}
                >
                  <div className="space-y-2">
                    {/* Header Badges */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] border ${
                          loc.isApex
                            ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20'
                            : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                        }`}>
                          {loc.stationCode || 'Hospital'}
                        </span>
                        <span className="text-[10px] font-semibold text-[var(--text-secondary)]">
                          {loc.area}
                        </span>
                      </div>

                      {dist !== null && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                          isNearest 
                            ? 'bg-rose-600 text-white' 
                            : 'bg-[var(--nested-bg)] text-[var(--text-secondary)] border border-[var(--nested-border)]'
                        }`}>
                          <Navigation className="w-2.5 h-2.5" />
                          <span>{dist} km {isNearest ? '• Nearest ER' : 'away'}</span>
                        </span>
                      )}
                    </div>

                    {/* Hospital Name & Classification */}
                    <div>
                      <h4 className="font-bold text-sm text-[var(--text-primary)] leading-snug">
                        {loc.name}
                      </h4>
                      <p className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1 pt-0.5">
                        <MapPin className="w-3 h-3 text-rose-500 shrink-0 mt-0.5" />
                        <span>{loc.address}</span>
                      </p>
                    </div>

                    {/* Services & Classification Badge */}
                    <div className="p-2 rounded-xl bg-[var(--nested-bg)] border border-[var(--nested-border)] space-y-1 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wide">
                        {loc.typeLabel}
                      </div>
                      <p>{loc.servicesOrCoverage}</p>
                    </div>

                    {/* Contact Numbers */}
                    <DialablePhoneList numbers={[loc.phonePrimary, loc.phoneAlt, loc.mobile]} />
                  </div>

                  {/* Actions Bar */}
                  <div className="pt-2 border-t border-[var(--card-border)] flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(loc.address, loc.id)}
                      className="py-1.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--nested-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-xs font-semibold flex items-center gap-1.5 pressable"
                    >
                      {copiedId === loc.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === loc.id ? 'Copied' : 'Address'}</span>
                    </button>

                    <div className="flex items-center gap-2">
                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-1.5 px-3 rounded-xl bg-[var(--nested-bg)] border border-[var(--nested-border)] text-[var(--text-primary)] hover:border-rose-500 text-xs font-bold flex items-center gap-1.5 pressable transition-colors"
                      >
                        <Navigation className="w-3.5 h-3.5 text-rose-500" />
                        <span>Navigate</span>
                      </a>

                      <a
                        href={toDialUri(loc.phonePrimary)}
                        className="py-1.5 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs flex items-center gap-1.5 pressable"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        <span>Call ER</span>
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      )}

      {/* ─── SECTION 3: EMERGENCY HOTLINES ─────────────────────────────────── */}
      {activeTabMode === 'hotlines' && (
        <div className="space-y-2.5">
          <div className="text-xs text-[var(--text-secondary)] px-1 font-semibold">
            Showing {filteredHotlines.length} Davao Student Emergency &amp; Campus Hotlines
          </div>

          {filteredHotlines.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] text-center space-y-2.5">
              <p className="text-sm font-bold text-[var(--text-primary)]">No matching hotlines found</p>
              <p className="text-xs text-[var(--text-secondary)]">Reset filters or search query to browse all Davao student emergency numbers.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setActiveHotlineFilter('all');
                }}
                className="px-4 py-1.5 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] text-xs font-bold pressable"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            filteredHotlines.map((contact) => (
              <div
                key={contact.id}
                className="p-4 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] hover:border-[var(--card-hover-border)] transition-all flex flex-wrap xs:flex-nowrap items-start justify-between gap-2.5 sm:gap-3 pressable shadow-xs"
              >
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-[var(--nested-bg)] text-[var(--text-primary)] border border-[var(--nested-border)]">
                    {contact.agency}
                  </span>
                  <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {contact.name}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                  {contact.description}
                </p>
                <DialablePhoneList numbers={[contact.phoneNumber, contact.altPhone]} />
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => copyToClipboard(contact.phoneNumber, contact.id)}
                  className="p-2 rounded-xl bg-[var(--nested-bg)] border border-[var(--nested-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  title="Copy Number"
                >
                  {copiedId === contact.id ? <Check className="w-4 h-4 text-[#30D158]" /> : <Copy className="w-4 h-4" />}
                </button>

                <a
                  href={toDialUri(contact.phoneNumber)}
                  className="px-3.5 py-2 rounded-xl bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs shadow-xs flex items-center gap-1.5 pressable"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Call</span>
                </a>
              </div>
            </div>
            ))
          )}
        </div>
      )}

      <LocationPromptModal
        state={locationPrompt}
        onClose={() => setLocationPrompt(null)}
        onRetry={() => {
          void handleFetchDistressLocation();
        }}
      />
    </div>
  );
};
