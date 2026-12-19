import { ArrowLeft, BellRing, BusFront, Compass, Home, Menu, RefreshCw, Route as RouteIcon, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { BrandMark } from './components/BrandMark';
import { BusSearchResults } from './components/BusSearchResults';
import { DriverDashboard } from './components/DriverDashboard';
import { LiveTrackingView } from './components/LiveTrackingView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PassengerHome } from './components/PassengerHome';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RoutesDirectory } from './components/RoutesDirectory';
import { StopAlertToast } from './components/StopAlertToast';
import { useFavoriteRoutes } from './hooks/useFavoriteRoutes';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useStopAlerts } from './hooks/useStopAlerts';
import { useTransitSocket } from './hooks/useTransitSocket';
import type { AuthStatus, SearchResult } from './types/transit';
import { apiRequest } from './utils/format';

type AppView = 'home' | 'results' | 'tracking' | 'routes' | 'driver' | 'admin';

const LAST_FROM_KEY = 'smart_track_last_from';
const LAST_TO_KEY = 'smart_track_last_to';

function viewFromPath(pathname: string): AppView {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/driver') return 'driver';
  if (clean === '/admin') return 'admin';
  if (clean === '/routes') return 'routes';
  return 'home';
}

function pathForView(view: AppView): string {
  if (view === 'driver') return '/driver';
  if (view === 'admin') return '/admin';
  if (view === 'routes') return '/routes';
  return '/';
}

