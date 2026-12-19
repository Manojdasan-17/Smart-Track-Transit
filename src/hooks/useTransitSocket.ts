import { useEffect, useRef, useState } from 'react';
import type { TransitSnapshot, Trip } from '../types/transit';
import { apiRequest } from '../utils/format';

interface UseTransitSocketResult {
  snapshot: TransitSnapshot | null;
  loading: boolean;
  error: string | null;
  connected: boolean;
  refreshSnapshot: () => Promise<void>;
}

export function useTransitSocket(): UseTransitSocketResult {
  const [snapshot, setSnapshot] = useState<TransitSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const unmountedRef = useRef(false);

  const refreshSnapshot = async () => {
    try {
      const data = await apiRequest<TransitSnapshot>('/api/snapshot');
      if (!unmountedRef.current) {
        setSnapshot(data);
        setError(null);
      }
    } catch (err) {
      if (!unmountedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to reach bus tracking service.');
      }
    } finally {
      if (!unmountedRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    unmountedRef.current = false;
    void refreshSnapshot();

    const connect = () => {
      if (unmountedRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!unmountedRef.current) {
            setConnected(true);
            setError(null);
          }
        };

        ws.onmessage = (event) => {
          if (unmountedRef.current) return;
          try {
            const msg = JSON.parse(event.data) as {
              type: string;
              payload: unknown;
              serverTime?: number;
            };
            if (msg.type === 'transit:snapshot' && msg.payload) {
              setSnapshot(msg.payload as TransitSnapshot);
              setLoading(false);
            } else if (msg.type === 'trips:updated' && Array.isArray(msg.payload)) {
              const incoming = msg.payload as Trip[];
              setSnapshot((prev) => {
                if (!prev) return prev;
                const map = new Map(prev.trips.map((t) => [t.id, t]));
                for (const trip of incoming) {
                  map.set(trip.id, trip);
                }
                return {
                  ...prev,
                  trips: Array.from(map.values()),
                  serverTime: msg.serverTime ?? Date.now(),
                };
              });
            }
          } catch {
            // Ignore malformed message
          }
        };

        ws.onclose = () => {
          if (!unmountedRef.current) {
            setConnected(false);
            reconnectTimer.current = setTimeout(connect, 3500);
          }
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        reconnectTimer.current = setTimeout(connect, 4500);
      }
    };

    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  return { snapshot, loading, error, connected, refreshSnapshot };
}
