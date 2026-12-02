/**
 * SkwelaDabaw Transit Router & LTFRB Fare Calculation Engine (Unified Single & Double-Ride Mind)
 *
 * Provides instant point-to-point journey planning for Davao City traditional jeepneys
 * and city buses with authentic road-matched geometry, offline pedestrian street-network
 * routing, first-corridor-contact pickup/drop-off trimming, unsafe flyover avoidance,
 * and official Davao City LTFRB fare calculation.
 */

import { enhanceJourneyWithRoadWalking } from '../services/walkingRouteService';
import {
  getOfflinePedestrianRoute,
  loadPedestrianGraph,
  walkMetersToMinutes
} from '../services/pedestrianGraphService';
import { transitCacheService } from '../services/transitCacheService';
import { getDibsServiceStatus } from './dibsSchedule';
import {
  calculateJeepneyFare,
  JeepneyFareClass,
  DAVAO_FARE_RATES,
  roundQuarterPeso
} from './davaoFareEngine';
import { DAVAO_BUS_ROUTES } from '../data/davaoBusRoutes';

export { calculateJeepneyFare, DAVAO_FARE_RATES, roundQuarterPeso };
export type { JeepneyFareClass };

export interface LatLng {
  lat: number;
  lng: number;
  name?: string;
}

/**
 * Evaluates whether GPS coordinates fall within Davao City's operational transit boundaries.
 */
export function isInsideDavaoCity(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 6.85 &&
    lat <= 7.50 &&
    lng >= 125.20 &&
    lng <= 125.75
  );
}

export interface StudentFareEstimate {
  distanceKm: number;
  fareKilometers: number;
  studentFare: number;          // Practical LTFRB ₱0.25-rounded commuter fare (e.g. ₱11.25 / ₱13.50)
  exactStudentFare?: number;    // Exact 20% discounted fare (e.g. ₱11.20 / ₱13.60)
  regularFare?: number;         // Regular undiscounted fare (e.g. ₱14.00 / ₱17.00)
  vehicleClass?: JeepneyFareClass;
  formatted: string;
  breakdown: string;
}

export interface JourneyLeg {
  id: string;
  type: 'walk' | 'ride' | 'transfer';
  mode?: 'traditional_jeepney' | 'modern_jeepney' | 'dc_bus' | 'walk';
  routeId?: string;
  routeName?: string;
  routeCode?: string;
  color?: string;
  fromName: string;
  toName: string;
  fromCoords: [number, number]; // [lat, lng]
  toCoords: [number, number];   // [lat, lng]
  distanceMeters: number;
  distanceKm: number;
  durationMinutes: number;
  fare?: StudentFareEstimate;
  geometry: [number, number][]; // [lat, lng][] path
}

export interface TransitJourney {
  id: string;
  tier: 'best' | 'other';
  badges: ('direct-ride' | 'fastest' | 'cheapest' | 'least-walking')[];
  totalMinutes: number;
  walkingMinutes: number;
  ridingMinutes: number;
  waitMinutes?: number;
  totalDistanceKm: number;
  totalWalkingMeters: number;
  totalStudentFare: number;
  fareFormatted: string;
  transfersCount: number;
  legs: JourneyLeg[];
  originLabel: string;
  destinationLabel: string;
  summaryTitle: string;
}

export interface RawTransitRoute {
  id: string;
  mode: string;
  name: string;
  shortName: string;
  routeCode?: string;
  color?: string;
  patterns?: {
    id: string;
    direction: 'going' | 'back' | 'return' | 'unknown';
    geometry: [number, number][]; // [lng, lat] in GeoJSON
  }[];
}

export interface GeoJsonFeature {
  type: 'Feature';
  properties: {
    routeId: string;
    name: string;
    mode: string;
    direction: 'going' | 'back' | 'return' | 'unknown';
    shift?: 'AM' | 'PM';
    color?: string;
  };
  geometry: {
    type: 'LineString';
    coordinates: [number, number][]; // [lng, lat]
  };
}

export interface TransferConnection {
  fromDist: number;
  toDist: number;
  walkM: number;
  lat: number;
  lng: number;
  toLat: number;
  toLng: number;
}

export interface UnsafeSegmentRange {
  startFraction: number;
  endFraction: number;
  kind?: string;
}

export type TransferLookupMap = Record<string, Record<string, TransferConnection[]>>;

let cachedTransferLookup: TransferLookupMap | null = null;
let cachedUnsafeSegmentsByKey: Record<string, UnsafeSegmentRange[]> = {};

/**
 * Official Davao City Jeepney Student/Senior/PWD Fare (20% discount, RA 11314).
 * Uses practical LTFRB ₱0.25-rounded commuter fare for route cards (₱11.25 traditional / ₱13.50 modern base).
 */
export function calculateStudentFare(
  distanceMeters: number,
  vehicleClass: JeepneyFareClass = 'traditional'
): StudentFareEstimate {
  const calc = calculateJeepneyFare(distanceMeters, vehicleClass);
  return {
    distanceKm: calc.distanceKm,
    fareKilometers: calc.fareKilometers,
    studentFare: calc.discountedRoundedFare,
    exactStudentFare: calc.discountedExactFare,
    regularFare: calc.regularFare,
    vehicleClass,
    formatted: calc.discountedRoundedFormatted,
    breakdown: calc.discountedBreakdown
  };
}

// Davao City Interim Bus Service (DIBS) operates as zero-fare free public transit
export function calculateFreeBusFare(distanceMeters: number): StudentFareEstimate {
  const distanceKm = Math.max(0.1, distanceMeters / 1000);
  return {
    distanceKm: Math.round(distanceKm * 10) / 10,
    fareKilometers: Math.max(1, Math.ceil(distanceKm)),
    studentFare: 0,
    exactStudentFare: 0,
    regularFare: 0,
    formatted: '₱0.00',
    breakdown: '₱0.00 (Free Fare • Davao City Interim Bus)'
  };
}

function findSegmentIndexAtDistance(distAlongSegments: number[], targetDist: number): number {
  const n = distAlongSegments.length;
  if (n <= 1) return 0;
  if (targetDist <= distAlongSegments[0]) return 0;
  if (targetDist >= distAlongSegments[n - 1]) return n - 1;
  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (distAlongSegments[mid] <= targetDist) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return Math.max(0, hi);
}

// Great-circle distance between two GPS coordinates (meters)
export function haversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Distinct route palette for Davao jeepney lines
const ROUTE_PALETTE = [
  '#E11D48', '#2563EB', '#059669', '#D97706', '#7C3AED',
  '#0891B2', '#EA580C', '#4F46E5', '#16A34A', '#DB2777'
];

function getRouteColor(routeId: string, index = 0): string {
  let hash = 0;
  for (let i = 0; i < routeId.length; i++) {
    hash = (hash << 5) - hash + routeId.charCodeAt(i);
  }
  const colorIdx = Math.abs(hash + index) % ROUTE_PALETTE.length;
  return ROUTE_PALETTE[colorIdx];
}

// Primary Transit Hubs in Davao City
export const DAVAO_TRANSIT_HUBS = [
  { name: 'Roxas Night Market / Post Office', lat: 7.0705, lng: 125.6139 },
  { name: 'Bankerohan Public Market', lat: 7.0664, lng: 125.6015 },
  { name: 'Matina Crossing / McArthur Hwy', lat: 7.0542, lng: 125.5861 },
  { name: 'Gaisano Mall Bajada / Victoria Plaza', lat: 7.0815, lng: 125.6162 },
  { name: 'Agdao Public Market', lat: 7.0831, lng: 125.6262 },
  { name: 'Buhangin Milan Junction', lat: 7.1085, lng: 125.6145 },
  { name: 'Ulas / Bangkal Junction', lat: 7.0601, lng: 125.5562 },
  { name: 'Mintal Highway Junction', lat: 7.0945, lng: 125.5342 },
  { name: 'Sasa Wharf / Km 10', lat: 7.1264, lng: 125.6601 },
  { name: 'C.M. Recto / Claveria', lat: 7.0734, lng: 125.6128 }
];

export interface SnappedPoint {
  index: number;
  lat: number;
  lng: number;
  distanceMeters: number;
  distanceAlongRouteMeters: number;
  isUnsafe?: boolean;
}

export interface PrecomputedPattern {
  patternKey: string;
  feature: GeoJsonFeature;
  coords: [number, number][]; // [lat, lng]
  routeInfo?: RawTransitRoute;
  totalDistance: number;
  distAlongSegments: number[];
  bbox: [number, number, number, number]; // [minLat, maxLat, minLng, maxLng]
  unsafeSegments?: UnsafeSegmentRange[];
}

export interface ResolvedCorridorAccess {
  snap: SnappedPoint;
  walkCoords: [number, number][]; // [lat, lng][] trimmed cleanly to corridor contact
  rawWalkCoords: [number, number][]; // original full street walk for constrained re-trimming
  walkMeters: number;
  effectiveScoreMeters: number; // includes penalty for non-graph unreachable fallbacks
  isRoadRouted: boolean;
}

const CORRIDOR_CONTACT_METERS = 45;
const MIN_RIDE_METERS = 250;
const SNAP_TIERS = [500, 900, 1400, 2200];

function isFractionUnsafe(fraction: number, unsafeSegments?: UnsafeSegmentRange[]): boolean {
  if (!unsafeSegments || unsafeSegments.length === 0) return false;
  for (let i = 0; i < unsafeSegments.length; i++) {
    const seg = unsafeSegments[i];
    if (fraction >= seg.startFraction && fraction <= seg.endFraction) {
      return true;
    }
  }
  return false;
}

