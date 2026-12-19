export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="9" fill="#16845B" />
      <path
        d="M9 19.5V11.5C9 9.84 10.34 8.5 12 8.5H20C21.66 8.5 23 9.84 23 11.5V19.5C23 20.6 22.1 21.5 21 21.5H11C9.9 21.5 9 20.6 9 19.5Z"
        stroke="white"
        strokeWidth="2"
      />
      <path d="M9 15.5H23" stroke="white" strokeWidth="1.8" />
      <circle cx="12.5" cy="18.5" r="1.2" fill="#14B8A6" />
      <circle cx="19.5" cy="18.5" r="1.2" fill="#14B8A6" />
      <path
        d="M11 24.5C13 23.2 19 23.2 21 24.5"
        stroke="#14B8A6"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
