import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  Check,
  Clock,
  MapPin,
  Navigation,
  Share2,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { StopAlertSubscription } from '../hooks/useStopAlerts';
import type { Bus, BusRoute, Stop, StopProgress, Trip } from '../types/transit';
import {
  calculateTripMetrics,
  formatDuration,
  formatKm,
  formatLastUpdated,
  formatTime12h,
  isGpsStale,
} from '../utils/format';
import { LiveBusMap } from './LiveBusMap';

interface LiveTrackingViewProps {
  trip: Trip;
  route: BusRoute;
  bus: Bus;
  stops: Stop[];
  boardingStopId?: string;
  destinationStopId?: string;
  serverTime: number;
  activeAlert: StopAlertSubscription | null;
  notifPermission: NotificationPermission | 'unsupported';
  onSetStopAlert: (params: {
    tripId: string;
    routeId: string;
    routeNumber: string;
    busServiceName: string;
    boardingStopId: string;
    boardingStopName: string;
    notifyStopsBefore: 1 | 2 | 3;
    triggerStopId: string;
    triggerStopName: string;
    soundEnabled: boolean;
  }) => Promise<unknown>;
  onCancelStopAlert: (tripId: string) => void;
  onBack: () => void;
}

export function LiveTrackingView({
  trip,
  route,
  bus,
  stops,
  boardingStopId,
  destinationStopId,
  serverTime,
  activeAlert,
  notifPermission,
  onSetStopAlert,
  onCancelStopAlert,
  onBack,
}: LiveTrackingViewProps) {
  const defaultBoardingId = activeAlert?.boardingStopId || boardingStopId || route.originStopId;
  const [selectedBoardingId, setSelectedBoardingId] = useState(defaultBoardingId);
  const [notifyStopsBefore, setNotifyStopsBefore] = useState<1 | 2 | 3>(
    activeAlert?.notifyStopsBefore ?? 1,
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(activeAlert?.soundEnabled ?? true);
  const [panelOpen, setPanelOpen] = useState(false);
  const [shareState, setShareState] = useState<'idle' | 'copied'>('idle');

  // Sync if user opens a different trip or already has an alert on this trip
  useEffect(() => {
    setSelectedBoardingId(activeAlert?.boardingStopId || boardingStopId || route.originStopId);
    if (activeAlert) {
      setNotifyStopsBefore(activeAlert.notifyStopsBefore);
      setSoundEnabled(activeAlert.soundEnabled);
    }
  }, [trip.id, activeAlert?.id, boardingStopId, route.originStopId]);

  const effectiveBoardingId = selectedBoardingId || route.originStopId;
  const effectiveDestId = destinationStopId || route.destinationStopId;

  const stopsMap = useMemo(() => new Map(stops.map((s) => [s.id, s])), [stops]);
  const boardingStop = stopsMap.get(effectiveBoardingId);
  const destStop = stopsMap.get(effectiveDestId);

  const isLive = trip.status === 'live' || trip.status === 'delayed';
  const isStale = isLive && isGpsStale(trip.lastUpdated, serverTime);

  const metrics = useMemo(
    () =>
      calculateTripMetrics(
        route,
        trip,
        stopsMap,
        effectiveBoardingId,
        effectiveDestId,
        serverTime,
      ),
    [route, trip, stopsMap, effectiveBoardingId, effectiveDestId, serverTime],
  );

  const boardingIndex = metrics.boardingIdx;
  const destIndex = metrics.destIdx;
  const maxIdx = Math.max(1, route.stops.length - 1);
  const tripStopFloat = trip.routeProgress * maxIdx;

  // Determine exact previous stop index that will trigger the notification
  const clampedBefore = (Math.min(notifyStopsBefore, Math.max(1, boardingIndex)) as 1 | 2 | 3);
  const triggerIndex = Math.max(0, boardingIndex - clampedBefore);
  const triggerStopEv = trip.stopEvents[triggerIndex];

  const activeTriggerStopId = activeAlert?.triggerStopId ?? null;
  const activeBoardingStopId = activeAlert?.boardingStopId ?? null;

  const passedBoarding = isLive && Boolean(metrics.boardingMetric?.isPassed);
  const atBoarding = isLive && Boolean(metrics.boardingMetric?.isCurrent);

  const distanceRemainingKm = metrics.boardingMetric?.remainingDistanceKm ?? metrics.remainingRouteKm;
  const etaMinutes = !isLive || passedBoarding ? null : atBoarding ? 0 : metrics.boardingMetric?.remainingMinutes ?? null;

  const remainingStopsCount = useMemo(() => {
    if (!isLive) return Math.max(0, destIndex - boardingIndex);
    if (passedBoarding) return Math.max(0, Math.ceil(destIndex - tripStopFloat));
    return Math.max(0, Math.ceil(boardingIndex - tripStopFloat));
  }, [isLive, passedBoarding, destIndex, boardingIndex, tripStopFloat]);

  const handleSaveAlert = async () => {
    const boardingName = boardingStop?.name ?? trip.stopEvents[boardingIndex]?.stopName ?? 'your stop';
    const trigId = triggerStopEv?.stopId ?? route.stops[triggerIndex]?.stopId ?? effectiveBoardingId;
    const trigName = triggerStopEv?.stopName ?? stopsMap.get(trigId)?.name ?? boardingName;

    await onSetStopAlert({
      tripId: trip.id,
      routeId: route.id,
      routeNumber: route.routeNumber,
      busServiceName: bus.serviceName,
      boardingStopId: effectiveBoardingId,
      boardingStopName: boardingName,
      notifyStopsBefore: clampedBefore,
      triggerStopId: trigId,
      triggerStopName: trigName,
      soundEnabled,
    });
    setPanelOpen(false);
  };

  const handleTimelineSelectStop = (stopId: string) => {
    setSelectedBoardingId(stopId);
    setPanelOpen(true);
  };

  const handleShareTrip = async () => {
    const url = new URL(window.location.origin);
    url.searchParams.set('trip', trip.id);
    if (effectiveBoardingId) url.searchParams.set('from', effectiveBoardingId);
    if (effectiveDestId) url.searchParams.set('to', effectiveDestId);
    const shareUrl = url.toString();
    const shareText = `Track Route ${route.routeNumber} (${bus.serviceName}) live on SMART TRACK`;

    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: `Route ${route.routeNumber} Live`, text: shareText, url: shareUrl });
        return;
      }
    } catch {
      // Fall back to clipboard if user cancelled or Web Share unavailable
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareState('copied');
      window.setTimeout(() => setShareState('idle'), 2500);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const renderStopMarker = (status: StopProgress['status']) => {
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

  const statusText = (status: StopProgress['status']) => {
    switch (status) {
      case 'passed':
        return { label: 'Passed', className: 'text-[#16845B]' };
      case 'current':
        return { label: 'Bus is here', className: 'text-[#0E6848] font-semibold' };
      case 'approaching':
        return { label: 'Approaching', className: 'text-[#EA580C] font-semibold' };
      case 'skipped':
        return { label: 'Skipped', className: 'text-[#DC2626] font-semibold' };
      default:
        return { label: 'Upcoming', className: 'text-[#64748B]' };
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-white border border-[#E2E8F0] flex items-center justify-center text-[#1F2937] hover:bg-[#F8FAFC] shrink-0"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#64748B]">
              <span className="font-mono font-semibold text-[#0E6848]">
                Route {route.routeNumber}
              </span>
              <span aria-hidden="true">·</span>
              <span>{bus.registrationNumber}</span>
            </div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#1F2937] truncate">
              {bus.serviceName}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleShareTrip()}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] hover:border-[#16845B]/40 text-[#475569] hover:text-[#0E6848] text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            title="Share live bus link"
            aria-label="Share live bus link"
          >
            {shareState === 'copied' ? (
              <>
                <Check className="w-4 h-4 text-[#16845B]" />
                <span className="text-[#0E6848]">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">Share</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setPanelOpen((v) => !v)}
            className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
              activeAlert
                ? 'bg-[#0E6848] text-white'
                : 'bg-white border border-[#16845B]/40 text-[#0E6848] hover:bg-[#ECFDF5]'
            }`}
          >
            {activeAlert ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            <span>{activeAlert ? 'Alert active' : 'Set Stop Alert'}</span>
          </button>
        </div>
      </div>

      {/* Active Alert Summary Banner */}
      {activeAlert && !panelOpen && (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] text-[#0E6848] rounded-2xl px-4 py-3.5 text-sm flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <BellRing className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-medium leading-snug">
                Auto-alert active for <strong>{activeAlert.boardingStopName}</strong>.
                {activeAlert.triggerStopId !== activeAlert.boardingStopId ? (
                  <>
                    {' '}We&apos;ll notify you when this bus reaches{' '}
                    <strong>{activeAlert.triggerStopName}</strong> ({activeAlert.notifyStopsBefore}{' '}
                    stop{activeAlert.notifyStopsBefore === 1 ? '' : 's'} before).
                  </>
                ) : (
                  <> We&apos;ll notify you when this bus starts or arrives.</>
                )}
              </p>
              {notifPermission === 'denied' && (
                <p className="text-xs text-[#065F46]/80">
                  Browser notifications are blocked — alerts will pop up inside the app with sound.
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="min-h-[34px] px-3 rounded-lg bg-white border border-[#A7F3D0] text-xs font-semibold text-[#0E6848] hover:bg-[#D1FAE5]"
            >
              Change
            </button>
            <button
              type="button"
              onClick={() => onCancelStopAlert(trip.id)}
              className="min-h-[34px] px-3 rounded-lg text-xs font-semibold text-[#065F46] hover:bg-[#D1FAE5] flex items-center gap-1"
            >
              <BellOff className="w-3.5 h-3.5" />
              Stop
            </button>
          </div>
        </div>
      )}

      {/* Configurable Stop & Previous-Stop Alert Picker */}
      {panelOpen && (
        <div className="bg-white rounded-2xl border border-[#16845B]/35 shadow-sm p-4 sm:p-5 space-y-4">
          <div className="space-y-0.5">
            <h2 className="font-display text-base font-bold text-[#1F2937] flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#16845B]" />
              Automatic Previous-Stop Notification
            </h2>
            <p className="text-xs sm:text-sm text-[#64748B]">
              Pick your boarding stop so we automatically notify you before the bus arrives — no waiting long at the stand.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="alert-boarding-stop" className="block text-xs font-semibold text-[#475569]">
                Your boarding bus stop
              </label>
              <select
                id="alert-boarding-stop"
                value={effectiveBoardingId}
                onChange={(e) => setSelectedBoardingId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-medium text-[#1F2937]"
              >
                {trip.stopEvents.map((ev, idx) => (
                  <option key={ev.stopId} value={ev.stopId}>
                    {idx + 1}. {ev.stopName} ({ev.status === 'passed' ? 'Passed' : formatTime12h(ev.scheduledTime)})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#475569]">
                Send alert when bus reaches
              </div>
              <div className="grid grid-cols-3 gap-2">
                {([1, 2, 3] as const).map((count) => {
                  const disabled = boardingIndex === 0 || count > boardingIndex;
                  const targetIdx = Math.max(0, boardingIndex - count);
                  const targetName = trip.stopEvents[targetIdx]?.stopName ?? 'Start';
                  const active = clampedBefore === count && !disabled;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={disabled}
                      onClick={() => setNotifyStopsBefore(count)}
                      className={`min-h-[54px] px-2 py-2 rounded-xl border text-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#16845B] border-[#16845B] text-white'
                          : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#1F2937] hover:border-[#16845B]/50'
                      }`}
                    >
                      <div className="text-xs font-bold">
                        {count} stop{count === 1 ? '' : 's'} before
                      </div>
                      <div className={`text-[11px] truncate mt-0.5 ${active ? 'text-white/90' : 'text-[#64748B]'}`}>
                        {boardingIndex === 0 ? 'At start' : targetName}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9]">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-[#475569] cursor-pointer">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#16845B]"
              />
              <Volume2 className="w-4 h-4 text-[#16845B]" />
              Play gentle alert chime
            </label>

            <div className="flex items-center gap-2">
              {activeAlert && (
                <button
                  type="button"
                  onClick={() => {
                    onCancelStopAlert(trip.id);
                    setPanelOpen(false);
                  }}
                  className="min-h-[42px] px-4 rounded-xl border border-[#E2E8F0] text-sm font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                >
                  Remove Alert
                </button>
              )}
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-[#E2E8F0] text-sm font-medium text-[#475569] hover:bg-[#F8FAFC]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => void handleSaveAlert()}
                className="min-h-[42px] px-5 rounded-xl bg-[#16845B] hover:bg-[#0E6848] text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <BellRing className="w-4 h-4" />
                {activeAlert ? 'Update Alert' : 'Turn On Alert'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Split: Map + Info Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live Leaflet Map + Passenger Bottom Info Panel */}
        <div className="lg:col-span-7 space-y-4">
          <LiveBusMap
            stops={stops}
            route={route}
            trip={trip}
            bus={bus}
            boardingStopId={effectiveBoardingId}
            destinationStopId={effectiveDestId}
            serverTime={serverTime}
            heightClass="h-[300px] sm:h-[380px] lg:h-[440px]"
          />

          {/* Simple Bottom Information Panel */}
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  {isLive && !isStale ? (
                    <span
                      className={`text-xs font-semibold flex items-center gap-1 ${
                        trip.status === 'delayed' ? 'text-[#C2410C]' : 'text-[#16845B]'
                      }`}
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      {trip.status === 'delayed'
                        ? `Live · Delayed ${trip.delayMinutes} min`
                        : 'Live GPS'}
                    </span>
                  ) : isStale ? (
                    <span className="text-xs font-semibold text-[#64748B]">
                      Last known position (signal old)
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-[#475569] flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      Scheduled service
                    </span>
                  )}
                  <span className="text-xs text-[#64748B]">·</span>
                  <span className="text-xs text-[#64748B] tabular-nums">
                    Updated {formatLastUpdated(trip.lastUpdated, serverTime)}
                  </span>
                </div>
                <p className="font-display text-lg font-bold text-[#1F2937] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#16845B] shrink-0" />
                  <span className="truncate">{trip.currentLocationLabel}</span>
                </p>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <div className="text-xs text-[#64748B]">
                  ETA to {boardingStop?.name ?? 'boarding stop'}
                </div>
                <div className="font-display text-2xl font-bold text-[#16845B]">
                  {!isLive
                    ? formatTime12h(trip.departureTime)
                    : passedBoarding
                      ? 'Passed'
                      : atBoarding
                        ? 'Arriving'
                        : formatDuration(etaMinutes)}
                </div>
                {isLive && !passedBoarding && metrics.boardingMetric && (
                  <div className="text-[11px] font-mono text-[#64748B]">
                    Est. {formatTime12h(metrics.boardingMetric.estimatedArrivalHHMM)}
                  </div>
                )}
              </div>
            </div>

            {/* Live Route Progress Bar (Covered km vs Remaining km) */}
            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between text-xs text-[#475569] tabular-nums">
                <span>
                  Covered: <strong className="font-mono text-[#1F2937]">{formatKm(metrics.coveredKm)}</strong>
                </span>
                <span>
                  Remaining: <strong className="font-mono text-[#0E6848]">{formatKm(metrics.remainingRouteKm)}</strong>
                  {isLive && metrics.remainingRouteMin > 0 && (
                    <span className="text-[#64748B]"> ({formatDuration(metrics.remainingRouteMin)})</span>
                  )}
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#16845B] transition-all duration-500"
                  style={{ width: `${metrics.progressPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#64748B] tabular-nums">
                <span>Start (0 km)</span>
                <span className="font-mono font-medium text-[#1F2937]">
                  Total Route: {formatKm(metrics.totalRouteKm)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#F1F5F9] tabular-nums">
              <div>
                <div className="text-xs text-[#64748B]">To your stop</div>
                <div className="font-mono text-base font-semibold text-[#16845B] mt-0.5">
                  {formatKm(distanceRemainingKm)}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  {passedBoarding ? 'Passed' : atBoarding ? 'Now' : formatDuration(etaMinutes)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B]">Your trip km</div>
                <div className="font-mono text-base font-semibold text-[#1F2937] mt-0.5">
                  {formatKm(metrics.journeyTotalKm)}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  ~{formatDuration(metrics.journeyTotalMin)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#64748B]">Next stop</div>
                <div className="text-sm font-semibold text-[#1F2937] mt-0.5 truncate">
                  {trip.nextStopName}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  {Math.round(metrics.avgSpeedKmh)} km/h avg
                </div>
              </div>
              <div className="sm:text-right">
                <div className="text-xs text-[#64748B]">Stops left</div>
                <div className="font-mono text-base font-semibold text-[#1F2937] mt-0.5">
                  {remainingStopsCount}
                </div>
                <div className="text-[11px] text-[#64748B]">
                  of {trip.stopEvents.length} stops
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Where Is My Train–style Vertical Journey Timeline */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-3 pb-2 border-b border-[#F1F5F9]">
            <div>
              <h2 className="font-display text-base font-bold text-[#1F2937]">
                Stop-by-Stop Distance &amp; ETA
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {boardingStop?.name} to {destStop?.name} · Tap any stop for an alert.
              </p>
            </div>
            <span className="font-mono text-xs text-[#0E6848] font-semibold tabular-nums shrink-0">
              {formatKm(metrics.totalRouteKm)}
            </span>
          </div>

          <ol className="relative space-y-0">
            {trip.stopEvents.map((ev, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === trip.stopEvents.length - 1;
              const isBoarding = ev.stopId === effectiveBoardingId;
              const isDestination = ev.stopId === effectiveDestId;
              const isAlertTarget = ev.stopId === activeBoardingStopId;
              const isTriggerStop =
                Boolean(activeAlert) &&
                ev.stopId === activeTriggerStopId &&
                ev.stopId !== activeBoardingStopId;
              const st = statusText(ev.status);
              const stopM = metrics.perStop[idx];

              return (
                <li key={ev.stopId} className="relative flex items-start gap-3.5 pb-4 last:pb-0">
                  {/* Connector line */}
                  {!isLast && (
                    <span
                      className={`absolute left-[11px] top-6 bottom-0 w-[2px] ${
                        ev.status === 'passed' ? 'bg-[#16845B]' : 'bg-[#E2E8F0]'
                      }`}
                      aria-hidden="true"
                    />
                  )}

                  <div className="relative z-10 mt-0.5">{renderStopMarker(ev.status)}</div>

                  <button
                    type="button"
                    onClick={() => handleTimelineSelectStop(ev.stopId)}
                    className={`min-w-0 flex-1 flex items-start justify-between gap-3 text-left rounded-xl px-2 py-1 -mx-2 -my-1 transition-colors hover:bg-[#F8FAFC] ${
                      isAlertTarget ? 'bg-[#ECFDF5]/60' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      {(isFirst || isLast) && (
                        <div className="text-[11px] font-medium text-[#64748B] mb-0.5">
                          {isFirst ? 'Start' : 'Destination'}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[15px] ${
                            ev.status === 'current' || isBoarding || isDestination
                              ? 'font-bold text-[#1F2937]'
                              : ev.status === 'upcoming'
                                ? 'font-medium text-[#475569]'
                                : 'font-semibold text-[#1F2937]'
                          }`}
                        >
                          {ev.stopName}
                        </span>
                        {isAlertTarget && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0E6848]">
                            <BellRing className="w-3 h-3" /> Your alert stop
                          </span>
                        )}
                        {!isAlertTarget && isBoarding && (
                          <span className="text-xs font-semibold text-[#0E6848]">
                            · Your stop
                          </span>
                        )}
                        {isTriggerStop && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C2410C]">
                            <Bell className="w-3 h-3" /> Notify here
                          </span>
                        )}
                      </div>

                      {/* Segment distance & duration from previous village */}
                      <div className={`text-xs mt-0.5 tabular-nums ${st.className}`}>
                        {st.label}
                        {stopM && (
                          <span className="text-[#64748B] font-normal ml-1.5">
                            · {stopM.cumulativeDistanceKm.toFixed(1)} km total
                            {idx > 0 && ` (+${stopM.segmentDistanceKm.toFixed(1)} km · ${stopM.segmentDurationMin} min)`}
                          </span>
                        )}
                      </div>

                      {/* Live remaining km & remaining time for upcoming stops */}
                      {isLive && stopM && !stopM.isPassed && !stopM.isCurrent && (
                        <div className="text-[11px] font-medium text-[#0E6848] mt-0.5 tabular-nums">
                          {stopM.remainingDistanceKm.toFixed(1)} km remaining · in {formatDuration(stopM.remainingMinutes)}
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-mono text-sm font-medium text-[#1F2937]">
                        {formatTime12h(stopM?.estimatedArrivalHHMM || ev.actualTime || ev.scheduledTime)}
                      </div>
                      {!ev.actualTime && isLive && !stopM?.isPassed && (
                        <div className="text-[10px] font-medium text-[#16845B]">Est.</div>
                      )}
                      {ev.actualTime && ev.actualTime !== ev.scheduledTime && (
                        <div className="font-mono text-[11px] text-[#64748B] line-through">
                          {formatTime12h(ev.scheduledTime)}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
