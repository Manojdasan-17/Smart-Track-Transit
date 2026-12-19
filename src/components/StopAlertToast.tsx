import { BellRing, Navigation, X } from 'lucide-react';
import type { FiredStopNotification } from '../hooks/useStopAlerts';

interface StopAlertToastProps {
  notification: FiredStopNotification;
  onTrack: () => void;
  onDismiss: () => void;
}

export function StopAlertToast({ notification, onTrack, onDismiss }: StopAlertToastProps) {
  const isUrgent = notification.stage === 'prev_reached' || notification.stage === 'arrived';
  const isDelayed = notification.stage === 'delayed';

  const toneClass = isDelayed
    ? 'bg-[#FFF7ED] border-[#FDBA74] text-[#9A3412]'
    : isUrgent
      ? 'bg-[#0E6848] border-[#0E6848] text-white'
      : 'bg-white border-[#E2E8F0] text-[#1F2937]';

  const subTextClass = isUrgent ? 'text-white/90' : 'text-[#475569]';
  const iconClass = isDelayed ? 'text-[#EA580C]' : isUrgent ? 'text-[#5EEAD4]' : 'text-[#16845B]';

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`fixed top-16 md:top-20 left-1/2 -translate-x-1/2 z-[65] w-[calc(100%-1.5rem)] max-w-lg rounded-2xl border shadow-xl p-4 ${toneClass}`}
    >
      <div className="flex items-start gap-3">
        <BellRing className={`w-5 h-5 mt-0.5 shrink-0 ${iconClass}`} />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="font-display text-sm font-bold leading-snug">{notification.title}</div>
          <p className={`text-xs sm:text-sm leading-relaxed ${subTextClass}`}>
            {notification.message}
          </p>
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onTrack}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                isUrgent
                  ? 'bg-white text-[#0E6848] hover:bg-[#ECFDF5]'
                  : 'bg-[#16845B] text-white hover:bg-[#0E6848]'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              View Live Bus
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className={`text-xs font-medium underline underline-offset-2 ${subTextClass}`}
            >
              Dismiss
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close alert"
          className={`p-1 rounded-lg opacity-80 hover:opacity-100 ${isUrgent ? 'hover:bg-white/15' : 'hover:bg-[#F1F5F9]'}`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
