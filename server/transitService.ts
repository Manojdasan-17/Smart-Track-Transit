import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AnalyticsSummary,
  Bus,
  BusRoute,
  Driver,
  SearchResult,
  ServiceAlert,
  Stop,
  TransitSnapshot,
  Trip,
} from '../src/types/transit';
import { MongoTransitAdapter, type CredentialRecord, type TransitDatabaseState } from './mongoDatabase';
import {
  CATALOG_VERSION,
  INITIAL_ALERTS,
  INITIAL_BUSES,
  INITIAL_DRIVERS,
  INITIAL_ROUTES,
  INITIAL_STOPS,
  addMinutesToHHMM,
  bearingDeg,
  buildStopEvents,
  createInitialTrips,
  formatCurrentHHMM,
  haversineKm,
  interpolateRoutePoint,
} from './initialTransitData';

export const STALE_GPS_THRESHOLD_MS = 90_000;

type PersistedState = TransitDatabaseState;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'transit-store.json');

export function hashSecret(secret: string): CredentialRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifySecret(secret: string, record: CredentialRecord): boolean {
  try {
    const derived = crypto.scryptSync(secret, record.salt, 64);
    const stored = Buffer.from(record.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  } catch {
    return false;
  }
}

export class TransitStore {
  private state: PersistedState;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private mongo = new MongoTransitAdapter();

  constructor() {
    this.state = this.loadState();
  }

  public async init(): Promise<void> {
    const connected = await this.mongo.connect();
    if (!connected) return;

    const remote = await this.mongo.loadAll();
    if (remote) {
      const hydrated = this.upgradeAndNormalizeState(remote);
      this.state = hydrated.state;
      if (hydrated.upgraded) {
        await this.mongo.syncAll(this.state);
      }
      console.log(
        `Loaded from MongoDB: ${this.state.stops.length} stops, ${this.state.routes.length} routes, ${this.state.buses.length} buses, ${this.state.drivers.length} drivers, ${this.state.trips.length} trips, ${this.state.alerts.length} alerts.`,
      );
      return;
    }

    // First run against an empty MongoDB database — migrate/seed all current data
    await this.mongo.syncAll(this.state);
    console.log(
      `Seeded MongoDB with ${this.state.stops.length} stops, ${this.state.routes.length} routes, ${this.state.buses.length} buses, ${this.state.drivers.length} drivers, ${this.state.trips.length} trips, ${this.state.alerts.length} alerts.`,
    );
  }

  public async close(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
      this.persistNow();
    }
    await this.mongo.close();
  }

  public getDatabaseStatus() {
    const mongoConnected = this.mongo.isConnected();
    return {
      mode: mongoConnected ? 'mongodb' : 'json-fallback',
      connected: mongoConnected,
      dbName: this.mongo.getDbName(),
      collections: {
        stops: this.state.stops.length,
        routes: this.state.routes.length,
        buses: this.state.buses.length,
        drivers: this.state.drivers.length,
        trips: this.state.trips.length,
        alerts: this.state.alerts.length,
      },
    };
  }

  private upgradeAndNormalizeState(parsed: PersistedState): { state: PersistedState; upgraded: boolean } {
    const now = Date.now();
    parsed.driverCredentials = parsed.driverCredentials || {};
    parsed.adminCredential = parsed.adminCredential || null;

    if ((parsed.catalogVersion ?? 1) < CATALOG_VERSION) {
      const stopMap = new Map(parsed.stops.map((s) => [s.id, s]));
      for (const s of INITIAL_STOPS) {
        stopMap.set(s.id, s);
      }
      parsed.stops = Array.from(stopMap.values());

      const officialRouteIds = new Set(INITIAL_ROUTES.map((r) => r.id));
      const customRoutes = parsed.routes.filter((r) => !officialRouteIds.has(r.id));
      parsed.routes = [...INITIAL_ROUTES, ...customRoutes];

      const busMap = new Map((parsed.buses || []).map((b) => [b.id, b]));
      for (const b of INITIAL_BUSES) {
        if (!busMap.has(b.id)) busMap.set(b.id, b);
      }
      parsed.buses = Array.from(busMap.values());

      const driverMap = new Map((parsed.drivers || []).map((d) => [d.id, d]));
      for (const d of INITIAL_DRIVERS) {
        if (!driverMap.has(d.id)) driverMap.set(d.id, d);
      }
      parsed.drivers = Array.from(driverMap.values());

      const refreshedStopsMap = new Map(parsed.stops.map((s) => [s.id, s]));
      const refreshedRoutesMap = new Map(parsed.routes.map((r) => [r.id, r]));
      const seedTrips = createInitialTrips(parsed.stops, parsed.routes, parsed.buses);
      const tripMap = new Map((parsed.trips || []).map((t) => [t.id, t]));
      for (const t of seedTrips) {
        if (!tripMap.has(t.id) || officialRouteIds.has(t.routeId)) {
          tripMap.set(t.id, t);
        }
      }
      parsed.trips = Array.from(tripMap.values()).map((t) => {
        const r = refreshedRoutesMap.get(t.routeId);
        if (!r) return t;
        const isLive = t.status === 'live' || t.status === 'delayed';
        const interp = interpolateRoutePoint(r, refreshedStopsMap, t.routeProgress);
        return {
          ...t,
          currentLat: isLive ? interp.lat : t.currentLat,
          currentLng: isLive ? interp.lng : t.currentLng,
          heading: isLive ? interp.heading : t.heading,
          currentLocationLabel: isLive ? interp.label : t.currentLocationLabel,
          nextStopName: interp.nextStopName,
          stopEvents: buildStopEvents(r, refreshedStopsMap, t.departureTime, t.routeProgress, isLive, t.delayMinutes),
          lastUpdated: isLive ? now : t.lastUpdated,
        };
      });

      const liveBusIds = new Set(
        parsed.trips.filter((t) => t.status === 'live' || t.status === 'delayed').map((t) => t.busId),
      );
      parsed.buses = parsed.buses.map((b) =>
        liveBusIds.has(b.id) ? { ...b, status: 'active' } : b,
      );

      parsed.catalogVersion = CATALOG_VERSION;
      return { state: parsed, upgraded: true };
    }

    parsed.trips = (parsed.trips || []).map((t) =>
      t.status === 'live' || t.status === 'delayed'
        ? { ...t, lastUpdated: now }
        : t,
    );
    return { state: parsed, upgraded: false };
  }

  private loadState(): PersistedState {
    try {
      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (Array.isArray(parsed.stops) && Array.isArray(parsed.routes) && parsed.stops.length > 0) {
          const { state, upgraded } = this.upgradeAndNormalizeState(parsed);
          if (upgraded) {
            this.state = state;
            this.persistNow();
          }
          return state;
        }
      }
    } catch {
      // Fallback to fresh seed data if file is missing or malformed
    }

    const stops = INITIAL_STOPS;
    const routes = INITIAL_ROUTES;
    const buses = INITIAL_BUSES;
    const drivers = INITIAL_DRIVERS;
    const trips = createInitialTrips(stops, routes, buses);
    const alerts = INITIAL_ALERTS;

    const initial: PersistedState = {
      catalogVersion: CATALOG_VERSION,
      stops,
      routes,
      buses,
      drivers,
      trips,
      alerts,
      adminCredential: null,
      driverCredentials: {},
    };
    this.state = initial;
    this.persistNow();
    return initial;
  }

  private schedulePersist(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 350);
  }

  private persistNow(): void {
    if (this.mongo.isConnected()) {
      void this.mongo.syncAll(this.state);
      return;
    }
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, STORE_PATH);
    } catch {
      // Non-fatal persistence error; keep in-memory state consistent
    }
  }

  private getStopsMap(): Map<string, Stop> {
    return new Map(this.state.stops.map((s) => [s.id, s]));
  }

  public getSnapshot(): TransitSnapshot {
    return {
      stops: this.state.stops,
      routes: this.state.routes,
      buses: this.state.buses,
      drivers: this.state.drivers.map((d) => ({
        ...d,
        hasPasscode: Boolean(this.state.driverCredentials[d.id]),
      })),
      trips: this.state.trips,
      alerts: this.state.alerts,
      serverTime: Date.now(),
    };
  }

  // --- Auth helpers ---
  public isAdminConfigured(): boolean {
    return Boolean(process.env.ADMIN_PASSCODE?.trim()) || this.state.adminCredential !== null;
  }

  public isUsingEnvAdminPasscode(): boolean {
    return Boolean(process.env.ADMIN_PASSCODE?.trim());
  }

  public claimAdminPassword(password: string): boolean {
    if (this.isAdminConfigured()) return false;
    this.state.adminCredential = hashSecret(password);
    this.persistNow();
    return true;
  }

  public verifyAdminPassword(password: string): boolean {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      const a = Buffer.from(password, 'utf8');
      const b = Buffer.from(envPass, 'utf8');
      if (a.length !== b.length) return false;
      return crypto.timingSafeEqual(a, b);
    }
    if (!this.state.adminCredential) return false;
    return verifySecret(password, this.state.adminCredential);
  }

  public driverHasPasscode(driverId: string): boolean {
    return Boolean(this.state.driverCredentials[driverId]);
  }

  public setDriverPasscode(driverId: string, passcode: string): boolean {
    const driver = this.state.drivers.find((d) => d.id === driverId);
    if (!driver) return false;
    this.state.driverCredentials[driverId] = hashSecret(passcode);
    driver.hasPasscode = true;
    this.persistNow();
    return true;
  }

  public verifyDriverPasscode(driverId: string, passcode: string): Driver | null {
    const driver = this.state.drivers.find((d) => d.id === driverId && d.active);
    if (!driver) return null;
    const cred = this.state.driverCredentials[driverId];
    if (!cred) return null;
    return verifySecret(passcode, cred) ? driver : null;
  }

  public findDriverById(driverId: string): Driver | undefined {
    return this.state.drivers.find((d) => d.id === driverId);
  }

  // --- Search ---
  public searchBuses(fromStopId: string, toStopId: string): SearchResult[] {
    if (!fromStopId || !toStopId || fromStopId === toStopId) return [];
    const stopsMap = this.getStopsMap();
    const busesMap = new Map(this.state.buses.map((b) => [b.id, b]));
    const now = Date.now();
    const results: SearchResult[] = [];

    for (const route of this.state.routes) {
      if (!route.active) continue;
      const fromIdx = route.stops.findIndex((s) => s.stopId === fromStopId);
      const toIdx = route.stops.findIndex((s) => s.stopId === toStopId);
      if (fromIdx === -1 || toIdx === -1 || fromIdx >= toIdx) continue;

      const fromRs = route.stops[fromIdx];
      const toRs = route.stops[toIdx];
      const fromStop = stopsMap.get(fromStopId);
      const toStop = stopsMap.get(toStopId);
      if (!fromStop || !toStop) continue;

      const routeTrips = this.state.trips.filter(
        (t) => t.routeId === route.id && t.status !== 'completed',
      );

      for (const trip of routeTrips) {
        const bus = busesMap.get(trip.busId);
        if (!bus) continue;

        const isLive = trip.status === 'live' || trip.status === 'delayed';
        const isStale = isLive && now - trip.lastUpdated > STALE_GPS_THRESHOLD_MS;

        const scheduledAtBoarding = addMinutesToHHMM(trip.departureTime, fromRs.scheduledOffsetMin);
        const expectedAtBoarding = addMinutesToHHMM(scheduledAtBoarding, trip.delayMinutes);
        const destArrival = addMinutesToHHMM(trip.departureTime, toRs.scheduledOffsetMin + trip.delayMinutes);

        let etaMinutes: number | null = null;
        let distanceRemainingKm: number | null = null;
        let remainingStopsCount = toIdx - fromIdx;

        if (isLive) {
          const maxIdx = Math.max(1, route.stops.length - 1);
          const tripStopFloat = trip.routeProgress * maxIdx;
          if (tripStopFloat <= fromIdx + 0.08) {
            // Approaching boarding stop
            const distToBoarding = Math.max(
              0,
              fromRs.distanceFromStartKm - route.totalDistanceKm * trip.routeProgress,
            );
            const approxSpeed = Math.max(20, trip.speedKmh || 30);
            distanceRemainingKm = Math.round(distToBoarding * 10) / 10;
            etaMinutes = Math.max(1, Math.round((distToBoarding / approxSpeed) * 60 + trip.delayMinutes * 0.2));
            remainingStopsCount = Math.max(0, Math.ceil(fromIdx - tripStopFloat));
          } else {
            // Passed boarding stop
            etaMinutes = null;
            distanceRemainingKm = 0;
            remainingStopsCount = 0;
          }
        }

        const segDist = Math.max(1, toRs.distanceFromStartKm - fromRs.distanceFromStartKm);
        const fareInr = Math.max(route.fareBaseInr, Math.round(route.fareBaseInr + segDist * 0.85));

        results.push({
          tripId: trip.id,
          busId: bus.id,
          busNumber: bus.registrationNumber,
          serviceName: bus.serviceName,
          busType: bus.busType,
          routeId: route.id,
          routeNumber: route.routeNumber,
          routeName: route.name,
          fromStopId,
          fromStopName: fromStop.name,
          toStopId,
          toStopName: toStop.name,
          departureTime: scheduledAtBoarding,
          expectedArrivalAtBoarding: expectedAtBoarding,
          destinationArrivalTime: destArrival,
          etaMinutes,
          distanceRemainingKm,
          remainingStopsCount,
          isLive,
          isStale,
          status: trip.status,
          delayMinutes: trip.delayMinutes,
          currentLocationLabel: trip.currentLocationLabel,
          lastUpdated: trip.lastUpdated,
          currentLat: trip.currentLat,
          currentLng: trip.currentLng,
          stopsBetween: toIdx - fromIdx,
          fareInr,
        });
      }
    }

    return results.sort((a, b) => {
      // Live buses that have not passed boarding stop come first
      const aScore = a.isLive && !a.isStale && a.etaMinutes !== null ? 0 : a.isLive ? 1 : 2;
      const bScore = b.isLive && !b.isStale && b.etaMinutes !== null ? 0 : b.isLive ? 1 : 2;
      if (aScore !== bScore) return aScore - bScore;
      if (a.etaMinutes !== null && b.etaMinutes !== null) return a.etaMinutes - b.etaMinutes;
      return a.expectedArrivalAtBoarding.localeCompare(b.expectedArrivalAtBoarding);
    });
  }

  public getNearbyBuses(lat: number, lng: number, radiusKm = 25): (SearchResult & { distanceFromUserKm: number })[] {
    const busesMap = new Map(this.state.buses.map((b) => [b.id, b]));
    const routesMap = new Map(this.state.routes.map((r) => [r.id, r]));
    const stopsMap = this.getStopsMap();
    const now = Date.now();

    return this.state.trips
      .filter((t) => t.status === 'live' || t.status === 'delayed')
      .map((trip) => {
        const bus = busesMap.get(trip.busId);
        const route = routesMap.get(trip.routeId);
        if (!bus || !route) return null;
        const origin = stopsMap.get(route.originStopId);
        const dest = stopsMap.get(route.destinationStopId);
        const dist = haversineKm(lat, lng, trip.currentLat, trip.currentLng);
        if (dist > radiusKm) return null;
        const eta = Math.max(1, Math.round((dist / Math.max(20, trip.speedKmh || 30)) * 60));
        return {
          tripId: trip.id,
          busId: bus.id,
          busNumber: bus.registrationNumber,
          serviceName: bus.serviceName,
          busType: bus.busType,
          routeId: route.id,
          routeNumber: route.routeNumber,
          routeName: route.name,
          fromStopId: route.originStopId,
          fromStopName: origin?.name ?? 'Origin',
          toStopId: route.destinationStopId,
          toStopName: dest?.name ?? 'Destination',
          departureTime: trip.departureTime,
          expectedArrivalAtBoarding: addMinutesToHHMM(formatCurrentHHMM(), eta),
          destinationArrivalTime: trip.arrivalTime,
          etaMinutes: eta,
          distanceRemainingKm: Math.round(dist * 10) / 10,
          remainingStopsCount: Math.max(0, route.stops.length - 1 - trip.currentStopIndex),
          isLive: true,
          isStale: now - trip.lastUpdated > STALE_GPS_THRESHOLD_MS,
          status: trip.status,
          delayMinutes: trip.delayMinutes,
          currentLocationLabel: trip.currentLocationLabel,
          lastUpdated: trip.lastUpdated,
          currentLat: trip.currentLat,
          currentLng: trip.currentLng,
          stopsBetween: route.stops.length - 1,
          fareInr: route.fareBaseInr,
          distanceFromUserKm: Math.round(dist * 10) / 10,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => a.distanceFromUserKm - b.distanceFromUserKm);
  }

  public getTripDetail(tripId: string): { trip: Trip; route: BusRoute; bus: Bus } | null {
    const trip = this.state.trips.find((t) => t.id === tripId);
    if (!trip) return null;
    const route = this.state.routes.find((r) => r.id === trip.routeId);
    const bus = this.state.buses.find((b) => b.id === trip.busId);
    if (!route || !bus) return null;
    return { trip, route, bus };
  }

  // --- Driver operations ---
  public startDriverTrip(driverId: string, busId: string, opts?: { autoAdvance?: boolean }): Trip | null {
    const bus = this.state.buses.find((b) => b.id === busId);
    if (!bus) return null;
    const route = this.state.routes.find((r) => r.id === bus.routeId);
    if (!route) return null;
    const stopsMap = this.getStopsMap();
    const now = Date.now();
    const dep = formatCurrentHHMM(0);
    const arr = addMinutesToHHMM(dep, route.estimatedDurationMin);

    // Find existing non-completed trip for this bus or create a new one
    let trip = this.state.trips.find((t) => t.busId === busId && t.status !== 'completed');
    if (trip) {
      trip.status = 'live';
      trip.driverId = driverId;
      trip.departureTime = dep;
      trip.arrivalTime = arr;
      trip.routeProgress = Math.max(0.02, trip.routeProgress > 0.95 ? 0.02 : trip.routeProgress);
      trip.gpsSource = opts?.autoAdvance ? 'route_tracker' : 'device';
      trip.autoAdvance = Boolean(opts?.autoAdvance);
      trip.speedKmh = 34;
      trip.lastUpdated = now;
      trip.startedAt = trip.startedAt ?? now;
      const interp = interpolateRoutePoint(route, stopsMap, trip.routeProgress);
      trip.currentLat = interp.lat;
      trip.currentLng = interp.lng;
      trip.heading = interp.heading;
      trip.currentStopIndex = interp.segmentIndex;
      trip.currentLocationLabel = interp.label;
      trip.nextStopName = interp.nextStopName;
      trip.stopEvents = buildStopEvents(route, stopsMap, dep, trip.routeProgress, true, trip.delayMinutes);
    } else {
      const interp = interpolateRoutePoint(route, stopsMap, 0.02);
      trip = {
        id: `trip-${bus.id}-${now}`,
        busId: bus.id,
        routeId: route.id,
        driverId,
        status: 'live',
        departureTime: dep,
        arrivalTime: arr,
        delayMinutes: 0,
        currentLat: interp.lat,
        currentLng: interp.lng,
        heading: interp.heading,
        speedKmh: 34,
        currentStopIndex: 0,
        routeProgress: 0.02,
        gpsSource: opts?.autoAdvance ? 'route_tracker' : 'device',
        lastUpdated: now,
        stopEvents: buildStopEvents(route, stopsMap, dep, 0.02, true, 0),
        nextStopName: interp.nextStopName,
        currentLocationLabel: interp.label,
        startedAt: now,
        autoAdvance: Boolean(opts?.autoAdvance),
      };
      this.state.trips.unshift(trip);
    }

    bus.status = 'active';
    bus.driverId = driverId;
    this.schedulePersist();
    return trip;
  }

  public endDriverTrip(busId: string): Trip | null {
    const bus = this.state.buses.find((b) => b.id === busId);
    const trip = this.state.trips.find(
      (t) => t.busId === busId && (t.status === 'live' || t.status === 'delayed'),
    );
    if (!trip) return null;
    trip.status = 'completed';
    trip.speedKmh = 0;
    trip.autoAdvance = false;
    trip.endedAt = Date.now();
    trip.lastUpdated = Date.now();
    trip.currentLocationLabel = 'Trip completed';
    if (bus) bus.status = 'idle';
    this.schedulePersist();
    return trip;
  }

  private projectOntoRoute(
    route: BusRoute,
    stopsMap: Map<string, Stop>,
    lat: number,
    lng: number,
  ): {
    routeProgress: number;
    nearestStopIndex: number;
    nearestStopName: string;
    nearestDistKm: number;
    segmentDistKm: number;
    nextStopName: string;
  } {
    const pts = route.stops
      .map((rs) => stopsMap.get(rs.stopId))
      .filter((s): s is Stop => Boolean(s));

    if (pts.length === 0) {
      return {
        routeProgress: 0,
        nearestStopIndex: 0,
        nearestStopName: 'Origin',
        nearestDistKm: 0,
        segmentDistKm: 0,
        nextStopName: 'Next Stop',
      };
    }

    let nearestIdx = 0;
    let nearestDist = Infinity;
    pts.forEach((s, idx) => {
      const d = haversineKm(lat, lng, s.lat, s.lng);
      if (d < nearestDist) {
        nearestDist = d;
        nearestIdx = idx;
      }
    });

    if (pts.length === 1) {
      return {
        routeProgress: 0,
        nearestStopIndex: 0,
        nearestStopName: pts[0].name,
        nearestDistKm: nearestDist,
        segmentDistKm: nearestDist,
        nextStopName: pts[0].name,
      };
    }

    // Project onto closest consecutive stop segment for continuous progress
    let bestSegIdx = 0;
    let bestT = 0;
    let bestSegDist = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.lng - a.lng;
      const dy = b.lat - a.lat;
      const lenSq = dx * dx + dy * dy;
      const rawT = lenSq > 0 ? ((lng - a.lng) * dx + (lat - a.lat) * dy) / lenSq : 0;
      const t = Math.max(0, Math.min(1, rawT));
      const projLat = a.lat + dy * t;
      const projLng = a.lng + dx * t;
      const dist = haversineKm(lat, lng, projLat, projLng);
      if (dist < bestSegDist) {
        bestSegDist = dist;
        bestSegIdx = i;
        bestT = t;
      }
    }

    const maxIdx = Math.max(1, pts.length - 1);
    const routeProgress = Math.max(0, Math.min(1, (bestSegIdx + bestT) / maxIdx));
    const nextIdx = Math.min(maxIdx, bestSegIdx + 1);

    return {
      routeProgress,
      nearestStopIndex: nearestIdx,
      nearestStopName: pts[nearestIdx].name,
      nearestDistKm: nearestDist,
      segmentDistKm: bestSegDist,
      nextStopName: pts[nextIdx].name,
    };
  }

  public detectRouteFromCoords(lat: number, lng: number): {
    bestMatch: {
      routeId: string;
      routeNumber: string;
      routeName: string;
      nearestStopId: string;
      nearestStopName: string;
      distanceKm: number;
      segmentDistanceKm: number;
    } | null;
    candidates: {
      routeId: string;
      routeNumber: string;
      routeName: string;
      nearestStopName: string;
      distanceKm: number;
    }[];
  } {
    const stopsMap = this.getStopsMap();
    const matches = this.state.routes
      .filter((r) => r.active && r.stops.length >= 2)
      .map((r) => {
        const proj = this.projectOntoRoute(r, stopsMap, lat, lng);
        const stopId = r.stops[proj.nearestStopIndex]?.stopId ?? r.originStopId;
        return {
          routeId: r.id,
          routeNumber: r.routeNumber,
          routeName: r.name,
          nearestStopId: stopId,
          nearestStopName: proj.nearestStopName,
          distanceKm: Math.round(proj.nearestDistKm * 10) / 10,
          segmentDistanceKm: Math.round(proj.segmentDistKm * 10) / 10,
        };
      })
      .sort((a, b) => a.segmentDistanceKm - b.segmentDistanceKm || a.distanceKm - b.distanceKm);

    return {
      bestMatch: matches[0] ?? null,
      candidates: matches.slice(0, 4).map((m) => ({
        routeId: m.routeId,
        routeNumber: m.routeNumber,
        routeName: m.routeName,
        nearestStopName: m.nearestStopName,
        distanceKm: m.distanceKm,
      })),
    };
  }

  public setDriverRoute(busId: string, routeId: string, coords?: { lat: number; lng: number }): { bus: Bus; trip: Trip | null } | null {
    const bus = this.state.buses.find((b) => b.id === busId);
    const route = this.state.routes.find((r) => r.id === routeId && r.active);
    if (!bus || !route) return null;

    bus.routeId = route.id;
    const stopsMap = this.getStopsMap();
    const trip = this.state.trips.find(
      (t) => t.busId === busId && (t.status === 'live' || t.status === 'delayed' || t.status === 'scheduled'),
    ) ?? null;

    if (trip) {
      trip.routeId = route.id;
      const isLive = trip.status === 'live' || trip.status === 'delayed';
      if (coords) {
        const proj = this.projectOntoRoute(route, stopsMap, coords.lat, coords.lng);
        trip.routeProgress = proj.routeProgress;
        trip.currentLat = coords.lat;
        trip.currentLng = coords.lng;
        trip.currentStopIndex = proj.nearestStopIndex;
        trip.nextStopName = proj.nextStopName;
        trip.currentLocationLabel = proj.nearestDistKm < 0.8
          ? `At ${proj.nearestStopName}`
          : `Near ${proj.nearestStopName} (${proj.nearestDistKm.toFixed(1)} km)`;
      } else {
        trip.routeProgress = isLive ? 0.04 : 0;
        const interp = interpolateRoutePoint(route, stopsMap, trip.routeProgress);
        trip.currentLat = interp.lat;
        trip.currentLng = interp.lng;
        trip.heading = interp.heading;
        trip.currentStopIndex = interp.segmentIndex;
        trip.nextStopName = interp.nextStopName;
        trip.currentLocationLabel = isLive
          ? interp.label
          : `Scheduled from ${stopsMap.get(route.originStopId)?.name ?? 'Origin'}`;
      }
      trip.arrivalTime = addMinutesToHHMM(trip.departureTime, route.estimatedDurationMin + trip.delayMinutes);
      trip.stopEvents = buildStopEvents(route, stopsMap, trip.departureTime, trip.routeProgress, isLive, trip.delayMinutes);
      trip.lastUpdated = Date.now();
    }

    this.schedulePersist();
    return { bus, trip };
  }

  public setDriverAutoMode(busId: string, autoAdvance: boolean): Trip | null {
    const trip = this.state.trips.find(
      (t) => t.busId === busId && (t.status === 'live' || t.status === 'delayed'),
    );
    if (!trip) return null;
    trip.autoAdvance = autoAdvance;
    trip.gpsSource = autoAdvance ? 'route_tracker' : 'device';
    trip.lastUpdated = Date.now();
    this.schedulePersist();
    return trip;
  }

  public updateDriverLocation(
    busId: string,
    lat: number,
    lng: number,
    speedKmh?: number,
    delayMinutes?: number,
  ): Trip | null {
    const trip = this.state.trips.find(
      (t) => t.busId === busId && (t.status === 'live' || t.status === 'delayed'),
    );
    if (!trip) return null;
    const route = this.state.routes.find((r) => r.id === trip.routeId);
    if (!route) return null;
    const stopsMap = this.getStopsMap();

    const prevLat = trip.currentLat;
    const prevLng = trip.currentLng;
    trip.currentLat = lat;
    trip.currentLng = lng;
    if (haversineKm(prevLat, prevLng, lat, lng) > 0.02) {
      trip.heading = bearingDeg(prevLat, prevLng, lat, lng);
    }
    if (typeof speedKmh === 'number' && Number.isFinite(speedKmh)) {
      trip.speedKmh = Math.max(0, Math.min(110, Math.round(speedKmh)));
    }
    if (typeof delayMinutes === 'number' && Number.isFinite(delayMinutes)) {
      trip.delayMinutes = Math.max(0, Math.min(180, Math.round(delayMinutes)));
      trip.status = trip.delayMinutes >= 5 ? 'delayed' : 'live';
    }

    // Continuous segment-based automatic stop detection along the route
    const proj = this.projectOntoRoute(route, stopsMap, lat, lng);
    trip.currentStopIndex = proj.nearestStopIndex;
    trip.routeProgress = proj.routeProgress;
    trip.currentLocationLabel = proj.nearestDistKm < 0.75
      ? `At ${proj.nearestStopName}`
      : `Near ${proj.nearestStopName} (${proj.nearestDistKm.toFixed(1)} km)`;
    trip.nextStopName = proj.nextStopName;
    trip.stopEvents = buildStopEvents(route, stopsMap, trip.departureTime, trip.routeProgress, true, trip.delayMinutes);
    trip.gpsSource = 'device';
    trip.autoAdvance = false;
    trip.lastUpdated = Date.now();
    this.schedulePersist();
    return trip;
  }

  public advanceDriverStop(busId: string): Trip | null {
    const trip = this.state.trips.find(
      (t) => t.busId === busId && (t.status === 'live' || t.status === 'delayed'),
    );
    if (!trip) return null;
    const route = this.state.routes.find((r) => r.id === trip.routeId);
    if (!route) return null;
    const stopsMap = this.getStopsMap();
    const maxIdx = Math.max(1, route.stops.length - 1);
    const nextProgress = Math.min(1, trip.routeProgress + 1 / maxIdx);
    trip.routeProgress = nextProgress;
    const interp = interpolateRoutePoint(route, stopsMap, nextProgress);
    trip.currentLat = interp.lat;
    trip.currentLng = interp.lng;
    trip.heading = interp.heading;
    trip.currentStopIndex = interp.segmentIndex;
    trip.currentLocationLabel = interp.label;
    trip.nextStopName = interp.nextStopName;
    trip.stopEvents = buildStopEvents(route, stopsMap, trip.departureTime, nextProgress, true, trip.delayMinutes);
    trip.lastUpdated = Date.now();
    this.schedulePersist();
    return trip;
  }

  public setDriverTripDelay(busId: string, delayMinutes: number): Trip | null {
    const trip = this.state.trips.find(
      (t) => t.busId === busId && (t.status === 'live' || t.status === 'delayed'),
    );
    if (!trip) return null;
    const route = this.state.routes.find((r) => r.id === trip.routeId);
    if (!route) return null;
    const clampedDelay = Math.max(0, Math.min(180, Math.round(delayMinutes)));
    trip.delayMinutes = clampedDelay;
    trip.status = clampedDelay >= 5 ? 'delayed' : 'live';
    trip.stopEvents = buildStopEvents(
      route,
      this.getStopsMap(),
      trip.departureTime,
      trip.routeProgress,
      true,
      clampedDelay,
    );
    trip.lastUpdated = Date.now();
    this.schedulePersist();
    return trip;
  }

  public tickActiveTrips(): Trip[] {
    const stopsMap = this.getStopsMap();
    const routesMap = new Map(this.state.routes.map((r) => [r.id, r]));
    const updated: Trip[] = [];
    const now = Date.now();

    for (const trip of this.state.trips) {
      if ((trip.status !== 'live' && trip.status !== 'delayed') || !trip.autoAdvance) continue;
      const route = routesMap.get(trip.routeId);
      if (!route || route.stops.length < 2) continue;

      // Advance smoothly along route, looping back at terminus so live routes stay fresh
      let next = trip.routeProgress + 0.012;
      if (next >= 0.98) {
        next = 0.03;
      }
      trip.routeProgress = next;
      const interp = interpolateRoutePoint(route, stopsMap, next);
      trip.currentLat = interp.lat;
      trip.currentLng = interp.lng;
      trip.heading = interp.heading;
      trip.currentStopIndex = interp.segmentIndex;
      trip.currentLocationLabel = interp.label;
      trip.nextStopName = interp.nextStopName;
      trip.speedKmh = trip.status === 'delayed' ? 24 : 36;
      trip.stopEvents = buildStopEvents(route, stopsMap, trip.departureTime, next, true, trip.delayMinutes);
      trip.lastUpdated = now;
      updated.push(trip);
    }

    if (updated.length > 0) {
      this.schedulePersist();
    }
    return updated;
  }

  // --- Admin CRUD ---
  public upsertStop(stop: Stop): Stop {
    const idx = this.state.stops.findIndex((s) => s.id === stop.id);
    if (idx >= 0) {
      this.state.stops[idx] = stop;
      // Propagate updated stop name & coordinates into active/scheduled trip timelines
      for (const trip of this.state.trips) {
        if (trip.status === 'completed') continue;
        for (const ev of trip.stopEvents) {
          if (ev.stopId === stop.id) {
            ev.stopName = stop.name;
            ev.lat = stop.lat;
            ev.lng = stop.lng;
          }
        }
      }
    } else {
      this.state.stops.push(stop);
    }
    this.schedulePersist();
    return stop;
  }

  public getRoutesUsingStop(stopId: string): BusRoute[] {
    return this.state.routes.filter((r) => r.stops.some((rs) => rs.stopId === stopId));
  }

  public deleteStop(id: string): { ok: boolean; error?: string } {
    const usedRoutes = this.getRoutesUsingStop(id);
    if (usedRoutes.length > 0) {
      const names = usedRoutes.map((r) => r.routeNumber).join(', ');
      return { ok: false, error: `Cannot delete stop because it is used on route(s): ${names}.` };
    }
    const before = this.state.stops.length;
    this.state.stops = this.state.stops.filter((s) => s.id !== id);
    if (this.state.stops.length !== before) {
      this.schedulePersist();
      return { ok: true };
    }
    return { ok: false, error: 'Stop not found.' };
  }

  public upsertRoute(route: BusRoute): BusRoute {
    const stopsMap = this.getStopsMap();
    // Auto-calculate cumulative distances and durations when missing or zero for intermediate stops
    let cumKm = 0;
    const normalizedStops = route.stops.map((rs, idx) => {
      let dist = Number(rs.distanceFromStartKm);
      if (idx === 0) {
        dist = 0;
      } else if (!Number.isFinite(dist) || dist <= cumKm) {
        const prev = stopsMap.get(route.stops[idx - 1].stopId);
        const curr = stopsMap.get(rs.stopId);
        const segKm = prev && curr ? Math.max(0.5, haversineKm(prev.lat, prev.lng, curr.lat, curr.lng)) : 5;
        dist = Math.round((cumKm + segKm) * 10) / 10;
      }
      cumKm = dist;
      const offsetMin = idx === 0
        ? 0
        : Math.max(
            Number.isFinite(Number(rs.scheduledOffsetMin)) && Number(rs.scheduledOffsetMin) > 0
              ? Math.round(Number(rs.scheduledOffsetMin))
              : Math.round(dist * 2.1),
            idx,
          );
      return {
        stopId: rs.stopId,
        order: idx,
        distanceFromStartKm: dist,
        scheduledOffsetMin: offsetMin,
      };
    });

    const finalRoute: BusRoute = {
      ...route,
      originStopId: normalizedStops[0].stopId,
      destinationStopId: normalizedStops[normalizedStops.length - 1].stopId,
      stops: normalizedStops,
      totalDistanceKm: normalizedStops[normalizedStops.length - 1].distanceFromStartKm || route.totalDistanceKm || 10,
      estimatedDurationMin: normalizedStops[normalizedStops.length - 1].scheduledOffsetMin || route.estimatedDurationMin || 25,
    };

    const idx = this.state.routes.findIndex((r) => r.id === finalRoute.id);
    if (idx >= 0) {
      this.state.routes[idx] = finalRoute;
      // Refresh non-completed trips on this route so new stop order/times reflect immediately
      for (const trip of this.state.trips) {
        if (trip.routeId !== finalRoute.id || trip.status === 'completed') continue;
        const isLive = trip.status === 'live' || trip.status === 'delayed';
        const interp = interpolateRoutePoint(finalRoute, stopsMap, trip.routeProgress);
        trip.arrivalTime = addMinutesToHHMM(trip.departureTime, finalRoute.estimatedDurationMin + trip.delayMinutes);
        trip.stopEvents = buildStopEvents(finalRoute, stopsMap, trip.departureTime, trip.routeProgress, isLive, trip.delayMinutes);
        trip.nextStopName = interp.nextStopName;
        if (isLive) {
          trip.currentLat = interp.lat;
          trip.currentLng = interp.lng;
          trip.heading = interp.heading;
          trip.currentLocationLabel = interp.label;
        }
        trip.lastUpdated = Date.now();
      }
    } else {
      this.state.routes.push(finalRoute);
    }
    this.schedulePersist();
    return finalRoute;
  }

  public deleteRoute(id: string): boolean {
    const before = this.state.routes.length;
    this.state.routes = this.state.routes.filter((r) => r.id !== id);
    if (this.state.routes.length !== before) {
      this.state.trips = this.state.trips.filter((t) => t.routeId !== id);
      const fallbackRoute = this.state.routes[0]?.id ?? '';
      for (const bus of this.state.buses) {
        if (bus.routeId === id) bus.routeId = fallbackRoute;
      }
      this.schedulePersist();
      return true;
    }
    return false;
  }

  private linkBusAndDriver(busId: string, driverId: string | null): void {
    const bus = this.state.buses.find((b) => b.id === busId);
    if (!bus) return;

    // Clear previous driver pointing to this bus
    for (const d of this.state.drivers) {
      if (d.assignedBusId === busId && d.id !== driverId) {
        d.assignedBusId = null;
      }
    }

    if (driverId) {
      const driver = this.state.drivers.find((d) => d.id === driverId);
      if (driver) {
        // Clear any other bus previously assigned to this driver
        for (const b of this.state.buses) {
          if (b.driverId === driverId && b.id !== busId) {
            b.driverId = null;
          }
        }
        driver.assignedBusId = busId;
        bus.driverId = driverId;
      } else {
        bus.driverId = null;
      }
    } else {
      bus.driverId = null;
    }
  }

  public assignBusToDriver(busId: string | null, driverId: string | null): { bus: Bus | null; driver: Driver | null } {
    if (busId) {
      const bus = this.state.buses.find((b) => b.id === busId);
      if (!bus) return { bus: null, driver: null };
      this.linkBusAndDriver(busId, driverId);
      this.schedulePersist();
      const driver = driverId ? this.state.drivers.find((d) => d.id === driverId) ?? null : null;
      return { bus, driver };
    }
    if (driverId) {
      const driver = this.state.drivers.find((d) => d.id === driverId);
      if (!driver) return { bus: null, driver: null };
      for (const b of this.state.buses) {
        if (b.driverId === driverId) b.driverId = null;
      }
      driver.assignedBusId = null;
      this.schedulePersist();
      return { bus: null, driver };
    }
    return { bus: null, driver: null };
  }

  public upsertBus(bus: Bus): Bus {
    const idx = this.state.buses.findIndex((b) => b.id === bus.id);
    if (idx >= 0) {
      const prevRouteId = this.state.buses[idx].routeId;
      this.state.buses[idx] = bus;
      // If bus route changed, keep scheduled trips synced
      if (prevRouteId !== bus.routeId) {
        const nextRoute = this.state.routes.find((r) => r.id === bus.routeId);
        if (nextRoute) {
          const stopsMap = this.getStopsMap();
          for (const trip of this.state.trips) {
            if (trip.busId === bus.id && trip.status === 'scheduled') {
              trip.routeId = nextRoute.id;
              trip.arrivalTime = addMinutesToHHMM(trip.departureTime, nextRoute.estimatedDurationMin + trip.delayMinutes);
              trip.stopEvents = buildStopEvents(nextRoute, stopsMap, trip.departureTime, 0, false, trip.delayMinutes);
              trip.nextStopName = stopsMap.get(nextRoute.stops[1]?.stopId ?? nextRoute.originStopId)?.name ?? 'Next Stop';
            }
          }
        }
      }
    } else {
      this.state.buses.push(bus);
    }
    this.linkBusAndDriver(bus.id, bus.driverId);
    this.schedulePersist();
    return bus;
  }

  public deleteBus(id: string): boolean {
    const before = this.state.buses.length;
    this.state.buses = this.state.buses.filter((b) => b.id !== id);
    this.state.trips = this.state.trips.filter((t) => t.busId !== id);
    for (const d of this.state.drivers) {
      if (d.assignedBusId === id) d.assignedBusId = null;
    }
    if (this.state.buses.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  public upsertDriver(driver: Omit<Driver, 'hasPasscode'> & { passcode?: string }): Driver {
    const { passcode, ...fields } = driver;
    const idx = this.state.drivers.findIndex((d) => d.id === fields.id);
    const hasPass = Boolean(this.state.driverCredentials[fields.id]) || Boolean(passcode?.trim());
    const saved: Driver = { ...fields, hasPasscode: hasPass };
    if (idx >= 0) {
      this.state.drivers[idx] = saved;
    } else {
      this.state.drivers.push(saved);
    }
    if (passcode?.trim()) {
      this.state.driverCredentials[saved.id] = hashSecret(passcode.trim());
    }
    // Keep bidirectional bus <-> driver link clean
    for (const b of this.state.buses) {
      if (b.driverId === saved.id && b.id !== saved.assignedBusId) {
        b.driverId = null;
      }
    }
    if (saved.assignedBusId) {
      this.linkBusAndDriver(saved.assignedBusId, saved.id);
    }
    this.schedulePersist();
    return saved;
  }

  public deleteDriver(id: string): boolean {
    const before = this.state.drivers.length;
    this.state.drivers = this.state.drivers.filter((d) => d.id !== id);
    delete this.state.driverCredentials[id];
    for (const bus of this.state.buses) {
      if (bus.driverId === id) bus.driverId = null;
    }
    for (const trip of this.state.trips) {
      if (trip.driverId === id) trip.driverId = null;
    }
    if (this.state.drivers.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  public upsertTrip(input: {
    id?: string;
    busId: string;
    routeId: string;
    driverId: string | null;
    status: Trip['status'];
    departureTime: string;
    delayMinutes?: number;
    routeProgress?: number;
    autoAdvance?: boolean;
    speedKmh?: number;
    currentLocationLabel?: string;
  }): Trip | null {
    const bus = this.state.buses.find((b) => b.id === input.busId);
    const route = this.state.routes.find((r) => r.id === input.routeId);
    if (!bus || !route || route.stops.length < 2) return null;

    const stopsMap = this.getStopsMap();
    const now = Date.now();
    const delayMinutes = Math.max(0, Math.min(240, Math.round(Number(input.delayMinutes) || 0)));
    const isLive = input.status === 'live' || input.status === 'delayed';
    const existingIdx = input.id ? this.state.trips.findIndex((t) => t.id === input.id) : -1;
    const progress = Math.max(
      0,
      Math.min(
        1,
        typeof input.routeProgress === 'number' && Number.isFinite(input.routeProgress)
          ? input.routeProgress
          : existingIdx >= 0
            ? this.state.trips[existingIdx].routeProgress
            : isLive
              ? 0.05
              : 0,
      ),
    );
    const dep = input.departureTime || formatCurrentHHMM(0);
    const arr = addMinutesToHHMM(dep, route.estimatedDurationMin + delayMinutes);
    const interp = interpolateRoutePoint(route, stopsMap, progress);
    const originName = stopsMap.get(route.originStopId)?.name ?? 'Origin';

    const trip: Trip = {
      id: existingIdx >= 0 ? this.state.trips[existingIdx].id : input.id || `trip-${Date.now()}`,
      busId: bus.id,
      routeId: route.id,
      driverId: input.driverId ?? bus.driverId ?? null,
      status: input.status,
      departureTime: dep,
      arrivalTime: arr,
      delayMinutes,
      currentLat: interp.lat,
      currentLng: interp.lng,
      heading: interp.heading,
      speedKmh: isLive
        ? Math.max(0, Math.min(110, Math.round(Number(input.speedKmh) || (input.status === 'delayed' ? 24 : 34))))
        : 0,
      currentStopIndex: interp.segmentIndex,
      routeProgress: progress,
      gpsSource: isLive ? 'route_tracker' : 'none',
      lastUpdated: now,
      stopEvents: buildStopEvents(route, stopsMap, dep, progress, isLive, delayMinutes),
      nextStopName: interp.nextStopName,
      currentLocationLabel:
        input.currentLocationLabel?.trim() ||
        (input.status === 'completed'
          ? 'Trip completed'
          : isLive
            ? interp.label
            : `Scheduled from ${originName}`),
      startedAt: isLive ? (existingIdx >= 0 ? this.state.trips[existingIdx].startedAt ?? now : now) : undefined,
      endedAt: input.status === 'completed' ? now : undefined,
      autoAdvance: isLive ? Boolean(input.autoAdvance ?? true) : false,
    };

    if (existingIdx >= 0) {
      this.state.trips[existingIdx] = trip;
    } else {
      this.state.trips.unshift(trip);
    }

    // Reflect active status on the assigned bus
    if (isLive) {
      bus.status = 'active';
      bus.routeId = route.id;
      if (trip.driverId) this.linkBusAndDriver(bus.id, trip.driverId);
    } else if (input.status === 'completed' && !this.state.trips.some((t) => t.busId === bus.id && (t.status === 'live' || t.status === 'delayed'))) {
      bus.status = 'idle';
    }

    this.schedulePersist();
    return trip;
  }

  public deleteTrip(id: string): boolean {
    const target = this.state.trips.find((t) => t.id === id);
    const before = this.state.trips.length;
    this.state.trips = this.state.trips.filter((t) => t.id !== id);
    if (target) {
      const hasOtherLive = this.state.trips.some(
        (t) => t.busId === target.busId && (t.status === 'live' || t.status === 'delayed'),
      );
      if (!hasOtherLive) {
        const bus = this.state.buses.find((b) => b.id === target.busId);
        if (bus && bus.status === 'active') bus.status = 'idle';
      }
    }
    if (this.state.trips.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  public upsertAlert(alert: ServiceAlert): ServiceAlert {
    const idx = this.state.alerts.findIndex((a) => a.id === alert.id);
    if (idx >= 0) {
      this.state.alerts[idx] = { ...alert, createdAt: this.state.alerts[idx].createdAt };
    } else {
      this.state.alerts.unshift(alert);
    }
    this.schedulePersist();
    return alert;
  }

  public deleteAlert(id: string): boolean {
    const before = this.state.alerts.length;
    this.state.alerts = this.state.alerts.filter((a) => a.id !== id);
    if (this.state.alerts.length !== before) {
      this.schedulePersist();
      return true;
    }
    return false;
  }

  public updateTripStopStatus(tripId: string, stopId: string, status: 'passed' | 'current' | 'approaching' | 'upcoming' | 'skipped'): Trip | null {
    const trip = this.state.trips.find((t) => t.id === tripId);
    if (!trip) return null;
    const ev = trip.stopEvents.find((e) => e.stopId === stopId);
    if (!ev) return null;
    ev.status = status;
    if (status === 'passed' || status === 'current') {
      ev.actualTime = formatCurrentHHMM();
    }
    if (status === 'current') {
      trip.currentLocationLabel = `At ${ev.stopName}`;
      trip.currentLat = ev.lat;
      trip.currentLng = ev.lng;
    }
    trip.lastUpdated = Date.now();
    this.schedulePersist();
    return trip;
  }

  public getAnalytics(): AnalyticsSummary {
    const activeTrips = this.state.trips.filter((t) => t.status === 'live' || t.status === 'delayed');
    const delayedTrips = this.state.trips.filter((t) => t.status === 'delayed').length;
    const onTimeRatePct = activeTrips.length === 0
      ? 100
      : Math.round(((activeTrips.length - delayedTrips) / activeTrips.length) * 100);

    return {
      totalStops: this.state.stops.length,
      totalRoutes: this.state.routes.length,
      activeRoutes: this.state.routes.filter((r) => r.active).length,
      totalBuses: this.state.buses.length,
      liveTrips: this.state.trips.filter((t) => t.status === 'live').length,
      scheduledTrips: this.state.trips.filter((t) => t.status === 'scheduled').length,
      delayedTrips,
      completedTrips: this.state.trips.filter((t) => t.status === 'completed').length,
      totalDrivers: this.state.drivers.length,
      activeAlerts: this.state.alerts.filter((a) => a.active).length,
      onTimeRatePct,
      routeStats: this.state.routes.map((r) => {
        const assigned = this.state.buses.filter((b) => b.routeId === r.id);
        const rTrips = this.state.trips.filter((t) => t.routeId === r.id && (t.status === 'live' || t.status === 'delayed'));
        const avgDelay = rTrips.length === 0
          ? 0
          : Math.round(rTrips.reduce((sum, t) => sum + t.delayMinutes, 0) / rTrips.length);
        return {
          routeId: r.id,
          routeNumber: r.routeNumber,
          routeName: r.name,
          busesAssigned: assigned.length,
          liveCount: rTrips.length,
          avgDelayMin: avgDelay,
          totalDistanceKm: r.totalDistanceKm,
        };
      }),
    };
  }
}
