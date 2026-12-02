/**
 * SkwelaDabaw — Google Maps Link, Coordinates & Davao Online Place Search Service
 *
 * Parses Google Maps links (full URLs, short links, directions links, geo: URIs,
 * Android Share Sheet blobs, raw decimal & DMS coordinates) and provides Davao-bounded
 * online place search fallback when students search places outside the offline directory.
 */

import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { isInsideDavaoCity, LatLng } from '../utils/davaoTransitRouter';

export interface ParsedMapResult {
  kind: 'place' | 'directions' | 'needs_resolve' | 'invalid';
  place?: LatLng;
  origin?: LatLng;
  destination?: LatLng;
  queryFallback?: string;
  shortUrl?: string;
  labelHint?: string;
  outOfDavao?: boolean;
  error?: string;
}

export interface OnlineDavaoPlace {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
}

const RESOLVE_LINK_API = 'https://skweladabaw.kurzyrio.site/api/resolve_map_link.php';
const GEOAPIFY_KEY = 'da0c237d80b6417f99f09d4cc048009d';

const SHORT_MAP_HOST_RE = /^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|share\.google)\b/i;
const ANY_URL_RE = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;
const DECIMAL_PAIR_RE = /(-?\d{1,2}\.\d{3,8})\s*,\s*(-?\d{1,3}\.\d{3,8})/;
const DMS_RE = /(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([NS])[,\s]+(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([EW])/i;

function isValidLatLng(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function cleanPlaceLabel(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  let s = raw;
  try {
    s = decodeURIComponent(s.replace(/\+/g, ' '));
  } catch {
    s = s.replace(/\+/g, ' ');
  }
  s = s.replace(/\s+/g, ' ').trim();
  if (!s || DECIMAL_PAIR_RE.test(s) || /^https?:\/\//i.test(s)) return undefined;
  return s.slice(0, 80);
}

/**
 * Extracts human-readable label hint from multi-line Android Share text
 * e.g. "Ateneo de Davao University\nhttps://maps.app.goo.gl/abc123"
 */
function extractLabelHintFromShareText(rawText: string): string | undefined {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^https?:\/\//i.test(l) && !/^geo:/i.test(l));
  if (lines.length === 0) return undefined;
  const candidate = lines[0].replace(/^Shared location[:\s-]*/i, '').trim();
  if (!candidate || DECIMAL_PAIR_RE.test(candidate) || candidate.length < 2) return undefined;
  return candidate.slice(0, 80);
}

/**
 * Fast heuristic to determine whether search bar input is a map link, geo URI, or raw coordinates.
 */
export function looksLikeMapLinkOrCoords(input: string): boolean {
  const s = input.trim();
  if (!s) return false;
  if (/^geo:/i.test(s)) return true;
  if (SHORT_MAP_HOST_RE.test(s)) return true;
  if (/https?:\/\/(?:www\.|maps\.)?google\.[a-z.]+\/maps/i.test(s)) return true;
  if (ANY_URL_RE.test(s) && /maps|goo\.gl|google/i.test(s)) return true;
  if (DMS_RE.test(s)) return true;
  const dec = s.match(DECIMAL_PAIR_RE);
  if (dec) {
    const lat = parseFloat(dec[1]);
    const lng = parseFloat(dec[2]);
    if (isValidLatLng(lat, lng)) return true;
  }
  return false;
}

function parseCoordToken(token: string): LatLng | null {
  const clean = token.trim();
  const dec = clean.match(/^(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)$/);
  if (dec) {
    const lat = parseFloat(dec[1]);
    const lng = parseFloat(dec[2]);
    if (isValidLatLng(lat, lng)) {
      return { lat, lng, name: `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})` };
    }
  }
  return null;
}

/**
 * Synchronously parses full Google Maps URLs, Directions URLs, geo: URIs,
 * decimal coordinates, and DMS coordinates with zero network overhead.
 */
export function parseDirectMapInput(rawText: string): ParsedMapResult {
  const trimmed = rawText.trim();
  if (!trimmed) return { kind: 'invalid', error: 'Empty input' };

  const labelHint = extractLabelHintFromShareText(trimmed);

  // 1. geo: URI (e.g. geo:7.0715,125.6128?q=7.0715,125.6128(Ateneo))
  if (/^geo:/i.test(trimmed)) {
    const body = trimmed.replace(/^geo:/i, '');
    const [coordPart, queryPart] = body.split('?');
    let label = labelHint;
    let lat: number | null = null;
    let lng: number | null = null;

    if (queryPart) {
      const params = new URLSearchParams(queryPart);
      const qVal = params.get('q') || '';
      const parenLabel = qVal.match(/\(([^)]+)\)/);
      if (parenLabel) label = cleanPlaceLabel(parenLabel[1]) || label;
      const qCoord = qVal.match(DECIMAL_PAIR_RE);
      if (qCoord) {
        lat = parseFloat(qCoord[1]);
        lng = parseFloat(qCoord[2]);
      } else if (qVal) {
        label = cleanPlaceLabel(qVal) || label;
      }
    }

    if (lat === null || lng === null) {
      const m = coordPart.match(DECIMAL_PAIR_RE);
      if (m) {
        lat = parseFloat(m[1]);
        lng = parseFloat(m[2]);
      }
    }

    if (lat !== null && lng !== null && isValidLatLng(lat, lng) && !(lat === 0 && lng === 0)) {
      return {
        kind: 'place',
        place: { lat, lng, name: label || `Map Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})` },
        outOfDavao: !isInsideDavaoCity(lat, lng)
      };
    }

    if (label) {
      return { kind: 'needs_resolve', queryFallback: label, labelHint: label };
    }
  }

  // 2. Extract URL if embedded inside Share text
  const urlMatch = trimmed.match(ANY_URL_RE);
  if (urlMatch) {
    const urlStr = urlMatch[0].replace(/[),.;]+$/, '');

    // Short links must be followed via HTTP redirect
    if (SHORT_MAP_HOST_RE.test(urlStr)) {
      return {
        kind: 'needs_resolve',
        shortUrl: urlStr,
        labelHint
      };
    }

    try {
      const u = new URL(urlStr);
      const path = u.pathname || '';
      const params = u.searchParams;

      // 2a. Google Maps Directions URL (?api=1&origin=...&destination=... or /maps/dir/A/B)
      if (/\/maps\/dir/i.test(path)) {
        const qOrigin = params.get('origin');
        const qDest = params.get('destination');
        if (qOrigin && qDest) {
          const origCoord = parseCoordToken(qOrigin);
          const destCoord = parseCoordToken(qDest);
          if (origCoord && destCoord) {
            return {
              kind: 'directions',
              origin: origCoord,
              destination: destCoord,
              outOfDavao: !isInsideDavaoCity(origCoord.lat, origCoord.lng) || !isInsideDavaoCity(destCoord.lat, destCoord.lng)
            };
          }
          if (destCoord) {
            return {
              kind: 'place',
              place: destCoord,
              outOfDavao: !isInsideDavaoCity(destCoord.lat, destCoord.lng)
            };
          }
        }

        const dirSegs = path
          .replace(/^.*\/maps\/dir\/?/i, '')
          .split('/')
          .filter((seg) => seg && !seg.startsWith('@') && !seg.startsWith('data='));
        if (dirSegs.length >= 2) {
          const pA = parseCoordToken(decodeURIComponent(dirSegs[0]));
          const pB = parseCoordToken(decodeURIComponent(dirSegs[1]));
          if (pA && pB) {
            return {
              kind: 'directions',
              origin: pA,
              destination: pB,
              outOfDavao: !isInsideDavaoCity(pA.lat, pA.lng) || !isInsideDavaoCity(pB.lat, pB.lng)
            };
          }
        }
      }

      // 2b. Place name from /maps/place/<Name>/
      let extractedLabel = labelHint;
      const placeNameMatch = path.match(/\/maps\/place\/([^/@?]+)/i);
      if (placeNameMatch && placeNameMatch[1]) {
        extractedLabel = cleanPlaceLabel(placeNameMatch[1]) || extractedLabel;
      }

      // 2c. Pinpoint coordinates !3d<lat>!4d<lng> (highest precision — actual pin, not viewport center!)
      const pinMatches = [...urlStr.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)];
      if (pinMatches.length > 0) {
        const lastPin = pinMatches[pinMatches.length - 1];
        const lat = parseFloat(lastPin[1]);
        const lng = parseFloat(lastPin[2]);
        if (isValidLatLng(lat, lng)) {
          return {
            kind: 'place',
            place: { lat, lng, name: extractedLabel || `Google Maps Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})` },
            outOfDavao: !isInsideDavaoCity(lat, lng)
          };
        }
      }

      // 2d. Query params (?q=, ?query=, ?ll=, ?daddr=, ?destination=)
      for (const paramKey of ['destination', 'daddr', 'q', 'query', 'll']) {
        const val = params.get(paramKey);
        if (!val) continue;
        const coord = val.match(DECIMAL_PAIR_RE);
        if (coord) {
          const lat = parseFloat(coord[1]);
          const lng = parseFloat(coord[2]);
          if (isValidLatLng(lat, lng)) {
            return {
              kind: 'place',
              place: { lat, lng, name: extractedLabel || `Google Maps Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})` },
              outOfDavao: !isInsideDavaoCity(lat, lng)
            };
          }
        } else {
          extractedLabel = cleanPlaceLabel(val) || extractedLabel;
        }
      }

      // 2e. Viewport @lat,lng fallback
      const atMatch = urlStr.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (atMatch) {
        const lat = parseFloat(atMatch[1]);
        const lng = parseFloat(atMatch[2]);
        if (isValidLatLng(lat, lng)) {
          return {
            kind: 'place',
            place: { lat, lng, name: extractedLabel || `Google Maps Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})` },
            outOfDavao: !isInsideDavaoCity(lat, lng)
          };
        }
      }

      if (extractedLabel) {
        return { kind: 'needs_resolve', queryFallback: extractedLabel, labelHint: extractedLabel };
      }
    } catch {
      // Fall through to coordinate parsing
    }
  }

  // 3. DMS coordinates (e.g. 7°04'17.4"N 125°36'46.1"E)
  const dms = trimmed.match(DMS_RE);
  if (dms) {
    const latSign = dms[4].toUpperCase() === 'S' ? -1 : 1;
    const lngSign = dms[8].toUpperCase() === 'W' ? -1 : 1;
    const lat = latSign * (parseFloat(dms[1]) + parseFloat(dms[2]) / 60 + parseFloat(dms[3]) / 3600);
    const lng = lngSign * (parseFloat(dms[5]) + parseFloat(dms[6]) / 60 + parseFloat(dms[7]) / 3600);
    if (isValidLatLng(lat, lng)) {
      return {
        kind: 'place',
        place: { lat, lng, name: labelHint || `Coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)})` },
        outOfDavao: !isInsideDavaoCity(lat, lng)
      };
    }
  }

  // 4. Raw decimal coordinates (e.g. 7.0715, 125.6128)
  const dec = trimmed.match(DECIMAL_PAIR_RE);
  if (dec) {
    const lat = parseFloat(dec[1]);
    const lng = parseFloat(dec[2]);
    if (isValidLatLng(lat, lng)) {
      return {
        kind: 'place',
        place: { lat, lng, name: labelHint || `Coordinates (${lat.toFixed(4)}, ${lng.toFixed(4)})` },
        outOfDavao: !isInsideDavaoCity(lat, lng)
      };
    }
  }

  return { kind: 'invalid', error: 'Could not recognize a Google Maps link or coordinates.' };
}

/**
 * Resolves any Google Maps link (including maps.app.goo.gl short links) or shared text
 * into verified LatLng coordinates ready for JeepTransitMap.
 */
export async function resolveMapLink(rawText: string): Promise<ParsedMapResult> {
  const direct = parseDirectMapInput(rawText);
  if (direct.kind === 'place' || direct.kind === 'directions' || direct.kind === 'invalid') {
    return direct;
  }

  // Resolve short link via Native HTTP redirect follow first, then hardened server API fallback
  if (direct.shortUrl) {
    if (Capacitor.isNativePlatform()) {
      try {
        const res = await CapacitorHttp.get({
          url: direct.shortUrl,
          connectTimeout: 5000,
          readTimeout: 5000
        });
        if (res?.url && res.url !== direct.shortUrl) {
          const parsedRedirect = parseDirectMapInput(
            direct.labelHint ? `${direct.labelHint}\n${res.url}` : res.url
          );
          if (parsedRedirect.kind === 'place' || parsedRedirect.kind === 'directions') {
            return parsedRedirect;
          }
        }
      } catch {}
    }

    try {
      const apiUrl = `${RESOLVE_LINK_API}?url=${encodeURIComponent(direct.shortUrl)}`;
      let body: any = null;
      if (Capacitor.isNativePlatform()) {
        const r = await CapacitorHttp.get({ url: apiUrl, connectTimeout: 6000, readTimeout: 6000 });
        if (r.status === 200 && r.data) {
          body = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
        }
      } else {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6500);
        try {
          const r = await fetch(apiUrl, { signal: controller.signal });
          if (r.ok) body = await r.json();
        } finally {
          clearTimeout(timer);
        }
      }

      if (body?.success) {
        if (typeof body.lat === 'number' && typeof body.lng === 'number' && isValidLatLng(body.lat, body.lng)) {
          const label = direct.labelHint || cleanPlaceLabel(body.label) || `Google Maps Pin (${body.lat.toFixed(4)}, ${body.lng.toFixed(4)})`;
          return {
            kind: 'place',
            place: { lat: body.lat, lng: body.lng, name: label },
            outOfDavao: !isInsideDavaoCity(body.lat, body.lng)
          };
        }
        if (body.finalUrl) {
          const reparsed = parseDirectMapInput(
            direct.labelHint ? `${direct.labelHint}\n${body.finalUrl}` : body.finalUrl
          );
          if (reparsed.kind === 'place' || reparsed.kind === 'directions') {
            return reparsed;
          }
        }
      }
    } catch {}
  }

  // Fallback: geocode place name hint within Davao City bounds
  const searchQuery = direct.queryFallback || direct.labelHint;
  if (searchQuery) {
    try {
      const matches = await searchDavaoPlacesOnline(searchQuery);
      if (matches.length > 0) {
        const top = matches[0];
        return {
          kind: 'place',
          place: { lat: top.lat, lng: top.lng, name: top.name },
          outOfDavao: !isInsideDavaoCity(top.lat, top.lng)
        };
      }
    } catch {}
  }

  return {
    kind: 'invalid',
    error: 'Unable to extract coordinates from that link. Try copying the full Google Maps link or coordinates.'
  };
}

