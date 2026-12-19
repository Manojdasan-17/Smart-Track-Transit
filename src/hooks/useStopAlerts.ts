import { useCallback, useEffect, useRef, useState } from 'react';
import type { TransitSnapshot, Trip } from '../types/transit';

export interface StopAlertSubscription {
  id: string;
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
  firedStages: string[];
  createdAt: number;
}

export interface FiredStopNotification {
  id: string;
  tripId: string;
  routeNumber: string;
  busServiceName: string;
  boardingStopId: string;
  boardingStopName: string;
  stage: 'prev_reached' | 'arrived' | 'passed' | 'delayed';
  title: string;
  message: string;
  etaMinutes: number | null;
  firedAt: number;
}

const STORAGE_KEY = 'smart_track_stop_alerts_v1';

function loadStoredAlerts(): StopAlertSubscription[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredAlerts(alerts: StopAlertSubscription[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
  } catch {
    // Ignore quota errors
  }
}

function playAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };

    // Gentle two-note chime
    playTone(659.25, now, 0.28); // E5
    playTone(880, now + 0.18, 0.4); // A5
    setTimeout(() => void ctx.close(), 900);
  } catch {
    // Browser autoplay policies may block Web Audio until user gesture
  }
}

async function showOsNotification(title: string, body: string, tag: string): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          tag,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
        });
        return;
      }
    }
    new Notification(title, { body, tag, icon: '/pwa-192x192.png' });
  } catch {
    // Gracefully fall back to in-app notification banner (e.g. inside iframe)
  }
}

function estimateEtaToBoarding(
  trip: Trip,
  boardingDistanceKm: number,
  totalDistanceKm: number,
): number | null {
  const distLeft = Math.max(0, boardingDistanceKm - totalDistanceKm * trip.routeProgress);
  if (distLeft <= 0.2) return 0;
  const speed = Math.max(20, trip.speedKmh || 30);
  return Math.max(1, Math.round((distLeft / speed) * 60 + trip.delayMinutes * 0.2));
}

