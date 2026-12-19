import { useState } from 'react'
import { Calendar, CheckCircle2, Compass, Loader2, MapPin, Package, Search, Truck } from 'lucide-react'

const CATEGORIES = ['Blankets', 'Jackets', 'Sweaters', 'Winter Clothes', 'Other']

export function VolunteerAvailablePickupsPanel({
  pickups = [],
  volunteerSummary = null,
  filters,
  onFiltersChange,
  onApplyFilters,
  loading = false,
  busyId = '',
  onClaimPickup,
}) {
  const [notesById, setNotesById] = useState({})

  return (
    <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[#1d4ed8]" />
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              Available Pickup Tasks
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
            Browse shelter-accepted pickups and submit a claim request. Exact donor street addresses unlock ONLY after the NGO approves one volunteer claim.
          </p>
        </div>

        {volunteerSummary && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 font-bold text-[#1d4ed8]">
              Workload: {volunteerSummary.activeAssignments}/{volunteerSummary.maxAssignments} Active
            </span>
            <span
              className={`font-winter-mono rounded-full px-3 py-1 font-bold uppercase ${
                volunteerSummary.availabilityStatus === 'UNAVAILABLE'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {volunteerSummary.availabilityStatus}
            </span>
          </div>
        )}
      </div>

      {/* Filters */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onApplyFilters(filters)
        }}
        className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/75 p-3 sm:grid-cols-3 lg:grid-cols-7"
      >
        <input
          type="text"
          aria-label="Filter pickups by city"
          value={filters.city}
          onChange={(e) => onFiltersChange({ ...filters, city: e.target.value })}
          placeholder="City..."
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        />
        <input
          type="number"
          min={1}
          aria-label="Maximum distance in km"
          value={filters.maxDistanceKm}
          onChange={(e) => onFiltersChange({ ...filters, maxDistanceKm: e.target.value })}
          placeholder="Max km..."
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        />
        <select
          aria-label="Filter pickups by category"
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
          type="date"
          aria-label="Filter pickups by date"
          value={filters.pickupDate}
          onChange={(e) => onFiltersChange({ ...filters, pickupDate: e.target.value })}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        />
        <input
          type="text"
          aria-label="Filter by transport requirement"
          value={filters.transport}
          onChange={(e) => onFiltersChange({ ...filters, transport: e.target.value })}
          placeholder="Transport (Bike, Van...)"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        />
        <input
          type="text"
          aria-label="Filter by donor availability window"
          value={filters.availability}
          onChange={(e) => onFiltersChange({ ...filters, availability: e.target.value })}
          placeholder="Availability (Weekends...)"
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
        />
        <button
          type="submit"
          className="wh-btn-primary inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
        >
          <Search className="h-3.5 w-3.5" />
          Apply Filters
        </button>
      </form>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-xs text-[var(--wh-ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          Searching open pickup tasks...
        </div>
      ) : pickups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-8 text-center">
          <p className="text-sm font-bold text-[var(--wh-ink-primary)]">
            No open pickups match these filters
          </p>
          <p className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
            Clear filters above or check Shelter Needs to monitor upcoming NGO demand.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {pickups.map((p) => {
            const isBusy = busyId === p.allocationId
            const alreadyPending = p.myClaimStatus === 'PENDING'
            const disabled = isBusy || alreadyPending || !p.eligibleToClaim
            return (
              <div
                key={p.allocationId}
                className="flex flex-col justify-between rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                        {p.donationCategory || 'Winter Essentials'}
                      </span>
                      <span className="font-winter-mono rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {p.assignmentStatus === 'REASSIGNMENT_REQUIRED'
                          ? 'NEEDS REASSIGNMENT'
                          : p.status}
                      </span>
                    </div>
                    <span className="font-winter-mono text-xs font-bold text-emerald-700">
                      {p.allocatedQty || p.requestedQty} {p.donationUnit || 'pieces'}
                    </span>
                  </div>

                  <h3 className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                    {p.donationTitle}
                  </h3>

                  <p className="text-xs text-[var(--wh-ink-secondary)]">
                    <MapPin className="inline h-3.5 w-3.5 text-[#1d4ed8]" />{' '}
                    Area: <strong>{p.pickupArea || p.city || 'Local area'}</strong>
                    {p.distanceKm != null ? ` (${p.distanceKm} km away)` : ''} → Destination:{' '}
                    <strong>{p.ngoName}</strong>
                    {p.ngoCity ? ` (${p.ngoCity})` : ''}
                  </p>

                  {p.myClaimStatus && (
                    <span className="font-winter-mono inline-block rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 uppercase">
                      Your Claim: {p.myClaimStatus}
                    </span>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1 text-[11px] text-slate-700">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                      <Package className="h-3 w-3 text-[#1d4ed8]" />
                      {p.estimatedWorkload}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                      <Truck className="h-3 w-3 text-[#1d4ed8]" />
                      {p.transportRequirement}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2.5 py-1 text-[#1d4ed8]">
                      <Calendar className="h-3 w-3" />
                      {p.pickupDate
                        ? `${p.pickupDate} (${p.pickupTimeWindow})`
                        : p.pickupAvailability || 'Schedule flexible'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  {!alreadyPending && p.eligibleToClaim && (
                    <input
                      type="text"
                      aria-label={`Optional claim note for ${p.donationTitle}`}
                      value={notesById[p.allocationId] || ''}
                      onChange={(e) =>
                        setNotesById((prev) => ({
                          ...prev,
                          [p.allocationId]: e.target.value,
                        }))
                      }
                      placeholder="Optional note for NGO (vehicle size, ETA)..."
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {alreadyPending
                        ? 'Pending NGO claim approval.'
                        : p.eligibleToClaim
                          ? 'Exact donor address unlocks after NGO approval.'
                          : volunteerSummary?.availabilityStatus === 'UNAVAILABLE'
                            ? 'Set availability to Available to submit claims.'
                            : 'Max active workload (3 tasks) reached.'}
                    </span>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        onClaimPickup(p.allocationId, notesById[p.allocationId] || '')
                      }
                      className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {isBusy
                        ? 'Submitting...'
                        : alreadyPending
                          ? 'Claim Pending'
                          : 'Submit Claim'}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
