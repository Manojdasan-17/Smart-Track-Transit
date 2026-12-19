import L from 'leaflet';
import { useEffect, useRef } from 'react';

interface StopLocationPickerProps {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
}

export function StopLocationPicker({ lat, lng, onChange }: StopLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const safeLat = Number.isFinite(lat) ? lat : 10.81;
  const safeLng = Number.isFinite(lng) ? lng : 78.71;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [safeLat, safeLng],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.circleMarker([safeLat, safeLng], {
      radius: 9,
      color: '#FFFFFF',
      weight: 3,
      fillColor: '#16845B',
      fillOpacity: 1,
    }).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const nextLat = Math.round(e.latlng.lat * 100000) / 100000;
      const nextLng = Math.round(e.latlng.lng * 100000) / 100000;
      marker.setLatLng([nextLat, nextLng]);
      onChangeRef.current(nextLat, nextLng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.panTo([lat, lng], { animate: true, duration: 0.25 });
    }
  }, [lat, lng]);

  return (
    <div className="space-y-1.5">
      <div className="text-xs text-[#64748B]">
        Click anywhere on the map to place the village / bus stop pin.
      </div>
      <div
        ref={containerRef}
        className="w-full h-56 rounded-xl border border-[#E2E8F0] overflow-hidden"
      />
    </div>
  );
}
