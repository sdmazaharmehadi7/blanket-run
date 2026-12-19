import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  Sparkles,
} from 'lucide-react'

const CATEGORIES = ['Blankets', 'Jackets', 'Sweaters', 'Winter Clothes', 'Other']
const QUALITIES = ['Excellent Match', 'Good Match', 'Fair Match', 'Low Match']
const URGENCIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']

function qualityBadge(quality) {
  if (quality === 'Excellent Match') return 'bg-emerald-100 text-emerald-900 border-emerald-200'
  if (quality === 'Good Match') return 'bg-blue-100 text-blue-900 border-blue-200'
  if (quality === 'Fair Match') return 'bg-amber-100 text-amber-900 border-amber-200'
  return 'bg-slate-100 text-slate-700 border-slate-200'
}

export function NgoMatchesPanel({
  matches = [],
  filters,
  onFiltersChange,
  onApplyFilters,
  loading = false,
  onSelectAccept,
}) {
  const breakdownLabels = [
    { key: 'geographic', label: 'Location', max: 30 },
    { key: 'item', label: 'Item Fit', max: 25 },
    { key: 'quantity', label: 'Quantity', max: 20 },
    { key: 'urgency', label: 'Urgency', max: 15 },
    { key: 'operational', label: 'Logistics', max: 10 },
  ]

  return (
    <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#1d4ed8]" />
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              Intelligent Donation Matches
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
            Ranked by deterministic multi-factor scoring across geography, item fit, quantity fulfillment, urgency, and pickup logistics.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onApplyFilters(filters)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3.5 py-2 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-50 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh Matches
        </button>
      </div>

      {/* Filter & Sort Controls */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onApplyFilters(filters)
        }}
        className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/75 p-3 sm:grid-cols-3 lg:grid-cols-7"
      >
        <select
          aria-label="Filter by category"
          value={filters.category}
          onChange={(e) => onFiltersChange({ ...filters, category: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <input
          type="text"
          aria-label="Filter by city"
          value={filters.city}
          onChange={(e) => onFiltersChange({ ...filters, city: e.target.value })}
          placeholder="City..."
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        />

        <select
          aria-label="Filter by match quality"
          value={filters.matchQuality}
          onChange={(e) => onFiltersChange({ ...filters, matchQuality: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Match Qualities</option>
          {QUALITIES.map((q) => (
            <option key={q} value={q}>
              {q}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by urgency"
          value={filters.urgency}
          onChange={(e) => onFiltersChange({ ...filters, urgency: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        >
          <option value="">All Urgencies</option>
          {URGENCIES.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>

        <input
          type="number"
          min={1}
          aria-label="Minimum quantity"
          value={filters.minQuantity}
          onChange={(e) => onFiltersChange({ ...filters, minQuantity: e.target.value })}
          placeholder="Min qty..."
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        />

        <select
          aria-label="Sort matches"
          value={filters.sortBy}
          onChange={(e) => onFiltersChange({ ...filters, sortBy: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1d4ed8]"
        >
          <option value="best_match">Sort: Best Match</option>
          <option value="nearest">Sort: Nearest</option>
          <option value="highest_quantity">Sort: Highest Quantity</option>
          <option value="most_urgent">Sort: Most Urgent</option>
        </select>

        <button
          type="submit"
          className="wh-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold"
        >
          Apply Filters
        </button>
      </form>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-xs text-[var(--wh-ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          Scoring eligible donations against your shelter requirements...
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-8 text-center">
          <p className="text-sm font-bold text-[var(--wh-ink-primary)]">
            No matching donations right now
          </p>
          <p className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
            Try relaxing filters above, checking Available Donations for general inventory, or adjusting your requirement service radius.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {matches.map((m) => {
            const don = m.donation || {}
            const factors = m.factorBreakdown || {}
            return (
              <div
                key={don.donationId}
                className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex gap-3.5 min-w-0 flex-1">
                    {don.photoUrls?.[0] ? (
                      <img
                        src={don.photoUrls[0]}
                        alt={don.title}
                        className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-[#1d4ed8]">
                        <Package className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                          {don.category}
                        </span>
                        <span
                          className={`font-winter-mono rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${qualityBadge(m.matchQuality)}`}
                        >
                          {m.matchQuality} · {Math.round(m.matchScore)}/100
                        </span>
                        {m.matchedRequirementTitle && (
                          <span className="font-winter-mono rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                            Matches: {m.matchedRequirementTitle} ({m.matchedRequirementUrgency})
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                        {don.title}
                      </h3>
                      <p className="text-xs text-[var(--wh-ink-secondary)]">
                        <strong>
                          {don.quantityAvailable} {don.unit || 'pieces'}
                        </strong>{' '}
                        available · Condition: {don.condition} ·{' '}
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="h-3 w-3" /> {don.city}
                          {m.distanceKm != null ? ` (${m.distanceKm} km away)` : ''}
                        </span>
                        {don.pickupAvailability ? ` · Pickup: ${don.pickupAvailability}` : ''}
                      </p>
                      {don.description && (
                        <p className="text-xs text-slate-600 line-clamp-2">{don.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <div className="text-right">
                      <div className="font-winter-display text-2xl font-black text-[#1d4ed8]">
                        {Math.round(m.matchScore)}
                        <span className="text-xs font-semibold text-slate-400">/100</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectAccept(don, m.matchedRequirementId || '')}
                      className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Accept Donation
                    </button>
                  </div>
                </div>

                {/* Factor Score Pills */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {breakdownLabels.map((b) => {
                    const val = factors[b.key] ?? 0
                    const pct = Math.min(100, Math.round((val / b.max) * 100))
                    return (
                      <div
                        key={b.key}
                        className="rounded-lg border border-slate-200/80 bg-slate-50/75 px-2.5 py-1.5 text-[11px]"
                      >
                        <div className="flex items-center justify-between font-semibold text-slate-700">
                          <span>{b.label}</span>
                          <span className="font-winter-mono text-[#1d4ed8]">
                            {Number(val).toFixed(0)}/{b.max}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-[#2563eb]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Explainability Reasons & Limitations */}
                {(m.reasons?.length > 0 || m.limitations?.length > 0) && (
                  <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                    {(m.reasons || []).map((r, i) => (
                      <span
                        key={`r-${i}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-900"
                      >
                        <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600" />
                        {r}
                      </span>
                    ))}
                    {(m.limitations || []).map((lim, i) => (
                      <span
                        key={`l-${i}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1 text-amber-900"
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600" />
                        {lim}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