function getPatternKey(feature: GeoJsonFeature): string {
  return `${feature.properties.routeId}-pattern-${feature.properties.direction}`;
}

/**
 * Projects a single coordinate onto the nearest valid segment of a pattern within maxDistanceMeters.
 */
function projectPointToPattern(
  lat: number,
  lng: number,
  pattern: PrecomputedPattern,
  maxDistanceMeters: number,
  options?: {
    avoidUnsafe?: boolean;
    minDistAlong?: number;
    maxDistAlong?: number;
  }
): SnappedPoint | null {
  const [minLat, maxLat, minLng, maxLng] = pattern.bbox;
  const metersPerDegLat = 111320;
  const metersPerDegLon = Math.max(1, metersPerDegLat * Math.cos((lat * Math.PI) / 180));
  const degThresholdLat = maxDistanceMeters / metersPerDegLat;
  const degThresholdLon = maxDistanceMeters / metersPerDegLon;

  if (
    lat < minLat - degThresholdLat ||
    lat > maxLat + degThresholdLat ||
    lng < minLng - degThresholdLon ||
    lng > maxLng + degThresholdLon
  ) {
    return null;
  }

  const coords = pattern.coords;
  const totalDist = Math.max(1, pattern.totalDistance);
  const avoidUnsafe = options?.avoidUnsafe !== false;
  const minDist = options?.minDistAlong;
  const maxDist = options?.maxDistAlong;

  let bestSafe: SnappedPoint | null = null;
  let bestAny: SnappedPoint | null = null;

  for (let i = 0; i < coords.length - 1; i++) {
    const p1 = coords[i];
    const p2 = coords[i + 1];

    // Fast bbox pre-reject on segment
    const segMinLat = p1[0] < p2[0] ? p1[0] : p2[0];
    const segMaxLat = p1[0] > p2[0] ? p1[0] : p2[0];
    if (lat < segMinLat - degThresholdLat || lat > segMaxLat + degThresholdLat) continue;
    const segMinLng = p1[1] < p2[1] ? p1[1] : p2[1];
    const segMaxLng = p1[1] > p2[1] ? p1[1] : p2[1];
    if (lng < segMinLng - degThresholdLon || lng > segMaxLng + degThresholdLon) continue;

    const dx = (p2[1] - p1[1]) * metersPerDegLon;
    const dy = (p2[0] - p1[0]) * metersPerDegLat;
    const segLengthSq = dx * dx + dy * dy;

    let t = 0;
    if (segLengthSq > 0) {
      const px = (lng - p1[1]) * metersPerDegLon;
      const py = (lat - p1[0]) * metersPerDegLat;
      t = Math.max(0, Math.min(1, (px * dx + py * dy) / segLengthSq));
    }

    const projLat = p1[0] + t * (p2[0] - p1[0]);
    const projLng = p1[1] + t * (p2[1] - p1[1]);
    const dist = haversineDistance(lat, lng, projLat, projLng);
    if (dist > maxDistanceMeters) continue;

    const distAlong =
      pattern.distAlongSegments[i] +
      t * (pattern.distAlongSegments[i + 1] - pattern.distAlongSegments[i]);

    if (minDist !== undefined && distAlong < minDist) continue;
    if (maxDist !== undefined && distAlong > maxDist) continue;

    const unsafe = isFractionUnsafe(distAlong / totalDist, pattern.unsafeSegments);
    const snap: SnappedPoint = {
      index: i,
      lat: projLat,
      lng: projLng,
      distanceMeters: dist,
      distanceAlongRouteMeters: distAlong,
      isUnsafe: unsafe
    };

    if (!bestAny || dist < bestAny.distanceMeters) {
      bestAny = snap;
    }
    if (!unsafe && (!bestSafe || dist < bestSafe.distanceMeters)) {
      bestSafe = snap;
    }
  }

  return avoidUnsafe ? (bestSafe || bestAny) : bestAny;
}

/**
 * Retrieves all geometric snap candidates along a route pattern within maxDistanceMeters.
 */
export function getAllCandidateSnaps(
  point: { lat: number; lng: number },
  pattern: PrecomputedPattern,
  maxDistanceMeters = 800
): SnappedPoint[] {
  const [minLat, maxLat, minLng, maxLng] = pattern.bbox;
  const metersPerDegLat = 111320;
  const metersPerDegLon = Math.max(1, metersPerDegLat * Math.cos((point.lat * Math.PI) / 180));
  const degThresholdLat = maxDistanceMeters / metersPerDegLat;
  const degThresholdLon = maxDistanceMeters / metersPerDegLon;

  if (
    point.lat < minLat - degThresholdLat ||
    point.lat > maxLat + degThresholdLat ||
    point.lng < minLng - degThresholdLon ||
    point.lng > maxLng + degThresholdLon
  ) {
    return [];
  }

  const coords = pattern.coords;
  const totalDist = Math.max(1, pattern.totalDistance);
  const candidates: SnappedPoint[] = [];

  for (let i = 0; i < coords.length - 1; i++) {
    const p1 = coords[i];
    const p2 = coords[i + 1];

    const dx = (p2[1] - p1[1]) * metersPerDegLon;
    const dy = (p2[0] - p1[0]) * metersPerDegLat;
    const segLengthSq = dx * dx + dy * dy;

    let t = 0;
    if (segLengthSq > 0) {
      const px = (point.lng - p1[1]) * metersPerDegLon;
      const py = (point.lat - p1[0]) * metersPerDegLat;
      t = Math.max(0, Math.min(1, (px * dx + py * dy) / segLengthSq));
    }

    const projLat = p1[0] + t * (p2[0] - p1[0]);
    const projLng = p1[1] + t * (p2[1] - p1[1]);
    const dist = haversineDistance(point.lat, point.lng, projLat, projLng);

    if (dist <= maxDistanceMeters) {
      const distAlong =
        pattern.distAlongSegments[i] +
        t * (pattern.distAlongSegments[i + 1] - pattern.distAlongSegments[i]);
      candidates.push({
        index: i,
        lat: projLat,
        lng: projLng,
        distanceMeters: dist,
        distanceAlongRouteMeters: distAlong,
        isUnsafe: isFractionUnsafe(distAlong / totalDist, pattern.unsafeSegments)
      });
    }
  }

  return candidates;
}

/**
 * Distance-based spatial clustering along a route corridor.
 * Preserves distinct road exits & intersections (120m spacing) instead of collapsing
 * long straight highway stretches into a single aerial-nearest point to Point A.
 */
export function clusterCandidateSnaps(
  snaps: SnappedPoint[],
  minSeparationMeters = 120,
  maxCandidates = 6
): SnappedPoint[] {
  if (snaps.length <= 1) return snaps;

  // Prefer safe curb segments (avoiding flyovers, bridges, ramps) whenever available
  const safeSnaps = snaps.filter(s => !s.isUnsafe);
  const pool = safeSnaps.length > 0 ? safeSnaps : snaps;

  const sorted = [...pool].sort((a, b) => a.distanceAlongRouteMeters - b.distanceAlongRouteMeters);
  const buckets: SnappedPoint[] = [];

  for (const s of sorted) {
    const last = buckets[buckets.length - 1];
    if (!last || Math.abs(s.distanceAlongRouteMeters - last.distanceAlongRouteMeters) >= minSeparationMeters) {
      buckets.push({ ...s });
    } else if (s.distanceMeters < last.distanceMeters) {
      buckets[buckets.length - 1] = { ...s };
    }
  }

  if (buckets.length <= maxCandidates) {
    return buckets;
  }

  // Keep spatially diverse set: earliest access, latest access, and closest remaining access points
  const picked = new Set<SnappedPoint>([buckets[0], buckets[buckets.length - 1]]);
  const byProximity = [...buckets].sort((a, b) => a.distanceMeters - b.distanceMeters);
  for (const item of byProximity) {
    if (picked.size >= maxCandidates) break;
    picked.add(item);
  }

  return Array.from(picked).sort((a, b) => a.distanceAlongRouteMeters - b.distanceAlongRouteMeters);
}

/**
 * First-Corridor-Contact Walk Trimming:
 * - For 'board': Walks forward from Point A along the authentic pedestrian street path and places
 *   the pickup point at the VERY FIRST point where the walking/trike path reaches the jeepney route
 *   (within 45m), completely eliminating wasted parallel walking along the highway.
 * - For 'alight': Walks backward from Point B along the egress street path and places the drop-off
 *   point at the closest road corner where the jeepney route passes before turning into Point B.
 */
