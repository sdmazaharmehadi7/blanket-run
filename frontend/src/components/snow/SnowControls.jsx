import { useEffect, useState } from 'react'
import { RotateCcw, Snowflake } from 'lucide-react'
import {
  isSnowEnabled,
  resetSnow,
  setSnowEnabled,
  subscribeSnow,
} from '../../snow/snow.js'

export function SnowControls() {
  const [enabled, setEnabled] = useState(() => isSnowEnabled())

  useEffect(() => subscribeSnow(setEnabled), [])

  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      {enabled && (
        <button
          type="button"
          onClick={resetSnow}
          className="font-winter-mono inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--wh-border-ice)] bg-white/80 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-[11px]"
        >
          <RotateCcw className="h-3 w-3 shrink-0 text-[#1d4ed8]" />
          <span className="hidden sm:inline">Reset snow</span>
          <span className="sm:hidden">Reset</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => setSnowEnabled(!enabled)}
        aria-pressed={!enabled}
        className="font-winter-mono inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--wh-border-ice)] bg-white/80 px-2.5 py-1 text-[10px] font-medium tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/30 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-[11px]"
      >
        <Snowflake className="h-3 w-3 shrink-0 text-[#1d4ed8]" />
        <span>{enabled ? 'Snow off' : 'Snow on'}</span>
      </button>
    </div>
  )
}
