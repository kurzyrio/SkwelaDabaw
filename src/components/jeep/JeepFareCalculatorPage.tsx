import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import {
  calculateJeepneyFare,
  DAVAO_FARE_RATES,
  JeepneyFareClass
} from '../../utils/davaoFareEngine';
import { useScreenCoachMarks } from '../../contexts/CoachMarkContext';

export interface JeepFareCalculatorPageProps {
  onBack?: () => void;
}

const DISTANCE_PRESETS = [4, 6, 10, 15, 20];

const POPULAR_ROUTES = [
  { route: 'Matina Crossing → Roxas', km: 3.8 },
  { route: 'Agdao Market → AdDU Matina', km: 5.4 },
  { route: 'Buhangin Milan → UIC Bonifacio', km: 6.2 },
  { route: 'Ulas Junction → Gaisano Bajada', km: 8.3 },
  { route: 'Sasa Wharf Km 10 → City Hall', km: 10.5 },
  { route: 'Mintal Junction → USEP Obrero', km: 12.8 },
  { route: 'Toril Gaisano → AdDU Jacinto', km: 14.2 },
  { route: 'Panacan Crossing → UM Matina', km: 15.6 },
  { route: 'Calinan Market → Bankerohan', km: 28.5 }
];

export const JeepFareCalculatorPage: React.FC<JeepFareCalculatorPageProps> = ({ onBack }) => {
  useScreenCoachMarks('jeep_fare');
  const [vehicleClass, setVehicleClass] = useState<JeepneyFareClass>('traditional');
  const [distanceKm, setDistanceKm] = useState<number>(4);

  const fare = calculateJeepneyFare(distanceKm * 1000, vehicleClass);
  const rateCfg = DAVAO_FARE_RATES[vehicleClass];

  return (
    <div className="w-full max-w-2xl mx-auto px-4 py-5 pb-24 space-y-8 select-none">
      {/* Minimal Header */}
      <div className="flex items-center gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="p-1.5 -ml-1.5 rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] transition-colors pressable"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
          Jeepney Fare
        </h2>
      </div>

      {/* Main Minimalist Calculator Surface */}
      <div
        data-coachmark="jeep-fare-calculator"
        className="space-y-6"
      >
        {/* Traditional vs Modern Segmented Toggle */}
        <div
          role="tablist"
          aria-label="Jeepney Type"
          className="grid grid-cols-2 p-1 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)]"
        >
          {(['traditional', 'modern'] as JeepneyFareClass[]).map((type) => {
            const active = vehicleClass === type;
            return (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setVehicleClass(type)}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all pressable ${
                  active
                    ? 'bg-[var(--card-bg)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {type === 'traditional' ? 'Traditional' : 'Modern'}
              </button>
            );
          })}
        </div>

        {/* Distance Input */}
        <div className="space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Distance
            </span>
            <span className="text-2xl font-black font-mono tracking-tight text-[var(--text-primary)]">
              {distanceKm.toFixed(1)} <span className="text-sm font-semibold text-[var(--text-secondary)]">km</span>
            </span>
          </div>

          <input
            type="range"
            min="1"
            max="40"
            step="0.5"
            value={distanceKm}
            aria-label="Trip distance in kilometers"
            onChange={(e) => setDistanceKm(parseFloat(e.target.value))}
            className="w-full h-2 bg-[var(--nested-bg)] rounded-full appearance-none cursor-pointer accent-[var(--accent-color)]"
          />

          <div className="flex items-center gap-1.5 flex-wrap">
            {DISTANCE_PRESETS.map((km) => {
              const selected = Math.abs(distanceKm - km) < 0.01;
              return (
                <button
                  key={km}
                  type="button"
                  onClick={() => setDistanceKm(km)}
                  className={`px-3 py-1 rounded-full text-[11px] font-mono font-semibold transition-colors pressable ${
                    selected
                      ? 'bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]'
                      : 'bg-[var(--nested-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {km === 4 ? '≤ 4 km' : `${km} km`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean 2-Column Fare Readout */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          {/* Discounted (20% Off — Student / Senior / PWD) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[var(--card-bg)] border border-[var(--accent-color)]/50 space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--accent-color)]">
              Discounted · 20% Off
            </span>
            <span className="block text-3xl sm:text-4xl font-black font-mono tracking-tight text-[var(--text-primary)]">
              {fare.discountedRoundedFormatted}
            </span>
            <span className="block text-[11px] font-mono text-[var(--text-secondary)]">
              {fare.discountedExactFormatted} exact
            </span>
            <span className="block text-[10px] text-[var(--text-muted)] pt-1">
              Student · Senior · PWD
            </span>
          </div>

          {/* Regular */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--text-secondary)]">
              Regular
            </span>
            <span className="block text-3xl sm:text-4xl font-black font-mono tracking-tight text-[var(--text-primary)]">
              {fare.regularFormatted}
            </span>
            <span className="block text-[11px] font-mono text-[var(--text-secondary)]">
              +₱{rateCfg.regularPerKm.toFixed(2)}/km after 4 km
            </span>
            <span className="block text-[10px] text-[var(--text-muted)] pt-1">
              Base ₱{rateCfg.regularBase.toFixed(2)} (first 4 km)
            </span>
          </div>
        </div>

        {/* Quiet Policy Footnote */}
        <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
          20% discount for Students, Senior Citizens, and PWDs applies daily, including weekends and holidays (RA 11314).
        </p>
      </div>

      {/* Minimal Popular Davao Routes Reference */}
      <div data-coachmark="jeep-fare-matrix" className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Common Davao Routes
          </h3>
          <span className="text-[11px] text-[var(--text-muted)]">
            {vehicleClass === 'traditional' ? 'Traditional' : 'Modern'}
          </span>
        </div>

        <div className="divide-y divide-[var(--card-border)]/60">
          <div className="grid grid-cols-[1fr_auto_auto_auto] gap-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            <span>Route</span>
            <span className="text-right">Dist</span>
            <span className="text-right">Disc.</span>
            <span className="text-right">Reg.</span>
          </div>

          {POPULAR_ROUTES.map((item) => {
            const est = calculateJeepneyFare(item.km * 1000, vehicleClass);
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => setDistanceKm(Math.round(item.km * 2) / 2)}
                className="w-full py-3 grid grid-cols-[1fr_auto_auto_auto] gap-3 items-center text-left text-xs hover:bg-[var(--nested-bg)]/50 rounded-lg transition-colors px-1 -mx-1"
              >
                <span className="font-medium text-[var(--text-primary)] truncate">
                  {item.route}
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)] text-right">
                  {item.km.toFixed(1)} km
                </span>
                <span className="font-mono font-bold text-[var(--accent-color)] text-right min-w-[3.5rem]">
                  {est.discountedRoundedFormatted}
                </span>
                <span className="font-mono text-[var(--text-secondary)] text-right min-w-[3.5rem]">
                  {est.regularFormatted}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
