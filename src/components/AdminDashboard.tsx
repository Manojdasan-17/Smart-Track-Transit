import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bus as BusIcon,
  Check,
  Clock,
  Edit3,
  LayoutDashboard,
  LocateFixed,
  LogOut,
  MapPin,
  Navigation,
  Plus,
  Route as RouteIcon,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AnalyticsSummary,
  AuthStatus,
  Bus,
  BusRoute,
  Driver,
  ServiceAlert,
  Stop,
  StopEventStatus,
  TransitSnapshot,
  Trip,
} from '../types/transit';
import { apiRequest, formatLastUpdated, formatTime12h } from '../utils/format';
import { LiveBusMap } from './LiveBusMap';
import { StopLocationPicker } from './StopLocationPicker';
import { VillageTimetablePanel } from './VillageTimetablePanel';

interface AdminDashboardProps {
  snapshot: TransitSnapshot;
  token: string | null;
  currentUser: AuthStatus['currentUser'];
  adminConfigured: boolean;
  demoAdminEnabled: boolean;
  onAuthSuccess: (token: string, user: NonNullable<AuthStatus['currentUser']>) => void;
  onLogout: () => void;
  onRefresh: () => Promise<void>;
}

type AdminSection = 'overview' | 'live' | 'schedules' | 'stops' | 'routes' | 'buses' | 'drivers' | 'alerts' | 'reports';

interface RouteStopDraft {
  stopId: string;
  distanceFromStartKm: string;
  scheduledOffsetMin: string;
}

