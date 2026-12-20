const SHARD_VECTORS = [
  // Ball 1 (bottom) shards
  { bottom: '24px', dx: '-46px', dy: '8px', rot: '-140deg', size: 7 },
  { bottom: '24px', dx: '46px', dy: '9px', rot: '145deg', size: 7 },
  { bottom: '27px', dx: '-30px', dy: '-12px', rot: '-95deg', size: 6 },
  { bottom: '27px', dx: '32px', dy: '-10px', rot: '110deg', size: 6 },
  { bottom: '20px', dx: '-16px', dy: '16px', rot: '-60deg', size: 5 },
  { bottom: '20px', dx: '18px', dy: '17px', rot: '75deg', size: 5 },
  // Ball 2 (middle) shards
  { bottom: '42px', dx: '-52px', dy: '-4px', rot: '-160deg', size: 7 },
  { bottom: '42px', dx: '52px', dy: '-3px', rot: '165deg', size: 7 },
  { bottom: '45px', dx: '-34px', dy: '-18px', rot: '-120deg', size: 5 },
  { bottom: '45px', dx: '34px', dy: '-17px', rot: '125deg', size: 5 },
  { bottom: '39px', dx: '-20px', dy: '12px', rot: '-80deg', size: 4 },
  { bottom: '39px', dx: '20px', dy: '13px', rot: '85deg', size: 4 },
  // Ball 3 (top) shards
  { bottom: '56px', dx: '-40px', dy: '-22px', rot: '-175deg', size: 6 },
  { bottom: '56px', dx: '40px', dy: '-22px', rot: '175deg', size: 6 },
  { bottom: '59px', dx: '-18px', dy: '-30px', rot: '-130deg', size: 5 },
  { bottom: '59px', dx: '18px', dy: '-29px', rot: '135deg', size: 5 },
  { bottom: '61px', dx: '0px', dy: '-34px', rot: '90deg', size: 6 },
  { bottom: '54px', dx: '26px', dy: '-5px', rot: '65deg', size: 4 },
]

export function SnowballLoader({
  fullscreen = true,
  label = 'Loading Blanket Run...',
  className = '',
}) {
  const wrapperClass = fullscreen
    ? 'pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-slate-950/12 backdrop-blur-[2px] transition-opacity duration-150'
    : 'pointer-events-none flex items-center justify-center py-6'

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label}
      className={`${wrapperClass} ${className}`.trim()}
    >
      <div className="wh-snowball-stage" aria-hidden="true">
        <div className="wh-snowball-halo" />
        <div className="wh-snowball-shadow" />
        <span className="wh-snowball wh-snowball-1" />
        <span className="wh-snowball wh-snowball-2" />
        <span className="wh-snowball wh-snowball-3" />
        {SHARD_VECTORS.map((shard, idx) => (
          <span
            key={idx}
            className="wh-snow-shard"
            style={{
              bottom: shard.bottom,
              width: `${shard.size}px`,
              height: `${shard.size}px`,
              '--sb-dx': shard.dx,
              '--sb-dy': shard.dy,
              '--sb-rot': shard.rot,
            }}
          />
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  )
}
