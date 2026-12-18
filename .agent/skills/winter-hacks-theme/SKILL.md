---
name: winter-hacks-theme
description: Use whenever building or restyling any page, component or element in the Winter Hacks snow theme.
---

# Winter Hacks Snow Theme (`Blanket Run`)

Use this skill whenever building, adding, or restyling any page, component, modal, table, or UI element in **Blanket Run** so it matches the **Winter Hacks** icy sky-blue aesthetic, typography, frosted-glass surfaces, and interactive pixel-snow system.

---

## 1. Extracted Design Tokens (`frontend/src/index.css`)

### Fonts (loaded in `frontend/index.html` via Google Fonts)
- **Display Headings (`.font-winter-display`):** `"Unbounded"`, weight `800`–`900`, `letter-spacing: -0.04em`
- **Mono Labels / Chips / Nav / Tags (`.font-winter-mono`):** `"Geist Mono"`, uppercase, `letter-spacing: 0.08em`–`0.18em`
- **Body Copy (`--font-winter-sans`):** `"Inter"`, `system-ui`, `sans-serif`

### Colors & Surfaces
- **Page Background Gradient:** `linear-gradient(180deg, #cbe4fc 0%, #e2f0ff 48%, #f5f9ff 100%)`
- **Primary Ink:** `--wh-ink-primary: #0f1a3a` (deep navy)
- **Secondary Ink:** `--wh-ink-secondary: #334155`
- **Muted Ink:** `--wh-ink-muted: #52637a`
- **Frosted Glass Card (`.wh-glass-card`):**
  - `background: rgba(255, 255, 255, 0.52)`
  - `border: 1px solid rgba(255, 255, 255, 0.85)`
  - `box-shadow: 0 8px 32px rgba(30, 64, 120, 0.12), inset 0 1px 0 rgba(255, 255, 255, 0.85)`
  - `backdrop-filter: blur(12px)`
- **Strong Frosted Card (`.wh-glass-strong`):** `rgba(255, 255, 255, 0.78)` with `blur(14px)` (use for primary forms, modals, and data tables).
- **Primary Button (`.wh-btn-primary`):** `linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%)`, white text, `box-shadow: 0 6px 18px rgba(29, 78, 216, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.25)`.
- **Success Banner Strip:** `background: #15803d`, white uppercase mono text (`11px`).
- **Dashed Mono Tag:** `border: 1px dashed rgba(147, 197, 253, 0.55)`, `background: rgba(239, 246, 255, 0.8)`, `#1e3a8a` mono uppercase text.

### Radii
- Cards & modals: `rounded-2xl` (`16px`)
- Inputs & buttons: `rounded-xl` (`12px`)
- Chips & snow controls: `rounded-full`

---

## 2. Component Rules

- **Headings:** Use `.font-winter-display` in `#0f1a3a` (`--wh-ink-primary`) and attach `data-snow` on hero `<h1>` / section headings.
- **Chips & Badges:** Use `.wh-glass-card` + `.font-winter-mono` + `rounded-full` + `data-snow` on hero eyebrow chips.
- **Cards & Role Selectors:** Use `.wh-glass-card` or `.wh-glass-strong`, `rounded-2xl`, `overflow-visible` (so snow caps are never clipped), and `data-snow`.
- **Buttons:** Primary actions use `.wh-btn-primary` + `data-snow`; secondary actions use crisp white outlined buttons (`border-[var(--wh-border-ice)] bg-white/85`).
- **Banners:** Status/success strips sit flush at the top of cards (`rounded-t-2xl bg-[var(--wh-success-bg)]`).
- **Inputs & Tables:** Use `bg-white/90`, `border-[var(--wh-border-ice)]`, visible `focus:ring-2 focus:ring-blue-600/20`, and mono uppercase labels/headers (`.font-winter-mono`).

---

## 3. Pixel Snow System (`src/snow/snow.config.js` & `src/snow/snow.js`)

- **Project locations:**
  - Tunables: `frontend/src/snow/snow.config.js`
  - Engine: `frontend/src/snow/snow.js`
  - Controls UI: `frontend/src/components/snow/SnowControls.jsx`
  - Edge Pixel Snowflakes: `frontend/src/components/snow/PixelSnowflakeDecor.jsx`
- **Template copies** are stored alongside this skill (`snow.config.js`, `snow.js`).

### Usage Example
```jsx
import { useEffect } from 'react'
import { initSnow, resetSnow, setSnowEnabled, isSnowEnabled } from './snow/snow.js'

export function App() {
  useEffect(() => initSnow(), [])
  return (
    <main>
      <h1 data-snow className="font-winter-display text-4xl font-black">
        Winter Relief
      </h1>
      <div data-snow className="wh-glass-card rounded-2xl p-6">
        Card content
      </div>
      <button onClick={resetSnow}>Reset snow</button>
      <button onClick={() => setSnowEnabled(!isSnowEnabled())}>Toggle snow</button>
    </main>
  )
}
```

---

## 4. Checklist for New Elements
- [ ] Add `data-snow` to headings, primary cards, chips, tabs, and primary buttons.
- [ ] Ensure `data-snow` elements do **not** have `overflow: hidden` (or place `data-snow` on an outer wrapper).
- [ ] Use CSS variables (`var(--wh-*)`) and `.wh-*` / `.font-winter-*` utility classes—never hard-code dark purple/navy backgrounds.
- [ ] Verify WCAG AA text contrast (`#0f1a3a` / `#334155` on light frosted surfaces) and visible focus rings.
- [ ] Test responsiveness across mobile, tablet, and desktop.
- [ ] Test cursor/touch erase on `data-snow` caps, automatic regrow, `Reset snow`, and `Snow off` persistence.

---

## 5. Do's & Don'ts
- **DO** keep all snow tunables in `src/snow/snow.config.js`.
- **DO** pause animation when `document.hidden` is true and honor `prefers-reduced-motion: reduce`.
- **DON'T** reintroduce dark purple/indigo panels, dark gradients, or emoji/soft-blur snowflakes.
- **DON'T** copy WeMakeDevs/AWS logos or proprietary copy—keep Blanket Run branding.
