import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  GraduationCap,
  Search,
  X,
  MapPin,
  Check,
  ShoppingBag,
  Trees,
  Bus,
  Layers,
  Navigation,
  Hospital,
  ShieldAlert,
  Link2,
  ClipboardPaste,
  RotateCw
} from 'lucide-react';
import { DAVAO_PLACES, DavaoPlaceCategory } from '../../data/davaoPlaces';
import { LatLng } from '../../utils/davaoTransitRouter';
import { acquireCurrentLocation } from '../../services/locationService';
import {
  looksLikeMapLinkOrCoords,
  resolveMapLink,
  searchDavaoPlacesOnline,
  OnlineDavaoPlace
} from '../../services/mapLinkParser';
import { useBackHandler, BackPriority } from '../../hooks/useBackHandler';

export interface JeepSchoolSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetMode: 'origin' | 'destination';
  onChangeTargetMode?: (mode: 'origin' | 'destination') => void;
  onSelectPlace: (place: LatLng, mode: 'origin' | 'destination') => void;
  onSelectDirections?: (origin: LatLng, destination: LatLng) => void;
  onUseCurrentGps?: () => void;
  onPickOnMap?: () => void;
  currentOriginName?: string;
  currentDestName?: string;
}

type SearchCategoryFilter = 'all' | 'school' | 'mall' | 'park' | 'hub' | 'hospital' | 'police';