/**
 * Davao-bounded online place search fallback (Geoapify Autocomplete -> Photon fallback).
 * Strictly bounded to Davao City operational transit box (6.85..7.50, 125.20..125.75).
 */
export async function searchDavaoPlacesOnline(
  query: string,
  signal?: AbortSignal
): Promise<OnlineDavaoPlace[]> {
  const clean = query.trim();
  if (clean.length < 3) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];

  // 1. Primary: Geoapify Autocomplete strictly bounded to Davao City rectangle
  try {
    const url =
      `https://api.geoapify.com/v1/geocode/autocomplete?text=${encodeURIComponent(clean)}` +
      `&filter=rect:125.20,6.85,125.75,7.50&bias=proximity:125.6128,7.0734&limit=6&apiKey=${GEOAPIFY_KEY}`;

    let data: any = null;
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.get({ url, connectTimeout: 5000, readTimeout: 5000 });
      if (r.status === 200 && r.data) {
        data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      }
    } else {
      const res = await fetch(url, { signal });
      if (res.ok) data = await res.json();
    }

    if (data && Array.isArray(data.features) && data.features.length > 0) {
      const seen = new Set<string>();
      const results: OnlineDavaoPlace[] = [];
      for (const f of data.features) {
        const coords = f.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!isInsideDavaoCity(lat, lng)) continue;

        const props = f.properties || {};
        const name = String(props.name || props.address_line1 || props.street || '').trim();
        if (!name) continue;
        const area = String(props.suburb || props.district || props.address_line2 || 'Davao City')
          .replace(/,\s*Philippines$/i, '')
          .replace(/,\s*Davao Region$/i, '')
          .trim();

        const key = `${name.toLowerCase()}|${lat.toFixed(3)},${lng.toFixed(3)}`;
        if (seen.has(key)) continue;
        seen.add(key);

        results.push({
          id: `online-${results.length}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
          name,
          area: area || 'Davao City',
          lat,
          lng
        });
      }
      if (results.length > 0) return results;
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return [];
  }

  // 2. Secondary fallback: OSM Photon bounded to Davao City
  try {
    const url =
      `https://photon.komoot.io/api/?q=${encodeURIComponent(clean)}` +
      `&lat=7.0734&lon=125.6128&bbox=125.20,6.85,125.75,7.50&limit=6`;

    let data: any = null;
    if (Capacitor.isNativePlatform()) {
      const r = await CapacitorHttp.get({ url, connectTimeout: 5000, readTimeout: 5000 });
      if (r.status === 200 && r.data) {
        data = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      }
    } else {
      const res = await fetch(url, { signal });
      if (res.ok) data = await res.json();
    }

    if (data && Array.isArray(data.features)) {
      const results: OnlineDavaoPlace[] = [];
      for (const f of data.features) {
        const coords = f.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) continue;
        const lng = Number(coords[0]);
        const lat = Number(coords[1]);
        if (!isInsideDavaoCity(lat, lng)) continue;

        const props = f.properties || {};
        const name = String(props.name || props.street || '').trim();
        if (!name) continue;
        const area = String(props.district || props.locality || props.city || 'Davao City').trim();

        results.push({
          id: `photon-${results.length}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
          name,
          area,
          lat,
          lng
        });
      }
      return results;
    }
  } catch {}

  return [];
}
