import {
  AlertTriangle,
  Bus as BusIcon,
  Check,
  Clock,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Play,
  RefreshCw,
  Satellite,
  SkipForward,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AuthStatus, StopProgress, TransitSnapshot } from '../types/transit';
import { apiRequest, formatLastUpdated, formatTime12h } from '../utils/format';

interface DriverDashboardProps {
  snapshot: TransitSnapshot;
  token: string | null;
  currentUser: AuthStatus['currentUser'];
  demoLoginEnabled: boolean;
  onAuthSuccess: (token: string, user: NonNullable<AuthStatus['currentUser']>) => void;
  onLogout: () => void;
  onRefresh: () => Promise<void>;
}

interface DetectedRouteResponse {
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
}

export function DriverDashboard({
  snapshot,
  token,
  currentUser,
  demoLoginEnabled,
  onAuthSuccess,
  onLogout,
  onRefresh,
}: DriverDashboardProps) {
  const [selectedDriverId, setSelectedDriverId] = useState(snapshot.drivers[0]?.id ?? '');
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [actionLoading, setActionLoading] = useState(false);
  const [detectLoading, setDetectLoading] = useState(false);
  const [detected, setDetected] = useState<{
    coords: { lat: number; lng: number };
    data: DetectedRouteResponse;
    note?: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'sharing' | 'denied' | 'unsupported'>('idle');
  const [gpsDiag, setGpsDiag] = useState<{
    state: 'testing' | 'working' | 'denied' | 'unavailable' | 'timeout';
    lat?: number;
    lng?: number;
    accuracyM?: number;
    speedKmh?: number | null;
    timestamp?: number;
    message?: string;
  } | null>(null);
  const [gpsPingCount, setGpsPingCount] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const watchIdRef = useRef<number | null>(null);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const isDriverAuthed = Boolean(
    token && currentUser && (currentUser.role === 'driver' || currentUser.role === 'admin'),
  );
  const selectedDriver = snapshot.drivers.find((d) => d.id === selectedDriverId) ?? null;

  const assignedBusId =
    currentUser?.role === 'driver'
      ? currentUser.assignedBusId
      : selectedDriver?.assignedBusId ?? snapshot.buses[0]?.id;
  const bus = snapshot.buses.find((b) => b.id === assignedBusId) ?? null;
  const route = bus ? snapshot.routes.find((r) => r.id === bus.routeId) ?? null : null;
  const activeTrip = bus
    ? snapshot.trips.find((t) => t.busId === bus.id && (t.status === 'live' || t.status === 'delayed')) ?? null
    : null;

  const stopsMap = useMemo(() => new Map(snapshot.stops.map((s) => [s.id, s])), [snapshot.stops]);

  const routeStopList: StopProgress[] = useMemo(() => {
    if (activeTrip?.stopEvents?.length) {
      return activeTrip.stopEvents;
    }
    if (!route) return [];
    return route.stops.map((rs) => {
      const stop = stopsMap.get(rs.stopId);
      return {
        stopId: rs.stopId,
        stopName: stop?.name ?? rs.stopId,
        order: rs.order,
        status: 'upcoming' as const,
        scheduledTime: route.firstDeparture,
        distanceFromStartKm: rs.distanceFromStartKm,
        lat: stop?.lat ?? 10.8,
        lng: stop?.lng ?? 78.7,
      };
    });
  }, [activeTrip, route, stopsMap]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDriver) return;
    setAuthLoading(true);
    setAuthError(null);
    try {
      const endpoint = selectedDriver.hasPasscode ? '/api/auth/driver/login' : '/api/auth/driver/setup';
      const data = await apiRequest<{ token: string; user: NonNullable<AuthStatus['currentUser']> }>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify({ driverId: selectedDriver.id, passcode }),
        },
      );
      setPasscode('');
      onAuthSuccess(data.token, data.user);
      await onRefresh();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDetectRoute = async () => {
    if (!token) return;
    setDetectLoading(true);
    setError(null);
    setFeedback(null);

    const runDetect = async (lat: number, lng: number, note?: string) => {
      const data = await apiRequest<DetectedRouteResponse>(
        '/api/driver/detect-route',
        { method: 'POST', body: JSON.stringify({ lat, lng }) },
        token,
      );
      setDetected({ coords: { lat, lng }, data, note });
      if (data.bestMatch) {
        setFeedback(
          `Detected Route ${data.bestMatch.routeNumber} near ${data.bestMatch.nearestStopName} (${data.bestMatch.distanceKm} km away).`,
        );
      }
    };

    const fallbackLat = activeTrip?.currentLat ?? 10.7995;
    const fallbackLng = activeTrip?.currentLng ?? 78.6889;

    if (!navigator.geolocation) {
      try {
        await runDetect(
          fallbackLat,
          fallbackLng,
          'GPS unavailable — matched using current bus position.',
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not detect route.');
      } finally {
        setDetectLoading(false);
      }
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await runDetect(pos.coords.latitude, pos.coords.longitude);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not detect route.');
        } finally {
          setDetectLoading(false);
        }
      },
      async () => {
        try {
          await runDetect(
            fallbackLat,
            fallbackLng,
            'GPS permission denied — matched using last known bus location.',
          );
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not detect route.');
        } finally {
          setDetectLoading(false);
        }
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15_000 },
    );
  };

  const handleSetRoute = async (routeId: string, coords?: { lat: number; lng: number }) => {
    if (!bus || !token || !routeId) return;
    setActionLoading(true);
    setError(null);
    try {
      await apiRequest(
        '/api/driver/trip/set-route',
        {
          method: 'POST',
          body: JSON.stringify({
            busId: bus.id,
            routeId,
            ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
          }),
        },
        token,
      );
      const targetRoute = snapshot.routes.find((r) => r.id === routeId);
      setDetected(null);
      setFeedback(
        targetRoute
          ? `Route updated to ${targetRoute.routeNumber} · ${targetRoute.name}. Stops refreshed automatically.`
          : 'Route updated.',
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change route.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartTrip = async (autoAdvance: boolean) => {
    if (!bus || !token) return;
    setActionLoading(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(
        '/api/driver/trip/start',
        { method: 'POST', body: JSON.stringify({ busId: bus.id, autoAdvance }) },
        token,
      );
      setFeedback(
        autoAdvance
          ? 'Trip started with automatic location and stop updates.'
          : 'Trip started. Enable Device GPS to detect stops automatically.',
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start trip.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleEndTrip = async () => {
    if (!bus || !token) return;
    setActionLoading(true);
    setError(null);
    setFeedback(null);
    try {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
        setGpsStatus('idle');
      }
      await apiRequest(
        '/api/driver/trip/end',
        { method: 'POST', body: JSON.stringify({ busId: bus.id }) },
        token,
      );
      setFeedback('Trip ended. Passengers will now see the next scheduled bus.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not end trip.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAdvanceStop = async () => {
    if (!bus || !token) return;
    setActionLoading(true);
    setError(null);
    try {
      await apiRequest(
        '/api/driver/advance-stop',
        { method: 'POST', body: JSON.stringify({ busId: bus.id }) },
        token,
      );
      setFeedback('Moved bus to the next stop on the route.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not advance stop.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleAutoAdvance = async () => {
    if (!bus || !token || !activeTrip) return;
    setActionLoading(true);
    setError(null);
    try {
      const next = !activeTrip.autoAdvance;
      await apiRequest(
        '/api/driver/trip/auto-mode',
        { method: 'PATCH', body: JSON.stringify({ busId: bus.id, autoAdvance: next }) },
        token,
      );
      setFeedback(
        next
          ? 'Automatic stop progression turned ON. Location and stops update continuously.'
          : 'Automatic stop progression paused. Use Device GPS or Next Stop.',
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not toggle auto-update.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleDeviceGps = () => {
    if (!bus || !token) return;
    if (gpsStatus === 'sharing') {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setGpsStatus('idle');
      setFeedback('Device GPS auto-update stopped.');
      return;
    }

    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      setError('GPS is not supported on this device.');
      return;
    }

    setError(null);
    setGpsStatus('sharing');
    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        try {
          const speedKmh = pos.coords.speed ? pos.coords.speed * 3.6 : 32;
          setGpsPingCount((c) => c + 1);
          setGpsDiag({
            state: 'working',
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: pos.coords.accuracy,
            speedKmh: pos.coords.speed !== null ? Math.round(pos.coords.speed * 3.6) : null,
            timestamp: Date.now(),
          });
          await apiRequest(
            '/api/driver/location',
            {
              method: 'POST',
              body: JSON.stringify({
                busId: bus.id,
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                speedKmh,
              }),
            },
            token,
          );
          setFeedback('Live GPS received — location and stop status updated automatically.');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to send GPS location.');
        }
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGpsStatus('denied');
          setGpsDiag({
            state: 'denied',
            message: 'Location blocked. Tap the lock icon in your browser address bar and allow Location.',
          });
          setError('Location permission denied. Enable GPS in browser settings or keep Auto-Update ON.');
        } else {
          setGpsDiag({
            state: 'timeout',
            message: 'GPS signal took too long. Move near a window or open sky and try again.',
          });
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );
  };

  const handleTestGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('unsupported');
      setGpsDiag({
        state: 'unavailable',
        message: 'This browser or device does not support GPS location.',
      });
      return;
    }
    setGpsDiag({ state: 'testing' });
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsPingCount((c) => c + 1);
        setGpsDiag({
          state: 'working',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
          speedKmh: pos.coords.speed !== null ? Math.round(pos.coords.speed * 3.6) : null,
          timestamp: Date.now(),
        });
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGpsStatus('denied');
          setGpsDiag({
            state: 'denied',
            message: 'Location permission is blocked. Allow Location in browser settings, then test again.',
          });
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setGpsDiag({
            state: 'unavailable',
            message: 'GPS unavailable right now. Turn ON device Location/GPS and try outdoors.',
          });
        } else {
          setGpsDiag({
            state: 'timeout',
            message: 'Timed out waiting for GPS lock. Move to an open area and tap Test GPS Signal again.',
          });
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 },
    );
  };

  const handleSetDelay = async (delayMinutes: number) => {
    if (!bus || !token || !activeTrip) return;
    setActionLoading(true);
    setError(null);
    try {
      await apiRequest(
        '/api/driver/trip/delay',
        { method: 'PATCH', body: JSON.stringify({ busId: bus.id, delayMinutes }) },
        token,
      );
      setFeedback(
        delayMinutes === 0
          ? 'Updated bus status to On time for passengers.'
          : `Reported ${delayMinutes} min delay — passenger ETAs updated live.`,
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update delay status.');
    } finally {
      setActionLoading(false);
    }
  };

  const renderStopDot = (status: StopProgress['status']) => {
    switch (status) {
      case 'passed':
        return (
          <span className="w-6 h-6 rounded-full bg-[#16845B] text-white flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
          </span>
        );
      case 'current':
        return (
          <span className="w-6 h-6 rounded-full bg-[#16845B]/15 flex items-center justify-center shrink-0">
            <span className="w-3 h-3 rounded-full bg-[#16845B]" />
          </span>
        );
      case 'approaching':
        return (
          <span className="w-6 h-6 rounded-full bg-[#FFF7ED] flex items-center justify-center shrink-0">
            <span className="w-3 h-3 rounded-full bg-[#EA580C]" />
          </span>
        );
      case 'skipped':
        return (
          <span className="w-6 h-6 rounded-full bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-3.5 h-3.5" />
          </span>
        );
      default:
        return (
          <span className="w-6 h-6 rounded-full bg-[#F1F5F9] flex items-center justify-center shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#94A3B8]" />
          </span>
        );
    }
  };

  const statusMeta = (status: StopProgress['status']) => {
    switch (status) {
      case 'passed':
        return { label: 'Passed', cls: 'text-[#16845B]' };
      case 'current':
        return { label: 'Current stop', cls: 'text-[#0E6848] font-semibold' };
      case 'approaching':
        return { label: 'Approaching', cls: 'text-[#EA580C] font-semibold' };
      case 'skipped':
        return { label: 'Skipped', cls: 'text-[#DC2626] font-semibold' };
      default:
        return { label: 'Upcoming', cls: 'text-[#64748B]' };
    }
  };

  if (!isDriverAuthed) {
    return (
      <div className="max-w-md mx-auto py-4 sm:py-8">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 space-y-5">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">
              Driver Console
            </h1>
            <p className="text-sm text-[#64748B]">
              {selectedDriver?.hasPasscode
                ? 'Select your profile and enter your PIN to start your trip.'
                : 'First time on this device? Choose your profile and set a 4+ character PIN.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label htmlFor="driver-select" className="block text-xs font-medium text-[#64748B] mb-1.5">
                Driver Profile
              </label>
              <select
                id="driver-select"
                value={selectedDriverId}
                onChange={(e) => {
                  setSelectedDriverId(e.target.value);
                  setAuthError(null);
                }}
                className="w-full min-h-[50px] px-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[15px] font-medium text-[#1F2937]"
              >
                {snapshot.drivers.map((d) => {
                  const dBus = snapshot.buses.find((b) => b.id === d.assignedBusId);
                  return (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.employeeCode}) {dBus ? `· ${dBus.registrationNumber}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="driver-pin" className="block text-xs font-medium text-[#64748B] mb-1.5">
                {selectedDriver?.hasPasscode ? 'Driver PIN / Passcode' : 'Create Driver PIN (min 4 chars)'}
              </label>
              <input
                id="driver-pin"
                type="password"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                required
                minLength={4}
                placeholder="Enter PIN"
                className="w-full min-h-[50px] px-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-base text-[#1F2937]"
              />
            </div>

            {authError && (
              <p className="text-sm text-[#B91C1C] bg-[#FEF2F2] rounded-xl px-3.5 py-2.5">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full min-h-[52px] rounded-xl bg-[#16845B] hover:bg-[#0E6848] text-white font-display font-semibold text-base disabled:opacity-60"
            >
              {authLoading
                ? 'Please wait...'
                : selectedDriver?.hasPasscode
                  ? 'Sign In'
                  : 'Set PIN & Open Console'}
            </button>
          </form>

          {demoLoginEnabled && (
            <div className="pt-4 border-t border-[#F1F5F9] space-y-2.5">
              <button
                type="button"
                disabled={authLoading}
                onClick={async () => {
                  setAuthLoading(true);
                  setAuthError(null);
                  try {
                    const data = await apiRequest<{ token: string; user: NonNullable<AuthStatus['currentUser']> }>(
                      '/api/auth/demo/driver',
                      { method: 'POST' },
                    );
                    onAuthSuccess(data.token, data.user);
                    await onRefresh();
                  } catch (err) {
                    setAuthError(err instanceof Error ? err.message : 'Unable to start demo driver session.');
                  } finally {
                    setAuthLoading(false);
                  }
                }}
                className="w-full min-h-[48px] rounded-xl border border-[#16845B] bg-white hover:bg-[#ECFDF5] text-[#0E6848] font-display font-semibold text-sm transition-colors disabled:opacity-60"
              >
                Try Demo Driver Login
              </button>
              <p className="text-xs text-center text-[#64748B]">
                Opens a temporary driver preview session on Route 101 without a PIN.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-10">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1F2937]">
            Driver Console
          </h1>
          <p className="text-sm text-[#64748B]">
            {currentUser?.name} {currentUser?.employeeCode ? `· ${currentUser.employeeCode}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[44px] px-3.5 rounded-xl border border-[#E2E8F0] bg-white text-sm font-medium text-[#475569] hover:text-[#1F2937] flex items-center gap-1.5"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign out</span>
        </button>
      </div>

      {/* Assigned Bus & Live Status Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-medium text-[#64748B]">Assigned Bus</div>
            <div className="font-display text-xl font-bold text-[#1F2937] flex items-center gap-2">
              <BusIcon className="w-5 h-5 text-[#16845B] shrink-0" />
              <span className="truncate">{bus?.serviceName ?? 'No bus assigned'}</span>
            </div>
            <p className="text-sm text-[#475569] tabular-nums">
              {bus?.registrationNumber} · Route {route?.routeNumber ?? '—'}
            </p>
          </div>
          <div className="text-right shrink-0">
            <div className="text-xs font-medium text-[#64748B]">Network</div>
            <div
              className={`text-sm font-semibold flex items-center justify-end gap-1 mt-0.5 ${
                online ? 'text-[#16845B]' : 'text-[#DC2626]'
              }`}
            >
              {online ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              <span>{online ? 'Online' : 'Offline'}</span>
            </div>
          </div>
        </div>

        {/* Route Selection & Auto-Detection Bar */}
        <div className="pt-4 border-t border-[#F1F5F9] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="driver-route-select" className="text-xs font-medium text-[#64748B]">
              Active Route
            </label>
            <button
              type="button"
              onClick={handleDetectRoute}
              disabled={detectLoading}
              className="min-h-[36px] px-3 rounded-lg bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#0E6848] text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-60"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>{detectLoading ? 'Detecting...' : 'Detect My Route'}</span>
            </button>
          </div>

          <select
            id="driver-route-select"
            value={route?.id ?? ''}
            onChange={(e) => handleSetRoute(e.target.value)}
            disabled={actionLoading || !bus}
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-sm font-medium text-[#1F2937]"
          >
            {snapshot.routes
              .filter((r) => r.active)
              .map((r) => (
                <option key={r.id} value={r.id}>
                  Route {r.routeNumber} · {r.name}
                </option>
              ))}
          </select>

          {detected?.data.bestMatch && (
            <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0E6848]">
                    Closest match: Route {detected.data.bestMatch.routeNumber}
                  </p>
                  <p className="text-sm font-medium text-[#1F2937] truncate">
                    {detected.data.bestMatch.routeName}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Nearest stop: {detected.data.bestMatch.nearestStopName} ({detected.data.bestMatch.distanceKm} km)
                  </p>
                </div>
                {detected.data.bestMatch.routeId !== route?.id && (
                  <button
                    type="button"
                    disabled={actionLoading}
                    onClick={() => handleSetRoute(detected.data.bestMatch!.routeId, detected.coords)}
                    className="min-h-[38px] px-3 rounded-lg bg-[#16845B] hover:bg-[#0E6848] text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Switch to Route {detected.data.bestMatch.routeNumber}
                  </button>
                )}
              </div>
              {detected.note && (
                <p className="text-[11px] text-[#64748B]">{detected.note}</p>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#F1F5F9]">
          <div>
            <div className="text-xs text-[#64748B]">Tracking status</div>
            <div className={`text-sm font-semibold mt-0.5 ${activeTrip ? 'text-[#16845B]' : 'text-[#64748B]'}`}>
              {activeTrip
                ? activeTrip.autoAdvance
                  ? 'Auto-updating stops'
                  : 'Live GPS active'
                : 'Stopped'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">GPS permission</div>
            <div className="text-sm font-semibold text-[#1F2937] mt-0.5">
              {gpsStatus === 'sharing'
                ? 'Sharing live'
                : gpsStatus === 'denied'
                  ? 'Denied'
                  : gpsStatus === 'unsupported'
                    ? 'Unavailable'
                    : 'Ready'}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Current location</div>
            <div className="text-sm font-medium text-[#1F2937] mt-0.5 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#16845B] shrink-0" />
              <span className="truncate">{activeTrip?.currentLocationLabel ?? 'At depot'}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#64748B]">Next stop</div>
            <div className="text-sm font-semibold text-[#1F2937] mt-0.5 truncate">
              {activeTrip?.nextStopName ?? routeStopList[0]?.stopName ?? '—'}
            </div>
          </div>
        </div>

        {activeTrip && (
          <p className="text-xs text-[#64748B] tabular-nums">
            Last position update: {formatLastUpdated(activeTrip.lastUpdated, snapshot.serverTime)}
          </p>
        )}
      </div>

      {feedback && (
        <div className="bg-[#ECFDF5] text-[#0E6848] rounded-xl px-4 py-3 text-sm font-medium">
          {feedback}
        </div>
      )}
      {error && (
        <div className="bg-[#FEF2F2] text-[#B91C1C] rounded-xl px-4 py-3 text-sm font-medium">
          {error}
        </div>
      )}

      {/* Large Mobile-Friendly Trip Controls */}
      {!activeTrip ? (
        <div className="space-y-3">
          <button
            type="button"
            disabled={actionLoading || !bus}
            onClick={() => handleStartTrip(true)}
            className="w-full min-h-[60px] rounded-2xl bg-[#16845B] hover:bg-[#0E6848] active:scale-[0.99] text-white font-display font-bold text-lg flex items-center justify-center gap-2.5 shadow-sm disabled:opacity-60"
          >
            <Play className="w-5 h-5 fill-current" />
            <span>Start Trip (Auto-Update Stops)</span>
          </button>
          <p className="text-xs text-center text-[#64748B]">
            Automatically updates your live location and stop progress for passengers.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleToggleDeviceGps}
              className={`min-h-[54px] rounded-2xl font-display font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors ${
                gpsStatus === 'sharing'
                  ? 'bg-[#0E6848] text-white'
                  : 'bg-white border border-[#16845B] text-[#16845B] hover:bg-[#ECFDF5]'
              }`}
            >
              <Navigation className="w-4 h-4" />
              <span>{gpsStatus === 'sharing' ? 'Stop Device GPS' : 'Use Device GPS'}</span>
            </button>

            <button
              type="button"
              disabled={actionLoading}
              onClick={handleToggleAutoAdvance}
              className={`min-h-[54px] rounded-2xl font-display font-semibold text-sm sm:text-base flex items-center justify-center gap-2 transition-colors ${
                activeTrip.autoAdvance
                  ? 'bg-[#14B8A6]/20 text-[#0E6848] border border-[#14B8A6]/50'
                  : 'bg-white border border-[#E2E8F0] text-[#475569] hover:border-[#16845B]/50'
              }`}
            >
              <RefreshCw className="w-4 h-4" />
              <span>{activeTrip.autoAdvance ? 'Auto-Update: ON' : 'Auto-Update: OFF'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={actionLoading}
              onClick={handleAdvanceStop}
              className="min-h-[52px] rounded-2xl bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#1F2937] font-display font-semibold text-sm sm:text-base flex items-center justify-center gap-2"
            >
              <SkipForward className="w-4 h-4" />
              <span>Reached Next Stop</span>
            </button>

            <button
              type="button"
              disabled={actionLoading}
              onClick={handleEndTrip}
              className="min-h-[52px] rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] active:scale-[0.99] text-white font-display font-bold text-sm sm:text-base flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>End Trip</span>
            </button>
          </div>

          {/* One-Tap Delay Status Reporting */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#475569]">
                <Clock className="w-3.5 h-3.5 text-[#16845B]" />
                <span>Report Delay Status</span>
              </div>
              <span className="text-xs font-medium text-[#64748B] tabular-nums">
                {activeTrip.delayMinutes >= 5 ? `Delayed ${activeTrip.delayMinutes}m` : 'On time'}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {[0, 5, 10, 15, 30].map((min) => {
                const isSelected = min === 0 ? activeTrip.delayMinutes < 5 : activeTrip.delayMinutes === min;
                return (
                  <button
                    key={min}
                    type="button"
                    disabled={actionLoading}
                    onClick={() => void handleSetDelay(min)}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold tabular-nums transition-colors disabled:opacity-60 ${
                      isSelected
                        ? min === 0
                          ? 'bg-[#16845B] border-[#16845B] text-white'
                          : 'bg-[#C2410C] border-[#C2410C] text-white'
                        : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#1F2937] hover:border-[#16845B]/50'
                    }`}
                  >
                    {min === 0 ? 'On time' : `+${min}m`}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* GPS Signal Check Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#1F2937] flex items-center gap-2">
              <Satellite className="w-4 h-4 text-[#16845B] shrink-0" />
              GPS Signal Check
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Verify your phone or laptop GPS accuracy before starting a route.
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestGps}
            disabled={gpsDiag?.state === 'testing'}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#0E6848] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span>{gpsDiag?.state === 'testing' ? 'Testing GPS...' : 'Test GPS Signal'}</span>
          </button>
        </div>

        {gpsDiag && gpsDiag.state === 'working' && gpsDiag.lat !== undefined && gpsDiag.lng !== undefined && (
          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
            <div>
              <div className="text-[#64748B]">Signal</div>
              <div className="font-semibold text-[#16845B] mt-0.5">
                Working
              </div>
            </div>
            <div>
              <div className="text-[#64748B]">Accuracy</div>
              <div
                className={`font-mono font-semibold mt-0.5 ${
                  (gpsDiag.accuracyM ?? 999) <= 30
                    ? 'text-[#16845B]'
                    : (gpsDiag.accuracyM ?? 999) <= 100
                      ? 'text-[#B45309]'
                      : 'text-[#C2410C]'
                }`}
              >
                ±{Math.round(gpsDiag.accuracyM ?? 0)}m{' '}
                <span className="font-sans font-normal text-[#64748B]">
                  {(gpsDiag.accuracyM ?? 999) <= 30
                    ? 'Good'
                    : (gpsDiag.accuracyM ?? 999) <= 100
                      ? 'Fair'
                      : 'Weak'}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[#64748B]">Coordinates</div>
              <div className="font-mono text-[#1F2937] mt-0.5 truncate">
                {gpsDiag.lat.toFixed(4)}, {gpsDiag.lng.toFixed(4)}
              </div>
            </div>
            <div className="sm:text-right">
              <div className="text-[#64748B]">Pings</div>
              <div className="font-mono text-[#1F2937] mt-0.5">
                {gpsPingCount} · {gpsDiag.timestamp ? formatLastUpdated(gpsDiag.timestamp, snapshot.serverTime) : 'now'}
              </div>
            </div>
          </div>
        )}

        {gpsDiag && (gpsDiag.state === 'denied' || gpsDiag.state === 'unavailable' || gpsDiag.state === 'timeout') && (
          <div className="rounded-xl bg-[#FEF2F2] text-[#B91C1C] px-3.5 py-2.5 text-xs font-medium leading-relaxed">
            {gpsDiag.message}
          </div>
        )}
      </div>

      {/* Live Route Stops Panel — Updates Automatically */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-3 pb-2 border-b border-[#F1F5F9]">
          <div>
            <h2 className="font-display text-base font-bold text-[#1F2937]">
              Route Stops &amp; Auto Status
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {route ? `Route ${route.routeNumber} · ${route.stops.length} stops` : 'Select a route above'}
            </p>
          </div>
          <span className="text-xs font-medium text-[#16845B]">
            {activeTrip ? 'Updating live' : 'Ready'}
          </span>
        </div>

        {routeStopList.length === 0 ? (
          <p className="text-sm text-[#64748B] py-4 text-center">No stops configured for this route.</p>
        ) : (
          <ol className="relative space-y-0">
            {routeStopList.map((ev, idx) => {
              const isLast = idx === routeStopList.length - 1;
              const st = statusMeta(ev.status);
              return (
                <li key={ev.stopId} className="relative flex items-start gap-3.5 pb-4 last:pb-0">
                  {!isLast && (
                    <span
                      className={`absolute left-[11px] top-6 bottom-0 w-[2px] ${
                        ev.status === 'passed' ? 'bg-[#16845B]' : 'bg-[#E2E8F0]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <div className="relative z-10 mt-0.5">{renderStopDot(ev.status)}</div>
                  <div className="min-w-0 flex-1 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div
                        className={`text-[15px] truncate ${
                          ev.status === 'current'
                            ? 'font-bold text-[#0E6848]'
                            : ev.status === 'approaching'
                              ? 'font-semibold text-[#1F2937]'
                              : 'font-medium text-[#1F2937]'
                        }`}
                      >
                        {ev.stopName}
                      </div>
                      <div className={`text-xs ${st.cls}`}>
                        {st.label}
                        {ev.distanceFromStartKm > 0 && (
                          <span className="text-[#64748B] font-normal ml-1.5 tabular-nums">
                            · {ev.distanceFromStartKm} km
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="font-mono text-xs text-[#475569] shrink-0 tabular-nums">
                      {formatTime12h(ev.actualTime || ev.scheduledTime)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
