function PixelSnowflakeSvg({ className = '' }) {
  return (
    <svg
      viewBox="0 0 15 15"
      className={className}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* Center & main axes */}
      <rect x="7" y="0" width="1" height="15" fill="#1d4ed8" />
      <rect x="0" y="7" width="15" height="1" fill="#1d4ed8" />
      {/* Diagonals */}
      <rect x="2" y="2" width="1" height="1" fill="#2563eb" />
      <rect x="3" y="3" width="1" height="1" fill="#2563eb" />
      <rect x="4" y="4" width="1" height="1" fill="#2563eb" />
      <rect x="5" y="5" width="1" height="1" fill="#2563eb" />
      <rect x="9" y="9" width="1" height="1" fill="#2563eb" />
      <rect x="10" y="10" width="1" height="1" fill="#2563eb" />
      <rect x="11" y="11" width="1" height="1" fill="#2563eb" />
      <rect x="12" y="12" width="1" height="1" fill="#2563eb" />

      <rect x="12" y="2" width="1" height="1" fill="#2563eb" />
      <rect x="11" y="3" width="1" height="1" fill="#2563eb" />
      <rect x="10" y="4" width="1" height="1" fill="#2563eb" />
      <rect x="9" y="5" width="1" height="1" fill="#2563eb" />
      <rect x="5" y="9" width="1" height="1" fill="#2563eb" />
      <rect x="4" y="10" width="1" height="1" fill="#2563eb" />
      <rect x="3" y="11" width="1" height="1" fill="#2563eb" />
      <rect x="2" y="12" width="1" height="1" fill="#2563eb" />

      {/* Crystal tips */}
      <rect x="5" y="1" width="1" height="1" fill="#60a5fa" />
      <rect x="9" y="1" width="1" height="1" fill="#60a5fa" />
      <rect x="5" y="13" width="1" height="1" fill="#60a5fa" />
      <rect x="9" y="13" width="1" height="1" fill="#60a5fa" />
      <rect x="1" y="5" width="1" height="1" fill="#60a5fa" />
      <rect x="1" y="9" width="1" height="1" fill="#60a5fa" />
      <rect x="13" y="5" width="1" height="1" fill="#60a5fa" />
      <rect x="13" y="9" width="1" height="1" fill="#60a5fa" />

      {/* Inner ice core */}
      <rect x="6" y="6" width="3" height="3" fill="#93c5fd" />
      <rect x="7" y="7" width="1" height="1" fill="#ffffff" />
    </svg>
  )
}

export function PixelSnowflakeDecor() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[2] overflow-hidden"
    >
      <PixelSnowflakeSvg className="absolute top-28 left-4 h-7 w-7 opacity-80 sm:left-6 sm:h-9 sm:w-9" />
      <PixelSnowflakeSvg className="absolute top-24 right-5 h-10 w-10 opacity-85 sm:right-8 sm:h-12 sm:w-12" />
      <PixelSnowflakeSvg className="absolute bottom-14 left-[44%] hidden h-9 w-9 opacity-75 lg:block" />
    </div>
  )
}
