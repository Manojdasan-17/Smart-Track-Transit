import { Download, Laptop, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

type ButtonVariant = 'menu' | 'header' | 'headerDark';

interface PWAInstallButtonProps {
  variant?: ButtonVariant;
  onInstalledOrOpened?: () => void;
}

export function PWAInstallButton({
  variant = 'menu',
  onInstalledOrOpened,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showGuide]);

  // Hide cleanly when already running as an installed app
  if (isInstalled) return null;

  // In header variants, only display when natively installable or on iOS Safari
  if (variant !== 'menu' && !isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onInstalledOrOpened?.();
      }
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'menu' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full min-h-[54px] p-3 rounded-xl bg-[#16845B]/8 hover:bg-[#16845B]/14 border border-[#16845B]/25 flex items-center gap-3 text-left transition-colors"
        >
          <span className="w-9 h-9 rounded-lg bg-[#16845B] text-white flex items-center justify-center shrink-0">
            <Download className="w-4 h-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-[#0E6848]">
              Install App
            </span>
            <span className="block text-xs text-[#475569] truncate">
              Use on laptop &amp; mobile home screen
            </span>
          </span>
        </button>
      )}

      {variant === 'header' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="min-h-[38px] px-3 rounded-xl border border-[#16845B]/30 bg-[#16845B]/6 hover:bg-[#16845B]/12 text-[#0E6848] text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install</span>
        </button>
      )}

      {variant === 'headerDark' && (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="min-h-[38px] px-3 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">Install App</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <button
            type="button"
            aria-label="Close install guide"
            onClick={() => setShowGuide(false)}
            className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-[1px]"
          />

          <div className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="install-guide-title"
                  className="font-display text-lg font-bold text-[#1F2937]"
                >
                  Install SMART TRACK
                </h2>
                <p className="text-sm text-[#64748B] mt-1">
                  Open bus tracking directly from your home screen or desktop.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1F2937]"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-sm text-[#334155]">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <Share className="w-5 h-5 text-[#16845B] shrink-0 mt-0.5" />
                  <p>
                    1. Tap the <strong>Share</strong> button in Safari&apos;s toolbar.
                  </p>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <PlusSquare className="w-5 h-5 text-[#16845B] shrink-0 mt-0.5" />
                  <p>
                    2. Scroll down and tap <strong>Add to Home Screen</strong>, then confirm{' '}
                    <strong>Add</strong>.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-[#334155]">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <Laptop className="w-5 h-5 text-[#16845B] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1F2937]">On Laptop (Chrome / Edge)</p>
                    <p className="text-xs text-[#475569] mt-0.5">
                      Click the install icon in the right side of the address bar, or open browser
                      menu &rarr; <strong>Install SMART TRACK</strong>.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <Smartphone className="w-5 h-5 text-[#16845B] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1F2937]">On Android / iPhone</p>
                    <p className="text-xs text-[#475569] mt-0.5">
                      On Android Chrome, tap the menu &rarr; <strong>Add to Home screen</strong>. On
                      iPhone Safari, tap <strong>Share</strong> &rarr;{' '}
                      <strong>Add to Home Screen</strong>.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#16845B] hover:bg-[#0E6848] text-white text-sm font-semibold transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
