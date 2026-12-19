import L from 'leaflet';
import { LocateFixed } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Bus, BusRoute, Stop, Trip } from '../types/transit';
import { formatLastUpdated, isGpsStale } from '../utils/format';

interface LiveBusMapProps {
  stops: Stop[];
  route?: BusRoute | null;
  trip?: Trip | null;
  bus?: Bus | null;
  boardingStopId?: string;
  destinationStopId?: string;
  // Multi-bus mode for Admin live monitoring
  multiTrips?: { trip: Trip; route: BusRoute; bus: Bus }[];
  heightClass?: string;
  serverTime?: number;
}

function createBusPopupNode(
  title: string,
  subtitle: string,
  locationLabel: string,
  updatedLabel: string,
): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'text-sm leading-snug';

  const h = document.createElement('div');
  h.className = 'font-bold text-[#1F2937]';
  h.textContent = title;
  wrap.appendChild(h);

  const sub = document.createElement('div');
  sub.className = 'text-xs font-medium text-[#16845B] mt-0.5';
  sub.textContent = subtitle;
  wrap.appendChild(sub);

  const loc = document.createElement('div');
  loc.className = 'text-xs text-[#475569] mt-1';
  loc.textContent = locationLabel;
  wrap.appendChild(loc);

  const upd = document.createElement('div');
  upd.className = 'text-[11px] text-[#64748B] mt-0.5';
  upd.textContent = updatedLabel;
  wrap.appendChild(upd);

  return wrap;
}

function createStopPopupNode(name: string, role: string, landmark?: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'text-sm leading-snug';

  const h = document.createElement('div');
  h.className = 'font-semibold text-[#1F2937]';
  h.textContent = name;
  wrap.appendChild(h);

  if (role) {
    const r = document.createElement('div');
    r.className = 'text-xs font-medium text-[#16845B] mt-0.5';
    r.textContent = role;
    wrap.appendChild(r);
  }

  if (landmark) {
    const lm = document.createElement('div');
    lm.className = 'text-xs text-[#64748B] mt-0.5';
    lm.textContent = landmark;
    wrap.appendChild(lm);
  }
  return wrap;
}

function makeBusIcon(label: string, color: string, heading: number): L.DivIcon {
  const safeLabel = label.replace(/[^a-zA-Z0-9 -]/g, '').slice(0, 6);
  return L.divIcon({
    className: 'smart-bus-marker',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `
      <div class="smart-bus-marker-inner" style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;position:relative;">
        <div style="position:absolute;inset:0;transform:rotate(${Math.round(heading)}deg);display:flex;align-items:flex-start;justify-content:center;pointer-events:none;">
          <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:9px solid ${color};margin-top:-4px;"></div>
        </div>
        <div style="min-width:34px;height:34px;padding:0 5px;border-radius:10px;background:${color};border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.28);display:flex;align-items:center;justify-content:center;color:#ffffff;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:700;">
          ${safeLabel}
        </div>
      </div>
    `,
  });
}

