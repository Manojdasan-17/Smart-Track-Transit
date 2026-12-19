import type { BusRoute, Stop, Trip } from '../types/transit';

export const STALE_GPS_MS = 90_000;
const ROAD_DISTANCE_FACTOR = 1.18;
const DEFAULT_AVG_SPEED_KMH = 30;

export function isGpsStale(lastUpdated: number, now = Date.now()): boolean {
  return !lastUpdated || now - lastUpdated > STALE_GPS_MS;
}

export function formatLastUpdated(lastUpdated: number, now = Date.now()): string {
  if (!lastUpdated) return 'No signal yet';
  const diffSec = Math.max(0, Math.round((now - lastUpdated) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec} sec ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin} min ago`;
  const diffHr = Math.round(diffMin / 60);
  return `${diffHr} hr ago`;
}

export function formatTime12h(hhmm: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '—';
  const rounded = Math.max(0, Math.round(minutes));
  if (rounded === 0) return 'Arriving';
  if (rounded < 60) return `${rounded} min`;
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`;
}

export function formatKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '—';
  return `${(Math.max(0, km)).toFixed(1)} km`;
}

export function addMinutesToHHMM(hhmm: string, minutesToAdd: number): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm;
  const [hStr, mStr] = hhmm.split(':');
  const total = ((Number(hStr) * 60 + Number(mStr) + Math.round(minutesToAdd)) % 1440 + 1440) % 1440;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateVillageDistance(
  fromStop: Stop,
  toStop: Stop,
  routes: BusRoute[],
): { distanceKm: number; estimatedMin: number; hasDirectRoute: boolean; routeNumber?: string } {
  // Prefer actual route distance if a direct active route connects these two villages
  for (const r of routes) {
    if (!r.active) continue;
    const fIdx = r.stops.findIndex((s) => s.stopId === fromStop.id);
    const tIdx = r.stops.findIndex((s) => s.stopId === toStop.id);
    if (fIdx >= 0 && tIdx >= 0 && fIdx < tIdx) {
      const dist = Math.max(0.5, r.stops[tIdx].distanceFromStartKm - r.stops[fIdx].distanceFromStartKm);
      const mins = Math.max(2, r.stops[tIdx].scheduledOffsetMin - r.stops[fIdx].scheduledOffsetMin);
      return {
        distanceKm: Math.round(dist * 10) / 10,
        estimatedMin: Math.round(mins),
        hasDirectRoute: true,
        routeNumber: r.routeNumber,
      };
    }
  }

  // Reverse direction on a direct route
  for (const r of routes) {
    if (!r.active) continue;
    const fIdx = r.stops.findIndex((s) => s.stopId === fromStop.id);
    const tIdx = r.stops.findIndex((s) => s.stopId === toStop.id);
    if (fIdx >= 0 && tIdx >= 0 && tIdx < fIdx) {
      const dist = Math.max(0.5, r.stops[fIdx].distanceFromStartKm - r.stops[tIdx].distanceFromStartKm);
      const mins = Math.max(2, r.stops[fIdx].scheduledOffsetMin - r.stops[tIdx].scheduledOffsetMin);
      return {
        distanceKm: Math.round(dist * 10) / 10,
        estimatedMin: Math.round(mins),
        hasDirectRoute: false,
        routeNumber: r.routeNumber,
      };
    }
  }

  // Fallback to road-adjusted Haversine distance
  const rawKm = haversineKm(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng);
  const roadKm = Math.round(rawKm * ROAD_DISTANCE_FACTOR * 10) / 10;
  const estMin = Math.max(2, Math.round((roadKm / DEFAULT_AVG_SPEED_KMH) * 60));
  return { distanceKm: roadKm, estimatedMin: estMin, hasDirectRoute: false };
}

export interface PerStopMetric {
  stopId: string;
  stopName: string;
  segmentDistanceKm: number;
  segmentDurationMin: number;
  cumulativeDistanceKm: number;
  remainingDistanceKm: number;
  remainingMinutes: number;
  estimatedArrivalHHMM: string;
  isPassed: boolean;
  isCurrent: boolean;
}

