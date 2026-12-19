import { ArrowRight, ChevronDown, ChevronUp, Clock, MapPin, Navigation, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Bus, BusRoute, Stop, TransitSnapshot, Trip } from '../types/transit';
import { addMinutesToHHMM, formatTime12h } from '../utils/format';

interface VillageDeparture {
  tripId: string;
  routeId: string;
  routeNumber: string;
  busNumber: string;
  serviceName: string;
  destinationName: string;
  departureHHMM: string; // at this village
  arrivalHHMM: string; // at final destination
  status: Trip['status'];
  delayMinutes: number;
  stopsRemaining: number;
  isLive: boolean;
}

interface VillageRow {
  stop: Stop;
  departures: VillageDeparture[];
  routeCount: number;
  liveCount: number;
}

function buildVillageRows(snapshot: TransitSnapshot): VillageRow[] {
  const stopsMap = new Map<string, Stop>(snapshot.stops.map((s) => [s.id, s]));
  const busesMap = new Map<string, Bus>(snapshot.buses.map((b) => [b.id, b]));
  const activeRoutes = snapshot.routes.filter((r) => r.active);
  const tripsByRoute = new Map<string, Trip[]>();

  for (const trip of snapshot.trips) {
    if (trip.status === 'completed') continue;
    const list = tripsByRoute.get(trip.routeId) ?? [];
    list.push(trip);
    tripsByRoute.set(trip.routeId, list);
  }

  return snapshot.stops.map((stop) => {
    const departures: VillageDeparture[] = [];
    let routeCount = 0;

    for (const route of activeRoutes) {
      const idx = route.stops.findIndex((rs) => rs.stopId === stop.id);
      if (idx === -1 || idx === route.stops.length - 1) continue;
      routeCount += 1;

      const rs = route.stops[idx];
      const destStop = stopsMap.get(route.destinationStopId);
      const routeTrips = tripsByRoute.get(route.id) ?? [];

      for (const trip of routeTrips) {
        const bus = busesMap.get(trip.busId);
        if (!bus) continue;
        const isLive = trip.status === 'live' || trip.status === 'delayed';
        const depAtVillage = addMinutesToHHMM(trip.departureTime, rs.scheduledOffsetMin + trip.delayMinutes);
        departures.push({
          tripId: trip.id,
          routeId: route.id,
          routeNumber: route.routeNumber,
          busNumber: bus.registrationNumber,
          serviceName: bus.serviceName,
          destinationName: destStop?.name ?? route.destinationStopId,
          departureHHMM: depAtVillage,
          arrivalHHMM: trip.arrivalTime,
          status: trip.status,
          delayMinutes: trip.delayMinutes,
          stopsRemaining: route.stops.length - 1 - idx,
          isLive,
        });
      }
    }

    // Also include terminus arrivals for stops that are only final destinations
    if (departures.length === 0) {
      for (const route of activeRoutes) {
        const idx = route.stops.findIndex((rs) => rs.stopId === stop.id);
        if (idx === -1) continue;
        routeCount += 1;
        const originStop = stopsMap.get(route.originStopId);
        const routeTrips = tripsByRoute.get(route.id) ?? [];
        for (const trip of routeTrips) {
          const bus = busesMap.get(trip.busId);
          if (!bus) continue;
          departures.push({
            tripId: trip.id,
            routeId: route.id,
            routeNumber: route.routeNumber,
            busNumber: bus.registrationNumber,
            serviceName: bus.serviceName,
            destinationName: `From ${originStop?.name ?? 'Origin'}`,
            departureHHMM: trip.departureTime,
            arrivalHHMM: trip.arrivalTime,
            status: trip.status,
            delayMinutes: trip.delayMinutes,
            stopsRemaining: 0,
            isLive: trip.status === 'live' || trip.status === 'delayed',
          });
        }
      }
    }

    departures.sort((a, b) => {
      if (a.isLive !== b.isLive) return a.isLive ? -1 : 1;
      return a.departureHHMM.localeCompare(b.departureHHMM);
    });

    const liveCount = departures.filter((d) => d.isLive).length;
    return { stop, departures, routeCount, liveCount };
  });
}

interface VillageTimetablePanelProps {
  snapshot: TransitSnapshot;
  compact?: boolean;
  onViewAll?: () => void;
}

