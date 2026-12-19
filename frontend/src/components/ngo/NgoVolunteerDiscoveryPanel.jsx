import { useState } from 'react'
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MapPin,
  Search,
  Truck,
  Users,
  XCircle,
} from 'lucide-react'

function claimBadge(status) {
  if (status === 'APPROVED') return 'bg-emerald-100 text-emerald-800'
  if (status === 'PENDING') return 'bg-amber-100 text-amber-800'
  if (status === 'REJECTED') return 'bg-rose-100 text-rose-800'
  if (status === 'NOT_SELECTED') return 'bg-slate-200 text-slate-700'
  return 'bg-slate-100 text-slate-600'
}

export function NgoVolunteerDiscoveryPanel({
  claims = [],
  volunteers = [],
  allocations = [],
  selectedAllocationId = '',
  onSelectAllocationId,
  filters,
  onFiltersChange,
  onApplyFilters,
  loading = false,
  busyId = '',
  onApproveClaim,
  onRejectClaim,
}) {
  const [statusFilter, setStatusFilter] = useState('PENDING')
  const [rejectTarget, setRejectTarget] = useState('')
  const [rejectReason, setRejectReason] = useState('')

  const filteredClaims = claims.filter((c) => {
    if (selectedAllocationId && c.allocationId !== selectedAllocationId) return false
    if (statusFilter && statusFilter !== 'ALL' && c.status !== statusFilter) return false
    return true
  })

  const assignedAllocations = allocations.filter((a) => Boolean(a.volunteerId))
  const pendingCount = claims.filter((c) => c.status === 'PENDING').length

  return (
    <div className="space-y-6">
      {/* Primary Section: Volunteer Claims Review */}
      <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[#1d4ed8]" />
              <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
                Volunteer Claims Management
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
              Compare volunteers who submitted pickup claims, inspect capacity and distance, and approve exactly one applicant per allocation.
            </p>
          </div>
          <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#1d4ed8]">
            {pendingCount} Pending Claim{pendingCount === 1 ? '' : 's'}
          </span>
        </div>

        {/* Claim Filters */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/75 p-3">
          <select
            aria-label="Filter claims by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
          >
            <option value="PENDING">Pending Claims ({pendingCount})</option>
            <option value="ALL">All Claims ({claims.length})</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="NOT_SELECTED">Not Selected</option>
            <option value="WITHDRAWN">Withdrawn</option>
          </select>

          <select
            aria-label="Filter claims by allocation"
            value={selectedAllocationId}
            onChange={(e) => onSelectAllocationId?.(e.target.value)}
            className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium"
          >
            <option value="">All Accepted Allocations</option>
            {allocations.map((a) => (
              <option key={a.allocationId} value={a.allocationId}>
                {a.donationTitle} ({a.allocatedQty || a.requestedQty} {a.donationUnit}) — {a.status}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-6 text-xs text-[var(--wh-ink-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
            Loading volunteer claims...
          </div>
        ) : filteredClaims.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
            No {statusFilter === 'ALL' ? '' : statusFilter.toLowerCase()} claims found. Active volunteers submit claims from their Available Pickup Tasks queue.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredClaims.map((claim) => {
              const isBusy = busyId === `claim-${claim.claimId}`
              const alloc = allocations.find((a) => a.allocationId === claim.allocationId)
              const alreadyAssigned = Boolean(alloc?.volunteerId)
              return (
                <div
                  key={claim.claimId}
                  className="rounded-xl border border-[var(--wh-border-ice)] bg-white/95 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                          {claim.volunteerName || 'Volunteer'}
                        </span>
                        <span
                          className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${claimBadge(claim.status)}`}
                        >
                          {claim.status}
                        </span>
                        <span className="font-winter-mono rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {claim.activeAssignments ?? 0}/{claim.maxAssignments ?? 3} active tasks
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
                        Task: <strong>{claim.donationTitle || claim.allocationId}</strong> (
                        {claim.quantity} {claim.unit}) ·{' '}
                        <MapPin className="inline h-3 w-3" /> {claim.volunteerCity || claim.city || 'City N/A'}
                        {claim.distanceKm != null ? ` (${claim.distanceKm} km away)` : ''}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        Transport: <strong>{claim.transportType || 'Any'}</strong> · Capacity:{' '}
                        {claim.carryingCapacity || 'Standard'} · Availability:{' '}
                        {claim.currentAvailabilityStatus || claim.availability || 'AVAILABLE'}
                      </p>
                      {claim.notes && (
                        <p className="mt-1 rounded-lg bg-blue-50/70 px-2.5 py-1 text-xs text-slate-700">
                          Volunteer Note: &ldquo;{claim.notes}&rdquo;
                        </p>
                      )}
                      {claim.decisionReason && (
                        <p className="mt-1 text-[11px] font-medium text-slate-600">
                          Decision note: {claim.decisionReason}
                        </p>
                      )}
                    </div>

                    {claim.status === 'PENDING' && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy || alreadyAssigned}
                          onClick={() => onApproveClaim?.(claim.claimId)}
                          className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          {alreadyAssigned ? 'Task Already Assigned' : 'Approve Claim'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectTarget(claim.claimId)
                            setRejectReason('')
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject Claim
                        </button>
                      </div>
                    )}
                  </div>

                  {rejectTarget === claim.claimId && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault()
                        const ok = await onRejectClaim?.(claim.claimId, rejectReason)
                        if (ok) setRejectTarget('')
                      }}
                      className="flex flex-wrap gap-2 border-t border-slate-200 pt-2.5"
                    >
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="Optional reason for rejecting claim..."
                        className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Confirm Reject
                      </button>
                      <button
                        type="button"
                        onClick={() => setRejectTarget('')}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* Officially Assigned Volunteers */}
      {assignedAllocations.length > 0 && (
        <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-emerald-700" />
            <h3 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
              Officially Assigned Volunteers ({assignedAllocations.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {assignedAllocations.map((a) => (
              <div
                key={a.allocationId}
                className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--wh-ink-primary)]">{a.volunteerName}</span>
                  <span className="font-winter-mono rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    {a.status}
                  </span>
                </div>
                <p className="text-slate-700">
                  {a.donationTitle} ({a.allocatedQty || a.requestedQty} {a.donationUnit})
                  {a.volunteerPhone ? ` · ${a.volunteerPhone}` : ''}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Secondary Volunteer Directory (Read-Only Reference — No Direct Assignment) */}
      <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#1d4ed8]" />
              <h3 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                Community Volunteer Directory
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
              Browse active volunteer availability, transport, and current workload. Assignment occurs exclusively by approving a volunteer claim above.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            onApplyFilters(filters)
          }}
          className="grid grid-cols-2 gap-2.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/75 p-3 sm:grid-cols-5"
        >
          <input
            type="text"
            value={filters.city}
            onChange={(e) => onFiltersChange({ ...filters, city: e.target.value })}
            placeholder="City..."
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={filters.transport}
            onChange={(e) => onFiltersChange({ ...filters, transport: e.target.value })}
            placeholder="Transport (Car, Van...)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={filters.availability}
            onChange={(e) => onFiltersChange({ ...filters, availability: e.target.value })}
            placeholder="Availability (Weekends...)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={filters.skill}
            onChange={(e) => onFiltersChange({ ...filters, skill: e.target.value })}
            placeholder="Skill (Sorting...)"
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="wh-btn-primary inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
          >
            <Search className="h-3.5 w-3.5" />
            Search Volunteers
          </button>
        </form>

        {volunteers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-4 text-center text-xs text-[var(--wh-ink-secondary)]">
            No active volunteers match your filter criteria.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {volunteers.map((v) => (
              <div
                key={v.userId}
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white/90 p-3.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                      {v.fullName}
                    </h4>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--wh-ink-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" /> {v.city || 'City N/A'}
                      </span>
                      {v.distanceKm != null && <span>({v.distanceKm} km away)</span>}
                      {v.transportAvailability && <span>· Vehicle: {v.transportAvailability}</span>}
                    </p>
                  </div>
                  <span
                    className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      v.isAvailable
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {v.activeAssignments ?? 0}/3 Tasks · {v.isAvailable ? 'Available' : 'At Capacity'}
                  </span>
                </div>
                {(v.availability || v.skills) && (
                  <p className="text-[11px] text-slate-600">
                    {v.availability ? `Availability: ${v.availability}` : ''}
                    {v.availability && v.skills ? ' · ' : ''}
                    {v.skills ? `Skills: ${v.skills}` : ''}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
