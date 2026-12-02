/**
 * SkwelaDabaw Official Davao City Jeepney Fare Engine
 *
 * Davao City Jeepney Fare Breakdown (First 4 km base):
 * - Traditional Jeepney (Regular): ₱14.00 (+ ₱2.00 per succeeding km)
 * - Modern Jeepney (Regular): ₱17.00 (+ ₱2.40 per succeeding km)
 * - Discounted (Students, Senior Citizens, PWDs — 20% discount, RA 11314):
 *     * Traditional: ₱11.20 exact (₱11.25 rounded to nearest ₱0.25) base + ₱1.60/km
 *     * Modern: ₱13.60 exact (₱13.50 rounded to nearest ₱0.25) base + ₱1.92/km
 *   Student discounts apply daily, including weekends and holidays.
 */

export type JeepneyFareClass = 'traditional' | 'modern';

export interface JeepneyFareRateConfig {
  id: JeepneyFareClass;
  label: string;
  baseKm: number;
  regularBase: number;
  regularPerKm: number;
  discountRate: number;
}

export const DAVAO_FARE_RATES: Record<JeepneyFareClass, JeepneyFareRateConfig> = {
  traditional: {
    id: 'traditional',
    label: 'Traditional Jeepney',
    baseKm: 4,
    regularBase: 14.0,
    regularPerKm: 2.0,
    discountRate: 0.2
  },
  modern: {
    id: 'modern',
    label: 'Modern Jeepney',
    baseKm: 4,
    regularBase: 17.0,
    regularPerKm: 2.4,
    discountRate: 0.2
  }
};

export interface JeepneyFareBreakdown {
  vehicleClass: JeepneyFareClass;
  distanceKm: number;
  fareKilometers: number;
  extraKm: number;
  regularFare: number;
  discountedExactFare: number;
  discountedRoundedFare: number;
  savingsExact: number;
  savingsRounded: number;
  regularFormatted: string;
  discountedExactFormatted: string;
  discountedRoundedFormatted: string;
  regularBreakdown: string;
  discountedBreakdown: string;
}

/**
 * Standard LTFRB quarter-peso (₱0.25) commuter rounding:
 * - ₱11.20 -> ₱11.25 (Traditional 4 km)
 * - ₱13.60 -> ₱13.50 (Modern 4 km)
 */
export function roundQuarterPeso(amount: number): number {
  return Math.round(amount * 4) / 4;
}

function roundCentavos(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Computes official Davao City regular & 20%-discounted fares for a trip distance.
 */
export function calculateJeepneyFare(
  distanceMeters: number,
  vehicleClass: JeepneyFareClass = 'traditional'
): JeepneyFareBreakdown {
  const cfg = DAVAO_FARE_RATES[vehicleClass];
  const distanceKm = Math.max(0.1, distanceMeters / 1000);
  const fareKilometers = Math.max(1, Math.ceil(distanceKm));
  const extraKm = Math.max(0, fareKilometers - cfg.baseKm);

  const regularFare = roundCentavos(cfg.regularBase + extraKm * cfg.regularPerKm);
  const discountedExactFare = roundCentavos(regularFare * (1 - cfg.discountRate));
  const discountedRoundedFare = roundCentavos(roundQuarterPeso(discountedExactFare));

  const discountedBaseExact = roundCentavos(cfg.regularBase * (1 - cfg.discountRate));
  const discountedPerKmExact = roundCentavos(cfg.regularPerKm * (1 - cfg.discountRate));

  const savingsExact = roundCentavos(Math.max(0, regularFare - discountedExactFare));
  const savingsRounded = roundCentavos(Math.max(0, regularFare - discountedRoundedFare));

  const regularBreakdown =
    extraKm > 0
      ? `₱${cfg.regularBase.toFixed(2)} (first ${cfg.baseKm} km) + ₱${(extraKm * cfg.regularPerKm).toFixed(2)} (${extraKm} km × ₱${cfg.regularPerKm.toFixed(2)})`
      : `₱${cfg.regularBase.toFixed(2)} (within ${cfg.baseKm} km base)`;

  const discountedBreakdown =
    extraKm > 0
      ? `₱${discountedBaseExact.toFixed(2)} + ${extraKm} km × ₱${discountedPerKmExact.toFixed(2)} = ₱${discountedExactFare.toFixed(2)} (₱${discountedRoundedFare.toFixed(2)} rounded)`
      : `₱${discountedExactFare.toFixed(2)} exact (₱${discountedRoundedFare.toFixed(2)} rounded · first ${cfg.baseKm} km)`;

  return {
    vehicleClass,
    distanceKm: Math.round(distanceKm * 10) / 10,
    fareKilometers,
    extraKm,
    regularFare,
    discountedExactFare,
    discountedRoundedFare,
    savingsExact,
    savingsRounded,
    regularFormatted: `₱${regularFare.toFixed(2)}`,
    discountedExactFormatted: `₱${discountedExactFare.toFixed(2)}`,
    discountedRoundedFormatted: `₱${discountedRoundedFare.toFixed(2)}`,
    regularBreakdown,
    discountedBreakdown
  };
}
