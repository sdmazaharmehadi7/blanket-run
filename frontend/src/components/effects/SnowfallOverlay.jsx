import { useEffect, useRef, useState } from 'react'

const FLAKE_COUNT = 58
const CURSOR_CLEAR_RADIUS = 115

/**
 * Pre-renders a crisp 6-pointed crystalline snowflake sprite onto an offscreen canvas
 * so animation stays 60fps while looking like real winter snowflakes on both dark & light panels.
 */
function createSnowflakeSprite() {
  const size = 64
  const off = document.createElement('canvas')
  off.width = size
  off.height = size
  const octx = off.getContext('2d')
  if (!octx) return off

  const cx = size / 2
  const cy = size / 2
  const armLen = 23

  octx.save()
  octx.translate(cx, cy)
  octx.lineCap = 'round'

  // Subtle cool-blue outer halo for visibility over white backgrounds
  octx.shadowColor = 'rgba(56, 189, 248, 0.55)'
  octx.shadowBlur = 5
  octx.strokeStyle = 'rgba(240, 249, 255, 0.96)'
  octx.lineWidth = 2.4

  for (let i = 0; i < 6; i += 1) {
    octx.save()
    octx.rotate((i * Math.PI) / 3)

    // Main crystal spine
    octx.beginPath()
    octx.moveTo(0, 0)
    octx.lineTo(0, -armLen)
    octx.stroke()

    // Outer V-branches
    octx.lineWidth = 1.8
    octx.beginPath()
    octx.moveTo(0, -armLen * 0.55)
    octx.lineTo(-5.5, -armLen * 0.78)
    octx.moveTo(0, -armLen * 0.55)
    octx.lineTo(5.5, -armLen * 0.78)
    octx.stroke()

    // Inner V-branches
    octx.beginPath()
    octx.moveTo(0, -armLen * 0.3)
    octx.lineTo(-3.5, -armLen * 0.45)
    octx.moveTo(0, -armLen * 0.3)
    octx.lineTo(3.5, -armLen * 0.45)
    octx.stroke()

    octx.restore()
  }

  // Soft icy center crystal
  octx.fillStyle = '#FFFFFF'
  octx.beginPath()
  octx.arc(0, 0, 2.5, 0, Math.PI * 2)
  octx.fill()

  octx.restore()
  return off
}

function createFlake(width, height, randomY = false) {
  const depth = 0.45 + Math.random() * 0.55
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -24 - Math.random() * 50,
    size: 11 + depth * 14,
    speedY: 0.75 + depth * 1.15,
    swayAmp: 0.35 + Math.random() * 0.55,
    swayFreq: 0.012 + Math.random() * 0.015,
    phase: Math.random() * Math.PI * 2,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.018,
    vx: 0,
    vy: 0,
    alpha: 0.4 + depth * 0.45,
    cleared: 0,
  }
}

export function SnowfallOverlay() {
  const canvasRef = useRef(null)
  const [enabled, setEnabled] = useState(true)
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReducedMotion(mq.matches)
    update()
    mq.addEventListener('change', update)

    const onSnowToggle = (e) => {
      if (typeof e.detail?.enabled === 'boolean') {
        setEnabled(e.detail.enabled)
      }
    }
    window.addEventListener('blanketrun:snow-toggle', onSnowToggle)

    return () => {
      mq.removeEventListener('change', update)
      window.removeEventListener('blanketrun:snow-toggle', onSnowToggle)
    }
  }, [])

  useEffect(() => {
    if (!enabled || reducedMotion) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const sprite = createSnowflakeSprite()

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = width * dpr
      canvas.height = height * dpr
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()

    const flakes = Array.from({ length: FLAKE_COUNT }, () =>
      createFlake(width, height, true),
    )

    const pointer = { x: -9999, y: -9999, active: false }

    const onPointerMove = (e) => {
      pointer.x = e.clientX
      pointer.y = e.clientY
      pointer.active = true
    }

    const onTouchMove = (e) => {
      if (e.touches && e.touches[0]) {
        pointer.x = e.touches[0].clientX
        pointer.y = e.touches[0].clientY
        pointer.active = true
      }
    }

    const onPointerLeave = () => {
      pointer.active = false
    }

    window.addEventListener('resize', resize)
    window.addEventListener('mousemove', onPointerMove, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: true })
    window.addEventListener('mouseleave', onPointerLeave)

    let frame = 0
    let rafId = 0

    const render = () => {
      frame += 1
      ctx.clearRect(0, 0, width, height)

      for (let i = 0; i < flakes.length; i += 1) {
        const f = flakes[i]

        // Cursor wind-sweep & removal
        if (pointer.active) {
          const dx = f.x - pointer.x
          const dy = f.y - pointer.y
          const dist = Math.hypot(dx, dy)

          if (dist < CURSOR_CLEAR_RADIUS) {
            const strength = (1 - dist / CURSOR_CLEAR_RADIUS) * 3.1
            const angle = Math.atan2(dy, dx)
            f.vx += Math.cos(angle) * strength
            f.vy += Math.sin(angle) * strength
            f.cleared = Math.min(1, f.cleared + 0.22)
          }
        }

        if (f.cleared > 0) {
          f.cleared = Math.max(0, f.cleared - 0.015)
        }

        f.vx *= 0.91
        f.vy *= 0.91
        f.x += Math.sin(frame * f.swayFreq + f.phase) * f.swayAmp + f.vx
        f.y += f.speedY + f.vy
        f.angle += f.spin

        if (f.y > height + 30 || f.x < -40 || f.x > width + 40) {
          flakes[i] = createFlake(width, height, false)
          continue
        }

        const effectiveAlpha = f.alpha * (1 - f.cleared)
        if (effectiveAlpha <= 0.02) continue

        ctx.save()
        ctx.globalAlpha = effectiveAlpha
        ctx.translate(f.x, f.y)
        ctx.rotate(f.angle)
        ctx.drawImage(sprite, -f.size / 2, -f.size / 2, f.size, f.size)
        ctx.restore()
      }

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousemove', onPointerMove)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('mouseleave', onPointerLeave)
    }
  }, [enabled, reducedMotion])

  if (!enabled || reducedMotion) return null

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50"
    />
  )
}
