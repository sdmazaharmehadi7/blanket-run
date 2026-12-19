import { snowConfig as cfg } from './snow.config.js'

let enabled =
  typeof window !== 'undefined' &&
  window.localStorage.getItem('snow-off') !== '1'

const caps = new Set()
const listeners = new Set()
let flakeCanvas = null
let ctx = null
let W = 0
let H = 0
let flakes = []
let rafId = 0
let observer = null
let initialized = false
let last = 0

const reduceMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

function notify() {
  listeners.forEach((fn) => fn(enabled))
}

export function subscribeSnow(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function setSnowEnabled(on) {
  enabled = Boolean(on)
  if (typeof window !== 'undefined') {
    window.localStorage.setItem('snow-off', enabled ? '0' : '1')
  }
  if (flakeCanvas) {
    flakeCanvas.style.display = enabled ? 'block' : 'none'
  }
  caps.forEach((c) => {
    c.canvas.style.display = enabled ? 'block' : 'none'
  })
  notify()
}

export const isSnowEnabled = () => enabled

export const resetSnow = () => {
  caps.forEach((c) => c.clear())
}

/* ---------- falling pixel flakes ---------- */
function spawn(initial) {
  const s = [3, 4, 6][(Math.random() * 3) | 0]
  return {
    x: Math.random() * W,
    y: initial ? Math.random() * H : -10,
    s,
    vy: 28 + s * 10 + Math.random() * 26,
    vx: (Math.random() - 0.5) * 20,
    ph: Math.random() * 6.28,
    skyPassThrough: Math.random() < 0.55,
  }
}

function resizeFlakes() {
  if (!flakeCanvas || !ctx) return
  const d = Math.min(window.devicePixelRatio || 1, 2)
  W = window.innerWidth
  H = window.innerHeight
  flakeCanvas.width = W * d
  flakeCanvas.height = H * d
  flakeCanvas.style.width = `${W}px`
  flakeCanvas.style.height = `${H}px`
  ctx.setTransform(d, 0, 0, d, 0, 0)
}

function initFlakes() {
  flakeCanvas = document.createElement('canvas')
  flakeCanvas.setAttribute('aria-hidden', 'true')
  flakeCanvas.setAttribute('tabindex', '-1')
  Object.assign(flakeCanvas.style, {
    position: 'fixed',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '1',
    imageRendering: 'pixelated',
  })
  document.body.prepend(flakeCanvas)
  ctx = flakeCanvas.getContext('2d')
  resizeFlakes()
  flakes = Array.from({ length: cfg.flakes }, () => spawn(true))
}

function loop(t) {
  const dt = Math.min((t - last) / 1000, 0.05)
  last = t
  const rm = reduceMotion()

  if (enabled && !document.hidden && ctx) {
    ctx.clearRect(0, 0, W, H)

    // Snapshot active cap bounding boxes once per frame for fast landing checks
    const capBoxes = []
    caps.forEach((c) => {
      const box = c.getLedgeBox()
      if (box) capBoxes.push({ cap: c, box })
    })

    if (!rm) {
      for (const f of flakes) {
        const prevY = f.y
        f.y += f.vy * dt
        f.x += (f.vx + Math.sin(t / 1000 + f.ph) * 10) * dt

        // Check if falling flake lands on a [data-snow] top ledge; allow skyPassThrough flakes to reach lower background
        let landed = false
        if (!f.skyPassThrough) {
          for (let j = 0; j < capBoxes.length; j += 1) {
            const { cap, box } = capBoxes[j]
            if (
              f.x >= box.left &&
              f.x <= box.right &&
              prevY <= box.ledgeY + 2 &&
              f.y >= box.ledgeY - 2
            ) {
              if (cap.landAt(f.x, f.s)) {
                Object.assign(f, spawn(false))
                landed = true
                break
              }
            }
          }
        }
        if (landed) continue

        if (f.y > H + 10) {
          Object.assign(f, spawn(false))
        }
        const x = Math.round(f.x)
        const y = Math.round(f.y)
        ctx.fillStyle = cfg.flakeEdge
        ctx.fillRect(x - 1, y - 1, f.s + 2, f.s + 2)
        ctx.fillStyle = cfg.flakeFill
        ctx.fillRect(x, y, f.s, f.s)
      }
    }

    caps.forEach((c) => c.draw())
  }

  rafId = window.requestAnimationFrame(loop)
}

/* ---------- pixel snow caps on [data-snow] elements ---------- */
class Cap {
  constructor(el) {
    this.el = el
    if (getComputedStyle(el).position === 'static') {
      el.style.position = 'relative'
    }
    this.canvas = document.createElement('canvas')
    this.canvas.setAttribute('aria-hidden', 'true')
    Object.assign(this.canvas.style, {
      position: 'absolute',
      pointerEvents: 'none',
      zIndex: '3',
      imageRendering: 'pixelated',
      display: enabled ? 'block' : 'none',
    })
    el.appendChild(this.canvas)
    this.ro = new ResizeObserver(() => this.build())
    this.ro.observe(el)
    this.build()
  }

  build() {
    const { px, capMaxRows: R } = cfg
    const cs = getComputedStyle(this.el)
    const radius = parseFloat(cs.borderTopLeftRadius) || 0
    const explicitInset = parseFloat(this.el.dataset.snowInset)
    const inset = Number.isFinite(explicitInset)
      ? explicitInset
      : Math.min(14, Math.floor(radius * 0.65))
    const offset = parseFloat(this.el.dataset.snowOffset) || 0

    const w = Math.max(0, this.el.clientWidth - inset * 2)
    if (w <= px) return

    this.n = Math.ceil(w / px)
    this.cssH = R * px
    this.canvas.width = this.n * px
    this.canvas.height = this.cssH
    this.canvas.style.width = `${this.n * px}px`
    this.canvas.style.height = `${this.cssH}px`
    this.canvas.style.left = `${inset}px`
    this.canvas.style.top = `${-this.cssH + offset}px`

    const seed = Math.random() * 100
    this.maxH = Array.from({ length: this.n }, (_, i) => {
      const v =
        R * 0.6 +
        (Math.sin(i * 0.7 + seed) + Math.sin(i * 0.31 + seed * 2)) * 0.22 * R
      return Math.max(1, Math.min(R, Math.round(v)))
    })

    // Start empty: snow only forms when falling flakes land on this ledge
    this.h = new Float32Array(this.n)
    this.dirty = true
  }

  clear() {
    if (!this.h) return
    this.h.fill(0)
    this.dirty = true
  }

  getLedgeBox() {
    if (!this.n || !this.el.isConnected) return null
    const r = this.canvas.getBoundingClientRect()
    if (r.width === 0) return null
    return {
      left: r.left,
      right: r.right,
      ledgeY: r.bottom - cfg.px,
    }
  }

  landAt(mx, flakeSize) {
    if (!this.n || !this.h || !this.maxH) return false
    const r = this.canvas.getBoundingClientRect()
    const col = Math.floor((mx - r.left) / cfg.px)
    if (col < 0 || col >= this.n) return false

    const spread = flakeSize >= 6 ? 2 : 1
    let absorbed = false
    const amount = cfg.accumulatePerFlake

    for (let offset = -spread; offset <= spread; offset += 1) {
      const idx = col + offset
      if (idx < 0 || idx >= this.n) continue
      const factor = offset === 0 ? 1 : 0.45
      if (this.h[idx] < this.maxH[idx]) {
        this.h[idx] = Math.min(this.maxH[idx], this.h[idx] + amount * factor)
        absorbed = true
        this.dirty = true
      }
    }
    return absorbed
  }

  erase(mx, my) {
    if (!this.n || !this.h) return
    const r = this.canvas.getBoundingClientRect()
    const R = cfg.eraseRadius
    if (
      my < r.top - R ||
      my > r.bottom + R ||
      mx < r.left - R ||
      mx > r.right + R
    ) {
      return
    }
    for (let i = 0; i < this.n; i += 1) {
      const cx = r.left + (i + 0.5) * cfg.px
      const dx = Math.abs(cx - mx)
      if (dx < R) {
        const keep = Math.floor(cfg.capMaxRows * (dx / R) * 0.65)
        if (this.h[i] > keep) {
          this.h[i] = keep
          this.dirty = true
        }
      }
    }
  }

  draw() {
    if (!this.dirty || !this.h) return
    this.dirty = false
    const c = this.canvas.getContext('2d')
    if (!c) return
    c.clearRect(0, 0, this.canvas.width, this.canvas.height)
    for (let i = 0; i < this.n; i += 1) {
      const rows = Math.floor(this.h[i])
      if (!rows) continue
      const y = this.canvas.height - rows * cfg.px
      c.fillStyle = cfg.capFill
      c.fillRect(i * cfg.px, y, cfg.px, rows * cfg.px)
      if (rows >= 2) {
        c.fillStyle = cfg.capShade
        c.fillRect(i * cfg.px, this.canvas.height - cfg.px, cfg.px, cfg.px)
      }
    }
  }

  destroy() {
    this.ro.disconnect()
    this.canvas.remove()
    this.el.removeAttribute('data-snow-ready')
  }
}

function attachCaps() {
  caps.forEach((c) => {
    if (!document.body.contains(c.el)) {
      c.destroy()
      caps.delete(c)
    }
  })

  document
    .querySelectorAll('[data-snow]:not([data-snow-ready])')
    .forEach((el) => {
      el.setAttribute('data-snow-ready', '1')
      caps.add(new Cap(el))
    })
}

const handlePointerMove = (e) => {
  if (!enabled) return
  caps.forEach((c) => c.erase(e.clientX, e.clientY))
}

const handleTouchMove = (e) => {
  if (!enabled || !e.touches || !e.touches[0]) return
  const { clientX, clientY } = e.touches[0]
  caps.forEach((c) => c.erase(clientX, clientY))
}

export function initSnow() {
  if (initialized || typeof window === 'undefined') return () => {}
  initialized = true

  initFlakes()
  attachCaps()

  observer = new MutationObserver(attachCaps)
  observer.observe(document.body, { childList: true, subtree: true })

  window.addEventListener('resize', resizeFlakes)
  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  window.addEventListener('touchmove', handleTouchMove, { passive: true })

  last = performance.now()
  rafId = window.requestAnimationFrame(loop)
  setSnowEnabled(enabled)

  return () => {
    initialized = false
    window.cancelAnimationFrame(rafId)
    window.removeEventListener('resize', resizeFlakes)
    window.removeEventListener('pointermove', handlePointerMove)
    window.removeEventListener('touchmove', handleTouchMove)
    if (observer) observer.disconnect()
    if (flakeCanvas) {
      flakeCanvas.remove()
      flakeCanvas = null
    }
    caps.forEach((c) => c.destroy())
    caps.clear()
  }
}
