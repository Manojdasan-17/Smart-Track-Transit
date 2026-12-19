import { useCallback, useEffect, useState } from 'react';

export interface FavoriteRoute {
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  savedAt: number;
}

const STORAGE_KEY = 'smart_track_favorite_routes_v1';
const MAX_FAVORITES = 6;

function readFavorites(): FavoriteRoute[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FavoriteRoute =>
        Boolean(item) &&
        typeof item.fromId === 'string' &&
        typeof item.toId === 'string' &&
        typeof item.fromName === 'string' &&
        typeof item.toName === 'string',
    );
  } catch {
    return [];
  }
}

function writeFavorites(items: FavoriteRoute[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function useFavoriteRoutes() {
  const [favorites, setFavorites] = useState<FavoriteRoute[]>(() => readFavorites());

  useEffect(() => {
    writeFavorites(favorites);
  }, [favorites]);

  const isFavorite = useCallback(
    (fromId: string, toId: string) =>
      favorites.some((f) => f.fromId === fromId && f.toId === toId),
    [favorites],
  );

  const toggleFavorite = useCallback(
    (fromId: string, toId: string, fromName: string, toName: string) => {
      if (!fromId || !toId || fromId === toId) return;
      setFavorites((prev) => {
        const exists = prev.some((f) => f.fromId === fromId && f.toId === toId);
        if (exists) {
          return prev.filter((f) => !(f.fromId === fromId && f.toId === toId));
        }
        const next: FavoriteRoute[] = [
          { fromId, toId, fromName, toName, savedAt: Date.now() },
          ...prev,
        ];
        return next.slice(0, MAX_FAVORITES);
      });
    },
    [],
  );

  const removeFavorite = useCallback((fromId: string, toId: string) => {
    setFavorites((prev) => prev.filter((f) => !(f.fromId === fromId && f.toId === toId)));
  }, []);

  return { favorites, isFavorite, toggleFavorite, removeFavorite };
}
