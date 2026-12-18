import { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, RotateCcw, Snowflake } from 'lucide-react'

function drawSnowLayer(ctx, width, height) {
  // Soft powdery snow-bank base gradient
  const base = ctx.createLinearGradient(0, 0, width, height)
  base.addColorStop(0, 'rgba(248, 250, 252, 0.94)')
  base.addColorStop(0.55, 'rgba(241, 245, 249, 0.92)')
  base.addColorStop(1, 'rgba(224, 242, 254, 0.94)')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, width, height)

  // Soft drifted snow waves for realistic depth
  const drifts = [
    { y: 0.25, amp: 18, color: 'rgba(226, 232, 240, 0.45)' },
    { y: 0.55, amp: 24, color: 'rgba(219, 234, 254, 0.4)' },
    { y: 0.82, amp: 16, color: 'rgba(203, 213, 225, 0.45)' },
  ]

  drifts.forEach((drift, idx) => {
    ctx.beginPath()
    ctx.moveTo(0, height * drift.y)
    for (let x = 0; x <= width; x += 24) {
      const wave =
        Math.sin((x / width) * Math.PI * (2 + idx) + idx) * drift.amp
      ctx.lineTo(x, height * drift.y + wave)
    }
    ctx.lineTo(width, height)
    ctx.lineTo(0, height)
    ctx.closePath()
    ctx.fillStyle = drift.color
    ctx.fill()
  })

  // Subtle ice-crystal sparkles across the snow surface
  for (let i = 0; i < 140; i += 1) {
    const sx = ((i * 73) % 997) / 997 * width
    const sy = ((i * 137) % 991) / 991 * height
    const sr = 0.8 + (i % 3) * 0.65
    ctx.fillStyle =
      i % 4 === 0 ? 'rgba(186, 230, 253, 0.85)' : 'rgba(255, 255, 255, 0.9)'
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fill()
  }
}

