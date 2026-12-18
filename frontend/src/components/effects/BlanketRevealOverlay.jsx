import { useCallback, useEffect, useRef, useState } from 'react'
import { RotateCcw, Sparkles } from 'lucide-react'

function createWoolPattern(ctx) {
  const tile = document.createElement('canvas')
  tile.width = 16
  tile.height = 16
  const tctx = tile.getContext('2d')
  if (!tctx) return null

  // Woven wool cross-thread texture
  tctx.fillStyle = 'rgba(255, 255, 255, 0.035)'
  for (let y = 0; y < 16; y += 4) {
    tctx.fillRect(0, y, 16, 1.5)
  }
  tctx.fillStyle = 'rgba(10, 10, 22, 0.14)'
  for (let x = 0; x < 16; x += 4) {
    tctx.fillRect(x, 0, 1.5, 16)
  }
  // Subtle diagonal twill highlights
  tctx.fillStyle = 'rgba(245, 184, 91, 0.045)'
  for (let i = 0; i < 16; i += 8) {
    tctx.fillRect(i, i, 2, 2)
    tctx.fillRect((i + 4) % 16, i, 2, 2)
  }

  return ctx.createPattern(tile, 'repeat')
}

function drawRealisticBlanket(ctx, width, height) {
  const fringeHeight = 14
  const bodyHeight = Math.max(20, height - fringeHeight)

  // 1. Rich warm wool base gradient (deep winter berry-plum & midnight indigo)
  const baseGrad = ctx.createLinearGradient(0, 0, width, bodyHeight)
  baseGrad.addColorStop(0, '#3B1D4A')
  baseGrad.addColorStop(0.45, '#2A1842')
  baseGrad.addColorStop(1, '#1A1B3A')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, width, bodyHeight)

  // 2. Classic winter tartan / plaid bands woven into the wool
  ctx.fillStyle = 'rgba(245, 184, 91, 0.085)'
  for (let x = 48; x < width; x += 110) {
    ctx.fillRect(x, 0, 14, bodyHeight)
    ctx.fillRect(x + 20, 0, 4, bodyHeight)
  }
  for (let y = 36; y < bodyHeight; y += 92) {
    ctx.fillRect(0, y, width, 12)
    ctx.fillRect(0, y + 18, width, 3)
  }

  ctx.fillStyle = 'rgba(128, 87, 214, 0.14)'
  for (let x = 92; x < width; x += 110) {
    ctx.fillRect(x, 0, 10, bodyHeight)
  }

  // 3. Fine woven wool thread pattern
  const woolPattern = createWoolPattern(ctx)
  if (woolPattern) {
    ctx.fillStyle = woolPattern
    ctx.fillRect(0, 0, width, bodyHeight)
  }

  // 4. Realistic draped fabric folds (soft vertical & diagonal cloth ripples)
  const foldPositions = [0.16, 0.38, 0.63, 0.84]
  foldPositions.forEach((pos, idx) => {
    const fx = width * pos
    const foldWidth = 55 + (idx % 2) * 20
    const foldGrad = ctx.createLinearGradient(fx - foldWidth, 0, fx + foldWidth, 24)
    foldGrad.addColorStop(0, 'rgba(0, 0, 0, 0)')
    foldGrad.addColorStop(0.38, 'rgba(8, 10, 22, 0.34)')
    foldGrad.addColorStop(0.55, 'rgba(255, 244, 229, 0.09)')
    foldGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = foldGrad
    ctx.fillRect(fx - foldWidth, 0, foldWidth * 2, bodyHeight)
  })

  // 5. Soft blanket hem & blanket-stitch border
  ctx.fillStyle = 'rgba(16, 24, 39, 0.35)'
  ctx.fillRect(0, bodyHeight - 10, width, 10)

  ctx.save()
  ctx.strokeStyle = 'rgba(245, 184, 91, 0.55)'
  ctx.lineWidth = 1.6
  ctx.setLineDash([6, 4])
  ctx.strokeRect(8, 8, Math.max(0, width - 16), Math.max(0, bodyHeight - 16))
  ctx.restore()

  // 6. Woven tassels / fringe along the bottom edge of the blanket
  for (let x = 6; x < width - 4; x += 9) {
    const tasselLen = fringeHeight - 2 - (x % 3)
    ctx.strokeStyle =
      x % 18 === 6 ? 'rgba(245, 184, 91, 0.65)' : 'rgba(232, 224, 245, 0.45)'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x, bodyHeight)
    ctx.lineTo(x + (x % 2 === 0 ? 1 : -1), bodyHeight + tasselLen)
    ctx.stroke()
  }
}