export function AdminDashboard({
  snapshot,
  token,
  currentUser,
  adminConfigured,
  demoAdminEnabled,
  onAuthSuccess,
  onLogout,
  onRefresh,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tableQuery, setTableQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Stop / Village form
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [showStopMap, setShowStopMap] = useState(false);
  const [stopForm, setStopForm] = useState({
    name: '',
    villageCode: '',
    district: 'Tiruchirappalli',
    lat: '10.8100',
    lng: '78.7100',
    landmark: '',
  });

  // Route form
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [addStopPickId, setAddStopPickId] = useState('');
  const [routeForm, setRouteForm] = useState({
    routeNumber: '',
    name: '',
    busType: 'Rural Express' as BusRoute['busType'],
    frequencyMin: '30',
    firstDeparture: '06:00',
    lastDeparture: '21:00',
    fareBaseInr: '12',
    popular: true,
    active: true,
    stops: [
      { stopId: 'stop-trichy-central', distanceFromStartKm: '0', scheduledOffsetMin: '0' },
      { stopId: 'stop-thiruverumbur', distanceFromStartKm: '', scheduledOffsetMin: '' },
    ] as RouteStopDraft[],
  });

  // Bus form
  const [editingBusId, setEditingBusId] = useState<string | null>(null);
  const [busForm, setBusForm] = useState({
    registrationNumber: '',
    serviceName: '',
    routeId: snapshot.routes[0]?.id ?? '',
    driverId: '',
    capacity: '50',
    busType: 'Rural Express' as Bus['busType'],
    status: 'idle' as Bus['status'],
  });

  // Driver form
  const [editingDriverId, setEditingDriverId] = useState<string | null>(null);
  const [driverForm, setDriverForm] = useState({
    employeeCode: '',
    name: '',
    phone: '',
    assignedBusId: '',
    passcode: '',
    active: true,
  });

  // Trip form
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [tripForm, setTripForm] = useState({
    busId: snapshot.buses[0]?.id ?? '',
    routeId: snapshot.routes[0]?.id ?? '',
    driverId: '',
    status: 'live' as Trip['status'],
    departureTime: '08:00',
    delayMinutes: '0',
    speedKmh: '34',
    routeProgress: '0.05',
    autoAdvance: true,
    currentLocationLabel: '',
  });

  // Alert form
  const [editingAlertId, setEditingAlertId] = useState<string | null>(null);
  const [alertForm, setAlertForm] = useState({
    title: '',
    message: '',
    severity: 'info' as ServiceAlert['severity'],
    routeId: '',
    active: true,
  });

  const isAdmin = Boolean(token && currentUser?.role === 'admin');

  const loadAnalytics = async () => {
    if (!isAdmin || !token) return;
    try {
      const data = await apiRequest<AnalyticsSummary>('/api/admin/analytics', {}, token);
      setAnalytics(data);
    } catch {
      // Non-fatal
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, [isAdmin, token, snapshot.serverTime]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = setTimeout(() => setConfirmDeleteId(null), 4500);
    return () => clearTimeout(t);
  }, [confirmDeleteId]);

  const showSuccess = (msg: string) => {
    setStatusMsg(msg);
    setErrorMsg(null);
    setTimeout(() => setStatusMsg(null), 4000);
  };

  const showError = (err: unknown, fallback: string) => {
    setErrorMsg(err instanceof Error ? err.message : fallback);
    setStatusMsg(null);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    try {
      const endpoint = adminConfigured ? '/api/auth/admin/login' : '/api/auth/admin/setup';
      const data = await apiRequest<{ token: string; user: NonNullable<AuthStatus['currentUser']> }>(
        endpoint,
        { method: 'POST', body: JSON.stringify({ password }) },
      );
      setPassword('');
      onAuthSuccess(data.token, data.user);
      await onRefresh();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const stopsMap = useMemo(() => new Map<string, Stop>(snapshot.stops.map((s) => [s.id, s])), [snapshot.stops]);
  const routesMap = useMemo(() => new Map<string, BusRoute>(snapshot.routes.map((r) => [r.id, r])), [snapshot.routes]);
  const busesMap = useMemo(() => new Map<string, Bus>(snapshot.buses.map((b) => [b.id, b])), [snapshot.buses]);
  const driversMap = useMemo(() => new Map<string, Driver>(snapshot.drivers.map((d) => [d.id, d])), [snapshot.drivers]);

  const multiLiveTrips = useMemo(() => {
    return snapshot.trips
      .filter((t) => t.status === 'live' || t.status === 'delayed')
      .map((trip) => {
        const route = routesMap.get(trip.routeId);
        const bus = busesMap.get(trip.busId);
        if (!route || !bus) return null;
        return { trip, route, bus };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [snapshot.trips, routesMap, busesMap]);

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto py-4 sm:py-8">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 space-y-5">
          <div className="space-y-1">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">
              Admin Dashboard
            </h1>
            <p className="text-sm text-[#64748B]">
              {adminConfigured
                ? 'Enter the administrator password to control all villages, stops, routes, buses, drivers, trips, and alerts.'
                : 'First-run setup: create an administrator password (at least 6 characters) to unlock full management controls.'}
            </p>
          </div>
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-[#64748B] mb-1.5">
                {adminConfigured ? 'Admin Password' : 'Create Admin Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={adminConfigured ? 1 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-base text-[#1F2937]"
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
              className="w-full min-h-[50px] rounded-xl bg-[#16845B] hover:bg-[#0E6848] text-white font-display font-semibold text-base disabled:opacity-60"
            >
              {authLoading
                ? 'Please wait...'
                : adminConfigured
                  ? 'Sign In to Admin'
                  : 'Create Password & Continue'}
            </button>
          </form>

          {demoAdminEnabled && (
            <div className="pt-4 border-t border-[#F1F5F9] space-y-2.5">
              <button
                type="button"
                disabled={authLoading}
                onClick={async () => {
                  setAuthLoading(true);
                  setAuthError(null);
                  try {
                    const data = await apiRequest<{ token: string; user: NonNullable<AuthStatus['currentUser']> }>(
                      '/api/auth/demo/admin',
                      { method: 'POST' },
                    );
                    onAuthSuccess(data.token, data.user);
                    await onRefresh();
                  } catch (err) {
                    setAuthError(err instanceof Error ? err.message : 'Unable to start demo admin session.');
                  } finally {
                    setAuthLoading(false);
                  }
                }}
                className="w-full min-h-[48px] rounded-xl border border-[#16845B] bg-white hover:bg-[#ECFDF5] text-[#0E6848] font-display font-semibold text-sm transition-colors disabled:opacity-60"
              >
                Try Demo Admin Login
              </button>
              <p className="text-xs text-center text-[#64748B]">
                Opens a temporary full-control admin session to manage every operation.
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  const navItems: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'live', label: 'Live & Trips', icon: Navigation },
    { id: 'schedules', label: 'Village Buses', icon: Clock },
    { id: 'stops', label: 'Villages & Stops', icon: MapPin },
    { id: 'routes', label: 'Routes', icon: RouteIcon },
    { id: 'buses', label: 'Buses', icon: BusIcon },
    { id: 'drivers', label: 'Drivers', icon: Users },
    { id: 'alerts', label: 'Alerts', icon: AlertTriangle },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
  ];

  // --- Form Reset Helpers ---
  const resetStopForm = () => {
    setEditingStopId(null);
    setStopForm({ name: '', villageCode: '', district: 'Tiruchirappalli', lat: '10.8100', lng: '78.7100', landmark: '' });
  };

  const resetRouteForm = () => {
    setEditingRouteId(null);
    setAddStopPickId('');
    setRouteForm({
      routeNumber: '',
      name: '',
      busType: 'Rural Express',
      frequencyMin: '30',
      firstDeparture: '06:00',
      lastDeparture: '21:00',
      fareBaseInr: '12',
      popular: true,
      active: true,
      stops: [
        { stopId: snapshot.stops[0]?.id ?? '', distanceFromStartKm: '0', scheduledOffsetMin: '0' },
        { stopId: snapshot.stops[1]?.id ?? '', distanceFromStartKm: '', scheduledOffsetMin: '' },
      ].filter((s) => s.stopId),
    });
  };

  const resetBusForm = () => {
    setEditingBusId(null);
    setBusForm({
      registrationNumber: '',
      serviceName: '',
      routeId: snapshot.routes[0]?.id ?? '',
      driverId: '',
      capacity: '50',
      busType: 'Rural Express',
      status: 'idle',
    });
  };

  const resetDriverForm = () => {
    setEditingDriverId(null);
    setDriverForm({
      employeeCode: '',
      name: '',
      phone: '',
      assignedBusId: '',
      passcode: '',
      active: true,
    });
  };

  const resetTripForm = () => {
    setEditingTripId(null);
    setTripForm({
      busId: snapshot.buses[0]?.id ?? '',
      routeId: snapshot.routes[0]?.id ?? '',
      driverId: '',
      status: 'live',
      departureTime: '08:00',
      delayMinutes: '0',
      speedKmh: '34',
      routeProgress: '0.05',
      autoAdvance: true,
      currentLocationLabel: '',
    });
  };

  const resetAlertForm = () => {
    setEditingAlertId(null);
    setAlertForm({ title: '', message: '', severity: 'info', routeId: '', active: true });
  };

  // --- CRUD Handlers ---
  const handleSaveStop = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const endpoint = editingStopId ? `/api/admin/stops/${editingStopId}` : '/api/admin/stops';
      await apiRequest(
        endpoint,
        {
          method: editingStopId ? 'PUT' : 'POST',
          body: JSON.stringify({
            id: editingStopId || undefined,
            name: stopForm.name,
            villageCode: stopForm.villageCode,
            district: stopForm.district,
            lat: Number(stopForm.lat),
            lng: Number(stopForm.lng),
            landmark: stopForm.landmark,
          }),
        },
        token,
      );
      showSuccess(editingStopId ? 'Village / stop updated.' : 'New village / stop added.');
      resetStopForm();
      await onRefresh();
    } catch (err) {
      showError(err, 'Failed to save village stop.');
    }
  };

  const handleEditStop = (stop: Stop) => {
    setEditingStopId(stop.id);
    setStopForm({
      name: stop.name,
      villageCode: stop.villageCode,
      district: stop.district,
      lat: String(stop.lat),
      lng: String(stop.lng),
      landmark: stop.landmark ?? '',
    });
    setShowStopMap(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUseMyLocationForStop = () => {
    if (!navigator.geolocation) {
      showError(new Error('GPS is not supported on this device.'), 'GPS unavailable');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setStopForm((prev) => ({
          ...prev,
          lat: pos.coords.latitude.toFixed(5),
          lng: pos.coords.longitude.toFixed(5),
        }));
        setShowStopMap(true);
        showSuccess('Filled coordinates from your current GPS location.');
      },
      () => showError(new Error('Location permission denied. Enter coordinates or pick on map.'), 'GPS error'),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleDeleteStop = async (id: string) => {
    if (confirmDeleteId !== `stop:${id}`) {
      setConfirmDeleteId(`stop:${id}`);
      return;
    }
    try {
      await apiRequest(`/api/admin/stops/${id}`, { method: 'DELETE' }, token);
      if (editingStopId === id) resetStopForm();
      setConfirmDeleteId(null);
      await onRefresh();
      showSuccess('Village / stop deleted.');
    } catch (err) {
      setConfirmDeleteId(null);
      showError(err, 'Could not delete stop.');
    }
  };

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const endpoint = editingRouteId ? `/api/admin/routes/${editingRouteId}` : '/api/admin/routes';
      const stopsPayload = routeForm.stops.map((s, idx) => ({
        stopId: s.stopId,
        order: idx,
        distanceFromStartKm: s.distanceFromStartKm === '' ? 0 : Number(s.distanceFromStartKm),
        scheduledOffsetMin: s.scheduledOffsetMin === '' ? 0 : Number(s.scheduledOffsetMin),
      }));
      await apiRequest(
        endpoint,
        {
          method: editingRouteId ? 'PUT' : 'POST',
          body: JSON.stringify({
            id: editingRouteId || undefined,
            routeNumber: routeForm.routeNumber,
            name: routeForm.name,
            busType: routeForm.busType,
            frequencyMin: Number(routeForm.frequencyMin),
            firstDeparture: routeForm.firstDeparture,
            lastDeparture: routeForm.lastDeparture,
            fareBaseInr: Number(routeForm.fareBaseInr),
            stops: stopsPayload,
            popular: routeForm.popular,
            active: routeForm.active,
          }),
        },
        token,
      );
      showSuccess(editingRouteId ? 'Route updated and synced to live buses.' : 'New route created and live for passengers.');
      resetRouteForm();
      await onRefresh();
    } catch (err) {
      showError(err, 'Failed to save route.');
    }
  };

  const handleEditRoute = (r: BusRoute) => {
    setEditingRouteId(r.id);
    setRouteForm({
      routeNumber: r.routeNumber,
      name: r.name,
      busType: r.busType,
      frequencyMin: String(r.frequencyMin),
      firstDeparture: r.firstDeparture,
      lastDeparture: r.lastDeparture,
      fareBaseInr: String(r.fareBaseInr),
      popular: r.popular,
      active: r.active,
      stops: r.stops.map((s) => ({
        stopId: s.stopId,
        distanceFromStartKm: String(s.distanceFromStartKm),
        scheduledOffsetMin: String(s.scheduledOffsetMin),
      })),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleRouteActive = async (r: BusRoute) => {
    try {
      await apiRequest(
        `/api/admin/routes/${r.id}`,
        { method: 'PUT', body: JSON.stringify({ ...r, active: !r.active }) },
        token,
      );
      await onRefresh();
      showSuccess(`Route ${r.routeNumber} ${!r.active ? 'activated' : 'paused'}.`);
    } catch (err) {
      showError(err, 'Could not update route status.');
    }
  };

  const handleDeleteRoute = async (id: string) => {
    if (confirmDeleteId !== `route:${id}`) {
      setConfirmDeleteId(`route:${id}`);
      return;
    }
    try {
      await apiRequest(`/api/admin/routes/${id}`, { method: 'DELETE' }, token);
      if (editingRouteId === id) resetRouteForm();
      setConfirmDeleteId(null);
      await onRefresh();
      showSuccess('Route deleted.');
    } catch (err) {
      setConfirmDeleteId(null);
      showError(err, 'Could not delete route.');
    }
  };

  const handleMoveRouteStop = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    setRouteForm((prev) => {
      if (target < 0 || target >= prev.stops.length) return prev;
      const next = [...prev.stops];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return { ...prev, stops: next };
    });
  };

  const handleSaveBus = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const endpoint = editingBusId ? `/api/admin/buses/${editingBusId}` : '/api/admin/buses';
      await apiRequest(
        endpoint,
        {
          method: editingBusId ? 'PUT' : 'POST',
          body: JSON.stringify({
            id: editingBusId || undefined,
            registrationNumber: busForm.registrationNumber,
            serviceName: busForm.serviceName,
            routeId: busForm.routeId || snapshot.routes[0]?.id,
            driverId: busForm.driverId || null,
            capacity: Number(busForm.capacity),
            busType: busForm.busType,
            status: busForm.status,
          }),
        },
        token,
      );
      showSuccess(editingBusId ? 'Bus updated.' : 'New bus added to fleet.');
      resetBusForm();
      await onRefresh();
    } catch (err) {
      showError(err, 'Failed to save bus.');
    }
  };

  const handleEditBus = (b: Bus) => {
    setEditingBusId(b.id);
    setBusForm({
      registrationNumber: b.registrationNumber,
      serviceName: b.serviceName,
      routeId: b.routeId,
      driverId: b.driverId ?? '',
      capacity: String(b.capacity),
      busType: b.busType,
      status: b.status,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickBusUpdate = async (bus: Bus, patch: Partial<Pick<Bus, 'routeId' | 'driverId' | 'status'>>) => {
    try {
      await apiRequest(
        `/api/admin/buses/${bus.id}`,
        { method: 'PUT', body: JSON.stringify({ ...bus, ...patch }) },
        token,
      );
      await onRefresh();
      showSuccess(`${bus.registrationNumber} updated.`);
    } catch (err) {
      showError(err, 'Could not update bus.');
    }
  };

  const handleDeleteBus = async (id: string) => {
    if (confirmDeleteId !== `bus:${id}`) {
      setConfirmDeleteId(`bus:${id}`);
      return;
    }
    try {
      await apiRequest(`/api/admin/buses/${id}`, { method: 'DELETE' }, token);
      if (editingBusId === id) resetBusForm();
      setConfirmDeleteId(null);
      await onRefresh();
      showSuccess('Bus removed.');
    } catch (err) {
      setConfirmDeleteId(null);
      showError(err, 'Could not delete bus.');
    }
  };

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const endpoint = editingDriverId ? `/api/admin/drivers/${editingDriverId}` : '/api/admin/drivers';
      await apiRequest(
        endpoint,
        {
          method: editingDriverId ? 'PUT' : 'POST',
          body: JSON.stringify({
            id: editingDriverId || undefined,
            employeeCode: driverForm.employeeCode,
            name: driverForm.name,
            phone: driverForm.phone,
            assignedBusId: driverForm.assignedBusId || null,
            passcode: driverForm.passcode,
            active: driverForm.active,
          }),
        },
        token,
      );
      showSuccess(editingDriverId ? 'Driver updated.' : 'New driver added.');
      resetDriverForm();
      await onRefresh();
    } catch (err) {
      showError(err, 'Failed to save driver.');
    }
  };

  const handleEditDriver = (d: Driver) => {
    setEditingDriverId(d.id);
    setDriverForm({
      employeeCode: d.employeeCode,
      name: d.name,
      phone: d.phone,
      assignedBusId: d.assignedBusId ?? '',
      passcode: '',
      active: d.active,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickAssignBus = async (busId: string | null, driverId: string | null, label: string) => {
    try {
      await apiRequest(
        '/api/admin/assignments',
        { method: 'PATCH', body: JSON.stringify({ busId, driverId }) },
        token,
      );
      await onRefresh();
      showSuccess(label);
    } catch (err) {
      showError(err, 'Could not update assignment.');
    }
  };

  const handleDeleteDriver = async (id: string) => {
    if (confirmDeleteId !== `driver:${id}`) {
      setConfirmDeleteId(`driver:${id}`);
      return;
    }
    try {
      await apiRequest(`/api/admin/drivers/${id}`, { method: 'DELETE' }, token);
      if (editingDriverId === id) resetDriverForm();
      setConfirmDeleteId(null);
      await onRefresh();
      showSuccess('Driver removed.');
    } catch (err) {
      setConfirmDeleteId(null);
      showError(err, 'Could not delete driver.');
    }
  };

  const handleSaveTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const endpoint = editingTripId ? `/api/admin/trips/${editingTripId}` : '/api/admin/trips';
      await apiRequest(
        endpoint,
        {
          method: editingTripId ? 'PUT' : 'POST',
          body: JSON.stringify({
            busId: tripForm.busId,
            routeId: tripForm.routeId,
            driverId: tripForm.driverId || null,
            status: tripForm.status,
            departureTime: tripForm.departureTime,
            delayMinutes: Number(tripForm.delayMinutes) || 0,
            speedKmh: Number(tripForm.speedKmh) || 34,
            routeProgress: Number(tripForm.routeProgress) || 0,
            autoAdvance: tripForm.autoAdvance,
            currentLocationLabel: tripForm.currentLocationLabel,
          }),
        },
        token,
      );
      showSuccess(editingTripId ? 'Trip updated.' : 'Trip created and synced live.');
      resetTripForm();
      await onRefresh();
    } catch (err) {
      showError(err, 'Failed to save trip.');
    }
  };

  const handleEditTrip = (t: Trip) => {
    setEditingTripId(t.id);
    setTripForm({
      busId: t.busId,
      routeId: t.routeId,
      driverId: t.driverId ?? '',
      status: t.status,
      departureTime: t.departureTime,
      delayMinutes: String(t.delayMinutes),
      speedKmh: String(t.speedKmh),
      routeProgress: String(Math.round(t.routeProgress * 100) / 100),
      autoAdvance: t.autoAdvance,
      currentLocationLabel: t.currentLocationLabel,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleQuickTripStatus = async (t: Trip, nextStatus: Trip['status']) => {
    try {
      await apiRequest(
        `/api/admin/trips/${t.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            busId: t.busId,
            routeId: t.routeId,
            driverId: t.driverId,
            status: nextStatus,
            departureTime: t.departureTime,
            delayMinutes: nextStatus === 'delayed' ? Math.max(10, t.delayMinutes) : 0,
            autoAdvance: nextStatus === 'live' || nextStatus === 'delayed',
            routeProgress: t.routeProgress,
          }),
        },
        token,
      );
      await onRefresh();
      showSuccess(`Trip marked ${nextStatus}.`);
    } catch (err) {
      showError(err, 'Could not update trip status.');
    }
  };

  const handleDeleteTrip = async (id: string) => {
    if (confirmDeleteId !== `trip:${id}`) {
      setConfirmDeleteId(`trip:${id}`);
      return;
    }
    try {
      await apiRequest(`/api/admin/trips/${id}`, { method: 'DELETE' }, token);
      if (editingTripId === id) resetTripForm();
      setConfirmDeleteId(null);
      await onRefresh();
      showSuccess('Trip deleted.');
    } catch (err) {
      setConfirmDeleteId(null);
      showError(err, 'Could not delete trip.');
    }
  };

  const handleSaveAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const endpoint = editingAlertId ? `/api/admin/alerts/${editingAlertId}` : '/api/admin/alerts';
      await apiRequest(
        endpoint,
        {
          method: editingAlertId ? 'PUT' : 'POST',
          body: JSON.stringify({
            id: editingAlertId || undefined,
            title: alertForm.title,
            message: alertForm.message,
            severity: alertForm.severity,
            routeId: alertForm.routeId || undefined,
            active: alertForm.active,
          }),
        },
        token,
      );
      showSuccess(editingAlertId ? 'Service alert updated.' : 'Service alert published to passengers.');
      resetAlertForm();
      await onRefresh();
    } catch (err) {
      showError(err, 'Failed to save alert.');
    }
  };

  const handleEditAlert = (a: ServiceAlert) => {
    setEditingAlertId(a.id);
    setAlertForm({
      title: a.title,
      message: a.message,
      severity: a.severity,
      routeId: a.routeId ?? '',
      active: a.active,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleAlertActive = async (a: ServiceAlert) => {
    try {
      await apiRequest(
        `/api/admin/alerts/${a.id}`,
        { method: 'PUT', body: JSON.stringify({ ...a, active: !a.active }) },
        token,
      );
      await onRefresh();
      showSuccess(`Alert ${!a.active ? 'activated' : 'hidden'}.`);
    } catch (err) {
      showError(err, 'Could not update alert.');
    }
  };

  const handleDeleteAlert = async (id: string) => {
    if (confirmDeleteId !== `alert:${id}`) {
      setConfirmDeleteId(`alert:${id}`);
      return;
    }
    try {
      await apiRequest(`/api/admin/alerts/${id}`, { method: 'DELETE' }, token);
      if (editingAlertId === id) resetAlertForm();
      setConfirmDeleteId(null);
      await onRefresh();
      showSuccess('Alert deleted.');
    } catch (err) {
      setConfirmDeleteId(null);
      showError(err, 'Could not delete alert.');
    }
  };

  const handleUpdateStopEvent = async (tripId: string, stopId: string, status: StopEventStatus) => {
    try {
      await apiRequest(
        `/api/admin/trips/${tripId}/stops/${stopId}`,
        { method: 'PATCH', body: JSON.stringify({ status }) },
        token,
      );
      await onRefresh();
      showSuccess('Stop event updated.');
    } catch (err) {
      showError(err, 'Failed to update stop event.');
    }
  };

  const filteredStops = snapshot.stops.filter((s) => {
    const q = tableQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.villageCode.toLowerCase().includes(q) ||
      s.district.toLowerCase().includes(q) ||
      (s.landmark ?? '').toLowerCase().includes(q)
    );
  });

  const filteredRoutes = snapshot.routes.filter((r) => {
    const q = tableQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.routeNumber.toLowerCase().includes(q) ||
      r.name.toLowerCase().includes(q) ||
      r.busType.toLowerCase().includes(q)
    );
  });

  const filteredBuses = snapshot.buses.filter((b) => {
    const q = tableQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      b.serviceName.toLowerCase().includes(q) ||
      b.registrationNumber.toLowerCase().includes(q) ||
      b.status.toLowerCase().includes(q)
    );
  });

  const filteredDrivers = snapshot.drivers.filter((d) => {
    const q = tableQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      d.name.toLowerCase().includes(q) ||
      d.employeeCode.toLowerCase().includes(q) ||
      d.phone.toLowerCase().includes(q)
    );
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-10">
      {/* Sidebar */}
      <aside className="lg:col-span-3 space-y-4">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-3 space-y-1">
          <div className="px-3 py-2 flex items-center justify-between border-b border-[#F1F5F9] mb-1">
            <span className="font-display font-bold text-sm text-[#1F2937]">Admin Control</span>
            <button
              type="button"
              onClick={onLogout}
              className="text-xs font-medium text-[#64748B] hover:text-[#DC2626] flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              Exit
            </button>
          </div>
          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setTableQuery('');
                    setConfirmDeleteId(null);
                  }}
                  className={`min-h-[42px] px-3 py-2 rounded-xl text-sm font-medium flex items-center gap-2.5 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-[#16845B] text-white'
                      : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Main Content */}
      <div className="lg:col-span-9 space-y-5 min-w-0">
        {statusMsg && (
          <div className="bg-[#ECFDF5] text-[#0E6848] border border-[#A7F3D0] rounded-xl px-4 py-3 text-sm font-medium flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              {statusMsg}
            </span>
            <button type="button" onClick={() => setStatusMsg(null)} aria-label="Dismiss">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {errorMsg && (
          <div className="bg-[#FEF2F2] text-[#B91C1C] border border-[#FECACA] rounded-xl px-4 py-3 text-sm font-medium flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* OVERVIEW */}
        {section === 'overview' && (
          <div className="space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#1F2937]">Operations Control</h1>
              <p className="text-sm text-[#64748B]">
                Manage every village, bus stop, route, bus, driver assignment, trip, and passenger alert. Changes update live everywhere.
              </p>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">Live buses</div>
                <div className="font-display text-2xl font-bold text-[#16845B] mt-1">{multiLiveTrips.length}</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">Active routes</div>
                <div className="font-display text-2xl font-bold text-[#1F2937] mt-1">
                  {snapshot.routes.filter((r) => r.active).length}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">Villages &amp; stops</div>
                <div className="font-display text-2xl font-bold text-[#1F2937] mt-1">{snapshot.stops.length}</div>
              </div>
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">Drivers / Buses</div>
                <div className="font-display text-2xl font-bold text-[#0E6848] mt-1">
                  {snapshot.drivers.length} / {snapshot.buses.length}
                </div>
              </div>
            </div>

            {/* Quick Admin Actions */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
              <h2 className="font-display text-sm font-bold text-[#1F2937]">Quick Actions</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {[
                  { label: '+ Village / Stop', target: 'stops' as AdminSection },
                  { label: '+ New Route', target: 'routes' as AdminSection },
                  { label: '+ New Bus', target: 'buses' as AdminSection },
                  { label: '+ Driver / Assign', target: 'drivers' as AdminSection },
                  { label: '+ Launch Trip', target: 'live' as AdminSection },
                  { label: '+ Service Alert', target: 'alerts' as AdminSection },
                ].map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={() => {
                      setSection(act.target);
                      setTableQuery('');
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#E2E8F0] hover:border-[#16845B] hover:bg-[#ECFDF5] text-xs font-semibold text-[#0E6848] transition-colors"
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            </div>

            <VillageTimetablePanel
              snapshot={snapshot}
              compact
              onViewAll={() => {
                setSection('schedules');
                setTableQuery('');
              }}
            />

            <div className="space-y-3">
              <h2 className="font-display text-base font-bold text-[#1F2937]">Active Fleet Map</h2>
              <LiveBusMap
                stops={snapshot.stops}
                multiTrips={multiLiveTrips}
                serverTime={snapshot.serverTime}
                heightClass="h-[360px]"
              />
            </div>
          </div>
        )}

        {/* VILLAGE BUSES & TIMETABLES */}
        {section === 'schedules' && <VillageTimetablePanel snapshot={snapshot} />}

        {/* LIVE & TRIPS */}
        {section === 'live' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">Live Fleet &amp; Trips</h1>

            <form onSubmit={handleSaveTrip} className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1F2937]">
                  {editingTripId ? 'Edit Trip' : 'Create or Launch New Trip'}
                </h2>
                {editingTripId && (
                  <button
                    type="button"
                    onClick={resetTripForm}
                    className="text-xs font-medium text-[#64748B] hover:text-[#1F2937]"
                  >
                    Cancel edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  required
                  value={tripForm.busId}
                  onChange={(e) => {
                    const b = busesMap.get(e.target.value);
                    setTripForm({
                      ...tripForm,
                      busId: e.target.value,
                      routeId: b?.routeId || tripForm.routeId,
                      driverId: b?.driverId || tripForm.driverId,
                    });
                  }}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  {snapshot.buses.map((b) => (
                    <option key={b.id} value={b.id}>{b.registrationNumber} · {b.serviceName}</option>
                  ))}
                </select>
                <select
                  required
                  value={tripForm.routeId}
                  onChange={(e) => setTripForm({ ...tripForm, routeId: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  {snapshot.routes.map((r) => (
                    <option key={r.id} value={r.id}>{r.routeNumber} · {r.name}</option>
                  ))}
                </select>
                <select
                  value={tripForm.driverId}
                  onChange={(e) => setTripForm({ ...tripForm, driverId: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="">No driver assigned</option>
                  {snapshot.drivers.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} ({d.employeeCode})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <select
                  value={tripForm.status}
                  onChange={(e) => setTripForm({ ...tripForm, status: e.target.value as Trip['status'] })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="live">Live Now</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="delayed">Delayed</option>
                  <option value="completed">Completed</option>
                </select>
                <input
                  type="time"
                  value={tripForm.departureTime}
                  onChange={(e) => setTripForm({ ...tripForm, departureTime: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  type="number"
                  min={0}
                  max={240}
                  placeholder="Delay (min)"
                  value={tripForm.delayMinutes}
                  onChange={(e) => setTripForm({ ...tripForm, delayMinutes: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  type="number"
                  min={0}
                  max={1}
                  step="0.05"
                  placeholder="Progress (0-1)"
                  value={tripForm.routeProgress}
                  onChange={(e) => setTripForm({ ...tripForm, routeProgress: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-mono"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#475569] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tripForm.autoAdvance}
                    onChange={(e) => setTripForm({ ...tripForm, autoAdvance: e.target.checked })}
                    className="w-4 h-4 accent-[#16845B]"
                  />
                  Auto-advance live bus along route stops
                </label>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[#16845B] hover:bg-[#0E6848] text-white text-sm font-semibold flex items-center gap-1.5"
                >
                  {editingTripId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  {editingTripId ? 'Update Trip' : 'Create Trip'}
                </button>
              </div>
            </form>

            <LiveBusMap
              stops={snapshot.stops}
              multiTrips={multiLiveTrips}
              serverTime={snapshot.serverTime}
              heightClass="h-[320px]"
            />

            {/* All Trips Table */}
            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-medium">Bus &amp; Route</th>
                    <th className="py-3 px-4 font-medium">Driver</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium">Time</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {snapshot.trips.map((t) => {
                    const bus = busesMap.get(t.busId);
                    const route = routesMap.get(t.routeId);
                    const drv = t.driverId ? driversMap.get(t.driverId) : undefined;
                    return (
                      <tr key={t.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#1F2937]">
                            <span className="font-mono text-[#0E6848] mr-1.5">{route?.routeNumber ?? '—'}</span>
                            {bus?.serviceName ?? t.busId}
                          </div>
                          <div className="text-xs text-[#64748B]">{t.currentLocationLabel}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#475569]">{drv?.name ?? 'Unassigned'}</td>
                        <td className="py-3 px-4">
                          <select
                            value={t.status}
                            onChange={(e) => void handleQuickTripStatus(t, e.target.value as Trip['status'])}
                            className="px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium capitalize"
                          >
                            <option value="live">Live</option>
                            <option value="scheduled">Scheduled</option>
                            <option value="delayed">Delayed</option>
                            <option value="completed">Completed</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatTime12h(t.departureTime)}
                          {t.delayMinutes > 0 && <span className="text-[#C2410C] ml-1">(+{t.delayMinutes}m)</span>}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEditTrip(t)}
                            className="p-2 text-[#475569] hover:text-[#16845B]"
                            aria-label="Edit trip"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTrip(t.id)}
                            className={`p-2 text-xs font-semibold ${
                              confirmDeleteId === `trip:${t.id}`
                                ? 'text-[#DC2626] underline'
                                : 'text-[#64748B] hover:text-[#DC2626]'
                            }`}
                            aria-label="Delete trip"
                          >
                            {confirmDeleteId === `trip:${t.id}` ? 'Confirm?' : <Trash2 className="w-4 h-4 inline" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Live Stop Event Override Cards */}
            <div className="space-y-4">
              {multiLiveTrips.map(({ trip, route, bus }) => (
                <div key={trip.id} className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-semibold text-[#0E6848] mr-2">
                        {route.routeNumber}
                      </span>
                      <span className="font-display font-bold text-[#1F2937]">{bus.serviceName}</span>
                      <span className="text-xs text-[#64748B] ml-2">
                        · {trip.currentLocationLabel} · Updated {formatLastUpdated(trip.lastUpdated, snapshot.serverTime)}
                      </span>
                    </div>
                    <span className={`text-xs font-semibold ${trip.status === 'delayed' ? 'text-[#C2410C]' : 'text-[#16845B]'}`}>
                      {trip.status === 'delayed' ? `Delayed ${trip.delayMinutes}m` : 'On time'}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-[#64748B] border-b border-[#F1F5F9]">
                          <th className="py-2 pr-3 font-medium">Stop</th>
                          <th className="py-2 pr-3 font-medium">Scheduled</th>
                          <th className="py-2 pr-3 font-medium">Status</th>
                          <th className="py-2 font-medium text-right">Update Event</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F8FAFC]">
                        {trip.stopEvents.map((ev) => (
                          <tr key={ev.stopId}>
                            <td className="py-2 pr-3 font-medium text-[#1F2937]">{ev.stopName}</td>
                            <td className="py-2 pr-3 font-mono tabular-nums text-[#64748B]">{formatTime12h(ev.scheduledTime)}</td>
                            <td className="py-2 pr-3 capitalize text-[#475569]">{ev.status}</td>
                            <td className="py-2 text-right">
                              <select
                                value={ev.status}
                                onChange={(e) => void handleUpdateStopEvent(trip.id, ev.stopId, e.target.value as StopEventStatus)}
                                className="px-2 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
                              >
                                <option value="upcoming">Upcoming</option>
                                <option value="approaching">Approaching</option>
                                <option value="current">Current</option>
                                <option value="passed">Passed</option>
                                <option value="skipped">Skipped</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VILLAGES & STOPS */}
        {section === 'stops' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">Manage Villages &amp; Bus Stops</h1>

            <form onSubmit={handleSaveStop} className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1F2937]">
                  {editingStopId ? 'Edit Village / Bus Stop' : 'Add New Village or Bus Stop'}
                </h2>
                {editingStopId && (
                  <button type="button" onClick={resetStopForm} className="text-xs font-medium text-[#64748B] hover:text-[#1F2937]">
                    Cancel edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Village / Stop name"
                  value={stopForm.name}
                  onChange={(e) => setStopForm({ ...stopForm, name: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  required
                  placeholder="Short Code (e.g. NVP)"
                  value={stopForm.villageCode}
                  onChange={(e) => setStopForm({ ...stopForm, villageCode: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm uppercase"
                />
                <input
                  placeholder="District / Taluk"
                  value={stopForm.district}
                  onChange={(e) => setStopForm({ ...stopForm, district: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  placeholder="Landmark (e.g. Near Bus Stand)"
                  value={stopForm.landmark}
                  onChange={(e) => setStopForm({ ...stopForm, landmark: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  required
                  type="number"
                  step="any"
                  placeholder="Latitude"
                  value={stopForm.lat}
                  onChange={(e) => setStopForm({ ...stopForm, lat: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-mono"
                />
                <input
                  required
                  type="number"
                  step="any"
                  placeholder="Longitude"
                  value={stopForm.lng}
                  onChange={(e) => setStopForm({ ...stopForm, lng: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-mono"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowStopMap((v) => !v)}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#E2E8F0] hover:border-[#16845B] text-xs font-semibold text-[#0E6848] flex items-center gap-1.5"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {showStopMap ? 'Hide Map Picker' : 'Pick Location on Map'}
                </button>
                <button
                  type="button"
                  onClick={handleUseMyLocationForStop}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#E2E8F0] hover:border-[#16845B] text-xs font-semibold text-[#0E6848] flex items-center gap-1.5"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  Use My GPS
                </button>
                <button
                  type="submit"
                  className="ml-auto min-h-[42px] px-5 rounded-xl bg-[#16845B] text-white text-sm font-semibold hover:bg-[#0E6848] flex items-center justify-center gap-1.5"
                >
                  {editingStopId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  {editingStopId ? 'Update Village / Stop' : 'Save Village / Stop'}
                </button>
              </div>

              {showStopMap && (
                <StopLocationPicker
                  lat={Number(stopForm.lat)}
                  lng={Number(stopForm.lng)}
                  onChange={(lat, lng) =>
                    setStopForm((prev) => ({ ...prev, lat: String(lat), lng: String(lng) }))
                  }
                />
              )}
            </form>

            <input
              placeholder="Search villages, codes, districts..."
              value={tableQuery}
              onChange={(e) => setTableQuery(e.target.value)}
              className="w-full sm:w-80 min-h-[42px] px-3.5 rounded-xl bg-white border border-[#E2E8F0] text-sm"
            />

            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-medium">Village / Stop</th>
                    <th className="py-3 px-4 font-medium">Code</th>
                    <th className="py-3 px-4 font-medium">Routes</th>
                    <th className="py-3 px-4 font-medium">Coordinates</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredStops.map((stop) => {
                    const usedCount = snapshot.routes.filter((r) =>
                      r.stops.some((rs) => rs.stopId === stop.id),
                    ).length;
                    return (
                      <tr key={stop.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#1F2937]">{stop.name}</div>
                          <div className="text-xs text-[#64748B]">
                            {stop.district}{stop.landmark ? ` · ${stop.landmark}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#0E6848]">{stop.villageCode}</td>
                        <td className="py-3 px-4 text-xs text-[#475569] tabular-nums">{usedCount}</td>
                        <td className="py-3 px-4 font-mono text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                          {stop.lat.toFixed(4)}, {stop.lng.toFixed(4)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleEditStop(stop)}
                            className="p-2 text-[#475569] hover:text-[#16845B]"
                            aria-label={`Edit ${stop.name}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteStop(stop.id)}
                            className={`p-2 text-xs font-semibold ${
                              confirmDeleteId === `stop:${stop.id}`
                                ? 'text-[#DC2626] underline'
                                : 'text-[#64748B] hover:text-[#DC2626]'
                            }`}
                            aria-label={`Delete ${stop.name}`}
                          >
                            {confirmDeleteId === `stop:${stop.id}` ? 'Confirm?' : <Trash2 className="w-4 h-4 inline" />}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ROUTES */}
        {section === 'routes' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">Manage Routes</h1>
            <form onSubmit={handleSaveRoute} className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1F2937]">
                  {editingRouteId ? 'Edit Route' : 'Create New Route'}
                </h2>
                {editingRouteId && (
                  <button type="button" onClick={resetRouteForm} className="text-xs font-medium text-[#64748B] hover:text-[#1F2937]">
                    Cancel edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Route No (e.g. 55)"
                  value={routeForm.routeNumber}
                  onChange={(e) => setRouteForm({ ...routeForm, routeNumber: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  required
                  placeholder="Route name (e.g. Trichy - Musiri)"
                  value={routeForm.name}
                  onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm sm:col-span-2"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <select
                  value={routeForm.busType}
                  onChange={(e) => setRouteForm({ ...routeForm, busType: e.target.value as BusRoute['busType'] })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="Rural Express">Rural Express</option>
                  <option value="Town">Town</option>
                  <option value="Limited Stop">Limited Stop</option>
                  <option value="Ordinary">Ordinary</option>
                </select>
                <input
                  type="number"
                  min={5}
                  placeholder="Freq (min)"
                  value={routeForm.frequencyMin}
                  onChange={(e) => setRouteForm({ ...routeForm, frequencyMin: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  type="number"
                  min={5}
                  placeholder="Base fare ₹"
                  value={routeForm.fareBaseInr}
                  onChange={(e) => setRouteForm({ ...routeForm, fareBaseInr: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  type="time"
                  value={routeForm.firstDeparture}
                  onChange={(e) => setRouteForm({ ...routeForm, firstDeparture: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  type="time"
                  value={routeForm.lastDeparture}
                  onChange={(e) => setRouteForm({ ...routeForm, lastDeparture: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
              </div>

              {/* Ordered Stop Editor */}
              <div className="space-y-2.5 border-t border-[#F1F5F9] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#475569]">
                    Ordered Stops ({routeForm.stops.length}) — leave km/min blank to auto-calculate from GPS
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={addStopPickId}
                      onChange={(e) => setAddStopPickId(e.target.value)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
                    >
                      <option value="">Choose village / stop...</option>
                      {snapshot.stops
                        .filter((s) => !routeForm.stops.some((rs) => rs.stopId === s.id))
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.villageCode})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={!addStopPickId}
                      onClick={() => {
                        if (!addStopPickId) return;
                        setRouteForm((prev) => ({
                          ...prev,
                          stops: [
                            ...prev.stops,
                            { stopId: addStopPickId, distanceFromStartKm: '', scheduledOffsetMin: '' },
                          ],
                        }));
                        setAddStopPickId('');
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-[#0E6848] text-white text-xs font-semibold disabled:opacity-40"
                    >
                      Add Stop
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {routeForm.stops.map((rs, idx) => (
                    <div
                      key={`${rs.stopId}-${idx}`}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]"
                    >
                      <span className="w-6 text-center font-mono text-xs font-semibold text-[#0E6848]">
                        {idx + 1}
                      </span>
                      <span className="flex-1 min-w-[140px] text-sm font-medium text-[#1F2937] truncate">
                        {stopsMap.get(rs.stopId)?.name ?? rs.stopId}
                      </span>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        placeholder="km"
                        value={rs.distanceFromStartKm}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRouteForm((prev) => ({
                            ...prev,
                            stops: prev.stops.map((item, i) =>
                              i === idx ? { ...item, distanceFromStartKm: val } : item,
                            ),
                          }));
                        }}
                        className="w-20 min-h-[34px] px-2 rounded-lg border border-[#E2E8F0] bg-white text-xs font-mono"
                      />
                      <input
                        type="number"
                        min={0}
                        placeholder="min"
                        value={rs.scheduledOffsetMin}
                        onChange={(e) => {
                          const val = e.target.value;
                          setRouteForm((prev) => ({
                            ...prev,
                            stops: prev.stops.map((item, i) =>
                              i === idx ? { ...item, scheduledOffsetMin: val } : item,
                            ),
                          }));
                        }}
                        className="w-20 min-h-[34px] px-2 rounded-lg border border-[#E2E8F0] bg-white text-xs font-mono"
                      />
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleMoveRouteStop(idx, -1)}
                          disabled={idx === 0}
                          className="p-1.5 text-[#64748B] hover:text-[#1F2937] disabled:opacity-30"
                          aria-label="Move stop up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveRouteStop(idx, 1)}
                          disabled={idx === routeForm.stops.length - 1}
                          className="p-1.5 text-[#64748B] hover:text-[#1F2937] disabled:opacity-30"
                          aria-label="Move stop down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRouteForm((prev) => ({
                              ...prev,
                              stops: prev.stops.filter((_, i) => i !== idx),
                            }))
                          }
                          className="p-1.5 text-[#64748B] hover:text-[#DC2626]"
                          aria-label="Remove stop from route"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-5 text-xs font-medium text-[#475569]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={routeForm.active}
                      onChange={(e) => setRouteForm({ ...routeForm, active: e.target.checked })}
                      className="w-4 h-4 accent-[#16845B]"
                    />
                    Active route
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={routeForm.popular}
                      onChange={(e) => setRouteForm({ ...routeForm, popular: e.target.checked })}
                      className="w-4 h-4 accent-[#16845B]"
                    />
                    Show in Popular Routes
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={routeForm.stops.length < 2}
                  className="min-h-[42px] px-5 rounded-xl bg-[#16845B] text-white text-sm font-semibold hover:bg-[#0E6848] disabled:opacity-50 flex items-center gap-1.5"
                >
                  {editingRouteId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  {editingRouteId ? 'Update Route' : `Save Route (${routeForm.stops.length} stops)`}
                </button>
              </div>
            </form>

            <input
              placeholder="Search routes..."
              value={tableQuery}
              onChange={(e) => setTableQuery(e.target.value)}
              className="w-full sm:w-72 min-h-[42px] px-3.5 rounded-xl bg-white border border-[#E2E8F0] text-sm"
            />

            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-medium">Route</th>
                    <th className="py-3 px-4 font-medium">Stops</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredRoutes.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1F2937]">
                          <span className="font-mono text-[#0E6848] mr-1.5">{r.routeNumber}</span>
                          {r.name}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {r.busType} · {r.totalDistanceKm} km · ₹{r.fareBaseInr} · Every {r.frequencyMin}m
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#475569]">
                        {r.stops.map((s) => stopsMap.get(s.stopId)?.name).filter(Boolean).join(' → ')}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => void handleToggleRouteActive(r)}
                          className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                            r.active
                              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#0E6848]'
                              : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                          }`}
                        >
                          {r.active ? 'Active' : 'Paused'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEditRoute(r)}
                          className="p-2 text-[#475569] hover:text-[#16845B]"
                          aria-label={`Edit route ${r.routeNumber}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteRoute(r.id)}
                          className={`p-2 text-xs font-semibold ${
                            confirmDeleteId === `route:${r.id}`
                              ? 'text-[#DC2626] underline'
                              : 'text-[#64748B] hover:text-[#DC2626]'
                          }`}
                          aria-label={`Delete route ${r.routeNumber}`}
                        >
                          {confirmDeleteId === `route:${r.id}` ? 'Confirm?' : <Trash2 className="w-4 h-4 inline" />}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* BUSES */}
        {section === 'buses' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">Manage Buses &amp; Assignments</h1>
            <form onSubmit={handleSaveBus} className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1F2937]">
                  {editingBusId ? 'Edit Bus' : 'Add New Bus'}
                </h2>
                {editingBusId && (
                  <button type="button" onClick={resetBusForm} className="text-xs font-medium text-[#64748B] hover:text-[#1F2937]">
                    Cancel edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Reg No (e.g. TN 45 N 4400)"
                  value={busForm.registrationNumber}
                  onChange={(e) => setBusForm({ ...busForm, registrationNumber: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  required
                  placeholder="Service Name"
                  value={busForm.serviceName}
                  onChange={(e) => setBusForm({ ...busForm, serviceName: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <select
                  value={busForm.routeId}
                  onChange={(e) => setBusForm({ ...busForm, routeId: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  {snapshot.routes.map((r) => (
                    <option key={r.id} value={r.id}>{r.routeNumber} · {r.name}</option>
                  ))}
                </select>
                <select
                  value={busForm.driverId}
                  onChange={(e) => setBusForm({ ...busForm, driverId: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="">Unassigned driver</option>
                  {snapshot.drivers.map((d) => (
                    <option key={d.id} value={d.id}>{d.name} ({d.employeeCode})</option>
                  ))}
                </select>
                <select
                  value={busForm.busType}
                  onChange={(e) => setBusForm({ ...busForm, busType: e.target.value as Bus['busType'] })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="Rural Express">Rural Express</option>
                  <option value="Town">Town</option>
                  <option value="Limited Stop">Limited Stop</option>
                  <option value="Ordinary">Ordinary</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={12}
                    max={100}
                    placeholder="Seats"
                    value={busForm.capacity}
                    onChange={(e) => setBusForm({ ...busForm, capacity: e.target.value })}
                    className="w-24 min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                  />
                  <select
                    value={busForm.status}
                    onChange={(e) => setBusForm({ ...busForm, status: e.target.value as Bus['status'] })}
                    className="flex-1 min-h-[42px] px-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                  >
                    <option value="idle">Idle</option>
                    <option value="active">Active</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-[#16845B] text-white text-sm font-semibold hover:bg-[#0E6848] flex items-center gap-1.5"
              >
                {editingBusId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {editingBusId ? 'Update Bus' : 'Add Bus'}
              </button>
            </form>

            <input
              placeholder="Search buses..."
              value={tableQuery}
              onChange={(e) => setTableQuery(e.target.value)}
              className="w-full sm:w-72 min-h-[42px] px-3.5 rounded-xl bg-white border border-[#E2E8F0] text-sm"
            />

            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-medium">Bus Service</th>
                    <th className="py-3 px-4 font-medium">Assign Route</th>
                    <th className="py-3 px-4 font-medium">Assign Driver</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredBuses.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1F2937]">{b.serviceName}</div>
                        <div className="text-xs font-mono text-[#64748B]">
                          {b.registrationNumber} · {b.capacity} seats · {b.busType}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={b.routeId}
                          onChange={(e) => void handleQuickBusUpdate(b, { routeId: e.target.value })}
                          className="max-w-[190px] px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
                        >
                          {snapshot.routes.map((r) => (
                            <option key={r.id} value={r.id}>{r.routeNumber} · {r.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={b.driverId ?? ''}
                          onChange={(e) =>
                            void handleQuickAssignBus(
                              b.id,
                              e.target.value || null,
                              e.target.value
                                ? `Assigned ${driversMap.get(e.target.value)?.name ?? 'driver'} to ${b.registrationNumber}.`
                                : `Unassigned driver from ${b.registrationNumber}.`,
                            )
                          }
                          className="max-w-[170px] px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
                        >
                          <option value="">Unassigned</option>
                          {snapshot.drivers.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={b.status}
                          onChange={(e) => void handleQuickBusUpdate(b, { status: e.target.value as Bus['status'] })}
                          className="px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs capitalize font-medium"
                        >
                          <option value="active">Active</option>
                          <option value="idle">Idle</option>
                          <option value="maintenance">Maintenance</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEditBus(b)}
                          className="p-2 text-[#475569] hover:text-[#16845B]"
                          aria-label={`Edit ${b.serviceName}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBus(b.id)}
                          className={`p-2 text-xs font-semibold ${
                            confirmDeleteId === `bus:${b.id}`
                              ? 'text-[#DC2626] underline'
                              : 'text-[#64748B] hover:text-[#DC2626]'
                          }`}
                          aria-label={`Delete ${b.serviceName}`}
                        >
                          {confirmDeleteId === `bus:${b.id}` ? 'Confirm?' : <Trash2 className="w-4 h-4 inline" />}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DRIVERS */}
        {section === 'drivers' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">Manage Drivers &amp; Bus Assignments</h1>
            <form onSubmit={handleSaveDriver} className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1F2937]">
                  {editingDriverId ? 'Edit Driver' : 'Add New Driver'}
                </h2>
                {editingDriverId && (
                  <button type="button" onClick={resetDriverForm} className="text-xs font-medium text-[#64748B] hover:text-[#1F2937]">
                    Cancel edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Emp Code (e.g. DRV-109)"
                  value={driverForm.employeeCode}
                  onChange={(e) => setDriverForm({ ...driverForm, employeeCode: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm uppercase"
                />
                <input
                  required
                  placeholder="Driver Name"
                  value={driverForm.name}
                  onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <input
                  placeholder="Phone Number"
                  value={driverForm.phone}
                  onChange={(e) => setDriverForm({ ...driverForm, phone: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <select
                  value={driverForm.assignedBusId}
                  onChange={(e) => setDriverForm({ ...driverForm, assignedBusId: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="">Assign bus (optional)</option>
                  {snapshot.buses.map((b) => (
                    <option key={b.id} value={b.id}>{b.registrationNumber} · {b.serviceName}</option>
                  ))}
                </select>
                <input
                  type="password"
                  placeholder={editingDriverId ? 'New PIN (leave blank to keep)' : 'Set PIN (optional)'}
                  value={driverForm.passcode}
                  onChange={(e) => setDriverForm({ ...driverForm, passcode: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <label className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={driverForm.active}
                    onChange={(e) => setDriverForm({ ...driverForm, active: e.target.checked })}
                    className="w-4 h-4 accent-[#16845B]"
                  />
                  Active driver
                </label>
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-5 rounded-xl bg-[#16845B] text-white text-sm font-semibold hover:bg-[#0E6848] flex items-center gap-1.5"
              >
                {editingDriverId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {editingDriverId ? 'Update Driver' : 'Save Driver'}
              </button>
            </form>

            <input
              placeholder="Search drivers..."
              value={tableQuery}
              onChange={(e) => setTableQuery(e.target.value)}
              className="w-full sm:w-72 min-h-[42px] px-3.5 rounded-xl bg-white border border-[#E2E8F0] text-sm"
            />

            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-medium">Driver</th>
                    <th className="py-3 px-4 font-medium">Assign Bus</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredDrivers.map((d) => (
                    <tr key={d.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#1F2937]">{d.name}</div>
                        <div className="text-xs font-mono text-[#64748B]">
                          {d.employeeCode}{d.phone ? ` · ${d.phone}` : ''} · {d.hasPasscode ? 'PIN set' : 'First-login PIN'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={d.assignedBusId ?? ''}
                          onChange={(e) =>
                            void handleQuickAssignBus(
                              e.target.value || null,
                              d.id,
                              e.target.value
                                ? `Assigned ${busesMap.get(e.target.value)?.registrationNumber ?? 'bus'} to ${d.name}.`
                                : `Unassigned bus from ${d.name}.`,
                            )
                          }
                          className="max-w-[200px] px-2 py-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
                        >
                          <option value="">Unassigned</option>
                          {snapshot.buses.map((b) => (
                            <option key={b.id} value={b.id}>{b.registrationNumber} · {b.serviceName}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span className={d.active ? 'text-[#0E6848]' : 'text-[#64748B]'}>
                          {d.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleEditDriver(d)}
                          className="p-2 text-[#475569] hover:text-[#16845B]"
                          aria-label={`Edit ${d.name}`}
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDriver(d.id)}
                          className={`p-2 text-xs font-semibold ${
                            confirmDeleteId === `driver:${d.id}`
                              ? 'text-[#DC2626] underline'
                              : 'text-[#64748B] hover:text-[#DC2626]'
                          }`}
                          aria-label={`Delete ${d.name}`}
                        >
                          {confirmDeleteId === `driver:${d.id}` ? 'Confirm?' : <Trash2 className="w-4 h-4 inline" />}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ALERTS */}
        {section === 'alerts' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">Service Alerts</h1>
            <form onSubmit={handleSaveAlert} className="bg-white rounded-2xl border border-[#E2E8F0] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-bold text-[#1F2937]">
                  {editingAlertId ? 'Edit Service Alert' : 'Publish New Alert'}
                </h2>
                {editingAlertId && (
                  <button type="button" onClick={resetAlertForm} className="text-xs font-medium text-[#64748B] hover:text-[#1F2937]">
                    Cancel edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  placeholder="Alert title"
                  value={alertForm.title}
                  onChange={(e) => setAlertForm({ ...alertForm, title: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                />
                <select
                  value={alertForm.severity}
                  onChange={(e) => setAlertForm({ ...alertForm, severity: e.target.value as ServiceAlert['severity'] })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="info">Information</option>
                  <option value="warning">Warning</option>
                  <option value="delay">Delay</option>
                </select>
                <select
                  value={alertForm.routeId}
                  onChange={(e) => setAlertForm({ ...alertForm, routeId: e.target.value })}
                  className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
                >
                  <option value="">All routes</option>
                  {snapshot.routes.map((r) => (
                    <option key={r.id} value={r.id}>{r.routeNumber} · {r.name}</option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={2}
                placeholder="Simple message for passengers..."
                value={alertForm.message}
                onChange={(e) => setAlertForm({ ...alertForm, message: e.target.value })}
                className="w-full p-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#475569] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={alertForm.active}
                    onChange={(e) => setAlertForm({ ...alertForm, active: e.target.checked })}
                    className="w-4 h-4 accent-[#16845B]"
                  />
                  Visible to passengers
                </label>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[#16845B] text-white text-sm font-semibold hover:bg-[#0E6848]"
                >
                  {editingAlertId ? 'Update Alert' : 'Publish Alert'}
                </button>
              </div>
            </form>

            <div className="bg-white rounded-2xl border border-[#E2E8F0] divide-y divide-[#F1F5F9]">
              {snapshot.alerts.length === 0 ? (
                <div className="p-6 text-center text-sm text-[#64748B]">No alerts yet.</div>
              ) : (
                snapshot.alerts.map((a) => (
                  <div key={a.id} className="p-4 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#1F2937]">{a.title}</span>
                        <span className="text-xs capitalize font-medium text-[#64748B]">
                          · {a.severity}
                          {a.routeId ? ` · Route ${routesMap.get(a.routeId)?.routeNumber ?? ''}` : ' · All routes'}
                        </span>
                      </div>
                      <p className="text-sm text-[#475569] mt-0.5">{a.message}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleAlertActive(a)}
                        className={`text-xs font-semibold px-2.5 py-1 rounded-lg border ${
                          a.active
                            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#0E6848]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                        }`}
                      >
                        {a.active ? 'Live' : 'Hidden'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditAlert(a)}
                        className="p-2 text-[#475569] hover:text-[#16845B]"
                        aria-label={`Edit ${a.title}`}
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAlert(a.id)}
                        className={`p-2 text-xs font-semibold ${
                          confirmDeleteId === `alert:${a.id}`
                            ? 'text-[#DC2626] underline'
                            : 'text-[#64748B] hover:text-[#DC2626]'
                        }`}
                        aria-label={`Delete ${a.title}`}
                      >
                        {confirmDeleteId === `alert:${a.id}` ? 'Confirm?' : <Trash2 className="w-4 h-4 inline" />}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* REPORTS */}
        {section === 'reports' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-[#1F2937]">Reports &amp; Analytics</h1>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 tabular-nums">
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">On-time rate</div>
                <div className="font-display text-2xl font-bold text-[#16845B] mt-1">
                  {analytics?.onTimeRatePct ?? 100}%
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">Live trips</div>
                <div className="font-display text-2xl font-bold text-[#1F2937] mt-1">
                  {analytics?.liveTrips ?? multiLiveTrips.length}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">Delayed trips</div>
                <div className="font-display text-2xl font-bold text-[#C2410C] mt-1">
                  {analytics?.delayedTrips ?? 0}
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-[#E2E8F0] p-4">
                <div className="text-xs text-[#64748B]">Active alerts</div>
                <div className="font-display text-2xl font-bold text-[#1F2937] mt-1">
                  {analytics?.activeAlerts ?? snapshot.alerts.filter((a) => a.active).length}
                </div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E2E8F0] overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-3 px-4 font-medium">Route</th>
                    <th className="py-3 px-4 font-medium">Assigned Buses</th>
                    <th className="py-3 px-4 font-medium">Live</th>
                    <th className="py-3 px-4 font-medium">Avg Delay</th>
                    <th className="py-3 px-4 font-medium text-right">Distance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
                  {(analytics?.routeStats ?? []).map((rs) => (
                    <tr key={rs.routeId}>
                      <td className="py-3 px-4 font-medium text-[#1F2937]">
                        <span className="font-mono text-[#0E6848] mr-1.5">{rs.routeNumber}</span>
                        {rs.routeName}
                      </td>
                      <td className="py-3 px-4 text-[#475569]">{rs.busesAssigned}</td>
                      <td className="py-3 px-4 text-[#16845B] font-semibold">{rs.liveCount}</td>
                      <td className="py-3 px-4 text-[#475569]">{rs.avgDelayMin} min</td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#64748B]">
                        {rs.totalDistanceKm} km
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
