import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 md:bottom-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] sm:max-w-md px-4 py-2.5 rounded-xl bg-[#1F2937] text-white shadow-lg flex items-center gap-2.5 text-xs sm:text-sm font-medium"
    >
      <WifiOff className="w-4 h-4 text-[#FBBF24] shrink-0" />
      <span>You are offline. Saved routes stay available; live updates pause.</span>
    </div>
  );
}