export function useStopAlerts(snapshot: TransitSnapshot | null) {
  const [alerts, setAlerts] = useState<StopAlertSubscription[]>(() => loadStoredAlerts());
  const [activeToast, setActiveToast] = useState<FiredStopNotification | null>(null);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;

  useEffect(() => {
    saveStoredAlerts(alerts);
  }, [alerts]);

  const requestPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') {
      setNotifPermission('unsupported');
      return 'unsupported' as const;
    }
    if (Notification.permission === 'default') {
      try {
        const perm = await Notification.requestPermission();
        setNotifPermission(perm);
        return perm;
      } catch {
        setNotifPermission('denied');
        return 'denied' as const;
      }
    }
    setNotifPermission(Notification.permission);
    return Notification.permission;
  }, []);

  const setStopAlert = useCallback(
    async (params: {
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
    }) => {
      await requestPermission();
      const newAlert: StopAlertSubscription = {
        ...params,
        id: `salert-${params.tripId}-${params.boardingStopId}`,
        firedStages: [],
        createdAt: Date.now(),
      };
      setAlerts((prev) => [
        newAlert,
        ...prev.filter((a) => a.tripId !== params.tripId),
      ]);
      // Unlock gentle chime confirmation if sound is on
      if (params.soundEnabled) {
        playAlertChime();
      }
      return newAlert;
    },
    [requestPermission],
  );

  const removeStopAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const removeAlertForTrip = useCallback((tripId: string) => {
    setAlerts((prev) => prev.filter((a) => a.tripId !== tripId));
  }, []);

  const dismissToast = useCallback(() => setActiveToast(null), []);

  // Automatically watch live trip updates and fire previous-stop / arrival notifications
  useEffect(() => {
    if (!snapshot || alertsRef.current.length === 0) return;

    const routesMap = new Map(snapshot.routes.map((r) => [r.id, r]));
    const tripsMap = new Map(snapshot.trips.map((t) => [t.id, t]));
    const updates: { id: string; stage: string; notif: FiredStopNotification; sound: boolean }[] = [];

    for (const alert of alertsRef.current) {
      const trip = tripsMap.get(alert.tripId);
      const route = routesMap.get(alert.routeId);
      if (!trip || !route || trip.stopEvents.length === 0) continue;

      const isLive = trip.status === 'live' || trip.status === 'delayed';
      if (!isLive) continue;

      const boardingIdx = trip.stopEvents.findIndex((e) => e.stopId === alert.boardingStopId);
      if (boardingIdx < 0) continue;

      const triggerIdx = Math.max(0, boardingIdx - alert.notifyStopsBefore);
      const boardingEv = trip.stopEvents[boardingIdx];
      const triggerEv = trip.stopEvents[triggerIdx];
      const maxIdx = Math.max(1, trip.stopEvents.length - 1);
      const tripStopFloat = trip.routeProgress * maxIdx;

      // Determine latest reached stop index from both stop events and continuous progress
      let latestReachedIdx = -1;
      trip.stopEvents.forEach((ev, idx) => {
        if (ev.status === 'current' || ev.status === 'passed') {
          latestReachedIdx = Math.max(latestReachedIdx, idx);
        }
      });
      if (latestReachedIdx < 0) {
        latestReachedIdx = Math.floor(tripStopFloat);
      }

      const etaMinutes = estimateEtaToBoarding(
        trip,
        boardingEv.distanceFromStartKm,
        route.totalDistanceKm,
      );

      const hasFired = (stage: string) => alert.firedStages.includes(stage);

      let stageToFire: FiredStopNotification['stage'] | null = null;
      let title = '';
      let message = '';

      if (boardingEv.status === 'passed' || tripStopFloat > boardingIdx + 0.16) {
        if (!hasFired('passed')) {
          stageToFire = 'passed';
          title = `Bus passed ${boardingEv.stopName}`;
          message = `${alert.busServiceName} (Route ${alert.routeNumber}) has already passed ${boardingEv.stopName}. Check the next bus timing.`;
        }
      } else if (boardingEv.status === 'current' || Math.abs(tripStopFloat - boardingIdx) <= 0.12) {
        if (!hasFired('arrived')) {
          stageToFire = 'arrived';
          title = `Bus arrived at ${boardingEv.stopName}`;
          message = `${alert.busServiceName} (Route ${alert.routeNumber}) is at your stop now. Please board safely.`;
        }
      } else if (
        boardingIdx > 0 &&
        (triggerEv.status === 'current' ||
          triggerEv.status === 'passed' ||
          latestReachedIdx >= triggerIdx) &&
        latestReachedIdx < boardingIdx
      ) {
        if (!hasFired('prev_reached')) {
          const stopsAway = Math.max(1, boardingIdx - latestReachedIdx);
          const reachedName = trip.stopEvents[latestReachedIdx]?.stopName ?? triggerEv.stopName;
          stageToFire = 'prev_reached';
          title = `Leave for ${boardingEv.stopName} now`;
          message = `${alert.busServiceName} (Route ${alert.routeNumber}) reached ${reachedName} (${stopsAway} stop${stopsAway === 1 ? '' : 's'} before ${boardingEv.stopName})${
            etaMinutes && etaMinutes > 0 ? `. Arrives in about ${etaMinutes} min.` : '.'
          }`;
        }
      } else if (trip.status === 'delayed' && trip.delayMinutes >= 5) {
        const delayStage = `delayed-${trip.delayMinutes}`;
        if (!hasFired(delayStage)) {
          stageToFire = 'delayed';
          title = `Route ${alert.routeNumber} delayed`;
          message = `${alert.busServiceName} is running about ${trip.delayMinutes} min late before ${boardingEv.stopName}.`;
          updates.push({
            id: alert.id,
            stage: delayStage,
            sound: alert.soundEnabled,
            notif: {
              id: `${alert.id}-${delayStage}`,
              tripId: alert.tripId,
              routeNumber: alert.routeNumber,
              busServiceName: alert.busServiceName,
              boardingStopId: alert.boardingStopId,
              boardingStopName: alert.boardingStopName,
              stage: stageToFire,
              title,
              message,
              etaMinutes,
              firedAt: Date.now(),
            },
          });
          continue;
        }
      }

      if (stageToFire) {
        updates.push({
          id: alert.id,
          stage: stageToFire,
          sound: alert.soundEnabled,
          notif: {
            id: `${alert.id}-${stageToFire}`,
            tripId: alert.tripId,
            routeNumber: alert.routeNumber,
            busServiceName: alert.busServiceName,
            boardingStopId: alert.boardingStopId,
            boardingStopName: alert.boardingStopName,
            stage: stageToFire,
            title,
            message,
            etaMinutes,
            firedAt: Date.now(),
          },
        });
      }
    }

    if (updates.length > 0) {
      setAlerts((prev) =>
        prev.map((a) => {
          const hit = updates.find((u) => u.id === a.id);
          if (!hit) return a;
          return { ...a, firedStages: [...a.firedStages, hit.stage] };
        }),
      );

      const latest = updates[updates.length - 1];
      setActiveToast(latest.notif);
      if (latest.sound) playAlertChime();
      try {
        navigator.vibrate?.([180, 90, 180]);
      } catch {
        // Ignore unsupported vibration API
      }
      void showOsNotification(latest.notif.title, latest.notif.message, latest.notif.id);
    }
  }, [snapshot]);

  return {
    alerts,
    activeToast,
    notifPermission,
    setStopAlert,
    removeStopAlert,
    removeAlertForTrip,
    dismissToast,
  };
}