export function SnowWallOverlay({ snowEnabled = true, onToggleSnow }) {
  const containerRef = useRef(null)
  const wallCanvasRef = useRef(null)
  const particleCanvasRef = useRef(null)

  const [isCleared, setIsCleared] = useState(false)
  const [hasInteracted, setHasInteracted] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)

  const lastPointRef = useRef(null)
  const strokeCountRef = useRef(0)
  const particlesRef = useRef([])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  const paintSnowWall = useCallback(() => {
    const container = containerRef.current
    const wallCanvas = wallCanvasRef.current
    const particleCanvas = particleCanvasRef.current
    if (!container || !wallCanvas || !particleCanvas) return

    const wctx = wallCanvas.getContext('2d')
    const pctx = particleCanvas.getContext('2d')
    if (!wctx || !pctx) return

    const rect = container.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.floor(rect.width))
    const height = Math.max(1, Math.floor(rect.height))

    ;[wallCanvas, particleCanvas].forEach((c) => {
      c.width = width * dpr
      c.height = height * dpr
      c.style.width = `${width}px`
      c.style.height = `${height}px`
    })

    wctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    pctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    wctx.globalCompositeOperation = 'source-over'

    drawSnowLayer(wctx, width, height)
    strokeCountRef.current = 0
    lastPointRef.current = null
  }, [])

  useEffect(() => {
    if (!snowEnabled) return
    paintSnowWall()
    const onResize = () => {
      if (!isCleared) paintSnowWall()
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [isCleared, paintSnowWall, snowEnabled])

  // Particle scatter & melt animation loop
  useEffect(() => {
    if (!snowEnabled || reducedMotion) return
    const pCanvas = particleCanvasRef.current
    if (!pCanvas) return
    const pctx = pCanvas.getContext('2d')
    if (!pctx) return

    let rafId = 0

    const tick = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = pCanvas.width / dpr
      const height = pCanvas.height / dpr
      pctx.clearRect(0, 0, width, height)

      const nextParticles = []
      const list = particlesRef.current

      for (let i = 0; i < list.length; i += 1) {
        const p = list[i]
        p.vx *= 0.96
        p.vy = p.vy * 0.96 + 0.08 // gentle gravity
        p.x += p.vx
        p.y += p.vy
        p.life -= p.decay
        p.radius *= 0.985 // melts/shrinks naturally

        if (p.life > 0.03 && p.radius > 0.35) {
          pctx.save()
          pctx.globalAlpha = p.life
          pctx.fillStyle = p.color
          pctx.beginPath()
          pctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
          pctx.fill()
          pctx.restore()
          nextParticles.push(p)
        }
      }

      particlesRef.current = nextParticles
      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(rafId)
  }, [reducedMotion, snowEnabled])

  const spawnScatterParticles = (x, y, dx, dy) => {
    if (reducedMotion) return
    const count = 8
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2
      const speed = 0.8 + Math.random() * 2.6
      particlesRef.current.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed + dx * 0.14,
        vy: Math.sin(angle) * speed + dy * 0.14 - 0.5,
        radius: 1.8 + Math.random() * 2.6,
        life: 0.75 + Math.random() * 0.25,
        decay: 0.022 + Math.random() * 0.018,
        color: i % 3 === 0 ? '#BAE6FD' : '#FFFFFF',
      })
    }
    if (particlesRef.current.length > 180) {
      particlesRef.current.splice(0, particlesRef.current.length - 180)
    }
  }

  const brushAt = (clientX, clientY) => {
    if (!snowEnabled || isCleared) return
    if (!hasInteracted) setHasInteracted(true)

    const canvas = wallCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top

    const prev = lastPointRef.current
    const dx = prev ? x - prev.x : 0
    const dy = prev ? y - prev.y : 0

    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'

    const brushRadius = 48
    const drawPowderyBrush = (px, py) => {
      const grad = ctx.createRadialGradient(px, py, 6, px, py, brushRadius)
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)')
      grad.addColorStop(0.6, 'rgba(0, 0, 0, 0.85)')
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(px, py, brushRadius, 0, Math.PI * 2)
      ctx.fill()
    }

    if (prev) {
      const dist = Math.hypot(dx, dy)
      const steps = Math.max(1, Math.ceil(dist / 12))
      for (let i = 1; i <= steps; i += 1) {
        const ix = prev.x + (dx * i) / steps
        const iy = prev.y + (dy * i) / steps
        drawPowderyBrush(ix, iy)
      }
    } else {
      drawPowderyBrush(x, y)
    }

    ctx.restore()
    spawnScatterParticles(x, y, dx, dy)

    lastPointRef.current = { x, y }
    strokeCountRef.current += 1

    if (strokeCountRef.current % 14 === 0 && canvas.width > 0) {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
      let clearedPixels = 0
      let sampled = 0
      for (let i = 3; i < data.length; i += 64) {
        sampled += 1
        if (data[i] < 45) clearedPixels += 1
      }
      if (sampled > 0 && clearedPixels / sampled > 0.58) {
        setIsCleared(true)
      }
    }
  }

  const handleReset = () => {
    setIsCleared(false)
    setHasInteracted(false)
    particlesRef.current = []
    window.requestAnimationFrame(() => {
      paintSnowWall()
    })
  }

  return (
    <>
      {snowEnabled && (
        <div
          ref={containerRef}
          className={`absolute inset-0 z-20 overflow-hidden rounded-2xl transition-opacity duration-500 ${
            isCleared ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
          onMouseMove={(e) => brushAt(e.clientX, e.clientY)}
          onMouseLeave={() => {
            lastPointRef.current = null
          }}
          onTouchMove={(e) => {
            if (e.touches && e.touches[0]) {
              brushAt(e.touches[0].clientX, e.touches[0].clientY)
            }
          }}
          onTouchEnd={() => {
            lastPointRef.current = null
          }}
        >
          <canvas
            ref={wallCanvasRef}
            className="block h-full w-full cursor-crosshair"
          />
          <canvas
            ref={particleCanvasRef}
            className="pointer-events-none absolute inset-0 block h-full w-full"
          />

          {/* Subtle prompt pill */}
          <div
            className={`pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center transition-opacity duration-300 ${
              hasInteracted ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-300/80 bg-white/90 px-4 py-2 text-xs font-semibold text-slate-800 shadow-lg backdrop-blur-sm">
              <Snowflake className="h-3.5 w-3.5 text-sky-600" />
              <span>Brush away the snow to reveal the story</span>
            </div>
          </div>
        </div>
      )}

      {/* Snow controls (Reset / Toggle) */}
      <div className="absolute top-2 right-2 z-30 flex items-center gap-1.5">
        {snowEnabled && isCleared && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#101827]/80 px-2.5 py-1 text-[10px] font-medium text-slate-200 backdrop-blur-sm transition-colors hover:border-[#F5B85B]/45 hover:text-[#F5B85B]"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            Reset snow
          </button>
        )}
        {onToggleSnow && (
          <button
            type="button"
            onClick={onToggleSnow}
            aria-label={snowEnabled ? 'Disable snow effect' : 'Enable snow effect'}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#101827]/80 px-2.5 py-1 text-[10px] font-medium text-slate-200 backdrop-blur-sm transition-colors hover:border-[#F5B85B]/45 hover:text-[#F5B85B]"
          >
            {snowEnabled ? (
              <>
                <EyeOff className="h-2.5 w-2.5" />
                Snow off
              </>
            ) : (
              <>
                <Eye className="h-2.5 w-2.5" />
                Snow on
              </>
            )}
          </button>
        )}
      </div>
    </>
  )
}