export function BlanketRevealOverlay() {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const [isLifted, setIsLifted] = useState(false)
  const [hasInteracted, setHasInteracted] = useState(false)
  const lastPointRef = useRef(null)
  const strokeCountRef = useRef(0)

  const paintBlanket = useCallback(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = container.getBoundingClientRect()
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.max(1, Math.floor(rect.width))
    const height = Math.max(1, Math.floor(rect.height))

    canvas.width = width * dpr
    canvas.height = height * dpr
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'source-over'

    drawRealisticBlanket(ctx, width, height)
    strokeCountRef.current = 0
    lastPointRef.current = null
  }, [])

  useEffect(() => {
    paintBlanket()
    const onResize = () => {
      if (!isLifted) {
        paintBlanket()
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [isLifted, paintBlanket])

  const eraseAt = (clientX, clientY) => {
    if (isLifted) return
    if (!hasInteracted) setHasInteracted(true)
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rect = canvas.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top

    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'

    const brushRadius = 52
    const drawSoftDot = (px, py) => {
      const grad = ctx.createRadialGradient(px, py, 6, px, py, brushRadius)
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)')
      grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.88)')
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(px, py, brushRadius, 0, Math.PI * 2)
      ctx.fill()
    }

    const prev = lastPointRef.current
    if (prev) {
      const dist = Math.hypot(x - prev.x, y - prev.y)
      const steps = Math.max(1, Math.ceil(dist / 12))
      for (let i = 1; i <= steps; i += 1) {
        const ix = prev.x + ((x - prev.x) * i) / steps
        const iy = prev.y + ((y - prev.y) * i) / steps
        drawSoftDot(ix, iy)
      }
    } else {
      drawSoftDot(x, y)
    }

    ctx.restore()
    lastPointRef.current = { x, y }
    strokeCountRef.current += 1

    if (strokeCountRef.current % 14 === 0) {
      if (canvas.width > 0 && canvas.height > 0) {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        let transparentPixels = 0
        let sampled = 0
        for (let i = 3; i < data.length; i += 64) {
          sampled += 1
          if (data[i] < 40) transparentPixels += 1
        }
        if (sampled > 0 && transparentPixels / sampled > 0.55) {
          setIsLifted(true)
        }
      }
    }
  }

  const handleReset = () => {
    setIsLifted(false)
    setHasInteracted(false)
    window.requestAnimationFrame(() => {
      paintBlanket()
    })
  }

  return (
    <>
      <div
        ref={containerRef}
        className={`absolute inset-0 z-20 overflow-hidden rounded-2xl shadow-2xl shadow-black/40 transition-opacity duration-500 ${
          isLifted ? 'pointer-events-none opacity-0' : 'opacity-100'
        }`}
        onMouseMove={(e) => eraseAt(e.clientX, e.clientY)}
        onMouseLeave={() => {
          lastPointRef.current = null
        }}
        onTouchMove={(e) => {
          if (e.touches && e.touches[0]) {
            eraseAt(e.touches[0].clientX, e.touches[0].clientY)
          }
        }}
        onTouchEnd={() => {
          lastPointRef.current = null
        }}
      >
        <canvas ref={canvasRef} className="block h-full w-full cursor-grab" />

        {/* Subtle center prompt that fades out once user starts lifting */}
        <div
          className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center transition-opacity duration-300 ${
            hasInteracted ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#F5B85B]/45 bg-[#101827]/85 px-4 py-2 text-xs font-medium text-[#F8F9FC] shadow-lg backdrop-blur-sm">
            <Sparkles className="h-3.5 w-3.5 text-[#F5B85B]" />
            <span>Move cursor to lift the winter blanket</span>
          </div>
        </div>
      </div>

      {/* Subtle restore button after blanket is lifted */}
      {isLifted && (
        <button
          type="button"
          onClick={handleReset}
          className="absolute top-2 right-2 z-30 inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#101827]/80 px-2.5 py-1 text-[10px] font-medium text-slate-300 backdrop-blur-sm transition-colors hover:border-[#F5B85B]/40 hover:text-[#F5B85B]"
        >
          <RotateCcw className="h-2.5 w-2.5" />
          Cover with blanket
        </button>
      )}
    </>
  )
}