export const JeepSchoolSearchModal: React.FC<JeepSchoolSearchModalProps> = ({
  isOpen,
  onClose,
  targetMode,
  onChangeTargetMode,
  onSelectPlace,
  onSelectDirections,
  onUseCurrentGps,
  onPickOnMap,
  currentOriginName,
  currentDestName
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeCategory, setActiveCategory] = useState<SearchCategoryFilter>('all');
  const [isResolvingLink, setIsResolvingLink] = useState<boolean>(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [isLocatingLocal, setIsLocatingLocal] = useState<boolean>(false);
  const [onlinePlaces, setOnlinePlaces] = useState<OnlineDavaoPlace[]>([]);
  const [isSearchingOnline, setIsSearchingOnline] = useState<boolean>(false);

  // Hardware Back Button Interception
  useBackHandler(isOpen, onClose, BackPriority.MODAL, 'jeep_place_search_modal');

  // Clear transient error whenever search text changes
  useEffect(() => {
    setLinkError(null);
  }, [searchQuery]);

  const isMapLinkInput = useMemo(() => looksLikeMapLinkOrCoords(searchQuery), [searchQuery]);

  // Filter items across offline curated Davao places (Schools, Malls, Parks, Hubs, Hospitals, Police)
  const filteredPlaces = useMemo(() => {
    if (isMapLinkInput) return [];
    const q = searchQuery.trim().toLowerCase();

    return DAVAO_PLACES.filter((place) => {
      if (activeCategory !== 'all' && place.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        place.name.toLowerCase().includes(q) ||
        place.shortName.toLowerCase().includes(q) ||
        place.address.toLowerCase().includes(q) ||
        place.area.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, activeCategory, isMapLinkInput]);

  // Debounced Davao-bounded online place search when online & query >= 3 chars
  useEffect(() => {
    const clean = searchQuery.trim();
    if (!isOpen || isMapLinkInput || clean.length < 3 || activeCategory !== 'all') {
      setOnlinePlaces([]);
      setIsSearchingOnline(false);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOnlinePlaces([]);
      setIsSearchingOnline(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setIsSearchingOnline(true);

    const timer = setTimeout(async () => {
      try {
        const results = await searchDavaoPlacesOnline(clean, controller.signal);
        if (!cancelled) {
          // Deduplicate against already matched offline places
          const offlineKeys = new Set(
            filteredPlaces.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`)
          );
          const uniqueOnline = results.filter(
            (r) => !offlineKeys.has(`${r.lat.toFixed(3)},${r.lng.toFixed(3)}`)
          );
          setOnlinePlaces(uniqueOnline);
        }
      } catch {
        if (!cancelled) setOnlinePlaces([]);
      } finally {
        if (!cancelled) setIsSearchingOnline(false);
      }
    }, 380);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, isOpen, isMapLinkInput, activeCategory, filteredPlaces]);

  if (!isOpen) return null;

  const isOrigin = targetMode === 'origin';

  const handlePasteLink = async () => {
    setLinkError(null);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        const clip = (await navigator.clipboard.readText()).trim();
        if (clip) {
          setSearchQuery(clip);
          return;
        }
      }
      setLinkError('Clipboard is empty. Copy a Google Maps link first.');
    } catch {
      setLinkError('Long-press the search box and tap Paste.');
    }
  };

  const handleResolveMapLink = async () => {
    if (isResolvingLink || !searchQuery.trim()) return;
    setIsResolvingLink(true);
    setLinkError(null);

    try {
      const parsed = await resolveMapLink(searchQuery.trim());
      if (parsed.kind === 'directions' && parsed.origin && parsed.destination) {
        if (onSelectDirections) {
          onSelectDirections(parsed.origin, parsed.destination);
        } else {
          onSelectPlace(parsed.destination, 'destination');
        }
        setSearchQuery('');
        onClose();
        return;
      }
      if (parsed.kind === 'place' && parsed.place) {
        onSelectPlace(parsed.place, targetMode);
        setSearchQuery('');
        onClose();
        return;
      }
      setLinkError(parsed.error || 'Could not read coordinates from this Google Maps link.');
    } catch {
      setLinkError('Unable to resolve this link right now. Check your connection or paste coordinates.');
    } finally {
      setIsResolvingLink(false);
    }
  };

  const handleTapCurrentGps = async () => {
    if (onUseCurrentGps) {
      onUseCurrentGps();
      return;
    }
    if (isLocatingLocal) return;
    setIsLocatingLocal(true);
    setLinkError(null);
    try {
      const res = await acquireCurrentLocation({ promptToEnableGps: true, timeoutMs: 6500 });
      if (res.status === 'ok' && res.lat !== undefined && res.lng !== undefined) {
        onSelectPlace({ name: 'My current location', lat: res.lat, lng: res.lng }, 'origin');
        onClose();
      } else {
        setLinkError(res.message || 'Unable to acquire GPS location.');
      }
    } finally {
      setIsLocatingLocal(false);
    }
  };

  const getCategoryIcon = (category: DavaoPlaceCategory) => {
    switch (category) {
      case 'mall':
        return <ShoppingBag className="w-3.5 h-3.5 text-pink-500" />;
      case 'park':
        return <Trees className="w-3.5 h-3.5 text-emerald-500" />;
      case 'school':
        return <GraduationCap className="w-3.5 h-3.5 text-amber-500" />;
      case 'hospital':
        return <Hospital className="w-3.5 h-3.5 text-rose-500" />;
      case 'police':
        return <ShieldAlert className="w-3.5 h-3.5 text-blue-500" />;
      case 'hub':
      case 'landmark':
      default:
        return <Bus className="w-3.5 h-3.5 text-sky-500" />;
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-md select-none animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[var(--modal-bg)] rounded-3xl border border-[var(--card-border)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-modal-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="p-4 border-b border-[var(--card-border)] bg-[var(--nested-bg)] flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className={`w-3 h-3 rounded-full shrink-0 ${isOrigin ? 'bg-emerald-500' : 'bg-blue-500'}`} />
              <h3 className="font-bold text-sm text-[var(--text-primary)]">
                {isOrigin ? 'Select My Current Location' : 'Select Destination'}
              </h3>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--card-bg)] transition-all pressable"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* MODE TOGGLE */}
          {onChangeTargetMode && (
            <div className="flex rounded-xl bg-[var(--card-bg)] p-1 border border-[var(--card-border)] text-xs font-semibold">
              <button
                type="button"
                onClick={() => onChangeTargetMode('origin')}
                className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-all pressable ${
                  isOrigin
                    ? 'bg-[var(--nested-bg)] text-[var(--text-primary)] font-bold shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span>My Location</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTargetMode('destination')}
                className={`flex-1 py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-all pressable ${
                  !isOrigin
                    ? 'bg-[var(--nested-bg)] text-[var(--text-primary)] font-bold shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                <span>Destination</span>
              </button>
            </div>
          )}
        </div>

        {/* SEARCH & GOOGLE MAPS LINK INPUT */}
        <div className="p-3 border-b border-[var(--card-border)] bg-[var(--card-bg)] space-y-2.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search place or paste Google Maps link..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isMapLinkInput) {
                    e.preventDefault();
                    void handleResolveMapLink();
                  }
                }}
                className="w-full pl-10 pr-8 py-2 text-xs rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] placeholder-[var(--text-secondary)] font-medium focus:outline-hidden focus:border-[var(--accent-color)] transition-all"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] pressable"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handlePasteLink}
              title="Paste Google Maps Link"
              className="px-2.5 py-2 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] hover:border-[var(--accent-color)] text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors pressable"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-[var(--accent-color)]" />
              <span>Paste</span>
            </button>
          </div>

          {linkError && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium px-1">
              {linkError}
            </p>
          )}

          {/* MINIMAL CATEGORY FILTER */}
          {!isMapLinkInput && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: 'All', Icon: Layers, activeClass: 'bg-[var(--text-primary)] text-[var(--card-bg)] border-[var(--text-primary)]' },
                { id: 'mall', label: 'Malls', Icon: ShoppingBag, activeClass: 'bg-pink-600 text-white border-pink-600' },
                { id: 'park', label: 'Parks', Icon: Trees, activeClass: 'bg-emerald-600 text-white border-emerald-600' },
                { id: 'school', label: 'Schools', Icon: GraduationCap, activeClass: 'bg-amber-600 text-white border-amber-600' },
                { id: 'hub', label: 'Hubs', Icon: Bus, activeClass: 'bg-sky-600 text-white border-sky-600' },
                { id: 'hospital', label: 'Hospitals', Icon: Hospital, activeClass: 'bg-rose-600 text-white border-rose-600' },
                { id: 'police', label: 'Police', Icon: ShieldAlert, activeClass: 'bg-blue-600 text-white border-blue-600' }
              ].map(({ id, label, Icon, activeClass }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveCategory(id as SearchCategoryFilter)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold shrink-0 flex items-center gap-1.5 transition-all pressable border ${
                    activeCategory === id
                      ? activeClass
                      : 'bg-[var(--nested-bg)] text-[var(--text-secondary)] border-[var(--card-border)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* TEXT-MINIMAL PLACES LIST */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--card-border)]/40 p-1">
          {/* DETECTED GOOGLE MAPS LINK / COORDINATES ACTION */}
          {isMapLinkInput && (
            <button
              type="button"
              disabled={isResolvingLink}
              onClick={handleResolveMapLink}
              className="w-full p-3.5 mb-1.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/20 transition-all cursor-pointer flex items-center justify-between gap-3 text-left pressable disabled:opacity-60"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
                  {isResolvingLink ? (
                    <RotateCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Link2 className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {isResolvingLink
                      ? 'Resolving Google Maps link...'
                      : `Use Google Maps Location as ${isOrigin ? 'My Location' : 'Destination'}`}
                  </h4>
                  <p className="text-[10.5px] text-[var(--text-secondary)] truncate">
                    {searchQuery.trim()}
                  </p>
                </div>
              </div>
            </button>
          )}

          {/* SET ON MAP OPTION */}
          {!searchQuery && onPickOnMap && (
            <div
              onClick={() => {
                onPickOnMap();
                onClose();
              }}
              className="p-3 mb-1.5 rounded-2xl bg-blue-500/10 border border-blue-500/20 hover:bg-blue-500/20 transition-all cursor-pointer flex items-center justify-between gap-3 pressable"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-blue-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-bold text-blue-500 truncate">
                    Set {isOrigin ? 'My Location' : 'Destination'} on Map
                  </h4>
                  <p className="text-[10px] text-[var(--text-secondary)] truncate">
                    Tap anywhere on the Davao map to drop an exact pin
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold text-blue-500 uppercase tracking-wider bg-blue-500/20 px-2 py-0.5 rounded-lg">
                Map
              </span>
            </div>
          )}

          {/* USE CURRENT GPS LOCATION (Unified Native/Web Flow) */}
          {isOrigin && !searchQuery && (
            <button
              type="button"
              disabled={isLocatingLocal}
              onClick={handleTapCurrentGps}
              className="w-full p-3 mb-1.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 hover:bg-emerald-500/20 transition-all cursor-pointer flex items-center justify-between gap-3 text-left pressable disabled:opacity-60"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                  {isLocatingLocal ? (
                    <RotateCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Navigation className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-bold text-emerald-500 truncate">
                    {isLocatingLocal ? 'Locating...' : 'Use Current GPS Location'}
                  </h4>
                  <p className="text-[10px] text-[var(--text-secondary)] truncate">
                    Detect your exact coordinates automatically
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider bg-emerald-500/20 px-2 py-0.5 rounded-lg">
                GPS
              </span>
            </button>
          )}

          {/* OFFLINE CURATED DAVAO PLACES */}
          {filteredPlaces.map((place) => {
            const isSelectedOrigin = currentOriginName === place.name || currentOriginName === place.shortName;
            const isSelectedDest = currentDestName === place.name || currentDestName === place.shortName;
            const isCurrentSelection = isOrigin ? isSelectedOrigin : isSelectedDest;

            return (
              <div
                key={place.id}
                onClick={() => {
                  onSelectPlace(
                    { name: place.shortName || place.name, lat: place.lat, lng: place.lng },
                    targetMode
                  );
                  onClose();
                }}
                className={`p-3 rounded-2xl flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--nested-bg)] active:scale-[0.99] transition-all pressable ${
                  isCurrentSelection ? 'bg-[var(--nested-bg)] border border-[var(--accent-color)]/30' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center shrink-0">
                    {getCategoryIcon(place.category)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="text-xs font-bold text-[var(--text-primary)] truncate">
                      {place.name}
                    </h4>
                    <p className="text-[10.5px] text-[var(--text-secondary)] truncate">
                      {place.area || place.address.replace(/,\s*Davao City/i, '')}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center">
                  {isCurrentSelection ? (
                    <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center font-bold text-xs">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="px-2.5 py-1 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] hover:bg-[var(--accent-color)] hover:text-white text-[var(--text-primary)] text-[10px] font-semibold transition-all shadow-xs"
                    >
                      Select
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* ONLINE DAVAO PLACE MATCHES (TEXT-MINIMAL: NAME + CONCISE AREA ONLY) */}
          {!isMapLinkInput && onlinePlaces.map((place) => (
            <div
              key={place.id}
              onClick={() => {
                onSelectPlace({ name: place.name, lat: place.lat, lng: place.lng }, targetMode);
                onClose();
              }}
              className="p-3 rounded-2xl flex items-center justify-between gap-3 cursor-pointer hover:bg-[var(--nested-bg)] active:scale-[0.99] transition-all pressable"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] flex items-center justify-center shrink-0">
                  <MapPin className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-xs font-bold text-[var(--text-primary)] truncate">
                    {place.name}
                  </h4>
                  <p className="text-[10.5px] text-[var(--text-secondary)] truncate">
                    {place.area}
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="px-2.5 py-1 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] hover:bg-[var(--accent-color)] hover:text-white text-[var(--text-primary)] text-[10px] font-semibold transition-all shadow-xs shrink-0"
              >
                Select
              </button>
            </div>
          ))}

          {/* LOADING ONLINE RESULTS */}
          {!isMapLinkInput && isSearchingOnline && filteredPlaces.length === 0 && onlinePlaces.length === 0 && (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
              <RotateCw className="w-4 h-4 animate-spin text-[var(--accent-color)]" />
              <span>Searching Davao places...</span>
            </div>
          )}

          {/* EMPTY STATE */}
          {!isMapLinkInput && !isSearchingOnline && filteredPlaces.length === 0 && onlinePlaces.length === 0 && (
            <div className="py-12 text-center text-[var(--text-secondary)] space-y-1">
              <MapPin className="w-7 h-7 mx-auto mb-2 opacity-30" />
              <p className="text-xs font-semibold text-[var(--text-primary)]">No places found</p>
              <p className="text-[11px] text-[var(--text-muted)]">
                Paste a Google Maps link or drop a pin on the map
              </p>
            </div>
          )}
        </div>

        {/* MODAL FOOTER */}
        <div className="p-3 bg-[var(--nested-bg)] border-t border-[var(--card-border)] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-[var(--card-bg)] text-[var(--text-primary)] font-semibold border border-[var(--card-border)] hover:bg-[var(--nested-bg)] text-xs transition-all pressable"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
