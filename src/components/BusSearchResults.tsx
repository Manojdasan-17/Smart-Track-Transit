import { ArrowLeft, ArrowRight, Bus as BusIcon, Clock, MapPin, Navigation, Star } from 'lucide-react';
import type { BusRoute, SearchResult, Stop } from '../types/transit';
import { estimateVillageDistance, formatDuration, formatKm, formatLastUpdated, formatTime12h } from '../utils/format';

interface BusSearchResultsProps {
  fromStopName: string;
  toStopName: string;
  fromStop?: Stop;
  toStop?: Stop;
  routes?: BusRoute[];
  results: SearchResult[];
  serverTime: number;
  loading: boolean;
  error: string | null;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onBack: () => void;
  onSwapSearch: () => void;
  onSelectBus: (result: SearchResult) => void;
}

export function BusSearchResults({
  fromStopName,
  toStopName,
  fromStop,
  toStop,
  routes = [],
  results,
  serverTime,
  loading,
  error,
  isFavorite = false,
  onToggleFavorite,
  onBack,
  onSwapSearch,
  onSelectBus,
}: BusSearchResultsProps) {
  const nextAvailable = results.find((r) => !r.isLive || r.etaMinutes !== null) ?? null;
  const distanceInfo =
    fromStop && toStop ? estimateVillageDistance(fromStop, toStop, routes) : null;

  return (
    <div className="space-y-6 pb-8">
      {/* Compact Search Summary Bar */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#1F2937] hover:bg-[#F1F5F9] shrink-0"
            aria-label="Back to search"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#1F2937] truncate">
              {fromStopName} → {toStopName}
            </h1>
            <p className="text-xs sm:text-sm text-[#64748B] tabular-nums">
              {loading
                ? 'Searching direct buses...'
                : `${results.length} direct bus service${results.length === 1 ? '' : 's'} found${
                    distanceInfo
                      ? ` · ${formatKm(distanceInfo.distanceKm)} · ~${formatDuration(distanceInfo.estimatedMin)}`
                      : ''
                  }`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onToggleFavorite && (
            <button
              type="button"
              onClick={onToggleFavorite}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                isFavorite
                  ? 'bg-[#ECFDF5] border-[#16845B]/50 text-[#0E6848]'
                  : 'border-[#E2E8F0] text-[#475569] hover:border-[#16845B]/40 hover:text-[#16845B]'
              }`}
              aria-pressed={isFavorite}
            >
              <Star className={`w-4 h-4 ${isFavorite ? 'fill-[#16845B] text-[#16845B]' : ''}`} />
              <span>{isFavorite ? 'Saved' : 'Save'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSwapSearch}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E2E8F0] text-sm font-medium text-[#16845B] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            Return trip
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-[#FEF2F2] text-[#B91C1C] rounded-2xl px-4 py-3.5 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-36 bg-white rounded-2xl border border-[#E2E8F0] animate-pulse" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 sm:p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center mx-auto text-[#64748B]">
            <BusIcon className="w-6 h-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#1F2937]">
            No direct buses on this route direction
          </h2>
          <p className="text-sm text-[#64748B] max-w-md mx-auto">
            Try swapping your starting stop and destination, or browse all active routes to find the closest stop.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onSwapSearch}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#16845B] text-white text-sm font-semibold hover:bg-[#0E6848]"
            >
              Try return direction
            </button>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#E2E8F0] text-[#1F2937] text-sm font-medium hover:bg-[#F8FAFC]"
            >
              Change stops
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Next Available Buses Summary Card */}
          <div className="bg-[#ECFDF5]/70 border border-[#A7F3D0] rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm sm:text-base font-bold text-[#0E6848]">
                  Next Available Buses from {fromStopName}
                </h2>
                <p className="text-xs text-[#065F46]/80">
                  {results.length} bus{results.length === 1 ? '' : 'es'} available to {toStopName}
                  {nextAvailable
                    ? ` · First bus ${
                        nextAvailable.isLive && !nextAvailable.isStale && nextAvailable.etaMinutes !== null
                          ? `in ~${formatDuration(nextAvailable.etaMinutes)}`
                          : `at ${formatTime12h(nextAvailable.expectedArrivalAtBoarding)}`
                      }`
                    : ''}
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#0E6848] tabular-nums">
                {results.length} scheduled &amp; live
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {results
                .filter((r) => !(r.isLive && r.etaMinutes === null))
                .slice(0, 3)
                .map((r, i) => (
                  <button
                    key={`next-${r.tripId}`}
                    type="button"
                    onClick={() => onSelectBus(r)}
                    className="bg-white rounded-xl border border-[#A7F3D0] hover:border-[#16845B] p-3 text-left transition-colors space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0E6848]">
                        {i === 0 ? 'NEXT · ' : ''}Route {r.routeNumber}
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${
                          r.isLive && !r.isStale
                            ? r.status === 'delayed'
                              ? 'text-[#C2410C]'
                              : 'text-[#16845B]'
                            : 'text-[#64748B]'
                        }`}
                      >
                        {r.isLive && !r.isStale && r.etaMinutes !== null
                          ? `${formatDuration(r.etaMinutes)}`
                          : 'Scheduled'}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#1F2937] truncate">
                      {r.busNumber} · {r.serviceName}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#475569] tabular-nums pt-0.5 border-t border-[#F1F5F9]">
                      <span>
                        Dep <strong className="font-mono text-[#1F2937]">{formatTime12h(r.expectedArrivalAtBoarding)}</strong>
                      </span>
                      <ArrowRight className="w-3 h-3 text-[#94A3B8] shrink-0" />
                      <span>
                        Arr <strong className="font-mono text-[#0E6848]">{formatTime12h(r.destinationArrivalTime)}</strong>
                      </span>
                    </div>
                  </button>
                ))}
            </div>
          </div>

          {results.map((item, idx) => {
            const passedBoarding = item.isLive && item.etaMinutes === null;
            const isNextBus = nextAvailable?.tripId === item.tripId && !passedBoarding;
            return (
              <button
                key={item.tripId}
                type="button"
                onClick={() => onSelectBus(item)}
                className={`w-full text-left bg-white rounded-2xl border p-4 sm:p-5 transition-all space-y-4 ${
                  isNextBus
                    ? 'border-[#16845B] shadow-sm'
                    : 'border-[#E2E8F0] hover:border-[#16845B]/60 hover:shadow-sm'
                }`}
              >
                {/* Row 1: Service name + live/scheduled state */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-[#0E6848] shrink-0">
                        {item.routeNumber}
                      </span>
                      <span className="font-display text-base sm:text-lg font-bold text-[#1F2937] truncate">
                        {item.serviceName}
                      </span>
                      {isNextBus && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#0E6848]">
                          Next bus
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B] tabular-nums">
                      #{idx + 1} · {item.busType} · {item.busNumber} · {item.stopsBetween} stop{item.stopsBetween === 1 ? '' : 's'} · ₹{item.fareInr}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    {item.isLive && !item.isStale ? (
                      <span
                        className={`text-sm font-semibold flex items-center justify-end gap-1.5 whitespace-nowrap ${
                          item.status === 'delayed' ? 'text-[#C2410C]' : 'text-[#16845B]'
                        }`}
                      >
                        <Navigation className="w-4 h-4" />
                        {item.status === 'delayed' ? `LIVE · Delayed ${item.delayMinutes}m` : 'LIVE'}
                      </span>
                    ) : item.isLive && item.isStale ? (
                      <span className="text-sm font-semibold text-[#64748B] whitespace-nowrap">
                        LAST KNOWN
                      </span>
                    ) : (
                      <span className="text-sm font-semibold text-[#475569] flex items-center justify-end gap-1.5 whitespace-nowrap">
                        <Clock className="w-4 h-4" />
                        SCHEDULED
                      </span>
                    )}
                    <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                      {item.isLive
                        ? `Updated ${formatLastUpdated(item.lastUpdated, serverTime)}`
                        : 'Timetable departure'}
                    </p>
                  </div>
                </div>

                {/* Row 2: Exact Departure Time + Arrival Time + Remaining ETA */}
                <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#F1F5F9] tabular-nums">
                  <div>
                    <div className="text-xs text-[#64748B]">Departure ({fromStopName})</div>
                    <div className="font-mono text-base sm:text-lg font-semibold text-[#1F2937] mt-0.5">
                      {formatTime12h(item.expectedArrivalAtBoarding)}
                    </div>
                    {item.delayMinutes > 0 && (
                      <div className="text-[11px] font-mono text-[#64748B] line-through">
                        {formatTime12h(item.departureTime)}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="text-xs text-[#64748B]">Arrival ({toStopName})</div>
                    <div className="font-mono text-base sm:text-lg font-semibold text-[#0E6848] mt-0.5">
                      {formatTime12h(item.destinationArrivalTime)}
                    </div>
                    <div className="text-[11px] text-[#64748B]">Est. arrival</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-[#64748B]">Remaining &amp; ETA</div>
                    <div
                      className={`font-display text-base sm:text-lg font-bold mt-0.5 ${
                        passedBoarding
                          ? 'text-[#64748B]'
                          : item.isLive && !item.isStale
                            ? 'text-[#16845B]'
                            : 'text-[#1F2937]'
                      }`}
                    >
                      {passedBoarding
                        ? 'Passed stop'
                        : item.isLive && item.etaMinutes !== null
                          ? `${formatDuration(item.etaMinutes)}`
                          : 'On time'}
                    </div>
                    {!passedBoarding && item.isLive && item.distanceRemainingKm !== null && (
                      <div className="text-[11px] font-mono text-[#64748B]">
                        {formatKm(item.distanceRemainingKm)} left
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: Current location & CTA */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm pt-1">
                  <span className="flex items-center gap-1.5 text-[#475569] min-w-0 truncate">
                    <MapPin className="w-4 h-4 text-[#16845B] shrink-0" />
                    <span className="truncate">{item.currentLocationLabel}</span>
                  </span>
                  <span className="text-sm font-semibold text-[#16845B] flex items-center gap-1 whitespace-nowrap shrink-0">
                    Track live
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