export function trimWalkToFirstCorridorContact(
  anchorPoint: { lat: number; lng: number },
  rawWalkCoords: [number, number][],
  fallbackSnap: SnappedPoint,
  pattern: PrecomputedPattern,
  mode: 'board' | 'alight',
  options?: {
    minDistAlong?: number;
    maxDistAlong?: number;
  }
): { snap: SnappedPoint; walkCoords: [number, number][]; walkMeters: number } {
  if (!rawWalkCoords || rawWalkCoords.length < 2) {
    const d = Math.round(haversineDistance(anchorPoint.lat, anchorPoint.lng, fallbackSnap.lat, fallbackSnap.lng));
    const coords: [number, number][] =
      mode === 'board'
        ? [[anchorPoint.lat, anchorPoint.lng], [fallbackSnap.lat, fallbackSnap.lng]]
        : [[fallbackSnap.lat, fallbackSnap.lng], [anchorPoint.lat, anchorPoint.lng]];
    return {
      snap: { ...fallbackSnap, distanceMeters: d },
      walkCoords: coords,
      walkMeters: d
    };
  }

  // Ensure polyline begins cleanly at Point A (board) or ends cleanly at Point B (alight)
  const walkCoords: [number, number][] = rawWalkCoords.map(([lat, lng]) => [lat, lng]);
  if (mode === 'board') {
    if (haversineDistance(anchorPoint.lat, anchorPoint.lng, walkCoords[0][0], walkCoords[0][1]) > 5) {
      walkCoords.unshift([anchorPoint.lat, anchorPoint.lng]);
    }
  } else {
    const last = walkCoords[walkCoords.length - 1];
    if (haversineDistance(last[0], last[1], anchorPoint.lat, anchorPoint.lng) > 5) {
      walkCoords.push([anchorPoint.lat, anchorPoint.lng]);
    }
  }

  // Precompute cumulative street distance along walk polyline
  const cumDist = new Float64Array(walkCoords.length);
  for (let i = 1; i < walkCoords.length; i++) {
    cumDist[i] =
      cumDist[i - 1] +
      haversineDistance(walkCoords[i - 1][0], walkCoords[i - 1][1], walkCoords[i][0], walkCoords[i][1]);
  }
  const totalWalkLen = cumDist[walkCoords.length - 1];

  if (mode === 'board') {
    for (let h = 0; h < walkCoords.length; h++) {
      const [lat, lng] = walkCoords[h];
      const proj = projectPointToPattern(lat, lng, pattern, CORRIDOR_CONTACT_METERS, {
        avoidUnsafe: true,
        minDistAlong: options?.minDistAlong,
        maxDistAlong: options?.maxDistAlong
      });
      if (!proj) continue;

      const trimmed: [number, number][] = walkCoords.slice(0, h + 1);
      if (proj.distanceMeters > 2 || trimmed.length < 2) {
        trimmed.push([proj.lat, proj.lng]);
      } else {
        trimmed[trimmed.length - 1] = [proj.lat, proj.lng];
      }

      const trimmedMeters = Math.max(0, Math.round(cumDist[h] + proj.distanceMeters));
      return {
        snap: { ...proj, distanceMeters: trimmedMeters },
        walkCoords: trimmed,
        walkMeters: trimmedMeters
      };
    }

    // No closer early intersection within 45m — connect cleanly to fallbackSnap
    const endCoord = walkCoords[walkCoords.length - 1];
    const tailDist = haversineDistance(endCoord[0], endCoord[1], fallbackSnap.lat, fallbackSnap.lng);
    const fullCoords =
      tailDist > 2
        ? [...walkCoords, [fallbackSnap.lat, fallbackSnap.lng] as [number, number]]
        : [...walkCoords.slice(0, -1), [fallbackSnap.lat, fallbackSnap.lng] as [number, number]];
    const fullMeters = Math.round(totalWalkLen + tailDist);
    return {
      snap: { ...fallbackSnap, distanceMeters: fullMeters },
      walkCoords: fullCoords,
      walkMeters: fullMeters
    };
  } else {
    // Alighting: scan backward from Point B so jeep carries commuter to the nearest egress corner
    for (let h = walkCoords.length - 1; h >= 0; h--) {
      const [lat, lng] = walkCoords[h];
      const proj = projectPointToPattern(lat, lng, pattern, CORRIDOR_CONTACT_METERS, {
        avoidUnsafe: true,
        minDistAlong: options?.minDistAlong,
        maxDistAlong: options?.maxDistAlong
      });
      if (!proj) continue;

      const trimmed: [number, number][] = walkCoords.slice(h);
      if (proj.distanceMeters > 2 || trimmed.length < 2) {
        trimmed.unshift([proj.lat, proj.lng]);
      } else {
        trimmed[0] = [proj.lat, proj.lng];
      }

      const trimmedMeters = Math.max(0, Math.round((totalWalkLen - cumDist[h]) + proj.distanceMeters));
      return {
        snap: { ...proj, distanceMeters: trimmedMeters },
        walkCoords: trimmed,
        walkMeters: trimmedMeters
      };
    }

    const startCoord = walkCoords[0];
    const headDist = haversineDistance(fallbackSnap.lat, fallbackSnap.lng, startCoord[0], startCoord[1]);
    const fullCoords =
      headDist > 2
        ? [[fallbackSnap.lat, fallbackSnap.lng] as [number, number], ...walkCoords]
        : [[fallbackSnap.lat, fallbackSnap.lng] as [number, number], ...walkCoords.slice(1)];
    const fullMeters = Math.round(totalWalkLen + headDist);
    return {
      snap: { ...fallbackSnap, distanceMeters: fullMeters },
      walkCoords: fullCoords,
      walkMeters: fullMeters
    };
  }
}

/**
 * Legacy helper retained for external callers: prioritizes safe minimum contact snap.
 */
