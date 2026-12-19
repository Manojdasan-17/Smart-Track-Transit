import { ArrowLeftRight, ArrowRight, ChevronDown, ChevronUp, Ruler, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Stop, TransitSnapshot } from '../types/transit';
import {
  estimateVillageDistance,
  formatDuration,
  formatKm,
  formatTime12h,
  haversineKm,
  isGpsStale,
} from '../utils/format';

interface RoutesDirectoryProps {
  snapshot: TransitSnapshot;
  onSelectRoute: (fromStopId: string, toStopId: string) => void;
}

export function RoutesDirectory({ snapshot, onSelectRoute }: RoutesDirectoryProps) {
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [expandedRouteId, setExpandedRouteId] = useState<string | null>(null);

  const [calcFromId, setCalcFromId] = useState(snapshot.stops[0]?.id ?? '');
  const [calcToId, setCalcToId] = useState(snapshot.stops[1]?.id ?? '');

  const stopsMap = useMemo(() => new Map<string, Stop>(snapshot.stops.map((s) => [s.id, s])), [snapshot.stops]);

  const calcResult = useMemo(() => {
    const a = stopsMap.get(calcFromId);
    const b = stopsMap.get(calcToId);
    if (!a || !b || a.id === b.id) return null;
    return estimateVillageDistance(a, b, snapshot.routes);
  }, [calcFromId, calcToId, stopsMap, snapshot.routes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snapshot.routes.filter((r) => {
      if (!r.active) return false;
      if (typeFilter !== 'all' && r.busType !== typeFilter) return false;
      if (!q) return true;
      const stopNames = r.stops.map((s) => stopsMap.get(s.stopId)?.name.toLowerCase() ?? '').join(' ');
      return (
        r.routeNumber.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        stopNames.includes(q)
      );
    });
  }, [snapshot.routes, stopsMap, query, typeFilter]);

  const types = ['all', 'Rural Express', 'Town', 'Limited Stop', 'Ordinary'];

  return (
    <div className="space-y-6 pb-8">
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-[#1F2937]">
          Bus Routes &amp; Village Distances
        </h1>
        <p className="text-sm text-[#64748B]">
          Calculate exact distance and travel time between villages, or inspect stop-by-stop km on any route.
        </p>
      </div>

      {/* Village-to-Village Distance & Time Calculator */}
      <section className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Ruler className="w-4 h-4 text-[#16845B]" />
          <h2 className="font-display text-sm sm:text-base font-bold text-[#1F2937]">
            Village Distance &amp; ETA Calculator
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <select
            value={calcFromId}
            onChange={(e) => setCalcFromId(e.target.value)}
            aria-label="Starting village"
            className="md:col-span-5 min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-medium text-[#1F2937]"
          >
            {snapshot.stops.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.villageCode})</option>
            ))}
          </select>

          <div className="md:col-span-2 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setCalcFromId(calcToId);
                setCalcToId(calcFromId);
              }}
              aria-label="Swap villages"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-[#E2E8F0] hover:border-[#16845B]/50 flex items-center justify-center text-[#16845B] bg-white"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          <select
            value={calcToId}
            onChange={(e) => setCalcToId(e.target.value)}
            aria-label="Destination village"
            className="md:col-span-5 min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-medium text-[#1F2937]"
          >
            {snapshot.stops.map((s) => (
              <option key={s.id} value={s.id}>{s.name} ({s.villageCode})</option>
            ))}
          </select>
        </div>

        {calcResult ? (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#F1F5F9]">
            <div className="flex flex-wrap items-center gap-6 tabular-nums">
              <div>
                <div className="text-xs text-[#64748B]">Total distance</div>
                <div className="font-display text-xl font-bold text-[#0E6848]">
                  {formatKm(calcResult.distanceKm)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B]">Est. bus travel time</div>
                <div className="font-display text-xl font-bold text-[#1F2937]">
                  ~{formatDuration(calcResult.estimatedMin)}
                </div>
              </div>
              <div className="text-xs text-[#64748B]">
                {calcResult.hasDirectRoute
                  ? `Direct bus available (Route ${calcResult.routeNumber})`
                  : calcResult.routeNumber
                    ? `Return direction of Route ${calcResult.routeNumber}`
                    : 'Estimated road distance'}
              </div>
            </div>

            {calcResult.hasDirectRoute && (
              <button
                type="button"
                onClick={() => onSelectRoute(calcFromId, calcToId)}
                className="min-h-[40px] px-4 rounded-xl bg-[#16845B] hover:bg-[#0E6848] text-white text-xs sm:text-sm font-semibold flex items-center gap-1.5"
              >
                Search Buses
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          <p className="text-xs text-[#64748B] pt-1">
            Select two different villages to calculate distance and travel time.
          </p>
        )}
      </section>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search route number or village stop..."
            className="w-full min-h-[48px] pl-10 pr-4 bg-white border border-[#E2E8F0] rounded-xl text-sm text-[#1F2937] placeholder:text-[#64748B] focus:outline-none focus:border-[#16845B]"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#E2E8F0]/60 rounded-xl overflow-x-auto">
          {types.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                typeFilter === t
                  ? 'bg-white text-[#0E6848] shadow-sm'
                  : 'text-[#475569] hover:text-[#1F2937]'
              }`}
            >
              {t === 'all' ? 'All types' : t}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center text-sm text-[#64748B]">
          No bus routes match your filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((route) => {
            const origin = stopsMap.get(route.originStopId);
            const dest = stopsMap.get(route.destinationStopId);
            const isExpanded = expandedRouteId === route.id;
            const liveCount = snapshot.trips.filter(
              (t) =>
                t.routeId === route.id &&
                (t.status === 'live' || t.status === 'delayed') &&
                !isGpsStale(t.lastUpdated, snapshot.serverTime),
            ).length;

            // Compute stop-to-stop km & min breakdown
            let cumKm = 0;
            const stopRows = route.stops.map((rs, idx) => {
              const stop = stopsMap.get(rs.stopId);
              const prevRs = idx > 0 ? route.stops[idx - 1] : undefined;
              const prevStop = prevRs ? stopsMap.get(prevRs.stopId) : undefined;
              let segKm = 0;
              if (idx > 0) {
                if (rs.distanceFromStartKm > cumKm) {
                  segKm = rs.distanceFromStartKm - cumKm;
                  cumKm = rs.distanceFromStartKm;
                } else if (stop && prevStop) {
                  segKm = Math.max(0.5, haversineKm(prevStop.lat, prevStop.lng, stop.lat, stop.lng) * 1.18);
                  cumKm += segKm;
                }
              }
              const segMin =
                idx === 0
                  ? 0
                  : prevRs && rs.scheduledOffsetMin > prevRs.scheduledOffsetMin
                    ? rs.scheduledOffsetMin - prevRs.scheduledOffsetMin
                    : Math.max(1, Math.round((segKm / 30) * 60));

              return {
                stopId: rs.stopId,
                name: stop?.name ?? rs.stopId,
                segKm: Math.round(segKm * 10) / 10,
                cumKm: Math.round(cumKm * 10) / 10,
                segMin: Math.round(segMin),
                offsetMin: Math.round(rs.scheduledOffsetMin),
              };
            });

            return (
              <div
                key={route.id}
                className="bg-white rounded-2xl border border-[#E2E8F0] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#64748B] tabular-nums">
                        <span className="font-mono font-semibold text-[#0E6848]">
                          Route {route.routeNumber}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span>{route.busType}</span>
                        {liveCount > 0 && (
                          <>
                            <span className="mx-1.5">·</span>
                            <span className="font-semibold text-[#16845B]">
                              {liveCount} live now
                            </span>
                          </>
                        )}
                      </div>
                      <h2 className="font-display text-base font-bold text-[#1F2937] mt-1">
                        {origin?.name} → {dest?.name}
                      </h2>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-mono text-sm font-semibold text-[#0E6848]">
                        {formatKm(route.totalDistanceKm)}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        ~{formatDuration(route.estimatedDurationMin)}
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-[#475569] leading-relaxed">
                    {route.stops.map((s) => stopsMap.get(s.stopId)?.name).filter(Boolean).join(' · ')}
                  </p>

                  <button
                    type="button"
                    onClick={() => setExpandedRouteId(isExpanded ? null : route.id)}
                    className="text-xs font-semibold text-[#0E6848] hover:underline flex items-center gap-1 pt-0.5"
                  >
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    {isExpanded ? 'Hide stop-by-stop distances' : 'View stop-by-stop distances & times'}
                  </button>

                  {isExpanded && (
                    <div className="mt-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] overflow-x-auto">
                      <table className="w-full text-xs tabular-nums">
                        <thead>
                          <tr className="text-left text-[#64748B] border-b border-[#E2E8F0]">
                            <th className="py-2 px-3 font-medium">Village Stop</th>
                            <th className="py-2 px-2 font-medium text-right">From Prev</th>
                            <th className="py-2 px-2 font-medium text-right">Total km</th>
                            <th className="py-2 px-3 font-medium text-right">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]/60">
                          {stopRows.map((row, idx) => (
                            <tr key={`${row.stopId}-${idx}`}>
                              <td className="py-2 px-3 font-medium text-[#1F2937]">
                                {idx + 1}. {row.name}
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-[#64748B]">
                                {idx === 0 ? 'Start' : `+${row.segKm.toFixed(1)} km`}
                              </td>
                              <td className="py-2 px-2 text-right font-mono font-semibold text-[#0E6848]">
                                {row.cumKm.toFixed(1)} km
                              </td>
                              <td className="py-2 px-3 text-right text-[#475569] whitespace-nowrap">
                                {idx === 0 ? '0 min' : `+${row.segMin}m (${row.offsetMin}m)`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B] tabular-nums">
                  <span>
                    {formatTime12h(route.firstDeparture)} – {formatTime12h(route.lastDeparture)} · Every {route.frequencyMin} min
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectRoute(route.originStopId, route.destinationStopId)}
                    className="min-h-[38px] text-sm font-semibold text-[#16845B] hover:underline flex items-center gap-1 whitespace-nowrap"
                  >
                    View buses
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
