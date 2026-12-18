export function SymmetricBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-gradient-to-b from-sky-50 via-cyan-50/40 to-blue-50/60"
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
      >
        <defs>
          <radialGradient id="sym-center-glow" cx="50%" cy="12%" r="65%">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.18" />
            <stop offset="48%" stopColor="#0284C7" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#F0F9FF" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="sym-ribbon-left" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.04" />
          </linearGradient>

          <linearGradient id="sym-ribbon-right" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563EB" stopOpacity="0.04" />
          </linearGradient>

          <linearGradient id="sym-stroke-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#0891B2" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#2563EB" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#06B6D4" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {/* Symmetric ambient center wash */}
        <rect width="1440" height="900" fill="url(#sym-center-glow)" />

        {/* Mirrored outer faceted ribbons (left & right around x=720) */}
        <path
          d="M 0 110 L 340 240 L 540 90 L 720 190 L 720 340 L 470 430 L 210 310 L 0 430 Z"
          fill="url(#sym-ribbon-left)"
        />
        <path
          d="M 1440 110 L 1100 240 L 900 90 L 720 190 L 720 340 L 970 430 L 1230 310 L 1440 430 Z"
          fill="url(#sym-ribbon-right)"
        />

        {/* Lower mirrored diagonal facets */}
        <path
          d="M 0 560 L 260 470 L 520 640 L 720 520 L 720 710 L 430 840 L 160 720 L 0 820 Z"
          fill="url(#sym-ribbon-left)"
          opacity="0.7"
        />
        <path
          d="M 1440 560 L 1180 470 L 920 640 L 720 520 L 720 710 L 1010 840 L 1280 720 L 1440 820 Z"
          fill="url(#sym-ribbon-right)"
          opacity="0.7"
        />

        {/* Concentric symmetric orbital rings centered on x=720 */}
        <g fill="none" stroke="url(#sym-stroke-grad)" strokeWidth="1.25">
          <circle cx="720" cy="140" r="210" />
          <circle cx="720" cy="140" r="350" />
          <circle cx="720" cy="140" r="510" />
          <circle cx="720" cy="140" r="690" />
        </g>

        {/* Symmetric diamond & chevron linework */}
        <g fill="none" stroke="#0284C7" strokeOpacity="0.16" strokeWidth="1.1">
          <polygon points="720,40 940,260 720,480 500,260" />
          <polygon points="720,120 860,260 720,400 580,260" />
          <polygon points="720,380 1040,660 720,900 400,660" />
        </g>

        {/* Crisp bilateral axis and mirrored side vectors */}
        <g fill="none" stroke="#06B6D4" strokeOpacity="0.2" strokeWidth="1">
          <line x1="720" y1="0" x2="720" y2="900" />
          <path d="M 120 0 L 420 450 L 120 900" />
          <path d="M 1320 0 L 1020 450 L 1320 900" />
          <path d="M 260 0 L 580 450 L 260 900" />
          <path d="M 1180 0 L 860 450 L 1180 900" />
        </g>
      </svg>
    </div>
  );
}
