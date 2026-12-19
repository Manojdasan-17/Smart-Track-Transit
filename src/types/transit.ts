export type StopEventStatus = 'passed' | 'current' | 'approaching' | 'upcoming' | 'skipped';

export interface Stop {
  id: string;
  name: string;
  villageCode: string;
  district: string;
  lat: number;
  lng: number;
  landmark?: string;
}

export interface RouteStop {
  stopId: string;
  order: number;
  distanceFromStartKm: number;
  scheduledOffsetMin: number;
}

export interface BusRoute {
  id: string;
  routeNumber: string;
  name: string;
  originStopId: string;
  destinationStopId: string;
  stops: RouteStop[];
  totalDistanceKm: number;
  estimatedDurationMin: number;
  frequencyMin: number;
  firstDeparture: string; // HH:mm
  lastDeparture: string; // HH:mm
  busType: 'Town' | 'Rural Express' | 'Ordinary' | 'Limited Stop';
  popular: boolean;
  fareBaseInr: number;
  active: boolean;
}

export interface Bus {
  id: string;
  registrationNumber: string;
  serviceName: string;
  routeId: string;
  driverId: string | null;
  capacity: number;
  busType: 'Town' | 'Rural Express' | 'Ordinary' | 'Limited Stop';
  status: 'active' | 'idle' | 'maintenance';
}

export interface Driver {
  id: string;
  employeeCode: string;
  name: string;
  phone: string;
  assignedBusId: string | null;
  hasPasscode: boolean;
  active: boolean;
}

export interface StopProgress {
  stopId: string;
  stopName: string;
  order: number;
  status: StopEventStatus;
  scheduledTime: string; // HH:mm
  actualTime?: string; // HH:mm
  distanceFromStartKm: number;
  lat: number;
  lng: number;
}

export interface Trip {
  id: string;
  busId: string;
  routeId: string;
  driverId: string | null;
  status: 'live' | 'scheduled' | 'completed' | 'delayed';
  departureTime: string; // HH:mm
  arrivalTime: string; // HH:mm
  delayMinutes: number;
  currentLat: number;
  currentLng: number;
  heading: number;
  speedKmh: number;
  currentStopIndex: number; // last passed or current stop
  routeProgress: number; // 0..1 continuous along polyline
  gpsSource: 'device' | 'route_tracker' | 'none';
  lastUpdated: number; // epoch ms
  stopEvents: StopProgress[];
  nextStopName: string;
  currentLocationLabel: string;
  startedAt?: number;
  endedAt?: number;
  autoAdvance: boolean;
}

export interface ServiceAlert {
  id: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'delay';
  routeId?: string;
  active: boolean;
  createdAt: number;
}

export interface SearchResult {
  tripId: string;
  busId: string;
  busNumber: string;
  serviceName: string;
  busType: string;
  routeId: string;
  routeNumber: string;
  routeName: string;
  fromStopId: string;
  fromStopName: string;
  toStopId: string;
  toStopName: string;
  departureTime: string; // at boarding stop
  expectedArrivalAtBoarding: string;
  destinationArrivalTime: string;
  etaMinutes: number | null;
  distanceRemainingKm: number | null;
  remainingStopsCount: number;
  isLive: boolean;
  isStale: boolean;
  status: 'live' | 'scheduled' | 'delayed' | 'completed';
  delayMinutes: number;
  currentLocationLabel: string;
  lastUpdated: number;
  currentLat: number;
  currentLng: number;
  stopsBetween: number;
  fareInr: number;
}

export interface TransitSnapshot {
  stops: Stop[];
  routes: BusRoute[];
  buses: Bus[];
  drivers: Driver[];
  trips: Trip[];
  alerts: ServiceAlert[];
  serverTime: number;
}

export interface AuthStatus {
  adminConfigured: boolean;
  usingEnvAdminPasscode: boolean;
  demoLoginEnabled: boolean;
  demoAdminEnabled: boolean;
  currentUser: {
    role: 'admin' | 'driver';
    name: string;
    driverId?: string;
    employeeCode?: string;
    assignedBusId?: string | null;
    isDemo?: boolean;
  } | null;
}

export interface AnalyticsSummary {
  totalStops: number;
  totalRoutes: number;
  activeRoutes: number;
  totalBuses: number;
  liveTrips: number;
  scheduledTrips: number;
  delayedTrips: number;
  completedTrips: number;
  totalDrivers: number;
  activeAlerts: number;
  onTimeRatePct: number;
  routeStats: {
    routeId: string;
    routeNumber: string;
    routeName: string;
    busesAssigned: number;
    liveCount: number;
    avgDelayMin: number;
    totalDistanceKm: number;
  }[];
}
