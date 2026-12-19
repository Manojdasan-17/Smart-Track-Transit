import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Clock,
  LocateFixed,
  Navigation,
  Search,
  Star,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { FavoriteRoute } from '../hooks/useFavoriteRoutes';
import type { BusRoute, SearchResult, ServiceAlert, Stop, TransitSnapshot } from '../types/transit';
import { apiRequest, formatLastUpdated, formatTime12h, isGpsStale } from '../utils/format';
import { SearchableStopSelect } from './SearchableStopSelect';

interface PassengerHomeProps {
  snapshot: TransitSnapshot;
  fromStopId: string;
  toStopId: string;
  favorites?: FavoriteRoute[];
  onRemoveFavorite?: (fromId: string, toId: string) => void;
  onFromChange: (id: string) => void;
  onToChange: (id: string) => void;
  onSwap: () => void;
  onSearch: (from: string, to: string) => void;
  onOpenTrip: (tripId: string, fromStopId?: string, toStopId?: string) => void;
  searching: boolean;
  searchError: string | null;
}

export function PassengerHome({
  snapshot,
  fromStopId,
  toStopId,
  favorites = [],
  onRemoveFavorite,
  onFromChange,
  onToChange,
  onSwap,
  onSearch,
  onOpenTrip,
  searching,
  searchError,
}: PassengerHomeProps) {
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);
  const [nearbyBuses, setNearbyBuses] = useState<(SearchResult & { distanceFromUserKm: number })[] | null>(null);

  const stopsMap = new Map<string, Stop>(snapshot.stops.map((s) => [s.id, s]));
  const routesMap = new Map<string, BusRoute>(snapshot.routes.map((r) => [r.id, r]));
  const busesMap = new Map(snapshot.buses.map((b) => [b.id, b]));

  const activeAlerts: ServiceAlert[] = snapshot.alerts.filter((a) => a.active);
  const popularRoutes = snapshot.routes.filter((r) => r.active && r.popular).slice(0, 6);

  const liveTrips = snapshot.trips.filter(
    (t) => (t.status === 'live' || t.status === 'delayed') && !isGpsStale(t.lastUpdated, snapshot.serverTime),
  );
  const nextScheduledTrip = snapshot.trips
    .filter((t) => t.status === 'scheduled')
    .sort((a, b) => a.departureTime.localeCompare(b.departureTime))[0];

  const handleFindNearby = async () => {
    setNearbyLoading(true);
    setNearbyError(null);

    const fetchWithCoords = async (lat: number, lng: number) => {
      const data = await apiRequest<{ buses: (SearchResult & { distanceFromUserKm: number })[] }>(
        `/api/nearby?lat=${lat}&lng=${lng}&radius=50`,
      );
      setNearbyBuses(data.buses);
    };

    if (!navigator.geolocation) {
      try {
        await fetchWithCoords(10.7995, 78.6889);
        setNearbyError('Location is not supported by this browser. Showing buses near Trichy Central.');
      } catch {
        setNearbyError('Unable to load nearby buses right now.');
      } finally {
        setNearbyLoading(false);
      }
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await fetchWithCoords(pos.coords.latitude, pos.coords.longitude);
        } catch (err) {
          setNearbyError(err instanceof Error ? err.message : 'Could not fetch nearby buses.');
        } finally {
          setNearbyLoading(false);
        }
      },
      async () => {
        // Friendly fallback near Trichy Central when permission is declined
        try {
          await fetchWithCoords(10.7995, 78.6889);
          setNearbyError('Location permission denied. Showing active buses around Trichy Central.');
        } catch {
          setNearbyError('Please enable location access to see nearby buses.');
        } finally {
          setNearbyLoading(false);
        }
      },
      { timeout: 6000, maximumAge: 60_000 },
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSearch(fromStopId, toStopId);
  };

  return (
    <div className="space-y-8 md:space-y-10 pb-8">
      {/* Clean, Distraction-Free Search Hero */}
      <section className="max-w-3xl mx-auto w-full space-y-5 pt-2">
        <div className="text-center space-y-2">
          <h1
            className="font-display text-[clamp(1.85rem,3.4vw,2.75rem)] font-bold tracking-tight text-[#1F2937] leading-[1.14]"
            style={{ textWrap: 'balance' }}
          >
            Your Village. Your Bus. Your Time.
          </h1>
          <p className="text-[15px] md:text-base text-[#475569] max-w-xl mx-auto leading-relaxed">
            Check live village bus locations, arrival times, and every upcoming stop without signing in.
          </p>
        </div>

        <div className="space-y-3">

          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm p-4 sm:p-5 space-y-3.5"
          >
            <div className="relative space-y-3">
              <SearchableStopSelect
                id="search-from-stop"
                label="From — Starting village or stop"
                placeholder="Select starting stop"
                stops={snapshot.stops}
                value={fromStopId}
                excludeId={toStopId}
                onChange={onFromChange}
                variant="origin"
              />

              <div className="flex justify-end -my-2 relative z-10 pr-2">
                <button
                  type="button"
                  onClick={onSwap}
                  className="min-h-[44px] min-w-[44px] rounded-full bg-white border border-[#E2E8F0] shadow-sm flex items-center justify-center text-[#16845B] hover:bg-[#F8FAFC] hover:border-[#16845B]/40 active:scale-95 transition-all"
                  title="Swap starting stop and destination"
                  aria-label="Swap starting stop and destination"
                >
                  <ArrowUpDown className="w-4 h-4" />
                </button>
              </div>

              <SearchableStopSelect
                id="search-to-stop"
                label="To — Destination village or stop"
                placeholder="Select destination"
                stops={snapshot.stops}
                value={toStopId}
                excludeId={fromStopId}
                onChange={onToChange}
                variant="destination"
              />
            </div>

            {searchError && (
              <p className="text-sm text-[#B91C1C] bg-[#FEF2F2] rounded-xl px-3.5 py-2.5">
                {searchError}
              </p>
            )}

            <button
              type="submit"
              disabled={searching}
              className="w-full min-h-[52px] rounded-xl bg-[#16845B] hover:bg-[#0E6848] active:scale-[0.99] text-white font-display font-semibold text-base flex items-center justify-center gap-2 transition-all disabled:opacity-60"
            >
              <Search className="w-5 h-5" />
              <span>{searching ? 'Finding Buses...' : 'Search Buses'}</span>
            </button>

            {favorites.length > 0 && (
              <div className="pt-2 border-t border-[#F1F5F9] space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#475569]">
                  <Star className="w-3.5 h-3.5 text-[#16845B] fill-[#16845B]" />
                  <span>Your saved routes</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {favorites.map((fav) => (
                    <div
                      key={`${fav.fromId}-${fav.toId}`}
                      className="inline-flex items-center rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onFromChange(fav.fromId);
                          onToChange(fav.toId);
                          onSearch(fav.fromId, fav.toId);
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-[#0E6848] hover:bg-[#D1FAE5] transition-colors whitespace-nowrap"
                      >
                        {fav.fromName} → {fav.toName}
                      </button>
                      {onRemoveFavorite && (
                        <button
                          type="button"
                          onClick={() => onRemoveFavorite(fav.fromId, fav.toId)}
                          aria-label={`Remove saved route ${fav.fromName} to ${fav.toName}`}
                          className="px-1.5 py-1.5 text-[#065F46]/70 hover:text-[#B91C1C] hover:bg-[#D1FAE5] transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-[#64748B]">
              <span>Quick routes:</span>
              <button
                type="button"
                onClick={() => {
                  onFromChange('stop-trichy-central');
                  onToChange('stop-musiri');
                  onSearch('stop-trichy-central', 'stop-musiri');
                }}
                className="font-medium text-[#16845B] hover:underline whitespace-nowrap"
              >
                Trichy → Musiri
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  onFromChange('stop-trichy-central');
                  onToChange('stop-manapparai');
                  onSearch('stop-trichy-central', 'stop-manapparai');
                }}
                className="font-medium text-[#16845B] hover:underline whitespace-nowrap"
              >
                Trichy → Manapparai
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  onFromChange('stop-trichy-central');
                  onToChange('stop-lalgudi');
                  onSearch('stop-trichy-central', 'stop-lalgudi');
                }}
                className="font-medium text-[#16845B] hover:underline whitespace-nowrap"
              >
                Trichy → Lalgudi
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  onFromChange('stop-srirangam');
                  onToChange('stop-trichy-central');
                  onSearch('stop-srirangam', 'stop-trichy-central');
                }}
                className="font-medium text-[#16845B] hover:underline whitespace-nowrap"
              >
                Srirangam → Central
              </button>
            </div>
          </form>

          <p className="text-xs text-center text-[#64748B] tabular-nums">
            {liveTrips.length} live bus{liveTrips.length === 1 ? '' : 'es'} running ·{' '}
            {snapshot.routes.filter((r) => r.active).length} active routes ·{' '}
            {snapshot.stops.length} stops across Tiruchirappalli
          </p>
        </div>
      </section>

      {/* Next Available Bus & Live Services */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-bold text-[#1F2937]">
              Running Live Now
            </h2>
            <button
              type="button"
              onClick={handleFindNearby}
              disabled={nearbyLoading}
              className="min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-medium text-[#16845B] hover:bg-[#16845B]/8 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <LocateFixed className="w-4 h-4" />
              <span>{nearbyLoading ? 'Locating...' : 'Nearby Buses'}</span>
            </button>
          </div>

          {nearbyError && (
            <p className="text-xs text-[#64748B] bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5">
              {nearbyError}
            </p>
          )}

          {nearbyBuses !== null ? (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
              <div className="px-4 py-3 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#64748B]">
                  {nearbyBuses.length} active bus{nearbyBuses.length === 1 ? '' : 'es'} near you
                </span>
                <button
                  type="button"
                  onClick={() => setNearbyBuses(null)}
                  className="text-xs font-medium text-[#16845B] hover:underline"
                >
                  Show all live
                </button>
              </div>
              {nearbyBuses.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#64748B]">
                  No active buses are sharing GPS nearby right now.
                </div>
              ) : (
                nearbyBuses.map((bus) => (
                  <button
                    key={bus.tripId}
                    type="button"
                    onClick={() => onOpenTrip(bus.tripId, bus.fromStopId, bus.toStopId)}
                    className="w-full p-4 text-left flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-mono font-semibold text-[#0E6848]">
                          {bus.routeNumber}
                        </span>
                        <span className="font-semibold text-[#1F2937] truncate">
                          {bus.serviceName}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] truncate">
                        {bus.currentLocationLabel} · {bus.distanceFromUserKm} km away
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-sm font-semibold text-[#16845B]">
                        {bus.isStale ? 'Last known' : 'Live'}
                      </div>
                      <div className="text-xs text-[#64748B]">
                        {formatLastUpdated(bus.lastUpdated, snapshot.serverTime)}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
              {liveTrips.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#64748B]">
                  No live trips right now. Use search above to view scheduled village buses.
                </div>
              ) : (
                liveTrips.map((trip) => {
                  const route = routesMap.get(trip.routeId);
                  const bus = busesMap.get(trip.busId);
                  if (!route || !bus) return null;
                  const stale = isGpsStale(trip.lastUpdated, snapshot.serverTime);
                  return (
                    <button
                      key={trip.id}
                      type="button"
                      onClick={() => onOpenTrip(trip.id, route.originStopId, route.destinationStopId)}
                      className="w-full min-h-[76px] p-4 text-left flex items-center justify-between gap-4 hover:bg-[#F8FAFC] transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-[#0E6848] shrink-0">
                            {route.routeNumber}
                          </span>
                          <span className="text-[15px] font-semibold text-[#1F2937] truncate">
                            {bus.serviceName}
                          </span>
                        </div>
                        <p className="text-sm text-[#475569] truncate">
                          {trip.currentLocationLabel}
                        </p>
                        <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span>Next: {trip.nextStopName}</span>
                          <span aria-hidden="true">·</span>
                          <span>Updated {formatLastUpdated(trip.lastUpdated, snapshot.serverTime)}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex flex-col items-end gap-1">
                        <span
                          className={`text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                            stale
                              ? 'text-[#64748B]'
                              : trip.status === 'delayed'
                                ? 'text-[#C2410C]'
                                : 'text-[#16845B]'
                          }`}
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          {stale ? 'Signal old' : trip.status === 'delayed' ? `Delayed ${trip.delayMinutes}m` : 'Live'}
                        </span>
                        <span className="text-xs text-[#64748B] flex items-center gap-1 whitespace-nowrap">
                          Track map
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Next Scheduled & Service Alerts */}
        <div className="lg:col-span-5 space-y-6">
          {nextScheduledTrip && (() => {
            const route = routesMap.get(nextScheduledTrip.routeId);
            const bus = busesMap.get(nextScheduledTrip.busId);
            const origin = route ? stopsMap.get(route.originStopId) : undefined;
            const dest = route ? stopsMap.get(route.destinationStopId) : undefined;
            if (!route || !bus) return null;
            return (
              <div className="space-y-3">
                <h2 className="font-display text-lg font-bold text-[#1F2937]">
                  Next Available Bus
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenTrip(nextScheduledTrip.id, route.originStopId, route.destinationStopId)}
                  className="w-full text-left bg-white rounded-2xl border border-[#E2E8F0] p-4 hover:border-[#16845B]/50 transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#64748B] font-medium">
                        Scheduled service · Route {route.routeNumber}
                      </div>
                      <div className="text-[15px] font-semibold text-[#1F2937] mt-0.5">
                        {origin?.name} → {dest?.name}
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-mono text-base font-semibold text-[#0E6848]">
                        {formatTime12h(nextScheduledTrip.departureTime)}
                      </div>
                      <div className="text-xs text-[#64748B]">Departure</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#64748B] pt-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{bus.serviceName} · Arrives ~{formatTime12h(nextScheduledTrip.arrivalTime)}</span>
                  </div>
                </button>
              </div>
            );
          })()}

          {activeAlerts.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-bold text-[#1F2937]">
                Service Updates
              </h2>
              <div className="bg-white rounded-2xl border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
                {activeAlerts.map((alert) => (
                  <div key={alert.id} className="p-4 flex items-start gap-3">
                    <AlertTriangle
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        alert.severity === 'delay'
                          ? 'text-[#C2410C]'
                          : alert.severity === 'warning'
                            ? 'text-[#B45309]'
                            : 'text-[#16845B]'
                      }`}
                    />
                    <div className="space-y-1 min-w-0">
                      <h3 className="text-sm font-semibold text-[#1F2937]">
                        {alert.title}
                      </h3>
                      <p className="text-sm text-[#475569] leading-relaxed">
                        {alert.message}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Popular Routes */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-lg font-bold text-[#1F2937]">
            Popular Routes
          </h2>
          <span className="text-xs text-[#64748B]">
            Tap a route to see upcoming buses
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {popularRoutes.map((route) => {
            const origin = stopsMap.get(route.originStopId);
            const dest = stopsMap.get(route.destinationStopId);
            const liveCount = snapshot.trips.filter(
              (t) =>
                t.routeId === route.id &&
                (t.status === 'live' || t.status === 'delayed') &&
                !isGpsStale(t.lastUpdated, snapshot.serverTime),
            ).length;

            return (
              <button
                key={route.id}
                type="button"
                onClick={() => {
                  onFromChange(route.originStopId);
                  onToChange(route.destinationStopId);
                  onSearch(route.originStopId, route.destinationStopId);
                }}
                className="text-left bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 hover:border-[#16845B]/55 hover:shadow-sm transition-all flex items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs text-[#64748B] tabular-nums">
                    <span className="font-mono font-semibold text-[#0E6848]">
                      Route {route.routeNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{route.busType}</span>
                    {liveCount > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#16845B]">
                          {liveCount} live now
                        </span>
                      </>
                    )}
                  </div>
                  <div className="text-[15px] font-semibold text-[#1F2937] truncate">
                    {origin?.name} → {dest?.name}
                  </div>
                  <div className="text-xs text-[#64748B] tabular-nums">
                    Every {route.frequencyMin} min · {route.totalDistanceKm} km · {route.stops.length} stops
                  </div>
                </div>
                <ArrowRight className="w-5 h-5 text-[#16845B] shrink-0" />
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