export function VillageTimetablePanel({
  snapshot,
  compact = false,
  onViewAll,
}: VillageTimetablePanelProps) {
  const [query, setQuery] = useState('');
  const [expandedStopId, setExpandedStopId] = useState<string | null>(
    compact ? null : snapshot.stops[0]?.id ?? null,
  );
  const [pairFrom, setPairFrom] = useState('stop-trichy-central');
  const [pairTo, setPairTo] = useState('stop-musiri');

  const rows = useMemo(() => buildVillageRows(snapshot), [snapshot]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? rows.filter(
          (r) =>
            r.stop.name.toLowerCase().includes(q) ||
            r.stop.villageCode.toLowerCase().includes(q) ||
            r.stop.district.toLowerCase().includes(q),
        )
      : rows;
    return compact ? list.slice(0, 6) : list;
  }, [rows, query, compact]);

  // Direct Village-to-Village Checker inside Admin Dashboard
  const pairMatches = useMemo(() => {
    if (!pairFrom || !pairTo || pairFrom === pairTo) return [];
    const busesMap = new Map<string, Bus>(snapshot.buses.map((b) => [b.id, b]));
    const results: {
      tripId: string;
      route: BusRoute;
      bus: Bus;
      departureAtFrom: string;
      arrivalAtTo: string;
      status: Trip['status'];
      delayMinutes: number;
    }[] = [];

    for (const route of snapshot.routes) {
      if (!route.active) continue;
      const fromIdx = route.stops.findIndex((s) => s.stopId === pairFrom);
      const toIdx = route.stops.findIndex((s) => s.stopId === pairTo);
      if (fromIdx === -1 || toIdx === -1 || fromIdx >= toIdx) continue;
      const fromRs = route.stops[fromIdx];
      const toRs = route.stops[toIdx];
      const trips = snapshot.trips.filter((t) => t.routeId === route.id && t.status !== 'completed');
      for (const trip of trips) {
        const bus = busesMap.get(trip.busId);
        if (!bus) continue;
        results.push({
          tripId: trip.id,
          route,
          bus,
          departureAtFrom: addMinutesToHHMM(trip.departureTime, fromRs.scheduledOffsetMin + trip.delayMinutes),
          arrivalAtTo: addMinutesToHHMM(trip.departureTime, toRs.scheduledOffsetMin + trip.delayMinutes),
          status: trip.status,
          delayMinutes: trip.delayMinutes,
        });
      }
    }

    return results.sort((a, b) => {
      const aLive = a.status === 'live' || a.status === 'delayed';
      const bLive = b.status === 'live' || b.status === 'delayed';
      if (aLive !== bLive) return aLive ? -1 : 1;
      return a.departureAtFrom.localeCompare(b.departureAtFrom);
    });
  }, [snapshot, pairFrom, pairTo]);

  const villagesWith5Plus = rows.filter((r) => r.departures.length >= 5).length;

  return (
    <div className="space-y-4">
      {!compact && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#1F2937]">
                Village Next Buses &amp; Timetables
              </h1>
              <p className="text-sm text-[#64748B]">
                Every village shows next available buses with departure and arrival times.
              </p>
            </div>
            <div className="text-xs font-medium text-[#0E6848] bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl px-3.5 py-2 tabular-nums">
              {villagesWith5Plus} / {rows.length} villages have 5+ buses
            </div>
          </div>

          {/* Admin Village-to-Village Checker */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
            <h2 className="font-display text-sm font-bold text-[#1F2937]">
              Check Buses Between Any Two Villages
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={pairFrom}
                onChange={(e) => setPairFrom(e.target.value)}
                aria-label="From village"
                className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#1F2937]"
              >
                {snapshot.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    From: {s.name} ({s.villageCode})
                  </option>
                ))}
              </select>
              <select
                value={pairTo}
                onChange={(e) => setPairTo(e.target.value)}
                aria-label="To village"
                className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#1F2937]"
              >
                {snapshot.stops.map((s) => (
                  <option key={s.id} value={s.id}>
                    To: {s.name} ({s.villageCode})
                  </option>
                ))}
              </select>
            </div>

            {pairMatches.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No direct route connects these two stops yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[#64748B] border-b border-[#E2E8F0]">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Route</th>
                      <th className="py-2 pr-3 font-medium">Bus</th>
                      <th className="py-2 pr-3 font-medium">Departure</th>
                      <th className="py-2 pr-3 font-medium">Arrival</th>
                      <th className="py-2 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
                    {pairMatches.map((m) => (
                      <tr key={m.tripId}>
                        <td className="py-2 pr-3 font-mono font-semibold text-[#0E6848]">
                          {m.route.routeNumber}
                        </td>
                        <td className="py-2 pr-3 text-[#1F2937] font-medium">
                          {m.bus.registrationNumber} · {m.bus.serviceName}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[#1F2937]">
                          {formatTime12h(m.departureAtFrom)}
                        </td>
                        <td className="py-2 pr-3 font-mono font-semibold text-[#0E6848]">
                          {formatTime12h(m.arrivalAtTo)}
                        </td>
                        <td className="py-2 text-right font-semibold">
                          <span
                            className={
                              m.status === 'live'
                                ? 'text-[#16845B]'
                                : m.status === 'delayed'
                                  ? 'text-[#C2410C]'
                                  : 'text-[#64748B]'
                            }
                          >
                            {m.status === 'delayed'
                              ? `Delayed ${m.delayMinutes}m`
                              : m.status === 'live'
                                ? 'Live'
                                : 'Scheduled'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Search Villages */}
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search village name, code, or district..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-white border border-[#E2E8F0] text-sm text-[#1F2937]"
            />
          </div>
        </>
      )}

      {compact && (
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#1F2937]">
              Next Available Buses by Village
            </h2>
            <p className="text-xs text-[#64748B] tabular-nums">
              {villagesWith5Plus} / {rows.length} villages have 5+ buses running daily
            </p>
          </div>
          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="min-h-[36px] px-3 rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#0E6848] text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              View all {rows.length}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
        {filteredRows.map(({ stop, departures, liveCount }) => {
          const nextBus = departures[0] ?? null;
          const isExpanded = !compact && expandedStopId === stop.id;
          return (
            <div key={stop.id} className="p-4">
              <button
                type="button"
                onClick={() => {
                  if (compact && onViewAll) {
                    onViewAll();
                    return;
                  }
                  setExpandedStopId(isExpanded ? null : stop.id);
                }}
                className="w-full text-left flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <MapPin className="w-4 h-4 text-[#16845B] shrink-0" />
                    <span className="font-display text-sm sm:text-[15px] font-bold text-[#1F2937]">
                      {stop.name}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#64748B]">
                      {stop.villageCode}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#0E6848] tabular-nums">
                      {departures.length} buses
                    </span>
                    {liveCount > 0 && (
                      <span className="text-[11px] font-semibold text-[#16845B] inline-flex items-center gap-1">
                        <Navigation className="w-3 h-3" />
                        {liveCount} live
                      </span>
                    )}
                  </div>
                  {nextBus ? (
                    <p className="text-xs text-[#475569] pl-6 tabular-nums">
                      Next bus: <strong className="font-mono text-[#0E6848]">Route {nextBus.routeNumber}</strong> to{' '}
                      <strong>{nextBus.destinationName}</strong> · Dep{' '}
                      <strong className="font-mono text-[#1F2937]">{formatTime12h(nextBus.departureHHMM)}</strong> · Arr{' '}
                      <strong className="font-mono text-[#0E6848]">{formatTime12h(nextBus.arrivalHHMM)}</strong>
                    </p>
                  ) : (
                    <p className="text-xs text-[#64748B] pl-6">No active trips scheduled yet.</p>
                  )}
                </div>

                {!compact && (
                  <span className="text-xs font-medium text-[#16845B] inline-flex items-center gap-1 shrink-0">
                    {isExpanded ? 'Hide' : 'Timetable'}
                    {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </span>
                )}
              </button>

              {isExpanded && departures.length > 0 && (
                <div className="mt-3 pt-3 border-t border-[#F1F5F9] overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-[#64748B] border-b border-[#F1F5F9]">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Route</th>
                        <th className="py-2 pr-3 font-medium">Bus</th>
                        <th className="py-2 pr-3 font-medium">Destination</th>
                        <th className="py-2 pr-3 font-medium">Departure</th>
                        <th className="py-2 pr-3 font-medium">Arrival</th>
                        <th className="py-2 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F8FAFC] tabular-nums">
                      {departures.slice(0, 12).map((d) => (
                        <tr key={d.tripId}>
                          <td className="py-2 pr-3 font-mono font-semibold text-[#0E6848]">
                            {d.routeNumber}
                          </td>
                          <td className="py-2 pr-3 text-[#1F2937] font-medium whitespace-nowrap">
                            {d.busNumber}
                          </td>
                          <td className="py-2 pr-3 text-[#475569]">{d.destinationName}</td>
                          <td className="py-2 pr-3 font-mono text-[#1F2937] whitespace-nowrap">
                            {formatTime12h(d.departureHHMM)}
                          </td>
                          <td className="py-2 pr-3 font-mono font-semibold text-[#0E6848] whitespace-nowrap">
                            {formatTime12h(d.arrivalHHMM)}
                          </td>
                          <td className="py-2 text-right font-semibold whitespace-nowrap">
                            <span
                              className={
                                d.status === 'live'
                                  ? 'text-[#16845B]'
                                  : d.status === 'delayed'
                                    ? 'text-[#C2410C]'
                                    : 'text-[#64748B]'
                              }
                            >
                              {d.status === 'delayed'
                                ? `Delayed ${d.delayMinutes}m`
                                : d.status === 'live'
                                  ? 'Live'
                                  : (
                                    <span className="inline-flex items-center gap-1">
                                      <Clock className="w-3 h-3" />
                                      Scheduled
                                    </span>
                                  )}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {departures.length > 12 && (
                    <p className="text-[11px] text-[#64748B] pt-2">
                      Showing next 12 of {departures.length} buses serving {stop.name}.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