function makeStopIcon(variant: 'boarding' | 'destination' | 'passed' | 'normal'): L.DivIcon {
  if (variant === 'boarding') {
    return L.divIcon({
      className: 'smart-stop-marker',
      iconSize: [20, 20],
      iconAnchor: [10, 10],
      html: `<div style="width:20px;height:20px;border-radius:9999px;background:#14B8A6;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.28);"></div>`,
    });
  }
  if (variant === 'destination') {
    return L.divIcon({
      className: 'smart-stop-marker',
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      html: `<div style="width:22px;height:22px;border-radius:6px;background:#0E6848;border:3px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.28);"></div>`,
    });
  }
  const fill = variant === 'passed' ? '#16845B' : '#FFFFFF';
  const stroke = variant === 'passed' ? '#FFFFFF' : '#16845B';
  return L.divIcon({
    className: 'smart-stop-marker',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div style="width:14px;height:14px;border-radius:9999px;background:${fill};border:2.5px solid ${stroke};box-shadow:0 1px 4px rgba(15,23,42,0.2);"></div>`,
  });
}

export function LiveBusMap({
  stops,
  route,
  trip,
  bus,
  boardingStopId,
  destinationStopId,
  multiTrips,
  heightClass = 'h-[320px] sm:h-[380px] lg:h-[460px]',
  serverTime = Date.now(),
}: LiveBusMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const stopsLayerRef = useRef<L.LayerGroup | null>(null);
  const busMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  const fittedKeyRef = useRef<string>('');

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [10.83, 78.69],
      zoom: 11,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    routeLayerRef.current = L.layerGroup().addTo(map);
    stopsLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      stopsLayerRef.current = null;
      busMarkersRef.current.clear();
    };
  }, []);

  // Update route polyline and stop markers
  useEffect(() => {
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    const stopsLayer = stopsLayerRef.current;
    if (!map || !routeLayer || !stopsLayer) return;

    routeLayer.clearLayers();
    stopsLayer.clearLayers();

    const stopsMap = new Map(stops.map((s) => [s.id, s]));

    if (multiTrips && multiTrips.length > 0) {
      const seenRoutes = new Set<string>();
      const allCoords: [number, number][] = [];
      for (const item of multiTrips) {
        if (!seenRoutes.has(item.route.id)) {
          seenRoutes.add(item.route.id);
          const pts = item.route.stops
            .map((rs) => stopsMap.get(rs.stopId))
            .filter((s): s is Stop => Boolean(s))
            .map((s): [number, number] => [s.lat, s.lng]);
          if (pts.length >= 2) {
            L.polyline(pts, { color: '#16845B', weight: 3.5, opacity: 0.55 }).addTo(routeLayer);
            allCoords.push(...pts);
          }
        }
      }
      for (const stop of stops) {
        const marker = L.marker([stop.lat, stop.lng], { icon: makeStopIcon('normal') });
        marker.bindPopup(createStopPopupNode(stop.name, stop.villageCode, stop.landmark));
        marker.addTo(stopsLayer);
      }
      const key = `multi-${multiTrips.length}`;
      if (allCoords.length > 0 && fittedKeyRef.current !== key) {
        fittedKeyRef.current = key;
        map.fitBounds(L.latLngBounds(allCoords), { padding: [36, 36] });
      }
      return;
    }

    if (route) {
      const routeStops = route.stops
        .map((rs) => stopsMap.get(rs.stopId))
        .filter((s): s is Stop => Boolean(s));
      const coords: [number, number][] = routeStops.map((s) => [s.lat, s.lng]);

      if (coords.length >= 2) {
        L.polyline(coords, {
          color: '#0E6848',
          weight: 6,
          opacity: 0.25,
        }).addTo(routeLayer);
        L.polyline(coords, {
          color: '#16845B',
          weight: 4,
          opacity: 0.92,
        }).addTo(routeLayer);
      }

      routeStops.forEach((s, idx) => {
        const ev = trip?.stopEvents.find((e) => e.stopId === s.id);
        let variant: 'boarding' | 'destination' | 'passed' | 'normal' = 'normal';
        let role = `Stop ${idx + 1}`;
        if (s.id === boardingStopId) {
          variant = 'boarding';
          role = 'Your boarding stop';
        } else if (s.id === destinationStopId) {
          variant = 'destination';
          role = 'Your destination';
        } else if (ev?.status === 'passed' || ev?.status === 'current') {
          variant = 'passed';
          role = ev.status === 'current' ? 'Bus is here now' : 'Passed';
        }
        const marker = L.marker([s.lat, s.lng], { icon: makeStopIcon(variant) });
        marker.bindPopup(createStopPopupNode(s.name, role, s.landmark));
        marker.addTo(stopsLayer);
      });

      const key = `route-${route.id}-${boardingStopId ?? ''}-${destinationStopId ?? ''}`;
      if (coords.length >= 2 && fittedKeyRef.current !== key) {
        fittedKeyRef.current = key;
        map.fitBounds(L.latLngBounds(coords), { padding: [42, 42] });
      }
    }
  }, [stops, route, trip?.stopEvents, boardingStopId, destinationStopId, multiTrips]);

  // Update moving bus markers smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const activeIds = new Set<string>();
    const entries: { trip: Trip; route: BusRoute; bus: Bus }[] = [];

    if (multiTrips && multiTrips.length > 0) {
      entries.push(...multiTrips);
    } else if (trip && route && bus) {
      entries.push({ trip, route, bus });
    }

    for (const item of entries) {
      const { trip: t, route: r, bus: b } = item;
      if (t.status === 'completed') continue;
      activeIds.add(t.id);

      const stale = (t.status === 'live' || t.status === 'delayed') && isGpsStale(t.lastUpdated, serverTime);
      const color =
        stale
          ? '#64748B'
          : t.status === 'delayed'
            ? '#EA580C'
            : t.status === 'live'
              ? '#16845B'
              : '#475569';

      const subtitle = stale
        ? 'Last known position'
        : t.status === 'delayed'
          ? `Live · Delayed ${t.delayMinutes} min`
          : t.status === 'live'
            ? 'Live GPS active'
            : 'Scheduled departure';

      const popup = createBusPopupNode(
        `${r.routeNumber} · ${b.serviceName}`,
        subtitle,
        t.currentLocationLabel,
        `Updated ${formatLastUpdated(t.lastUpdated, serverTime)}`,
      );

      const icon = makeBusIcon(r.routeNumber, color, t.heading);
      const existing = busMarkersRef.current.get(t.id);
      if (existing) {
        existing.setLatLng([t.currentLat, t.currentLng]);
        existing.setIcon(icon);
        existing.setPopupContent(popup);
      } else {
        const marker = L.marker([t.currentLat, t.currentLng], { icon, zIndexOffset: 500 }).addTo(map);
        marker.bindPopup(popup);
        busMarkersRef.current.set(t.id, marker);
      }
    }

    for (const [id, marker] of busMarkersRef.current.entries()) {
      if (!activeIds.has(id)) {
        marker.remove();
        busMarkersRef.current.delete(id);
      }
    }
  }, [trip, route, bus, multiTrips, serverTime]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (trip) {
      map.flyTo([trip.currentLat, trip.currentLng], 13, { duration: 0.6 });
    } else if (multiTrips && multiTrips.length > 0) {
      const pts = multiTrips.map((m): [number, number] => [m.trip.currentLat, m.trip.currentLng]);
      map.fitBounds(L.latLngBounds(pts), { padding: [40, 40] });
    }
  };

  return (
    <div className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#e8eff0]`}>
      <div ref={containerRef} className="w-full h-full" />
      <button
        type="button"
        onClick={handleRecenter}
        className="absolute bottom-4 right-4 z-[400] min-h-[44px] px-3.5 rounded-xl bg-white border border-[#E2E8F0] shadow-md text-xs font-semibold text-[#1F2937] hover:text-[#16845B] flex items-center gap-1.5"
        aria-label="Center map on bus"
      >
        <LocateFixed className="w-4 h-4 text-[#16845B]" />
        <span>Center on bus</span>
      </button>
    </div>
  );
}