export function findFirstContactSnap(
  point: { lat: number; lng: number },
  pattern: PrecomputedPattern,
  maxDistanceMeters = 800,
  mode: 'board' | 'alight' = 'board'
): SnappedPoint | null {
  const rawCandidates = getAllCandidateSnaps(point, pattern, maxDistanceMeters);
  if (rawCandidates.length === 0) return null;
  const candidates = clusterCandidateSnaps(rawCandidates);
  if (candidates.length === 1) return candidates[0];

  let best = candidates[0];
  let bestScore =
    mode === 'board'
      ? best.distanceMeters * 1000 + best.distanceAlongRouteMeters * 0.01
      : best.distanceMeters * 1000 - best.distanceAlongRouteMeters * 0.01;

  for (let c = 1; c < candidates.length; c++) {
    const item = candidates[c];
    const score =
      mode === 'board'
        ? item.distanceMeters * 1000 + item.distanceAlongRouteMeters * 0.01
        : item.distanceMeters * 1000 - item.distanceAlongRouteMeters * 0.01;
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return best;
}

interface AccessResolverContext {
  origin: LatLng;
  destination: LatLng;
  pedestrianGraph: any;
  originTree: any;
  destTree: any;
  walkCache: {
    origin: Map<string, { distance: number; coords: [number, number][]; isRoadRouted: boolean }>;
    dest: Map<string, { distance: number; coords: [number, number][]; isRoadRouted: boolean }>;
  };
  patternAccessCache: {
    origin: Map<string, { maxTier: number; candidates: ResolvedCorridorAccess[] }>;
    dest: Map<string, { maxTier: number; candidates: ResolvedCorridorAccess[] }>;
  };
}

/**
 * Unified Street-Routed & Corridor-Trimmed Access Resolver ("One Mind").
 * Shared identically by BOTH Single-Ride (0-transfer) and Double-Ride (1-transfer) matching.
 *
 * 1. Generates spatially clustered safe candidates along the transit corridor.
 * 2. Routes authentic street paths via the offline pedestrian graph (originTree / destTree).
 * 3. Heavily penalizes unreachable aerial fallbacks so fenced shortcuts never beat real roads.
 * 4. Trims each street walk to its FIRST contact with the transit corridor (within 45m),
 *    so pickup always lands at the exact end of the walking/trike exit road!
 */
function resolvePatternAccessCandidates(
  pattern: PrecomputedPattern,
  maxWalkMeters: number,
  mode: 'board' | 'alight',
  ctx: AccessResolverContext
): ResolvedCorridorAccess[] {
  const isBoard = mode === 'board';
  const cacheMap = isBoard ? ctx.patternAccessCache.origin : ctx.patternAccessCache.dest;
  const cachedEntry = cacheMap.get(pattern.patternKey);
  if (cachedEntry && cachedEntry.maxTier >= maxWalkMeters) {
    // Filter cached candidates to those whose geometric snap or walk fits the current tier
    return cachedEntry.candidates.filter(c => c.walkMeters <= maxWalkMeters * 1.45 + 150);
  }

  const anchor = isBoard ? ctx.origin : ctx.destination;
  const tree = isBoard ? ctx.originTree : ctx.destTree;
  const walkStore = isBoard ? ctx.walkCache.origin : ctx.walkCache.dest;

  const rawSnaps = getAllCandidateSnaps(anchor, pattern, maxWalkMeters);
  if (rawSnaps.length === 0) {
    cacheMap.set(pattern.patternKey, { maxTier: maxWalkMeters, candidates: [] });
    return [];
  }

  const clustered = clusterCandidateSnaps(rawSnaps, 120, 6);
  const resolvedList: ResolvedCorridorAccess[] = [];

  for (const cand of clustered) {
    const key = `${cand.lat.toFixed(5)},${cand.lng.toFixed(5)}`;
    let routeEntry = walkStore.get(key);

    if (!routeEntry) {
      if (tree && ctx.pedestrianGraph) {
        try {
          // Try standard 250m snap, expanding to 400m on wide highways
          const candSnap =
            ctx.pedestrianGraph.snap({ latitude: cand.lat, longitude: cand.lng }, 250) ||
            ctx.pedestrianGraph.snap({ latitude: cand.lat, longitude: cand.lng }, 400);
          const r = candSnap ? tree.routeTo(candSnap) : null;
          if (r && Number.isFinite(r.distanceMeters) && Array.isArray(r.coordinates) && r.coordinates.length >= 2) {
            const coords: [number, number][] = r.coordinates.map(([lon, lat]: [number, number]) => [lat, lon]);
            routeEntry = { distance: r.distanceMeters, coords, isRoadRouted: true };
          }
        } catch {
          // Fallback handled below
        }
      }

      if (!routeEntry) {
        const directDist = haversineDistance(anchor.lat, anchor.lng, cand.lat, cand.lng);
        const fallbackCoords: [number, number][] = isBoard
          ? [[anchor.lat, anchor.lng], [cand.lat, cand.lng]]
          : [[cand.lat, cand.lng], [anchor.lat, anchor.lng]];
        routeEntry = { distance: directDist, coords: fallbackCoords, isRoadRouted: false };
      }

      walkStore.set(key, routeEntry);
    }

    // Trim the real street walk to its FIRST contact with the jeepney route!
    const trimmed = routeEntry.isRoadRouted
      ? trimWalkToFirstCorridorContact(anchor, routeEntry.coords, cand, pattern, mode)
      : {
          snap: { ...cand, distanceMeters: Math.round(routeEntry.distance) },
          walkCoords: routeEntry.coords,
          walkMeters: Math.round(routeEntry.distance)
        };

    // Penalize non-graph aerial fallbacks when pedestrian graph IS active so unreachable points
    // across subdivision walls/rivers NEVER beat real street intersections.
    const graphAvailable = Boolean(tree && ctx.pedestrianGraph);
    const effectiveScoreMeters =
      !routeEntry.isRoadRouted && graphAvailable
        ? trimmed.walkMeters * 2.2 + 400
        : trimmed.walkMeters;

    resolvedList.push({
      snap: trimmed.snap,
      walkCoords: trimmed.walkCoords,
      rawWalkCoords: routeEntry.coords,
      walkMeters: trimmed.walkMeters,
      effectiveScoreMeters,
      isRoadRouted: routeEntry.isRoadRouted
    });
  }

  // Deduplicate candidates that trimmed to virtually the same corridor point (within 35m along route)
  resolvedList.sort((a, b) => a.effectiveScoreMeters - b.effectiveScoreMeters);
  const uniqueResolved: ResolvedCorridorAccess[] = [];
  for (const item of resolvedList) {
    const duplicate = uniqueResolved.find(
      u => Math.abs(u.snap.distanceAlongRouteMeters - item.snap.distanceAlongRouteMeters) < 35
    );
    if (!duplicate) {
      uniqueResolved.push(item);
    }
  }

  cacheMap.set(pattern.patternKey, { maxTier: maxWalkMeters, candidates: uniqueResolved });
  return uniqueResolved;
}

/**
 * Slices authentic route polyline between two distances/snaps along a PrecomputedPattern.
 */
function buildRideSegmentGeometry(
  pattern: PrecomputedPattern,
  fromSnap: { index: number; lat: number; lng: number; distanceAlongRouteMeters: number },
  toSnap: { index: number; lat: number; lng: number; distanceAlongRouteMeters: number },
  isCircularWrap = false
): [number, number][] {
  if (!isCircularWrap) {
    const startSlice = fromSnap.index + 1;
    const midCoords =
      toSnap.index >= startSlice
        ? pattern.coords.slice(startSlice, Math.min(pattern.coords.length, toSnap.index + 1))
        : [];
    return [[fromSnap.lat, fromSnap.lng], ...midCoords, [toSnap.lat, toSnap.lng]];
  }

  return [
    [fromSnap.lat, fromSnap.lng],
    ...pattern.coords.slice(fromSnap.index + 1),
    ...pattern.coords.slice(0, toSnap.index + 1),
    [toSnap.lat, toSnap.lng]
  ];
}

export interface DirectRideMatch {
  snapOrigin: SnappedPoint;
  snapDest: SnappedPoint;
  rideDistMeters: number;
  rideGeometry: [number, number][];
  walkOriginGeometry: [number, number][];
  walkDestGeometry: [number, number][];
  walkOriginMeters: number;
  walkDestMeters: number;
}

/**
 * Finds the optimal direct journey boarding and alighting pair along a transit route pattern
 * using the unified street-routed & corridor-trimmed access resolver.
 */
export function findOptimalDirectRide(
  origin: LatLng,
  destination: LatLng,
  pattern: PrecomputedPattern,
  maxWalkMeters: number,
  ctx: AccessResolverContext
): DirectRideMatch | null {
  const originCandidates = resolvePatternAccessCandidates(pattern, maxWalkMeters, 'board', ctx);
  if (originCandidates.length === 0) return null;

  const destCandidates = resolvePatternAccessCandidates(pattern, maxWalkMeters, 'alight', ctx);
  if (destCandidates.length === 0) return null;

  const startEndDist = haversineDistance(
    pattern.coords[0][0],
    pattern.coords[0][1],
    pattern.coords[pattern.coords.length - 1][0],
    pattern.coords[pattern.coords.length - 1][1]
  );
  // Strictly only true closed loops (where terminus connects back to start within 300 meters)
  const isTrueCircularLoop = startEndDist < 300;

  let bestMatch: DirectRideMatch | null = null;
  let bestScore = Infinity;

  for (const bCand of originCandidates) {
    for (const aCand of destCandidates) {
      let bSnap = bCand.snap;
      let aSnap = aCand.snap;
      let walkOriginGeo = bCand.walkCoords;
      let walkDestGeo = aCand.walkCoords;
      let walkOriginMeters = bCand.walkMeters;
      let walkDestMeters = aCand.walkMeters;

      let rideDist = 0;
      let rideGeo: [number, number][] | null = null;

      // If unconstrained trimming inverted order on a tight road/loop, try constrained re-trim
      if (
        !isTrueCircularLoop &&
        aSnap.distanceAlongRouteMeters < bSnap.distanceAlongRouteMeters + MIN_RIDE_METERS &&
        bCand.isRoadRouted
      ) {
        const retrimmedB = trimWalkToFirstCorridorContact(
          origin,
          bCand.rawWalkCoords,
          bSnap,
          pattern,
          'board',
          { maxDistAlong: aSnap.distanceAlongRouteMeters - MIN_RIDE_METERS }
        );
        if (retrimmedB.snap.distanceAlongRouteMeters <= aSnap.distanceAlongRouteMeters - MIN_RIDE_METERS) {
          bSnap = retrimmedB.snap;
          walkOriginGeo = retrimmedB.walkCoords;
          walkOriginMeters = retrimmedB.walkMeters;
        }
      }

      if (
        aSnap.distanceAlongRouteMeters >= bSnap.distanceAlongRouteMeters + MIN_RIDE_METERS &&
        bSnap.index <= aSnap.index
      ) {
        rideDist = aSnap.distanceAlongRouteMeters - bSnap.distanceAlongRouteMeters;
        rideGeo = buildRideSegmentGeometry(pattern, bSnap, aSnap, false);
      } else if (isTrueCircularLoop && bSnap.index > aSnap.index) {
        rideDist = pattern.totalDistance - bSnap.distanceAlongRouteMeters + aSnap.distanceAlongRouteMeters;
        if (rideDist >= 300 && rideDist <= pattern.totalDistance) {
          rideGeo = buildRideSegmentGeometry(pattern, bSnap, aSnap, true);
        }
      }

      if (!rideGeo || rideDist <= 0) continue;

      const penaltyO = bCand.effectiveScoreMeters - bCand.walkMeters;
      const penaltyD = aCand.effectiveScoreMeters - aCand.walkMeters;
      const effectiveWalk = walkOriginMeters + walkDestMeters + penaltyO + penaltyD;
      const score = effectiveWalk * 1000 + rideDist * 0.05;

      if (score < bestScore) {
        bestScore = score;
        bestMatch = {
          snapOrigin: { ...bSnap, distanceMeters: walkOriginMeters },
          snapDest: { ...aSnap, distanceMeters: walkDestMeters },
          rideDistMeters: rideDist,
          rideGeometry: rideGeo,
          walkOriginGeometry: walkOriginGeo,
          walkDestGeometry: walkDestGeo,
          walkOriginMeters,
          walkDestMeters
        };
      }
    }
  }

  return bestMatch;
}

let cachedFeatures: GeoJsonFeature[] | null = null;
let cachedRoutes: RawTransitRoute[] | null = null;
let cachedPatterns: PrecomputedPattern[] | null = null;

function getTransitAssetUrl(relPath: string): string {
  const clean = relPath.startsWith('/') ? relPath.slice(1) : relPath;
  let baseUrl = '/';
  try {
    baseUrl = import.meta.env.BASE_URL || '/';
  } catch {
    baseUrl = '/';
  }
  const prefix = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${prefix}${clean}`;
}

async function fetchTransitAsset(path: string): Promise<Response> {
  // Node.js verification / test environment support
  if (typeof window === 'undefined') {
    const fs = await import('node:fs');
    const nodePath = await import('node:path');
    const clean = path.startsWith('/') ? path.slice(1) : path;
    const diskPath = nodePath.resolve(process.cwd(), 'public', clean);
    if (fs.existsSync(diskPath)) {
      const content = fs.readFileSync(diskPath, 'utf-8');
      return new Response(content, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(null, { status: 404 });
  }

  const primaryUrl = getTransitAssetUrl(path);
  const fallbackUrl = path.startsWith('/') ? path : `/${path}`;

  return transitCacheService.getTransitAssetWithCache(primaryUrl, async targetUrl => {
    try {
      const res = await fetch(targetUrl);
      if (res && res.ok) return res;
    } catch (_) {}
    return fetch(fallbackUrl);
  });
}

export async function loadTransitData(): Promise<{
  features: GeoJsonFeature[];
  routes: RawTransitRoute[];
  patterns: PrecomputedPattern[];
}> {
  if (cachedFeatures && cachedRoutes && cachedPatterns) {
    return { features: cachedFeatures, routes: cachedRoutes, patterns: cachedPatterns };
  }

  try {
    const [geojsonRes, routesRes, busRes, roadMatchedRes, transferLookupRes, unsafeSegRes] = await Promise.all([
      fetchTransitAsset('/data/transport/davao-routes.geojson'),
      fetchTransitAsset('/data/transport/davao-routes.json'),
      fetchTransitAsset('/data/davaoBusRoutes.json').catch(() => null),
      fetchTransitAsset('/data/transport/davao-road-matched-patterns.json').catch(() => null),
      fetchTransitAsset('/data/transport/davao-transfer-lookup.json').catch(() => null),
      fetchTransitAsset('/data/transport/davao-unsafe-segments.json').catch(() => null)
    ]);

    const geojsonData = await geojsonRes.json();
    const routesData = await routesRes.json();
    let roadMatchedEntries: Record<string, { key: string; coordinates: [number, number][] }> = {};

    if (transferLookupRes && transferLookupRes.ok) {
      try {
        cachedTransferLookup = await transferLookupRes.json();
      } catch (tlErr) {
        console.warn('[DavaoTransitRouter] Transfer lookup parse warning:', tlErr);
      }
    }

    if (unsafeSegRes && unsafeSegRes.ok) {
      try {
        const unsafeJson = await unsafeSegRes.json();
        if (unsafeJson && unsafeJson.bySegmentKey) {
          cachedUnsafeSegmentsByKey = unsafeJson.bySegmentKey;
        }
      } catch (usErr) {
        console.warn('[DavaoTransitRouter] Unsafe segments parse warning:', usErr);
      }
    }

    if (roadMatchedRes && roadMatchedRes.ok) {
      try {
        const rmData = await roadMatchedRes.json();
        if (rmData && rmData.entries) {
          roadMatchedEntries = rmData.entries;
        }
      } catch (rmErr) {
        console.warn('[DavaoTransitRouter] Road-matched patterns parse warning:', rmErr);
      }
    }

    const rawJeepFeatures = (geojsonData.features || []) as GeoJsonFeature[];
    const jeepFeatures = rawJeepFeatures.map(f => {
      const patternKey = getPatternKey(f);
      const matched = roadMatchedEntries[patternKey];
      if (matched && Array.isArray(matched.coordinates) && matched.coordinates.length >= 2) {
        return {
          ...f,
          geometry: {
            ...f.geometry,
            coordinates: matched.coordinates
          }
        };
      }
      return f;
    });

    const busFeatures: GeoJsonFeature[] = [];

    if (busRes && busRes.ok) {
      try {
        const busData = await busRes.json();
        if (busData && Array.isArray(busData.features)) {
          for (const bf of busData.features) {
            if (bf.properties?.kind === 'line' && bf.geometry?.coordinates?.length >= 2) {
              const rCode = bf.properties.route || 'DC Bus';
              const rMeta = (DAVAO_BUS_ROUTES as Record<string, any>)[rCode];
              const shiftVal =
                bf.properties.shift === 'PM' ? 'PM' : bf.properties.shift === 'AM' ? 'AM' : undefined;
              const rawDir = bf.properties.direction;
              const direction =
                rawDir === 'back' || rawDir === 'return' || rawDir === 'going' ? rawDir : 'going';
              busFeatures.push({
                type: 'Feature',
                properties: {
                  routeId: bf.properties.fullCode || rCode,
                  name: rMeta?.name ? `DC Bus ${rMeta.name}` : `DC Bus ${rCode}`,
                  mode: 'dc_bus',
                  direction,
                  ...(shiftVal ? { shift: shiftVal } : {}),
                  color: rMeta?.color || '#2563EB'
                },
                geometry: bf.geometry
              });
            }
          }
        }
      } catch (busErr) {
        console.warn('[DavaoTransitRouter] DC Bus routes parse warning:', busErr);
      }
    }

    cachedFeatures = [...jeepFeatures, ...busFeatures];
    cachedRoutes = Array.isArray(routesData) ? routesData : [];

    const routeMap = new Map<string, RawTransitRoute>();
    cachedRoutes.forEach(r => routeMap.set(r.id, r));

    // Pre-calculate coordinate conversions, segment distances, bounding boxes, and unsafe spans ONCE
    cachedPatterns = cachedFeatures
      .filter(f => f.geometry?.coordinates?.length >= 2)
      .map(f => {
        const patternKey = getPatternKey(f);
        const coords: [number, number][] = f.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        let minLat = 90,
          maxLat = -90,
          minLng = 180,
          maxLng = -180;
        let cumulative = 0;
        const distAlongSegments: number[] = [0];

        for (let i = 0; i < coords.length - 1; i++) {
          const p1 = coords[i];
          const p2 = coords[i + 1];
          if (p1[0] < minLat) minLat = p1[0];
          if (p1[0] > maxLat) maxLat = p1[0];
          if (p1[1] < minLng) minLng = p1[1];
          if (p1[1] > maxLng) maxLng = p1[1];

          const segLen = haversineDistance(p1[0], p1[1], p2[0], p2[1]);
          cumulative += segLen;
          distAlongSegments.push(cumulative);
        }

        const last = coords[coords.length - 1];
        if (last[0] < minLat) minLat = last[0];
        if (last[0] > maxLat) maxLat = last[0];
        if (last[1] < minLng) minLng = last[1];
        if (last[1] > maxLng) maxLng = last[1];

        return {
          patternKey,
          feature: f,
          coords,
          routeInfo: routeMap.get(f.properties.routeId),
          totalDistance: cumulative,
          distAlongSegments,
          bbox: [minLat, maxLat, minLng, maxLng],
          unsafeSegments: cachedUnsafeSegmentsByKey[patternKey]
        };
      });

    return { features: cachedFeatures, routes: cachedRoutes, patterns: cachedPatterns };
  } catch (err) {
    console.error('[DavaoTransitRouter] Error loading transit data:', err);
    return { features: [], routes: [], patterns: [] };
  }
}

function buildPickupLabel(routeCode: string, walkMeters: number): string {
  return walkMeters > 500
    ? `Suggested pickup point (${routeCode} • Walk or ride a Trike / Bao-Bao)`
    : `Suggested pickup point (${routeCode})`;
}

/**
 * Unified Multi-Tier Transit Journey Planner.
 * Uses the exact same street-network routing, first-corridor-contact trimming,
 * unsafe flyover avoidance, and progressive [500m, 900m, 1400m, 2200m] tiers
 * for BOTH Single-Ride (0-transfer) and Double-Ride (1-transfer) journeys.
 */
export async function planTransitJourneys(
  origin: LatLng,
  destination: LatLng
): Promise<TransitJourney[]> {
  if (!isInsideDavaoCity(origin.lat, origin.lng) || !isInsideDavaoCity(destination.lat, destination.lng)) {
    return [];
  }

  const { patterns } = await loadTransitData();
  if (!patterns.length) return [];

  // Filter DC Bus patterns by active DIBS Manila operating shift
  const dibsStatus = getDibsServiceStatus();
  const activeBusShift: 'AM' | 'PM' | null =
    dibsStatus.currentShift === 'morning'
      ? 'AM'
      : dibsStatus.currentShift === 'evening'
        ? 'PM'
        : null;

  const activePatterns = patterns.filter(item => {
    if (item.feature.properties.mode !== 'dc_bus') return true;
    if (!activeBusShift) return false;
    const itemShift = item.feature.properties.shift;
    return !itemShift || itemShift === activeBusShift;
  });

  // Pre-initialize offline pedestrian graph search trees once for instant street routing
  const pedestrianGraph = await loadPedestrianGraph();
  const originSnap =
    pedestrianGraph?.snap({ latitude: origin.lat, longitude: origin.lng }, 250) ||
    pedestrianGraph?.snap({ latitude: origin.lat, longitude: origin.lng }, 450);
  const originTree =
    originSnap && pedestrianGraph ? pedestrianGraph.createSearchTree(originSnap, { maxCost: 6000 }) : null;

  const destSnap =
    pedestrianGraph?.snap({ latitude: destination.lat, longitude: destination.lng }, 250) ||
    pedestrianGraph?.snap({ latitude: destination.lat, longitude: destination.lng }, 450);
  const destTree =
    destSnap && pedestrianGraph
      ? pedestrianGraph.createSearchTree(destSnap, { reverse: true, maxCost: 6000 })
      : null;

  const resolverCtx: AccessResolverContext = {
    origin,
    destination,
    pedestrianGraph,
    originTree,
    destTree,
    walkCache: {
      origin: new Map(),
      dest: new Map()
    },
    patternAccessCache: {
      origin: new Map(),
      dest: new Map()
    }
  };

  const directWalkDist = haversineDistance(origin.lat, origin.lng, destination.lat, destination.lng);
  let directWalkGeo: [number, number][] = [
    [origin.lat, origin.lng],
    [destination.lat, destination.lng]
  ];
  let actualDirectWalkDist = directWalkDist;

  if (directWalkDist <= 1800 && originTree && destSnap) {
    try {
      const r = originTree.routeTo(destSnap);
      if (r && Array.isArray(r.coordinates) && r.coordinates.length >= 2) {
        directWalkGeo = r.coordinates.map(([lon, lat]: [number, number]) => [lat, lon]);
        actualDirectWalkDist = r.distanceMeters;
      }
    } catch {}
  }

  const directWalkMinutes = walkMetersToMinutes(actualDirectWalkDist, 2);
  const candidates: TransitJourney[] = [];

  // If destination is close (< 650m), provide direct walk option
  if (directWalkDist <= 650) {
    candidates.push({
      id: 'walk-direct',
      tier: 'best',
      badges: ['least-walking', 'cheapest', 'fastest'],
      totalMinutes: Math.max(2, directWalkMinutes),
      walkingMinutes: Math.max(2, directWalkMinutes),
      ridingMinutes: 0,
      waitMinutes: 0,
      totalDistanceKm: Math.round((actualDirectWalkDist / 1000) * 10) / 10,
      totalWalkingMeters: Math.round(actualDirectWalkDist),
      totalStudentFare: 0,
      fareFormatted: 'Free (Walking)',
      transfersCount: 0,
      originLabel: origin.name || 'Your location',
      destinationLabel: destination.name || 'Destination',
      summaryTitle: 'Direct Walk',
      legs: [
        {
          id: 'walk-leg-1',
          type: 'walk',
          mode: 'walk',
          fromName: origin.name || 'Your location',
          toName: destination.name || 'Destination',
          fromCoords: [origin.lat, origin.lng],
          toCoords: [destination.lat, destination.lng],
          distanceMeters: Math.round(actualDirectWalkDist),
          distanceKm: Math.round((actualDirectWalkDist / 1000) * 10) / 10,
          durationMinutes: Math.max(2, directWalkMinutes),
          geometry: directWalkGeo
        }
      ]
    });
  }

  // 1. UNIFIED SINGLE-RIDE (0-Transfer) SEARCH across progressive tiers [500, 900, 1400, 2200]
  const seenDirectRouteKeys = new Set<string>();
  let directCount = 0;

  for (const snapTier of SNAP_TIERS) {
    let pIdx = 0;
    for (const item of activePatterns) {
      pIdx++;
      if (pIdx % 16 === 0) {
        await new Promise(r => setTimeout(r, 0));
      }

      const routeId = item.feature.properties.routeId;
      const direction = item.feature.properties.direction;
      const routeKey = `${routeId}-${direction}`;
      if (seenDirectRouteKeys.has(routeKey)) continue;

      const directMatch = findOptimalDirectRide(origin, destination, item, snapTier, resolverCtx);
      if (!directMatch) continue;

      const {
        snapOrigin,
        snapDest,
        rideDistMeters,
        rideGeometry,
        walkOriginGeometry,
        walkDestGeometry,
        walkOriginMeters,
        walkDestMeters
      } = directMatch;

      const walkMeters = walkOriginMeters + walkDestMeters;
      if (walkMeters > actualDirectWalkDist && actualDirectWalkDist < 850) continue;

      seenDirectRouteKeys.add(routeKey);
      directCount++;

      const isBus = item.feature.properties.mode === 'dc_bus';
      const isModern = item.feature.properties.mode === 'modern_jeepney';
      const fare = isBus
        ? calculateFreeBusFare(rideDistMeters)
        : calculateStudentFare(rideDistMeters, isModern ? 'modern' : 'traditional');
      const speedMpm = isBus ? 350 : 280;
      const rideMins = Math.max(3, Math.round(rideDistMeters / speedMpm));
      const walkOriginMins = walkMetersToMinutes(walkOriginMeters);
      const walkDestMins = walkMetersToMinutes(walkDestMeters);
      const walkMins = walkOriginMins + walkDestMins;
      const boardingWaitMins = isBus ? 5 : 3;
      const totalMins = rideMins + walkMins + boardingWaitMins;
      const routeColor = item.feature.properties.color || getRouteColor(routeId);

      const routeName =
        item.feature.properties.name || item.routeInfo?.name || (isBus ? `DC Bus ${routeId}` : 'Davao Jeep');
      const routeCode = isBus
        ? item.feature.properties.routeId || 'DC Bus'
        : item.routeInfo?.shortName || item.routeInfo?.routeCode || routeName;

      const pickupTitle = buildPickupLabel(routeCode, walkOriginMeters);

      const legs: JourneyLeg[] = [
        {
          id: `walk-to-board-${routeKey}`,
          type: 'walk',
          mode: 'walk',
          fromName: origin.name || 'My current location',
          toName: pickupTitle,
          fromCoords: [origin.lat, origin.lng],
          toCoords: [snapOrigin.lat, snapOrigin.lng],
          distanceMeters: Math.round(walkOriginMeters),
          distanceKm: Math.round((walkOriginMeters / 1000) * 10) / 10,
          durationMinutes: walkOriginMins,
          geometry: walkOriginGeometry
        },
        {
          id: `ride-${routeKey}`,
          type: 'ride',
          mode: isBus ? 'dc_bus' : isModern ? 'modern_jeepney' : 'traditional_jeepney',
          routeId,
          routeName,
          routeCode,
          color: routeColor,
          fromName: `Suggested pickup point (${Math.round(walkOriginMeters)}m ${walkOriginMeters > 500 ? 'walk/trike' : 'walk'})`,
          toName: `Suggested drop-off point (${Math.round(walkDestMeters)}m to dest)`,
          fromCoords: [snapOrigin.lat, snapOrigin.lng],
          toCoords: [snapDest.lat, snapDest.lng],
          distanceMeters: Math.round(rideDistMeters),
          distanceKm: fare.distanceKm,
          durationMinutes: rideMins,
          fare,
          geometry: rideGeometry
        },
        {
          id: `walk-to-dest-${routeKey}`,
          type: 'walk',
          mode: 'walk',
          fromName: `Suggested drop-off point`,
          toName: destination.name || 'Destination',
          fromCoords: [snapDest.lat, snapDest.lng],
          toCoords: [destination.lat, destination.lng],
          distanceMeters: Math.round(walkDestMeters),
          distanceKm: Math.round((walkDestMeters / 1000) * 10) / 10,
          durationMinutes: walkDestMins,
          geometry: walkDestGeometry
        }
      ];

      candidates.push({
        id: `direct-${routeKey}`,
        tier: 'best',
        badges: ['direct-ride'],
        totalMinutes: totalMins,
        walkingMinutes: walkMins,
        ridingMinutes: rideMins,
        waitMinutes: boardingWaitMins,
        totalDistanceKm: Math.round(((rideDistMeters + walkMeters) / 1000) * 10) / 10,
        totalWalkingMeters: Math.round(walkMeters),
        totalStudentFare: fare.studentFare,
        fareFormatted: fare.formatted,
        transfersCount: 0,
        originLabel: origin.name || 'My current location',
        destinationLabel: destination.name || 'Destination',
        summaryTitle:
          routeCode && routeName && routeCode.trim().toLowerCase() !== routeName.trim().toLowerCase()
            ? `${routeCode} • ${routeName}`
            : routeCode || routeName || 'Transit Ride',
        legs
      });
    }

    // Stop expanding tiers once we have ample direct options at a close walk radius
    if (directCount >= 8) break;
    if (snapTier >= 1400 && directCount >= 4) break;
  }

  // 2. UNIFIED DOUBLE-RIDE (1-Transfer) SEARCH using the EXACT SAME street-routed & corridor-trimmed mind!
  if (cachedTransferLookup && directWalkDist > 650) {
    const bestPairMap = new Map<
      string,
      {
        score: number;
        pattern1: PrecomputedPattern;
        pattern2: PrecomputedPattern;
        candO: ResolvedCorridorAccess;
        candD: ResolvedCorridorAccess;
        conn: TransferConnection;
        r1Dist: number;
        r2Dist: number;
      }
    >();

    for (const snapTier of SNAP_TIERS) {
      const originMatches: { pattern: PrecomputedPattern; candidates: ResolvedCorridorAccess[] }[] = [];
      const destMatches: { pattern: PrecomputedPattern; candidates: ResolvedCorridorAccess[] }[] = [];

      let pIdx = 0;
      for (const item of activePatterns) {
        pIdx++;
        if (pIdx % 20 === 0) {
          await new Promise(r => setTimeout(r, 0));
        }

        // Reuse the exact same street-routed, corridor-trimmed access resolver as Single-Ride!
        const oCands = resolvePatternAccessCandidates(item, snapTier, 'board', resolverCtx);
        if (oCands.length > 0) {
          originMatches.push({ pattern: item, candidates: oCands.slice(0, 3) });
        }

        const dCands = resolvePatternAccessCandidates(item, snapTier, 'alight', resolverCtx);
        if (dCands.length > 0) {
          destMatches.push({ pattern: item, candidates: dCands.slice(0, 3) });
        }
      }

      // Prioritize corridors that drop off closest (by real street walk) to Destination
      destMatches.sort((a, b) => a.candidates[0].effectiveScoreMeters - b.candidates[0].effectiveScoreMeters);
      originMatches.sort((a, b) => a.candidates[0].effectiveScoreMeters - b.candidates[0].effectiveScoreMeters);

      for (const mD of destMatches) {
        const pKey2 = mD.pattern.patternKey;
        const rId2 = mD.pattern.feature.properties.routeId;

        for (const mO of originMatches) {
          const pKey1 = mO.pattern.patternKey;
          const rId1 = mO.pattern.feature.properties.routeId;
          if (rId1 === rId2) continue;

          const connections = cachedTransferLookup[pKey1]?.[pKey2];
          if (!connections || connections.length === 0) continue;

          const pairKey = `${rId1}->${rId2}`;

          let bestCombo: {
            candO: ResolvedCorridorAccess;
            candD: ResolvedCorridorAccess;
            conn: TransferConnection;
            r1Dist: number;
            r2Dist: number;
            score: number;
          } | null = null;

          for (const rawCandO of mO.candidates) {
            for (const rawCandD of mD.candidates) {
              for (const conn of connections) {
                if (conn.walkM > 450) continue;

                let candO = rawCandO;
                let candD = rawCandD;

                // Ensure forward ride on Leg 1; if unconstrained trim overshot conn.fromDist, re-trim constrained
                if (
                  conn.fromDist < candO.snap.distanceAlongRouteMeters + MIN_RIDE_METERS &&
                  candO.isRoadRouted
                ) {
                  const retrimmedO = trimWalkToFirstCorridorContact(
                    origin,
                    candO.rawWalkCoords,
                    candO.snap,
                    mO.pattern,
                    'board',
                    { maxDistAlong: conn.fromDist - MIN_RIDE_METERS }
                  );
                  if (retrimmedO.snap.distanceAlongRouteMeters <= conn.fromDist - MIN_RIDE_METERS) {
                    candO = {
                      ...candO,
                      snap: retrimmedO.snap,
                      walkCoords: retrimmedO.walkCoords,
                      walkMeters: retrimmedO.walkMeters,
                      effectiveScoreMeters: retrimmedO.walkMeters
                    };
                  }
                }
                if (conn.fromDist < candO.snap.distanceAlongRouteMeters + MIN_RIDE_METERS) continue;

                // Ensure forward ride on Leg 2; if unconstrained trim undershot conn.toDist, re-trim constrained
                if (
                  candD.snap.distanceAlongRouteMeters < conn.toDist + MIN_RIDE_METERS &&
                  candD.isRoadRouted
                ) {
                  const retrimmedD = trimWalkToFirstCorridorContact(
                    destination,
                    candD.rawWalkCoords,
                    candD.snap,
                    mD.pattern,
                    'alight',
                    { minDistAlong: conn.toDist + MIN_RIDE_METERS }
                  );
                  if (retrimmedD.snap.distanceAlongRouteMeters >= conn.toDist + MIN_RIDE_METERS) {
                    candD = {
                      ...candD,
                      snap: retrimmedD.snap,
                      walkCoords: retrimmedD.walkCoords,
                      walkMeters: retrimmedD.walkMeters,
                      effectiveScoreMeters: retrimmedD.walkMeters
                    };
                  }
                }
                if (candD.snap.distanceAlongRouteMeters < conn.toDist + MIN_RIDE_METERS) continue;

                const r1Dist = conn.fromDist - candO.snap.distanceAlongRouteMeters;
                const r2Dist = candD.snap.distanceAlongRouteMeters - conn.toDist;
                const effTotalWalk = candO.effectiveScoreMeters + conn.walkM + candD.effectiveScoreMeters;
                const score = effTotalWalk * 2.5 + candD.effectiveScoreMeters * 1.2 + (r1Dist + r2Dist) * 0.05;

                if (!bestCombo || score < bestCombo.score) {
                  bestCombo = { candO, candD, conn, r1Dist, r2Dist, score };
                }
              }
            }
          }

          if (!bestCombo) continue;

          const { candO, candD, conn, r1Dist, r2Dist } = bestCombo;
          const isBus1 = mO.pattern.feature.properties.mode === 'dc_bus';
          const isBus2 = mD.pattern.feature.properties.mode === 'dc_bus';
          const speed1 = isBus1 ? 350 : 280;
          const speed2 = isBus2 ? 350 : 280;
          const ride1Mins = Math.max(3, Math.round(r1Dist / speed1));
          const ride2Mins = Math.max(3, Math.round(r2Dist / speed2));
          const totalWalkMeters = candO.walkMeters + conn.walkM + candD.walkMeters;
          const walkMins =
            walkMetersToMinutes(candO.walkMeters) +
            walkMetersToMinutes(conn.walkM) +
            walkMetersToMinutes(candD.walkMeters);
          const totalWaitMins = (isBus1 ? 5 : 3) + 5;
          const totalMins = ride1Mins + ride2Mins + walkMins + totalWaitMins;

          // Walking domination pruning against actual street walk
          const timeSaved = directWalkMinutes - totalMins;
          const walkSaved = actualDirectWalkDist - totalWalkMeters;
          if (timeSaved <= 0 && walkSaved <= 0 && directWalkDist < 1800) continue;

          const generalizedScore =
            totalMins +
            walkMins * 2.2 +
            candD.effectiveScoreMeters * 0.04 +
            (candO.effectiveScoreMeters - candO.walkMeters) * 0.05;

          const prevBest = bestPairMap.get(pairKey);
          if (!prevBest || generalizedScore < prevBest.score) {
            bestPairMap.set(pairKey, {
              score: generalizedScore,
              pattern1: mO.pattern,
              pattern2: mD.pattern,
              candO,
              candD,
              conn,
              r1Dist,
              r2Dist
            });
          }
        }
      }

      // Stop expanding transfer tiers once we have ample high-quality transfer journeys
      if (bestPairMap.size >= 6) break;
      if (snapTier >= 1400 && (bestPairMap.size >= 3 || directCount >= 3)) break;
    }

    const topTransferCombos = Array.from(bestPairMap.values())
      .sort((a, b) => a.score - b.score)
      .slice(0, 4);

    for (const tc of topTransferCombos) {
      const { pattern1, pattern2, candO, candD, conn, r1Dist, r2Dist } = tc;
      const rId1 = pattern1.feature.properties.routeId;
      const rId2 = pattern2.feature.properties.routeId;
      const isBus1 = pattern1.feature.properties.mode === 'dc_bus';
      const isBus2 = pattern2.feature.properties.mode === 'dc_bus';
      const isModern1 = pattern1.feature.properties.mode === 'modern_jeepney';
      const isModern2 = pattern2.feature.properties.mode === 'modern_jeepney';

      const fare1 = isBus1
        ? calculateFreeBusFare(r1Dist)
        : calculateStudentFare(r1Dist, isModern1 ? 'modern' : 'traditional');
      const fare2 = isBus2
        ? calculateFreeBusFare(r2Dist)
        : calculateStudentFare(r2Dist, isModern2 ? 'modern' : 'traditional');
      const totalFare = Math.round((fare1.studentFare + fare2.studentFare) * 100) / 100;

      const speed1 = isBus1 ? 350 : 280;
      const speed2 = isBus2 ? 350 : 280;
      const ride1Mins = Math.max(3, Math.round(r1Dist / speed1));
      const ride2Mins = Math.max(3, Math.round(r2Dist / speed2));

      // Road-snap transfer walking leg via offline pedestrian graph when transfer walk >= 20m
      let transferGeo: [number, number][] = [
        [conn.lat, conn.lng],
        [conn.toLat, conn.toLng]
      ];
      let transferWalkMeters = Math.round(conn.walkM);
      if (conn.walkM >= 20) {
        try {
          const pedTransfer = await getOfflinePedestrianRoute(
            { lat: conn.lat, lng: conn.lng },
            { lat: conn.toLat, lng: conn.toLng }
          );
          if (pedTransfer && pedTransfer.coordinates.length >= 2 && pedTransfer.distanceMeters <= 650) {
            transferGeo = pedTransfer.coordinates;
            transferWalkMeters = pedTransfer.distanceMeters;
          }
        } catch {}
      }

      const walk1Mins = walkMetersToMinutes(candO.walkMeters);
      const transferWalkMins = transferWalkMeters <= 15 ? 1 : walkMetersToMinutes(transferWalkMeters);
      const walk2Mins = walkMetersToMinutes(candD.walkMeters);
      const totalWalkMeters = Math.round(candO.walkMeters + transferWalkMeters + candD.walkMeters);
      const totalWalkMins = walk1Mins + transferWalkMins + walk2Mins;
      const totalWaitMins = (isBus1 ? 5 : 3) + 5;
      const totalMins = ride1Mins + ride2Mins + totalWalkMins + totalWaitMins;

      const routeCode1 = isBus1
        ? rId1
        : pattern1.routeInfo?.shortName || pattern1.routeInfo?.routeCode || pattern1.feature.properties.name;
      const routeCode2 = isBus2
        ? rId2
        : pattern2.routeInfo?.shortName || pattern2.routeInfo?.routeCode || pattern2.feature.properties.name;
      const routeColor1 = pattern1.feature.properties.color || getRouteColor(rId1, 0);
      const routeColor2 = pattern2.feature.properties.color || getRouteColor(rId2, 1);

      const r1EndSeg = findSegmentIndexAtDistance(pattern1.distAlongSegments, conn.fromDist);
      const rideGeo1 = buildRideSegmentGeometry(
        pattern1,
        candO.snap,
        { index: r1EndSeg, lat: conn.lat, lng: conn.lng, distanceAlongRouteMeters: conn.fromDist },
        false
      );

      const r2StartSeg = findSegmentIndexAtDistance(pattern2.distAlongSegments, conn.toDist);
      const rideGeo2 = buildRideSegmentGeometry(
        pattern2,
        { index: r2StartSeg, lat: conn.toLat, lng: conn.toLng, distanceAlongRouteMeters: conn.toDist },
        candD.snap,
        false
      );

      const pickupTitle = buildPickupLabel(routeCode1, candO.walkMeters);

      const legs: JourneyLeg[] = [
        {
          id: `walk-to-board-1-${rId1}-${rId2}`,
          type: 'walk',
          mode: 'walk',
          fromName: origin.name || 'My current location',
          toName: pickupTitle,
          fromCoords: [origin.lat, origin.lng],
          toCoords: [candO.snap.lat, candO.snap.lng],
          distanceMeters: Math.round(candO.walkMeters),
          distanceKm: Math.round((candO.walkMeters / 1000) * 10) / 10,
          durationMinutes: walk1Mins,
          geometry: candO.walkCoords
        },
        {
          id: `ride-1-${rId1}-${rId2}`,
          type: 'ride',
          mode: isBus1 ? 'dc_bus' : isModern1 ? 'modern_jeepney' : 'traditional_jeepney',
          routeId: rId1,
          routeName: pattern1.feature.properties.name,
          routeCode: routeCode1,
          color: routeColor1,
          fromName: `Board ${routeCode1} (${Math.round(candO.walkMeters)}m ${candO.walkMeters > 500 ? 'walk/trike' : 'walk'})`,
          toName: `Alight at Transfer Point (${transferWalkMeters}m transfer)`,
          fromCoords: [candO.snap.lat, candO.snap.lng],
          toCoords: [conn.lat, conn.lng],
          distanceMeters: Math.round(r1Dist),
          distanceKm: fare1.distanceKm,
          durationMinutes: ride1Mins,
          fare: fare1,
          geometry: rideGeo1
        },
        {
          id: `walk-transfer-${rId1}-${rId2}`,
          type: 'transfer',
          mode: 'walk',
          fromName: `Alight ${routeCode1}`,
          toName: `Board ${routeCode2}`,
          fromCoords: [conn.lat, conn.lng],
          toCoords: [conn.toLat, conn.toLng],
          distanceMeters: transferWalkMeters,
          distanceKm: Math.round((transferWalkMeters / 1000) * 10) / 10,
          durationMinutes: transferWalkMins,
          geometry: transferGeo
        },
        {
          id: `ride-2-${rId1}-${rId2}`,
          type: 'ride',
          mode: isBus2 ? 'dc_bus' : isModern2 ? 'modern_jeepney' : 'traditional_jeepney',
          routeId: rId2,
          routeName: pattern2.feature.properties.name,
          routeCode: routeCode2,
          color: routeColor2,
          fromName: `Board ${routeCode2}`,
          toName: `Alight near ${destination.name || 'Destination'} (${Math.round(candD.walkMeters)}m walk)`,
          fromCoords: [conn.toLat, conn.toLng],
          toCoords: [candD.snap.lat, candD.snap.lng],
          distanceMeters: Math.round(r2Dist),
          distanceKm: fare2.distanceKm,
          durationMinutes: ride2Mins,
          fare: fare2,
          geometry: rideGeo2
        },
        {
          id: `walk-to-dest-2-${rId1}-${rId2}`,
          type: 'walk',
          mode: 'walk',
          fromName: `Alight ${routeCode2}`,
          toName: destination.name || 'Destination',
          fromCoords: [candD.snap.lat, candD.snap.lng],
          toCoords: [destination.lat, destination.lng],
          distanceMeters: Math.round(candD.walkMeters),
          distanceKm: Math.round((candD.walkMeters / 1000) * 10) / 10,
          durationMinutes: walk2Mins,
          geometry: candD.walkCoords
        }
      ];

      candidates.push({
        id: `transfer-${rId1}-${rId2}`,
        tier: 'other',
        badges: [],
        totalMinutes: totalMins,
        walkingMinutes: totalWalkMins,
        ridingMinutes: ride1Mins + ride2Mins,
        waitMinutes: totalWaitMins,
        totalDistanceKm: Math.round(((r1Dist + r2Dist + totalWalkMeters) / 1000) * 10) / 10,
        totalWalkingMeters: totalWalkMeters,
        totalStudentFare: totalFare,
        fareFormatted: `₱${totalFare.toFixed(2)}`,
        transfersCount: 1,
        originLabel: origin.name || 'My current location',
        destinationLabel: destination.name || 'Destination',
        summaryTitle: `Ride ${routeCode1} → Transfer ${routeCode2}`,
        legs
      });
    }
  }

  // De-duplicate candidates: keep only the best option per distinct route line
  const uniqueCandidateMap = new Map<string, TransitJourney>();
  for (const c of candidates) {
    const normTitle = (c.summaryTitle || c.id)
      .toLowerCase()
      .replace(/\s*\(\d+m\)/g, '')
      .trim();
    const key = `${c.transfersCount}-${normTitle}`;
    const existing = uniqueCandidateMap.get(key);
    if (
      !existing ||
      c.totalMinutes < existing.totalMinutes ||
      (c.totalMinutes === existing.totalMinutes && c.totalWalkingMeters < existing.totalWalkingMeters)
    ) {
      uniqueCandidateMap.set(key, c);
    }
  }

  const deduplicatedCandidates = Array.from(uniqueCandidateMap.values());

  const compareJourneys = (a: TransitJourney, b: TransitJourney): number => {
    const tierA = a.transfersCount === 0 && a.totalWalkingMeters <= 1100 ? 0 : 1;
    const tierB = b.transfersCount === 0 && b.totalWalkingMeters <= 1100 ? 0 : 1;
    if (tierA !== tierB) return tierA - tierB;
    if (a.totalMinutes !== b.totalMinutes) return a.totalMinutes - b.totalMinutes;
    if (a.totalWalkingMeters !== b.totalWalkingMeters) return a.totalWalkingMeters - b.totalWalkingMeters;
    return a.transfersCount - b.transfersCount;
  };

  deduplicatedCandidates.sort(compareJourneys);

  // Select top 6 while guaranteeing cheapest (e.g. free DC Bus) and least-walking stay represented
  const topCandidates = deduplicatedCandidates.slice(0, 6);
  if (deduplicatedCandidates.length > 6) {
    const cheapestCandidate = deduplicatedCandidates.reduce((best, cur) =>
      cur.totalStudentFare < best.totalStudentFare ||
      (cur.totalStudentFare === best.totalStudentFare && cur.totalMinutes < best.totalMinutes)
        ? cur
        : best
    );
    const leastWalkCandidate = deduplicatedCandidates.reduce((best, cur) =>
      cur.totalWalkingMeters < best.totalWalkingMeters ||
      (cur.totalWalkingMeters === best.totalWalkingMeters && cur.totalMinutes < best.totalMinutes)
        ? cur
        : best
    );
    const mustInclude = [cheapestCandidate, leastWalkCandidate].filter(
      (c, idx, arr) => arr.indexOf(c) === idx && !topCandidates.includes(c)
    );
    for (const essential of mustInclude) {
      for (let i = topCandidates.length - 1; i >= 1; i--) {
        if (!mustInclude.includes(topCandidates[i])) {
          topCandidates[i] = essential;
          break;
        }
      }
    }
  }

  // Enhance ONLY un-routed fallback walk legs (e.g. outer Davao areas outside offline pedestrian graph)
  try {
    for (const candidate of topCandidates) {
      const hasUnenhancedWalk = candidate.legs.some(
        l => (l.type === 'walk' || l.type === 'transfer') && l.geometry.length <= 2 && (l.distanceMeters || 0) >= 25
      );
      if (hasUnenhancedWalk) {
        candidate.legs = await enhanceJourneyWithRoadWalking(candidate.legs);
        const walkingLegs = candidate.legs.filter(l => l.type === 'walk' || l.type === 'transfer');
        const rideLegs = candidate.legs.filter(l => l.type === 'ride');
        const totalWalkMeters = walkingLegs.reduce((sum, l) => sum + (l.distanceMeters || 0), 0);
        const totalWalkMinutes =
          walkingLegs.length > 0
            ? walkingLegs.reduce((sum, l) => sum + (l.durationMinutes || 0), 0)
            : candidate.walkingMinutes;
        const totalRideMeters = rideLegs.reduce((sum, l) => sum + (l.distanceMeters || 0), 0);
        const preservedWaitMinutes = candidate.waitMinutes ?? 0;

        candidate.totalWalkingMeters = totalWalkMeters;
        candidate.walkingMinutes = totalWalkMinutes;
        candidate.totalMinutes = totalWalkMinutes + candidate.ridingMinutes + preservedWaitMinutes;
        candidate.totalDistanceKm = Math.round(((totalRideMeters + totalWalkMeters) / 1000) * 10) / 10;
      }
    }
  } catch (enhanceErr) {
    console.warn('[davaoTransitRouter] Walking road enhancement skipped:', enhanceErr);
  }

  // Final sort and badge calculation
  topCandidates.sort(compareJourneys);

  if (topCandidates.length > 0) {
    const minMins = Math.min(...topCandidates.map(c => c.totalMinutes));
    const minFare = Math.min(...topCandidates.map(c => c.totalStudentFare));
    const minWalk = Math.min(...topCandidates.map(c => c.totalWalkingMeters));

    topCandidates.forEach(c => {
      const badges: TransitJourney['badges'] = [];
      if (c.id !== 'walk-direct' && c.transfersCount === 0) badges.push('direct-ride');
      if (c.totalMinutes === minMins) badges.push('fastest');
      if (c.totalStudentFare === minFare) badges.push('cheapest');
      if (c.totalWalkingMeters === minWalk) badges.push('least-walking');
      c.badges = badges;
      c.tier = c.transfersCount === 0 ? 'best' : 'other';
    });
  }

  return topCandidates;
}
