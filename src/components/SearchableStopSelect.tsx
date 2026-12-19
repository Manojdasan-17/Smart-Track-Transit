import { MapPin, Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Stop } from '../types/transit';

interface SearchableStopSelectProps {
  id: string;
  label: string;
  placeholder: string;
  stops: Stop[];
  value: string;
  excludeId?: string;
  onChange: (stopId: string) => void;
  variant?: 'origin' | 'destination';
}

export function SearchableStopSelect({
  id,
  label,
  placeholder,
  stops,
  value,
  excludeId,
  onChange,
  variant = 'origin',
}: SearchableStopSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedStop = useMemo(() => stops.find((s) => s.id === value) ?? null, [stops, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stops
      .filter((s) => s.id !== excludeId)
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.villageCode.toLowerCase().includes(q) ||
          (s.landmark ?? '').toLowerCase().includes(q)
        );
      });
  }, [stops, excludeId, query]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative">
      <label
        htmlFor={id}
        className="block text-xs font-medium text-[#64748B] mb-1.5"
      >
        {label}
      </label>
      <button
        id={id}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`w-full min-h-[52px] flex items-center gap-3 px-3.5 py-2.5 text-left rounded-xl bg-[#F8FAFC] border transition-colors ${
          open
            ? 'border-[#16845B] ring-2 ring-[#16845B]/15 bg-white'
            : 'border-[#E2E8F0] hover:border-[#16845B]/50'
        }`}
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <span
          className={`w-3 h-3 rounded-full shrink-0 border-2 ${
            variant === 'origin'
              ? 'border-[#16845B] bg-white'
              : 'border-[#0E6848] bg-[#16845B]'
          }`}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          {selectedStop ? (
            <span className="flex flex-col">
              <span className="text-[15px] font-semibold text-[#1F2937] truncate">
                {selectedStop.name}
              </span>
              {selectedStop.landmark && (
                <span className="text-xs text-[#64748B] truncate">
                  {selectedStop.landmark}
                </span>
              )}
            </span>
          ) : (
            <span className="text-[15px] text-[#64748B]">{placeholder}</span>
          )}
        </span>
        {selectedStop && (
          <span className="font-mono text-xs text-[#64748B] shrink-0 tabular-nums">
            {selectedStop.villageCode}
          </span>
        )}
      </button>

      {open && (
        <div
          className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E2E8F0] rounded-xl shadow-lg z-50 overflow-hidden"
          role="listbox"
          aria-label={label}
        >
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <Search className="w-4 h-4 text-[#64748B] shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type village or stop name..."
              className="w-full bg-transparent text-sm text-[#1F2937] placeholder:text-[#64748B] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1 text-[#64748B] hover:text-[#1F2937]"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-[#F1F5F9]">
            {filtered.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-[#64748B]">
                No matching stop found.
              </div>
            ) : (
              filtered.map((stop) => {
                const isSelected = stop.id === value;
                return (
                  <button
                    key={stop.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(stop.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full min-h-[48px] flex items-center gap-3 px-3.5 py-2.5 text-left transition-colors ${
                      isSelected ? 'bg-[#16845B]/8 text-[#0E6848]' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <MapPin className="w-4 h-4 text-[#16845B] shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-[#1F2937] truncate">
                        {stop.name}
                      </span>
                      <span className="block text-xs text-[#64748B] truncate">
                        {stop.landmark || stop.district}
                      </span>
                    </span>
                    <span className="font-mono text-xs text-[#64748B] shrink-0">
                      {stop.villageCode}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