export function calculateTripMetrics(
  route: BusRoute,
  trip: Trip,
  stopsMap: Map<string, Stop>,
  boardingStopId: string,
  destinationStopId: string,
  serverTime = Date.now(),
) {
  const isLive = trip.status === 'live' || trip.status === 'delayed';
  const liveSpeedKmh = Math.max(18, trip.speedKmh || DEFAULT_AVG_SPEED_KMH);

  // Build reliable cumulative km per stop (use route data, fallback to road-adjusted Haversine)
  const cumulativeKmByIdx: number[] = [];
  let runningKm = 0;
  trip.stopEvents.forEach((ev, idx) => {
    if (idx === 0) {
      cumulativeKmByIdx.push(0);
      return;
    }
    const prevEv = trip.stopEvents[idx - 1];
    const fromRoute = ev.distanceFromStartKm;
    if (Number.isFinite(fromRoute) && fromRoute > runningKm) {
      runningKm = fromRoute;
    } else {
      const a = stopsMap.get(prevEv.stopId);
      const b = stopsMap.get(ev.stopId);
      const seg = a && b ? Math.max(0.5, haversineKm(a.lat, a.lng, b.lat, b.lng) * ROAD_DISTANCE_FACTOR) : 4;
      runningKm = Math.round((runningKm + seg) * 10) / 10;
    }
    cumulativeKmByIdx.push(Math.round(runningKm * 10) / 10);
  });

  const totalRouteKm =
    cumulativeKmByIdx[cumulativeKmByIdx.length - 1] || route.totalDistanceKm || 0;
  const coveredKm = isLive
    ? Math.round(Math.max(0, Math.min(totalRouteKm, totalRouteKm * trip.routeProgress)) * 10) / 10
    : 0;
  const remainingRouteKm = Math.round(Math.max(0, totalRouteKm - coveredKm) * 10) / 10;
  const remainingRouteMin = isLive
    ? Math.max(0, Math.round((remainingRouteKm / liveSpeedKmh) * 60))
    : route.estimatedDurationMin;
  const progressPct = totalRouteKm > 0 ? Math.min(100, Math.max(0, (coveredKm / totalRouteKm) * 100)) : 0;

  const nowDate = new Date(serverTime);
  const nowHHMM = `${String(nowDate.getHours()).padStart(2, '0')}:${String(nowDate.getMinutes()).padStart(2, '0')}`;
  const maxIdx = Math.max(1, trip.stopEvents.length - 1);
  const tripStopFloat = trip.routeProgress * maxIdx;

  const perStop: PerStopMetric[] = trip.stopEvents.map((ev, idx) => {
    const cumKm = cumulativeKmByIdx[idx] ?? 0;
    const prevCumKm = idx > 0 ? cumulativeKmByIdx[idx - 1] ?? 0 : 0;
    const segKm = Math.round(Math.max(0, cumKm - prevCumKm) * 10) / 10;
    const routeStop = route.stops[idx];
    const prevRouteStop = idx > 0 ? route.stops[idx - 1] : undefined;
    const segMin =
      idx === 0
        ? 0
        : routeStop && prevRouteStop && routeStop.scheduledOffsetMin > prevRouteStop.scheduledOffsetMin
          ? Math.round(routeStop.scheduledOffsetMin - prevRouteStop.scheduledOffsetMin)
          : Math.max(1, Math.round((segKm / DEFAULT_AVG_SPEED_KMH) * 60));

    const isPassed = ev.status === 'passed' || (isLive && tripStopFloat > idx + 0.12);
    const isCurrent = ev.status === 'current' || (isLive && Math.abs(tripStopFloat - idx) <= 0.12);
    const remKm = isPassed || isCurrent ? 0 : Math.round(Math.max(0, cumKm - coveredKm) * 10) / 10;
    const remMin = isPassed || isCurrent
      ? 0
      : isLive
        ? Math.max(1, Math.round((remKm / liveSpeedKmh) * 60 + trip.delayMinutes * 0.15))
        : routeStop?.scheduledOffsetMin ?? Math.round((cumKm / DEFAULT_AVG_SPEED_KMH) * 60);

    const etaClock = ev.actualTime
      ? ev.actualTime
      : isLive && !isPassed && !isCurrent
        ? addMinutesToHHMM(nowHHMM, remMin)
        : addMinutesToHHMM(ev.scheduledTime, trip.delayMinutes);

    return {
      stopId: ev.stopId,
      stopName: ev.stopName,
      segmentDistanceKm: segKm,
      segmentDurationMin: segMin,
      cumulativeDistanceKm: cumKm,
      remainingDistanceKm: remKm,
      remainingMinutes: remMin,
      estimatedArrivalHHMM: etaClock,
      isPassed,
      isCurrent,
    };
  });

  const boardingIdx = Math.max(0, trip.stopEvents.findIndex((e) => e.stopId === boardingStopId));
  const destIdx = Math.max(boardingIdx, trip.stopEvents.findIndex((e) => e.stopId === destinationStopId));
  const boardingMetric = perStop[boardingIdx];
  const destMetric = perStop[destIdx];
  const journeyTotalKm = Math.round(
    Math.max(0, (destMetric?.cumulativeDistanceKm ?? totalRouteKm) - (boardingMetric?.cumulativeDistanceKm ?? 0)) * 10,
  ) / 10;
  const journeyTotalMin = Math.max(
    0,
    perStop.slice(boardingIdx + 1, destIdx + 1).reduce((sum, s) => sum + s.segmentDurationMin, 0),
  );

  return {
    totalRouteKm,
    coveredKm,
    remainingRouteKm,
    remainingRouteMin,
    progressPct,
    boardingIdx,
    destIdx,
    journeyTotalKm,
    journeyTotalMin,
    boardingMetric,
    destMetric,
    perStop,
    avgSpeedKmh: liveSpeedKmh,
  };
}

export function buildFriendlyAlertMessage(params: {
  busLabel: string;
  stopName: string;
  status: 'approaching' | 'arrived' | 'passed' | 'delayed' | 'next';
  etaMinutes?: number | null;
  nextTime?: string;
}): string {
  const { stopName, status, etaMinutes, nextTime } = params;
  switch (status) {
    case 'approaching':
      if (etaMinutes && etaMinutes <= 10) {
        return `Your bus will arrive at ${stopName} in approximately ${etaMinutes} minute${etaMinutes === 1 ? '' : 's'}.`;
      }
      return `Your bus is approaching ${stopName}.`;
    case 'arrived':
      return `Your bus has reached ${stopName}.`;
    case 'passed':
      return `Your bus has passed ${stopName}.`;
    case 'delayed':
      return `Your scheduled bus is delayed. Check live arrival time.`;
    case 'next':
      return nextTime ? `Your next bus is available at ${formatTime12h(nextTime)}.` : 'Next bus schedule updated.';
  }
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = typeof data?.error === 'string' ? data.error : 'Something went wrong. Please try again.';
    throw new Error(errMsg);
  }
  return data as T;
}
