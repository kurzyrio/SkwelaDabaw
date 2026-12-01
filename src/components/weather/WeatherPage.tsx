import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  RefreshCw, 
  CloudSun, 
  CloudRain, 
  CloudLightning,
  Sun,
  Droplets, 
  Wind, 
  Umbrella, 
  Thermometer, 
  AlertTriangle, 
  ShieldAlert, 
  Info,
  MapPin,
  CalendarDays,
  Clock,
  CloudOff
} from 'lucide-react';
import { 
  fetchDavaoWeather, 
  WeatherData, 
  HourlyForecastItem, 
  DailyForecastItem 
} from '../../services/weatherService';
import { playEagleSound } from '../../utils/audio';
import { useScreenCoachMarks } from '../../contexts/CoachMarkContext';
import { useProcessingOverlay } from '../../contexts/ProcessingOverlayContext';

interface WeatherPageProps {
  onBack?: () => void;
}

export const WeatherPage: React.FC<WeatherPageProps> = ({ onBack }) => {
  const { withProcessing } = useProcessingOverlay();
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useScreenCoachMarks('weather', { enabled: !isLoading });

  const loadWeather = async (force = false) => {
    if (force) setIsRefreshing(true);
    else setIsLoading(true);
    setLoadError(null);

    try {
      const data = force
        ? await withProcessing(
            {
              message: 'Refreshing Davao Weather',
              submessage: 'Fetching latest temperature and heat index',
              minVisibleMs: 250
            },
            () => fetchDavaoWeather(true)
          )
        : await fetchDavaoWeather(false);
      if (data) {
        setWeather(data);
      } else {
        setLoadError('Unable to reach weather service right now.');
      }
    } catch (err) {
      console.warn('Error loading weather data:', err);
      setLoadError('Unable to load Davao City weather forecast.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadWeather(false);
  }, []);

  const handleManualRefresh = () => {
    playEagleSound('chirp');
    loadWeather(true);
  };

  const current = weather?.current;
  const advisory = weather?.advisory;
  const hourly = weather?.hourly || [];
  const daily = weather?.daily || [];

  const getWeatherIcon = (iconKey?: string) => {
    switch (iconKey) {
      case 'cloud-lightning':
        return <CloudLightning className="w-8 h-8 text-[#FF9F0A]" />;
      case 'cloud-rain':
      case 'cloud-drizzle':
        return <CloudRain className="w-8 h-8 text-[#30B0C7]" />;
      case 'cloud':
      case 'cloud-fog':
      case 'cloud-sun':
      case 'cloud-moon':
        return <CloudSun className="w-8 h-8 text-[#FFD60A]" />;
      case 'sun':
      default:
        return <Sun className="w-8 h-8 text-[#FF9F0A]" />;
    }
  };

  const getHeatBadgeClasses = (level?: string) => {
    switch (level) {
      case 'danger':
        return 'bg-[#FF453A]/15 text-[#FF453A] border-[#FF453A]/30';
      case 'warning':
        return 'bg-[#FF9F0A]/15 text-[#FF9F0A] border-[#FF9F0A]/30';
      case 'caution':
        return 'bg-[#FFD60A]/15 text-[#FFD60A] border-[#FFD60A]/30';
      default:
        return 'bg-[#30D158]/15 text-[#30D158] border-[#30D158]/30';
    }
  };

  return (
    <div className="min-h-screen bg-[var(--canvas-bg)] text-[var(--text-primary)] flex flex-col animate-page-enter select-none">
      {/* Sticky Top Bar */}
      <header className="sticky top-0 z-40 bg-[var(--header-bg)] backdrop-blur-xl border-b border-[var(--card-border)] px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 shadow-xs">
        <div className="max-w-2xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to timetable"
                title="Back"
                className="min-w-[44px] min-h-[44px] p-2 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-primary)] hover:bg-[var(--nested-bg)] flex items-center justify-center transition-all cursor-pointer pressable shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <h1 className="text-base font-extrabold text-[var(--text-primary)] truncate leading-tight">
                  Davao City Weather
                </h1>
              </div>
              <p className="text-[11px] text-[var(--text-secondary)] font-medium truncate">
                Real-time heat index and campus commuter advisory
              </p>
            </div>
          </div>

          <button
            type="button"
            data-coachmark="weather-refresh-btn"
            onClick={handleManualRefresh}
            disabled={isLoading || isRefreshing}
            aria-label="Refresh weather data"
            className="min-w-[44px] min-h-[44px] p-2 rounded-2xl bg-[var(--card-bg)] border border-[var(--card-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--nested-bg)] flex items-center justify-center transition-all cursor-pointer pressable shrink-0"
            title="Refresh Davao Weather"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-sky-400' : ''}`} />
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-2xl w-full mx-auto p-4 sm:p-6 pb-24 space-y-4">

      {/* Advisory Banner (if active) */}
      {advisory && (
        <div 
          className={`p-4 rounded-3xl border transition-all ${
            advisory.level === 'danger'
              ? 'bg-[#FF453A]/10 border-[#FF453A]/30 text-[var(--text-primary)]'
              : advisory.level === 'warning'
              ? 'bg-[#FF9F0A]/10 border-[#FF9F0A]/30 text-[var(--text-primary)]'
              : 'bg-sky-500/10 border-sky-500/30 text-[var(--text-primary)]'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 shrink-0">
              {advisory.level === 'danger' || advisory.level === 'warning' ? (
                <AlertTriangle className="w-4 h-4 text-[#FF9F0A]" />
              ) : (
                <Info className="w-4 h-4 text-sky-400" />
              )}
            </div>
            <div className="space-y-0.5 flex-1 min-w-0">
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                {advisory.title}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                {advisory.message}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Refresh Error Banner when cached weather is displayed */}
      {weather && loadError && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#FF9F0A] shrink-0" />
            <span className="text-[var(--text-secondary)] truncate">
              Could not refresh live forecast — showing last saved data.
            </span>
          </div>
          <button
            type="button"
            onClick={() => loadWeather(true)}
            disabled={isRefreshing}
            className="px-3 py-1 rounded-xl bg-[var(--nested-bg)] border border-[var(--card-border)] text-[var(--text-primary)] font-bold shrink-0 pressable"
          >
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading State */}
      {isLoading && !weather ? (
        <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col items-center justify-center text-center gap-3 py-10">
          <RefreshCw className="w-6 h-6 text-sky-400 animate-spin" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-[var(--text-primary)]">Loading Davao City Forecast</p>
            <p className="text-xs text-[var(--text-secondary)]">Checking current temperature, rain outlook, and heat index...</p>
          </div>
        </div>
      ) : !isLoading && !weather ? (
        /* Dedicated Error & Retry Fallback when offline/failed with no cached forecast */
        <div className="p-6 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] flex flex-col items-center justify-center text-center gap-3.5 py-10">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center">
            <CloudOff className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h3 className="text-sm font-extrabold text-[var(--text-primary)]">Unable to Load Forecast</h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {loadError || 'No cached Davao City weather forecast is available offline. Connect to mobile data or Wi-Fi and tap Retry.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadWeather(true)}
            disabled={isRefreshing}
            className="px-4 py-2 rounded-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] font-bold text-xs flex items-center gap-1.5 pressable"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Retry Weather</span>
          </button>
        </div>
      ) : (
        /* Hero Temperature & Heat Index Inset Card */
        <div data-coachmark="weather-hero-card" className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <span className="text-[10px] font-bold tracking-wider uppercase text-[var(--text-secondary)]">
                Current Temperature
              </span>
              <div className="flex items-baseline gap-2 mt-0.5">
                <span className="text-5xl font-black tracking-tight text-[var(--text-primary)]">
                  {current ? `${Math.round(current.temp)}°` : '--°'}
                </span>
                <span className="text-sm font-bold text-[var(--text-secondary)]">
                  {current?.condition || 'Unavailable'}
                </span>
              </div>
            </div>

            <div className="text-right">
              <span className="text-[10px] font-bold tracking-wider uppercase text-[var(--text-secondary)]">
                Heat Index (Init sa Davao)
              </span>
              <div className="mt-1">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black border ${getHeatBadgeClasses(current?.heatStatus?.level)}`}>
                  <Thermometer className="w-3.5 h-3.5" />
                  <span>{current ? `${current.heatIndex}°C` : '--'} • {current?.heatStatus?.label || 'Unavailable'}</span>
                </span>
              </div>
            </div>
          </div>

          {/* 4 Inset Metric Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-[var(--card-border)]">
            <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-0.5">
              <div className="text-[10px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <Droplets className="w-3 h-3 text-sky-400" />
                <span>Humidity</span>
              </div>
              <div className="text-sm font-extrabold text-[var(--text-primary)]">
                {current?.humidity ?? '--'}%
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-0.5">
              <div className="text-[10px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <Wind className="w-3 h-3 text-emerald-400" />
                <span>Wind Speed</span>
              </div>
              <div className="text-sm font-extrabold text-[var(--text-primary)]">
                {current?.windSpeed ?? '--'} km/h
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-0.5">
              <div className="text-[10px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <Umbrella className="w-3 h-3 text-indigo-400" />
                <span>Rain Chance</span>
              </div>
              <div className="text-sm font-extrabold text-[var(--text-primary)]">
                {hourly[0]?.rainProbability ?? (current?.precipitation ? '100%' : '0%')}
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] space-y-0.5">
              <div className="text-[10px] font-bold text-[var(--text-secondary)] flex items-center gap-1">
                <Sun className="w-3 h-3 text-amber-400" />
                <span>Today Max Heat</span>
              </div>
              <div className="text-sm font-extrabold text-[var(--text-primary)]">
                {advisory?.todayHeatMax ?? current?.heatIndex ?? '--'}°C
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hourly Commute Forecast (Next 12 Hours) */}
      {hourly.length > 0 && (
        <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              <span>Hourly Commute Outlook</span>
            </h3>
            <span className="text-[10px] font-semibold text-[var(--text-secondary)]">Next 12 Hours</span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-2 -mx-1 px-1 scrollbar-none">
            {hourly.slice(0, 12).map((item, idx) => (
              <div 
                key={idx}
                className="flex flex-col items-center justify-between p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] min-w-[78px] shrink-0 text-center space-y-1.5"
              >
                <span className="text-[10px] font-bold text-[var(--text-secondary)]">
                  {item.hourDisplay}
                </span>
                <span className="text-base font-black text-[var(--text-primary)]">
                  {Math.round(item.temp)}°
                </span>
                <div className="flex items-center gap-0.5 text-[10px] font-bold text-sky-400">
                  <Umbrella className="w-2.5 h-2.5" />
                  <span>{item.rainProbability}%</span>
                </div>
                <span className="text-[9px] font-semibold text-[var(--text-secondary)]">
                  Heat {Math.round(item.heatIndex)}°
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7-Day Davao Forecast */}
      {daily.length > 0 && (
        <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 text-sky-400" />
              <span>7-Day Davao Forecast</span>
            </h3>
            <span className="text-[10px] font-semibold text-[var(--text-secondary)]">Weekly Overview</span>
          </div>

          <div className="space-y-1.5">
            {daily.map((day, idx) => (
              <div 
                key={idx}
                className="flex flex-wrap xs:flex-nowrap items-center justify-between p-3 rounded-2xl bg-[var(--nested-bg)] border border-[var(--card-border)] gap-2 text-xs"
              >
                <div className="w-14 shrink-0">
                  <span className="font-bold text-[var(--text-primary)]">
                    {idx === 0 ? 'Today' : day.shortDay}
                  </span>
                </div>

                <div className="flex-1 min-w-0 truncate text-[11px] font-medium text-[var(--text-secondary)]">
                  {day.condition}
                </div>

                <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto">
                  <span className="text-[10px] font-bold text-sky-400 flex items-center gap-0.5">
                    <Droplets className="w-2.5 h-2.5" />
                    <span>{day.rainProbabilityMax}%</span>
                  </span>
                  <span className="font-bold text-[var(--text-primary)]">
                    {Math.round(day.tempMax)}° / <span className="text-[var(--text-secondary)] font-normal">{Math.round(day.tempMin)}°</span>
                  </span>
                  <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black border ${getHeatBadgeClasses(day.heatStatus?.level)}`}>
                    Heat {Math.round(day.heatIndexMax)}°
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Davao LGU & DepEd Heat Index Class Suspension Policy Guide */}
      <div className="p-5 rounded-3xl bg-[var(--card-bg)] border border-[var(--card-border)] space-y-3">
        <h3 className="text-xs font-bold text-[var(--text-primary)] flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-sky-400" />
          <span>Davao LGU &amp; DepEd Heat Index Guidelines</span>
        </h3>
        <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
          Official DepEd Order No. 037 and Davao CDRRMO guidelines for school and campus class modalities:
        </p>

        <div className="space-y-2 text-xs">
          <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border-l-4 border-l-[#30D158] border border-[var(--card-border)] space-y-0.5">
            <div className="font-bold text-[#30D158]">Below 33°C • Normal &amp; Comfortable</div>
            <div className="text-[10px] text-[var(--text-secondary)]">In-person classes and campus activities proceed normally.</div>
          </div>

          <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border-l-4 border-l-[#FFD60A] border border-[var(--card-border)] space-y-0.5">
            <div className="font-bold text-[#FFD60A]">33°C to 39°C • Caution</div>
            <div className="text-[10px] text-[var(--text-secondary)]">Fatigue possible with prolonged outdoor exposure. Bring water and stay hydrated.</div>
          </div>

          <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border-l-4 border-l-[#FF9F0A] border border-[var(--card-border)] space-y-0.5">
            <div className="font-bold text-[#FF9F0A]">40°C to 44°C • Extreme Caution / Heat Warning</div>
            <div className="text-[10px] text-[var(--text-secondary)]">Heat exhaustion likely. Schools and universities may transition to modular distance learning (asynchronous).</div>
          </div>

          <div className="p-3 rounded-2xl bg-[var(--nested-bg)] border-l-4 border-l-[#FF453A] border border-[var(--card-border)] space-y-0.5">
            <div className="font-bold text-[#FF453A]">45°C and Above • Danger</div>
            <div className="text-[10px] text-[var(--text-secondary)]">Heat stroke imminent with continued exposure. In-person classes automatically suspended.</div>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};
