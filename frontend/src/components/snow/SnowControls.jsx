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
    <div className="flex items-center gap-2">
      {enabled && (
        <button
          type="button"
          onClick={resetSnow}
          className="font-winter-mono inline-flex items-center gap-1.5 rounded-full border border-[var(--wh-border-ice)] bg-white/80 px-3 py-1.5 text-[11px] font-medium tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
        >
          <RotateCcw className="h-3 w-3 text-[#1d4ed8]" />
          Reset snow
        </button>
      )}
      <button
        type="button"
        onClick={() => setSnowEnabled(!enabled)}
        aria-pressed={!enabled}
        className="font-winter-mono inline-flex items-center gap-1.5 rounded-full border border-[var(--wh-border-ice)] bg-white/80 px-3 py-1.5 text-[11px] font-medium tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
      >
        <Snowflake className="h-3 w-3 text-[#1d4ed8]" />
        {enabled ? 'Snow off' : 'Snow on'}
      </button>
    </div>
  )
}
