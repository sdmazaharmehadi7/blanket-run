import { useState } from 'react'
import {
  Award,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  MapPin,
  Package,
  Search,
  Truck,
  Users,
  XCircle,
} from 'lucide-react'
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
      {/* Primary Section: Volunteer Claims Comparison & Approval */}
      <InformationCard className="space-y-5">
        <SectionHeader
          icon={ClipboardCheck}
          title="Volunteer Claims Management"
          subtitle="Compare volunteer transport, availability, carrying capacity, skills, and submission time, then approve one applicant per task."
          badge={
            <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#1d4ed8]">
              {pendingCount} Pending Claim{pendingCount === 1 ? '' : 's'}
            </span>
          }
        />

        {/* Claim Filters */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--wh-border-ice)] bg-white/80 p-3.5 sm:grid-cols-3">
          <FilterField label="Claim Status" htmlFor="ngo-claim-status-filter">
            <select
              id="ngo-claim-status-filter"
              aria-label="Filter claims by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold"
            >
              <option value="PENDING">Pending Claims ({pendingCount})</option>
              <option value="ALL">All Claims ({claims.length})</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
              <option value="NOT_SELECTED">Not Selected</option>
              <option value="WITHDRAWN">Withdrawn</option>
            </select>
          </FilterField>

          <FilterField
            label="Accepted Allocation"
            htmlFor="ngo-claim-alloc-filter"
            className="sm:col-span-2"
          >
            <select
              id="ngo-claim-alloc-filter"
              aria-label="Filter claims by allocation"
              value={selectedAllocationId}
              onChange={(e) => onSelectAllocationId?.(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium"
            >
              <option value="">All Accepted Allocations</option>
              {allocations.map((a) => (
                <option key={a.allocationId} value={a.allocationId}>
                  {a.donationTitle} ({a.allocatedQty || a.requestedQty} {a.donationUnit}) — {a.status}
                </option>
              ))}
            </select>
          </FilterField>
        </div>

        {loading ? (
          <LoadingState message="Loading volunteer claims..." />
        ) : filteredClaims.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title={`No ${statusFilter === 'ALL' ? '' : `${statusFilter.toLowerCase()} `}claims found`}
            description="Active volunteers submit claims from their Available Pickup Tasks queue."
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Volunteer claims list"
            className="wh-scrollable-list wh-thin-scrollbar space-y-4"
          >
            {filteredClaims.map((claim) => {
              const isBusy = busyId === `claim-${claim.claimId}`
              const alloc = allocations.find((a) => a.allocationId === claim.allocationId)
              const alreadyAssigned = Boolean(alloc?.volunteerId)
              const submittedAt = claim.claimedAt || claim.createdAt
              return (
                <div
                  key={claim.claimId}
                  className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/95 p-4 sm:p-5 space-y-3.5 shadow-[0_2px_10px_rgba(15,26,58,0.03)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                          {claim.volunteerName || 'Volunteer'}
                        </span>
                        <StatusBadge status={claim.status} />
                        <span className="font-winter-mono rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          Workload: {claim.activeAssignments ?? 0}/{claim.maxAssignments ?? 3} active
                        </span>
                      </div>
                      <p className="text-xs text-[var(--wh-ink-secondary)]">
                        Task: <strong>{claim.donationTitle || claim.allocationId}</strong> · Qty:{' '}
                        <strong>
                          {claim.quantity} {claim.unit}
                        </strong>
                      </p>
                    </div>

                    {claim.status === 'PENDING' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy || alreadyAssigned}
                          onClick={() => onApproveClaim?.(claim.claimId)}
                          className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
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
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject Claim
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Volunteer Comparison Attributes */}
                  <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    <DataField
                      icon={Truck}
                      label="Transport Type"
                      value={claim.transportType || 'Any / Flexible'}
                    />
                    <DataField
                      icon={Package}
                      label="Carrying Capacity"
                      value={claim.carryingCapacity || 'Standard capacity'}
                    />
                    <DataField
                      icon={Calendar}
                      label="Availability"
                      value={claim.currentAvailabilityStatus || claim.availability || 'AVAILABLE'}
                      hint={
                        claim.availability &&
                        claim.currentAvailabilityStatus &&
                        claim.availability !== claim.currentAvailabilityStatus
                          ? `Window: ${claim.availability}`
                          : undefined
                      }
                    />
                    <DataField
                      icon={Award}
                      label="Skills"
                      value={claim.skills || 'General pickup & delivery'}
                    />
                    <DataField
                      icon={MapPin}
                      label="Location & Distance"
                      value={claim.volunteerCity || claim.city || 'City N/A'}
                      hint={claim.distanceKm != null ? `${claim.distanceKm} km away` : undefined}
                    />
                    <DataField
                      icon={Clock}
                      label="Claim Submission Time"
                      value={submittedAt ? new Date(submittedAt).toLocaleString() : '—'}
                    />
                  </dl>

                  {claim.notes && (
                    <p className="rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2 text-xs text-slate-700">
                      <strong>Volunteer note:</strong> &ldquo;{claim.notes}&rdquo;
                    </p>
                  )}
                  {claim.decisionReason && (
                    <p className="text-[11px] font-medium text-slate-600">
                      Decision note: {claim.decisionReason}
                    </p>
                  )}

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
                        className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:min-w-[200px] sm:flex-1"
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
      </InformationCard>

      {/* Officially Assigned Volunteers */}
      {assignedAllocations.length > 0 && (
        <InformationCard className="space-y-4">
          <SectionHeader
            icon={Truck}
            title="Officially Assigned Volunteers"
            badge={
              <span className="font-winter-mono rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                {assignedAllocations.length} Active
              </span>
            }
          />
          <div
            tabIndex={0}
            role="region"
            aria-label="Officially assigned volunteers list"
            className="wh-scrollable-list wh-thin-scrollbar grid grid-cols-1 gap-3 md:grid-cols-2"
          >
            {assignedAllocations.map((a) => (
              <div
                key={a.allocationId}
                className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--wh-ink-primary)]">{a.volunteerName}</span>
                  <StatusBadge status={a.status} />
                </div>
                <p className="text-slate-700">
                  {a.donationTitle} · {a.allocatedQty || a.requestedQty} {a.donationUnit}
                  {a.volunteerPhone ? ` · ${a.volunteerPhone}` : ''}
                </p>
              </div>
            ))}
          </div>
        </InformationCard>
      )}

      {/* Secondary Volunteer Directory (Read-Only Reference — No Direct Assignment) */}
      <InformationCard className="space-y-4">
        <SectionHeader
          icon={Users}
          title="Community Volunteer Directory"
          subtitle="Browse active volunteer availability, transport, and current workload. Assignment occurs exclusively by approving a volunteer claim above."
        />

        <ResponsiveFilterPanel
          onSubmit={(e) => {
            e.preventDefault()
            onApplyFilters(filters)
          }}
          actions={
            <button
              type="submit"
              className="wh-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Search className="h-3.5 w-3.5" />
              Search Volunteers
            </button>
          }
        >
          <FilterField label="City" htmlFor="vol-dir-city">
            <input
              id="vol-dir-city"
              type="text"
              value={filters.city}
              onChange={(e) => onFiltersChange({ ...filters, city: e.target.value })}
              placeholder="City..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
            />
          </FilterField>
          <FilterField label="Transport" htmlFor="vol-dir-transport">
            <input
              id="vol-dir-transport"
              type="text"
              value={filters.transport}
              onChange={(e) => onFiltersChange({ ...filters, transport: e.target.value })}
              placeholder="Car, Van..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
            />
          </FilterField>
          <FilterField label="Availability" htmlFor="vol-dir-availability">
            <input
              id="vol-dir-availability"
              type="text"
              value={filters.availability}
              onChange={(e) => onFiltersChange({ ...filters, availability: e.target.value })}
              placeholder="Weekends..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
            />
          </FilterField>
          <FilterField label="Skill" htmlFor="vol-dir-skill" className="xl:col-span-3">
            <input
              id="vol-dir-skill"
              type="text"
              value={filters.skill}
              onChange={(e) => onFiltersChange({ ...filters, skill: e.target.value })}
              placeholder="Sorting, heavy lifting..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
            />
          </FilterField>
        </ResponsiveFilterPanel>

        {volunteers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No active volunteers match"
            description="Clear or adjust the directory filters to view more active community volunteers."
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Community volunteer directory list"
            className="wh-scrollable-list wh-thin-scrollbar grid grid-cols-1 gap-3 md:grid-cols-2"
          >
            {volunteers.map((v) => (
              <div
                key={v.userId}
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white/95 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                      {v.fullName}
                    </h4>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--wh-ink-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-[#1d4ed8]" /> {v.city || 'City N/A'}
                      </span>
                      {v.distanceKm != null && <span>({v.distanceKm} km away)</span>}
                    </p>
                  </div>
                  <StatusBadge
                    tone={v.isAvailable ? 'emerald' : 'rose'}
                    label={`${v.activeAssignments ?? 0}/3 Tasks · ${v.isAvailable ? 'Available' : 'At Capacity'}`}
                  />
                </div>
                <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
                  <DataField label="Transport" value={v.transportAvailability || 'Flexible'} />
                  <DataField label="Availability" value={v.availability || 'Flexible'} />
                  <DataField label="Skills" value={v.skills || 'General relief'} />
                </dl>
              </div>
            ))}
          </div>
        )}
      </InformationCard>
    </div>
  )
}