function safeGetStorage(key: string, fallback: string): string {
  try {
    return window.localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const { snapshot, loading, error: socketError, connected, refreshSnapshot } = useTransitSocket();
  const isOnline = useOnlineStatus();
  const { favorites, isFavorite, toggleFavorite, removeFavorite } = useFavoriteRoutes();
  const {
    alerts: stopAlerts,
    activeToast: stopAlertToast,
    notifPermission,
    setStopAlert,
    removeStopAlert,
    removeAlertForTrip,
    dismissToast: dismissStopAlertToast,
  } = useStopAlerts(snapshot);
  const [showReconnectBar, setShowReconnectBar] = useState(false);
  const deepLinkHandledRef = useRef(false);

  useEffect(() => {
    if (connected || !snapshot || !isOnline) {
      setShowReconnectBar(false);
      return;
    }
    const timer = window.setTimeout(() => setShowReconnectBar(true), 3000);
    return () => window.clearTimeout(timer);
  }, [connected, snapshot, isOnline]);

  const [view, setViewState] = useState<AppView>(() => viewFromPath(window.location.pathname));
  const [fromStopId, setFromStopId] = useState(() => safeGetStorage(LAST_FROM_KEY, 'stop-trichy-central'));
  const [toStopId, setToStopId] = useState(() => safeGetStorage(LAST_TO_KEY, 'stop-musiri'));

  const setView = useCallback((nextView: AppView) => {
    setViewState(nextView);
    const targetPath = pathForView(nextView);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view: nextView }, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setViewState(viewFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeSearchMeta, setActiveSearchMeta] = useState<{ fromId: string; toId: string }>({
    fromId: 'stop-trichy-central',
    toId: 'stop-musiri',
  });

  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [trackingBoardingId, setTrackingBoardingId] = useState<string | undefined>(undefined);
  const [trackingDestId, setTrackingDestId] = useState<string | undefined>(undefined);

  // Auth token kept strictly in React memory (never persisted to localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthStatus['currentUser']>(null);
  const [adminConfigured, setAdminConfigured] = useState(false);
  const [demoLoginEnabled, setDemoLoginEnabled] = useState(true);
  const [demoAdminEnabled, setDemoAdminEnabled] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  const loadAuthStatus = useCallback(async (token?: string | null) => {
    try {
      const data = await apiRequest<AuthStatus>('/api/auth/status', {}, token);
      setAdminConfigured(data.adminConfigured);
      setDemoLoginEnabled(data.demoLoginEnabled);
      setDemoAdminEnabled(data.demoAdminEnabled);
      if (data.currentUser) setCurrentUser(data.currentUser);
    } catch {
      // Ignore auth status errors on initial load
    }
  }, []);

  useEffect(() => {
    void loadAuthStatus(authToken);
  }, [loadAuthStatus, authToken]);

  useEffect(() => {
    safeSetStorage(LAST_FROM_KEY, fromStopId);
  }, [fromStopId]);

  useEffect(() => {
    safeSetStorage(LAST_TO_KEY, toStopId);
  }, [toStopId]);

  // Open shared live-bus link (?trip=<id>&from=<stopId>&to=<stopId>) once snapshot loads
  useEffect(() => {
    if (deepLinkHandledRef.current || !snapshot) return;
    deepLinkHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const sharedTripId = params.get('trip');
    if (!sharedTripId) return;
    const matchedTrip = snapshot.trips.find((t) => t.id === sharedTripId);
    if (!matchedTrip) return;
    const fromParam = params.get('from') || undefined;
    const toParam = params.get('to') || undefined;
    setSelectedTripId(matchedTrip.id);
    setTrackingBoardingId(fromParam);
    setTrackingDestId(toParam);
    setViewState('tracking');
  }, [snapshot]);

  const handleSearch = async (from: string, to: string) => {
    if (!from || !to) {
      setSearchError('Please select both starting stop and destination.');
      return;
    }
    if (from === to) {
      setSearchError('Starting stop and destination must be different.');
      return;
    }
    setSearchError(null);
    setSearching(true);
    setActiveSearchMeta({ fromId: from, toId: to });
    try {
      const data = await apiRequest<{ results: SearchResult[] }>(
        `/api/search?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
      );
      setSearchResults(data.results);
      setView('results');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to search buses right now.');
    } finally {
      setSearching(false);
    }
  };

  const handleSwap = () => {
    setFromStopId(toStopId);
    setToStopId(fromStopId);
    setSearchError(null);
  };

  const handleOpenTrip = (tripId: string, boardingId?: string, destId?: string) => {
    setSelectedTripId(tripId);
    setTrackingBoardingId(boardingId);
    setTrackingDestId(destId);
    setView('tracking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenMyJourney = () => {
    if (selectedTripId) {
      setView('tracking');
      return;
    }
    const firstLive = snapshot?.trips.find((t) => t.status === 'live' || t.status === 'delayed');
    if (firstLive && snapshot) {
      const route = snapshot.routes.find((r) => r.id === firstLive.routeId);
      handleOpenTrip(firstLive.id, route?.originStopId, route?.destinationStopId);
    } else {
      setView('home');
    }
  };

  const handleAuthSuccess = (token: string, user: NonNullable<AuthStatus['currentUser']>) => {
    setAuthToken(token);
    setCurrentUser(user);
    if (user.role === 'admin') setAdminConfigured(true);
  };

  const handleLogout = async () => {
    try {
      if (authToken) {
        await apiRequest('/api/auth/logout', { method: 'POST' }, authToken);
      }
    } catch {
      // Clear local session regardless
    }
    setAuthToken(null);
    setCurrentUser(null);
    void loadAuthStatus(null);
  };

  const stopsMap = useMemo(
    () => new Map((snapshot?.stops ?? []).map((s) => [s.id, s])),
    [snapshot?.stops],
  );

  const activeTripDetail = useMemo(() => {
    if (!snapshot || !selectedTripId) return null;
    const trip = snapshot.trips.find((t) => t.id === selectedTripId);
    if (!trip) return null;
    const route = snapshot.routes.find((r) => r.id === trip.routeId);
    const bus = snapshot.buses.find((b) => b.id === trip.busId);
    if (!route || !bus) return null;
    return { trip, route, bus };
  }, [snapshot, selectedTripId]);

  const isHomeActive = view === 'home' || view === 'results';
  const isJourneyActive = view === 'tracking';
  const isRoutesActive = view === 'routes';
  const isDriverPortal = view === 'driver';
  const isAdminPortal = view === 'admin';

  // --- Dedicated Standalone Driver Portal (/driver) ---
  if (isDriverPortal) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#1F2937] overflow-x-hidden">
        <header className="sticky top-0 z-30 bg-[#0E6848] text-white shadow-sm">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setView('driver')}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left"
            >
              <BrandMark size={26} />
              <span className="font-display text-base font-bold tracking-tight text-white">
                Driver Portal
              </span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <PWAInstallButton variant="headerDark" />
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  setView('home');
                }}
                className="min-h-[38px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Passenger App</span>
                <span className="sm:hidden">Home</span>
              </a>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {loading && !snapshot ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-8 h-8 border-3 border-[#16845B]/25 border-t-[#16845B] rounded-full animate-spin mx-auto" />
              <p className="text-sm text-[#64748B]">Loading driver console...</p>
            </div>
          ) : snapshot ? (
            <DriverDashboard
              snapshot={snapshot}
              token={authToken}
              currentUser={currentUser}
              demoLoginEnabled={demoLoginEnabled}
              onAuthSuccess={handleAuthSuccess}
              onLogout={handleLogout}
              onRefresh={refreshSnapshot}
            />
          ) : null}
        </main>

        <footer className="border-t border-[#E2E8F0] bg-white">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between text-xs text-[#64748B]">
            <span>SMART TRACK · Driver Portal</span>
            <span className="font-mono">/driver</span>
          </div>
        </footer>
        <OfflineIndicator />
      </div>
    );
  }

  // --- Dedicated Standalone Admin Portal (/admin) ---
  if (isAdminPortal) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#1F2937] overflow-x-hidden">
        <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-6">
            <button
              type="button"
              onClick={() => setView('admin')}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left"
            >
              <BrandMark size={28} />
              <span className="font-display text-lg font-extrabold tracking-tight text-[#0E6848]">
                Admin Portal
              </span>
            </button>

            <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
              <PWAInstallButton variant="header" />
              <a
                href="/driver"
                onClick={(e) => {
                  e.preventDefault();
                  setView('driver');
                }}
                className="text-xs sm:text-sm font-medium text-[#475569] hover:text-[#16845B] whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <BusFront className="w-4 h-4" />
                <span className="hidden sm:inline">Driver Portal</span>
              </a>
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  setView('home');
                }}
                className="min-h-[38px] px-3 sm:px-3.5 rounded-xl border border-[#E2E8F0] hover:border-[#16845B]/50 text-[#1F2937] text-xs sm:text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Passenger App</span>
                <span className="sm:hidden">Home</span>
              </a>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {loading && !snapshot ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-8 h-8 border-3 border-[#16845B]/25 border-t-[#16845B] rounded-full animate-spin mx-auto" />
              <p className="text-sm text-[#64748B]">Loading admin workspace...</p>
            </div>
          ) : snapshot ? (
            <AdminDashboard
              snapshot={snapshot}
              token={authToken}
              currentUser={currentUser}
              adminConfigured={adminConfigured}
              demoAdminEnabled={demoAdminEnabled}
              onAuthSuccess={handleAuthSuccess}
              onLogout={handleLogout}
              onRefresh={refreshSnapshot}
            />
          ) : null}
        </main>

        <footer className="border-t border-[#E2E8F0] bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between text-xs text-[#64748B]">
            <span>SMART TRACK · Transit Administration</span>
            <span className="font-mono">/admin</span>
          </div>
        </footer>
        <OfflineIndicator />
      </div>
    );
  }

  // --- Passenger Portal (/) ---
  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#1F2937] overflow-x-hidden">
      {/* Top Bar — Clean Passenger-Only Header with Side Menu Trigger */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Side Menu Button + Brand Wordmark */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl flex items-center justify-center text-[#1F2937] hover:bg-[#F1F5F9] transition-colors"
              aria-label="Open side menu"
              aria-expanded={menuOpen}
              aria-controls="smart-track-side-menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setView('home')}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left focus-visible:rounded-lg"
            >
              <BrandMark size={28} />
              <span className="font-display text-lg font-extrabold tracking-tight text-[#0E6848]">
                SMART TRACK
              </span>
            </button>
          </div>

          {/* Zone 2: Clean single-line passenger nav links (Desktop) */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
            <button
              type="button"
              onClick={() => setView('home')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#16845B] ${
                isHomeActive ? 'text-[#0E6848] font-semibold' : ''
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={handleOpenMyJourney}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#16845B] ${
                isJourneyActive ? 'text-[#0E6848] font-semibold' : ''
              }`}
            >
              My Journey
            </button>
            <button
              type="button"
              onClick={() => setView('routes')}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#16845B] ${
                isRoutesActive ? 'text-[#0E6848] font-semibold' : ''
              }`}
            >
              Bus Routes
            </button>
          </nav>

          {/* Zone 3: Install App (when available) + 1 Primary Passenger Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={handleOpenMyJourney}
              className="hidden md:inline-flex min-h-[40px] items-center px-4 py-2 rounded-xl bg-[#16845B] hover:bg-[#0E6848] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Track Live Bus
            </button>
          </div>
        </div>
      </header>

      {/* Slide-out Side Menu Bar */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Navigation menu">
          {/* Backdrop */}
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
            className="fixed inset-0 bg-[#0F172A]/40 backdrop-blur-[1px] transition-opacity"
          />

          {/* Drawer */}
          <aside
            id="smart-track-side-menu"
            className="relative z-10 w-[290px] max-w-[85vw] h-full bg-white shadow-2xl flex flex-col justify-between"
          >
            <div className="p-4 sm:p-5 space-y-6 overflow-y-auto">
              {/* Drawer Brand Header */}
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandMark size={28} />
                  <div className="min-w-0">
                    <div className="font-display text-base font-extrabold tracking-tight text-[#0E6848] truncate">
                      SMART TRACK
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate">
                      Your Village. Your Bus.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1F2937]"
                  aria-label="Close side menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Passenger Navigation */}
              <div className="space-y-1">
                <div className="px-3 pb-1.5 text-xs font-semibold text-[#64748B]">
                  Passengers
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setView('home');
                    setMenuOpen(false);
                  }}
                  className={`w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    isHomeActive
                      ? 'bg-[#16845B]/10 text-[#0E6848] font-semibold'
                      : 'text-[#1F2937] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <Home className="w-4 h-4 shrink-0" />
                  <span>Home</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleOpenMyJourney();
                    setMenuOpen(false);
                  }}
                  className={`w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    isJourneyActive
                      ? 'bg-[#16845B]/10 text-[#0E6848] font-semibold'
                      : 'text-[#1F2937] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <Compass className="w-4 h-4 shrink-0" />
                  <span>My Journey</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('routes');
                    setMenuOpen(false);
                  }}
                  className={`w-full min-h-[46px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                    isRoutesActive
                      ? 'bg-[#16845B]/10 text-[#0E6848] font-semibold'
                      : 'text-[#1F2937] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <RouteIcon className="w-4 h-4 shrink-0" />
                  <span>Bus Routes</span>
                </button>
              </div>

              {/* Dedicated Staff Portals */}
              <div className="space-y-2 pt-4 border-t border-[#E2E8F0]">
                <div className="px-3 pb-1 text-xs font-semibold text-[#64748B]">
                  Portals
                </div>
                <a
                  href="/driver"
                  onClick={(e) => {
                    e.preventDefault();
                    setView('driver');
                    setMenuOpen(false);
                  }}
                  className="w-full min-h-[58px] p-3 rounded-xl border border-[#E2E8F0] hover:border-[#16845B]/50 hover:bg-[#F8FAFC] flex items-center gap-3 transition-colors"
                >
                  <span className="w-9 h-9 rounded-lg bg-[#16845B]/10 text-[#16845B] flex items-center justify-center shrink-0">
                    <BusFront className="w-5 h-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#1F2937]">
                      Driver Portal
                    </span>
                    <span className="block text-xs text-[#64748B] truncate">
                      Start trip &amp; share live GPS
                    </span>
                  </span>
                </a>

                <a
                  href="/admin"
                  onClick={(e) => {
                    e.preventDefault();
                    setView('admin');
                    setMenuOpen(false);
                  }}
                  className="w-full min-h-[58px] p-3 rounded-xl border border-[#E2E8F0] hover:border-[#16845B]/50 hover:bg-[#F8FAFC] flex items-center gap-3 transition-colors"
                >
                  <span className="w-9 h-9 rounded-lg bg-[#0E6848]/10 text-[#0E6848] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-[#1F2937]">
                      Admin Portal
                    </span>
                    <span className="block text-xs text-[#64748B] truncate">
                      Routes, buses, alerts &amp; reports
                    </span>
                  </span>
                </a>
              </div>
              {/* App Install Section (Laptop & Mobile) */}
              <div className="pt-4 border-t border-[#E2E8F0]">
                <PWAInstallButton
                  variant="menu"
                  onInstalledOrOpened={() => setMenuOpen(false)}
                />
              </div>
            </div>

            <div className="p-4 border-t border-[#E2E8F0] text-xs text-[#64748B]">
              Tiruchirappalli Regional Bus Tracking
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-5 md:pt-8 pb-6 md:pb-10">
        {loading && !snapshot ? (
          <div className="py-16 text-center space-y-3">
            <div className="w-8 h-8 border-3 border-[#16845B]/25 border-t-[#16845B] rounded-full animate-spin mx-auto" />
            <p className="text-sm text-[#64748B]">Loading village bus routes...</p>
          </div>
        ) : socketError && !snapshot ? (
          <div className="max-w-md mx-auto bg-white rounded-2xl border border-[#E2E8F0] p-6 text-center space-y-3 my-8">
            <p className="font-display font-bold text-[#1F2937]">Connection problem</p>
            <p className="text-sm text-[#64748B]">{socketError}</p>
            <button
              type="button"
              onClick={() => void refreshSnapshot()}
              className="min-h-[44px] px-5 rounded-xl bg-[#16845B] text-white text-sm font-semibold"
            >
              Try again
            </button>
          </div>
        ) : snapshot ? (
          <>
            {showReconnectBar && (
              <div className="mb-4 bg-white border border-[#F59E0B]/40 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm text-[#92400E]">
                <span className="flex items-center gap-2 min-w-0">
                  <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
                  <span className="truncate">Live updates paused — reconnecting...</span>
                </span>
                <button
                  type="button"
                  onClick={() => void refreshSnapshot()}
                  className="min-h-[32px] px-3 rounded-lg bg-[#FEF3C7] hover:bg-[#FDE68A] text-[#92400E] text-xs font-semibold shrink-0"
                >
                  Refresh
                </button>
              </div>
            )}

            {stopAlerts.length > 0 && !(view === 'tracking' && stopAlerts.some((a) => a.tripId === selectedTripId)) && (
              <div className="mb-4 bg-[#ECFDF5] border border-[#A7F3D0] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#0E6848]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BellRing className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    Watching <strong>{stopAlerts[0].boardingStopName}</strong> · Alert at{' '}
                    <strong>{stopAlerts[0].triggerStopName}</strong> (Route {stopAlerts[0].routeNumber})
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenTrip(stopAlerts[0].tripId, stopAlerts[0].boardingStopId)}
                    className="min-h-[32px] px-3 rounded-lg bg-[#16845B] text-white text-xs font-semibold hover:bg-[#0E6848]"
                  >
                    View Bus
                  </button>
                  <button
                    type="button"
                    onClick={() => removeStopAlert(stopAlerts[0].id)}
                    className="min-h-[32px] px-2.5 rounded-lg text-xs font-medium text-[#065F46] hover:bg-[#D1FAE5]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {view === 'home' && (
              <PassengerHome
                snapshot={snapshot}
                fromStopId={fromStopId}
                toStopId={toStopId}
                favorites={favorites}
                onRemoveFavorite={removeFavorite}
                onFromChange={setFromStopId}
                onToChange={setToStopId}
                onSwap={handleSwap}
                onSearch={handleSearch}
                onOpenTrip={handleOpenTrip}
                searching={searching}
                searchError={searchError}
              />
            )}

            {view === 'results' && (
              <BusSearchResults
                fromStopName={stopsMap.get(activeSearchMeta.fromId)?.name ?? 'Origin'}
                toStopName={stopsMap.get(activeSearchMeta.toId)?.name ?? 'Destination'}
                fromStop={stopsMap.get(activeSearchMeta.fromId)}
                toStop={stopsMap.get(activeSearchMeta.toId)}
                routes={snapshot.routes}
                results={searchResults}
                serverTime={snapshot.serverTime}
                loading={searching}
                error={searchError}
                isFavorite={isFavorite(activeSearchMeta.fromId, activeSearchMeta.toId)}
                onToggleFavorite={() =>
                  toggleFavorite(
                    activeSearchMeta.fromId,
                    activeSearchMeta.toId,
                    stopsMap.get(activeSearchMeta.fromId)?.name ?? 'Origin',
                    stopsMap.get(activeSearchMeta.toId)?.name ?? 'Destination',
                  )
                }
                onBack={() => setView('home')}
                onSwapSearch={() => {
                  const nextFrom = activeSearchMeta.toId;
                  const nextTo = activeSearchMeta.fromId;
                  setFromStopId(nextFrom);
                  setToStopId(nextTo);
                  void handleSearch(nextFrom, nextTo);
                }}
                onSelectBus={(res) => handleOpenTrip(res.tripId, res.fromStopId, res.toStopId)}
              />
            )}

            {view === 'tracking' && activeTripDetail && (
              <LiveTrackingView
                trip={activeTripDetail.trip}
                route={activeTripDetail.route}
                bus={activeTripDetail.bus}
                stops={snapshot.stops}
                boardingStopId={trackingBoardingId}
                destinationStopId={trackingDestId}
                serverTime={snapshot.serverTime}
                activeAlert={stopAlerts.find((a) => a.tripId === activeTripDetail.trip.id) ?? null}
                notifPermission={notifPermission}
                onSetStopAlert={setStopAlert}
                onCancelStopAlert={removeAlertForTrip}
                onBack={() => setView(searchResults.length > 0 ? 'results' : 'home')}
              />
            )}

            {view === 'tracking' && !activeTripDetail && (
              <div className="max-w-md mx-auto bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center space-y-3 my-6">
                <p className="font-display text-lg font-bold text-[#1F2937]">No bus selected yet</p>
                <p className="text-sm text-[#64748B]">
                  Search for your village bus first to see its live map and arrival time.
                </p>
                <button
                  type="button"
                  onClick={() => setView('home')}
                  className="min-h-[44px] px-5 rounded-xl bg-[#16845B] text-white text-sm font-semibold"
                >
                  Search Buses
                </button>
              </div>
            )}

            {view === 'routes' && (
              <RoutesDirectory
                snapshot={snapshot}
                onSelectRoute={(fromId, toId) => {
                  setFromStopId(fromId);
                  setToStopId(toId);
                  void handleSearch(fromId, toId);
                }}
              />
            )}

          </>
        ) : null}
      </main>

      {/* Quiet Footer with Separate Staff Portal Links (Desktop & Mobile) */}
      <footer className="border-t border-[#E2E8F0] bg-white pb-20 md:pb-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#64748B]">
          <span>SMART TRACK · Your Village. Your Bus. Your Time.</span>
          <div className="flex items-center gap-5">
            <a
              href="/driver"
              onClick={(e) => {
                e.preventDefault();
                setView('driver');
              }}
              className="hover:text-[#16845B] flex items-center gap-1.5 font-medium whitespace-nowrap"
            >
              <BusFront className="w-3.5 h-3.5" />
              Driver Portal
            </a>
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                setView('admin');
              }}
              className="hover:text-[#16845B] flex items-center gap-1.5 font-medium whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Admin Portal
            </a>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation — 3 Clear Passenger Tabs */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] pb-safe"
        aria-label="Passenger navigation"
      >
        <div className="grid grid-cols-3 h-16 items-center">
          <button
            type="button"
            onClick={() => setView('home')}
            className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              isHomeActive ? 'text-[#16845B]' : 'text-[#64748B]'
            }`}
          >
            <Home className="w-5 h-5" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={handleOpenMyJourney}
            className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              isJourneyActive ? 'text-[#16845B]' : 'text-[#64748B]'
            }`}
          >
            <Compass className="w-5 h-5" />
            <span>My Journey</span>
          </button>

          <button
            type="button"
            onClick={() => setView('routes')}
            className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              isRoutesActive ? 'text-[#16845B]' : 'text-[#64748B]'
            }`}
          >
            <RouteIcon className="w-5 h-5" />
            <span>Bus Routes</span>
          </button>
        </div>
      </nav>
      {stopAlertToast && (
        <StopAlertToast
          notification={stopAlertToast}
          onTrack={() => {
            handleOpenTrip(stopAlertToast.tripId, stopAlertToast.boardingStopId);
            dismissStopAlertToast();
          }}
          onDismiss={dismissStopAlertToast}
        />
      )}
      <OfflineIndicator />
    </div>
  );
}
