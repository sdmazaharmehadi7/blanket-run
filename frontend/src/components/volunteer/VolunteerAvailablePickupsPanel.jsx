import { useState } from 'react'
import { Calendar, CheckCircle2, Compass, Loader2, MapPin, Package, Search, Truck } from 'lucide-react'
import {
  DataField,
  EmptyState,
  FilterField,
  InformationCard,
  LoadingState,
  ResponsiveFilterPanel,
  SectionHeader,
  StatusBadge,
} from '../ui/UiPrimitives'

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
    <InformationCard className="space-y-5">
      <SectionHeader
        icon={Compass}
        title="Available Pickup Tasks"
        subtitle="Browse shelter-accepted pickups and submit a claim request. Exact donor street addresses unlock only after NGO approval."
        badge={
          volunteerSummary && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 font-bold text-[#1d4ed8]">
                Workload: {volunteerSummary.activeAssignments}/{volunteerSummary.maxAssignments} Active
              </span>
              <StatusBadge status={volunteerSummary.availabilityStatus} />
            </div>
          )
        }
      />

      {/* Responsive Labelled Filter Grid */}
      <ResponsiveFilterPanel
        onSubmit={(e) => {
          e.preventDefault()
          onApplyFilters(filters)
        }}
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                const cleared = {
                  city: '',
                  maxDistanceKm: '',
                  category: '',
                  pickupDate: '',
                  transport: '',
                  availability: '',
                }
                onFiltersChange(cleared)
                onApplyFilters(cleared)
              }}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset
            </button>
            <button
              type="submit"
              className="wh-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Search className="h-3.5 w-3.5" />
              Apply Filters
            </button>
          </>
        }
      >
        <FilterField label="City" htmlFor="pickup-filter-city">
          <input
            id="pickup-filter-city"
            type="text"
            aria-label="Filter pickups by city"
            value={filters.city}
            onChange={(e) => onFiltersChange({ ...filters, city: e.target.value })}
            placeholder="Any city..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          />
        </FilterField>

        <FilterField label="Maximum Distance (km)" htmlFor="pickup-filter-dist">
          <input
            id="pickup-filter-dist"
            type="number"
            min={1}
            aria-label="Maximum distance in km"
            value={filters.maxDistanceKm}
            onChange={(e) => onFiltersChange({ ...filters, maxDistanceKm: e.target.value })}
            placeholder="e.g. 25"
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          />
        </FilterField>

        <FilterField label="Category" htmlFor="pickup-filter-cat">
          <select
            id="pickup-filter-cat"
            aria-label="Filter pickups by category"
            value={filters.category}
            onChange={(e) => onFiltersChange({ ...filters, category: e.target.value })}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </FilterField>

        <FilterField label="Pickup Date" htmlFor="pickup-filter-date">
          <input
            id="pickup-filter-date"
            type="date"
            aria-label="Filter pickups by date"
            value={filters.pickupDate}
            onChange={(e) => onFiltersChange({ ...filters, pickupDate: e.target.value })}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs"
          />
        </FilterField>

        <FilterField label="Transport Type" htmlFor="pickup-filter-transport">
          <input
            id="pickup-filter-transport"
            type="text"
            aria-label="Filter by transport requirement"
            value={filters.transport}
            onChange={(e) => onFiltersChange({ ...filters, transport: e.target.value })}
            placeholder="Bike, Car, Van..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          />
        </FilterField>

        <FilterField label="Availability" htmlFor="pickup-filter-avail">
          <input
            id="pickup-filter-avail"
            type="text"
            aria-label="Filter by donor availability window"
            value={filters.availability}
            onChange={(e) => onFiltersChange({ ...filters, availability: e.target.value })}
            placeholder="Weekends, Evenings..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          />
        </FilterField>
      </ResponsiveFilterPanel>

      {loading ? (
        <LoadingState message="Searching open pickup tasks..." />
      ) : pickups.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="No open pickups match these filters"
          description="Reset filters above or check Shelter Needs to monitor upcoming NGO demand."
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Available pickup tasks list"
          className="wh-scrollable-list wh-thin-scrollbar grid grid-cols-1 gap-4 lg:grid-cols-2"
        >
          {pickups.map((p) => {
            const isBusy = busyId === p.allocationId
            const alreadyPending = p.myClaimStatus === 'PENDING'
            const disabled = isBusy || alreadyPending || !p.eligibleToClaim
            return (
              <div
                key={p.allocationId}
                className="flex flex-col justify-between rounded-2xl border border-[var(--wh-border-ice)] bg-white/95 p-4 sm:p-5 space-y-3.5 shadow-[0_2px_10px_rgba(15,26,58,0.03)]"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                          {p.donationCategory || 'Winter Essentials'}
                        </span>
                        <StatusBadge
                          status={p.assignmentStatus === 'REASSIGNMENT_REQUIRED' ? 'REASSIGNMENT_REQUIRED' : p.status}
                          label={
                            p.assignmentStatus === 'REASSIGNMENT_REQUIRED'
                              ? 'NEEDS REASSIGNMENT'
                              : p.status
                          }
                        />
                        {p.myClaimStatus && (
                          <StatusBadge
                            status={p.myClaimStatus}
                            label={`Claim: ${p.myClaimStatus}`}
                          />
                        )}
                      </div>
                      <h3 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                        {p.donationTitle}
                      </h3>
                    </div>
                  </div>

                  <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <DataField
                      icon={Package}
                      label="Quantity & Workload"
                      value={`${p.allocatedQty || p.requestedQty} ${p.donationUnit || 'pieces'} to deliver`}
                      hint={p.estimatedWorkload}
                    />
                    <DataField
                      icon={MapPin}
                      label="General Pickup Area"
                      value={p.pickupArea || p.city || 'Local area'}
                      hint={p.distanceKm != null ? `${p.distanceKm} km away` : 'Street unlocks after approval'}
                    />
                    <DataField
                      icon={Truck}
                      label="Destination NGO & Transport"
                      value={`${p.ngoName}${p.ngoCity ? ` (${p.ngoCity})` : ''}`}
                      hint={`Required transport: ${p.transportRequirement || 'Flexible'}`}
                    />
                    <DataField
                      icon={Calendar}
                      label="Pickup Schedule"
                      value={
                        p.pickupDate
                          ? `${p.pickupDate} (${p.pickupTimeWindow})`
                          : p.pickupAvailability || 'Schedule flexible'
                      }
                      hint={p.scheduleStatus ? `Schedule: ${p.scheduleStatus}` : undefined}
                    />
                  </dl>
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
    </InformationCard>
  )
}
