import { useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Truck,
  Users,
  XCircle,
} from 'lucide-react'

function badgeStyle(status) {
  if (status === 'COMPLETED') return 'bg-emerald-100 text-emerald-800'
  if (status === 'CANCELLED' || status === 'REJECTED') return 'bg-rose-100 text-rose-800'
  if (status === 'DELAYED' || status === 'REASSIGNMENT_REQUIRED') return 'bg-amber-100 text-amber-800'
  return 'bg-blue-100 text-blue-800'
}

export function NgoAcceptedDonationsPanel({
  allocations = [],
  claims = [],
  loading = false,
  busyId = '',
  onReviewClaims,
  onReleaseVolunteer,
  onApproveCancelRequest,
  onRejectCancelRequest,
  onResolveExcess,
  onProposeSchedule,
  onReportDelay,
  onCancelPickup,
  onCompleteReceipt,
  onViewTracking,
}) {
  const [scheduleTarget, setScheduleTarget] = useState('')
  const [pickupDate, setPickupDate] = useState('')
  const [pickupTimeWindow, setPickupTimeWindow] = useState('10:00 AM - 12:00 PM')
  const [pickupInstructions, setPickupInstructions] = useState('')

  const [delayTarget, setDelayTarget] = useState('')
  const [delayReason, setDelayReason] = useState('')

  const [cancelTarget, setCancelTarget] = useState('')
  const [cancelReason, setCancelReason] = useState('')

  const [excessDecisionById, setExcessDecisionById] = useState({})
  const [excessNotesById, setExcessNotesById] = useState({})

  return (
    <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-[#1d4ed8]" />
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              My Accepted Donations &amp; Coordination
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
            Review volunteer claims, manage cancellation requests, resolve mid-route requirement excess, propose schedules, and confirm shelter receipt.
          </p>
        </div>
        <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#1d4ed8]">
          {allocations.length} Allocations
        </span>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-[var(--wh-ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          Loading accepted donations...
        </div>
      ) : allocations.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
          No accepted donations yet. Explore Donation Matches to accept items for your shelter.
        </p>
      ) : (
        <div className="space-y-4">
          {allocations.map((alloc) => {
            const isBusy = busyId === alloc.allocationId
            const pendingClaimCount = claims.filter(
              (c) => c.allocationId === alloc.allocationId && c.status === 'PENDING',
            ).length
            const awaitClaims =
              !alloc.volunteerId &&
              [
                'ACCEPTED',
                'PICKUP_SCHEDULED',
                'SCHEDULE_CONFIRMED',
                'DELAYED',
                'REASSIGNMENT_REQUIRED',
              ].includes(alloc.status)
            const canReleaseVolunteer =
              Boolean(alloc.volunteerId) &&
              [
                'VOLUNTEER_ASSIGNED',
                'PICKUP_SCHEDULED',
                'SCHEDULE_CONFIRMED',
                'DELAYED',
                'ARRIVING',
                'VOLUNTEER_ARRIVED',
              ].includes(alloc.status)
            const canSchedule = [
              'ACCEPTED',
              'VOLUNTEER_ASSIGNED',
              'PICKUP_SCHEDULED',
              'SCHEDULE_CONFIRMED',
              'DELAYED',
            ].includes(alloc.status)
            const canDelay = [
              'PICKUP_SCHEDULED',
              'SCHEDULE_CONFIRMED',
              'VOLUNTEER_ARRIVED',
              'DELAYED',
            ].includes(alloc.status)
            const canCancel = [
              'ACCEPTED',
              'VOLUNTEER_ASSIGNED',
              'PICKUP_SCHEDULED',
              'SCHEDULE_CONFIRMED',
              'DELAYED',
              'VOLUNTEER_ARRIVED',
            ].includes(alloc.status)

            return (
              <div
                key={alloc.allocationId}
                className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                        {alloc.donationTitle}
                      </span>
                      <span
                        className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badgeStyle(alloc.status)}`}
                      >
                        {alloc.status}
                      </span>
                      {alloc.requirementId && (
                        <span className="font-winter-mono rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                          Linked Requirement
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
                      Donor: <strong>{alloc.donorName}</strong> · Quantity:{' '}
                      <strong>
                        {alloc.allocatedQty || alloc.requestedQty} {alloc.donationUnit}
                      </strong>
                      {alloc.city ? ` · ${alloc.city}` : ''}
                      {alloc.createdAt
                        ? ` · Accepted ${new Date(alloc.createdAt).toLocaleString()}`
                        : ''}
                    </p>
                    {alloc.pickupAddress && (
                      <p className="mt-0.5 text-xs font-medium text-emerald-900">
                        Pickup Location: {alloc.pickupAddress}
                        {alloc.donorPhone ? ` · Phone: ${alloc.donorPhone}` : ''}
                      </p>
                    )}
                    {alloc.volunteerId && (
                      <p className="text-xs text-slate-700">
                        Assigned Volunteer: <strong>{alloc.volunteerName}</strong>
                        {alloc.volunteerVehicle ? ` (${alloc.volunteerVehicle})` : ''}
                        {alloc.volunteerPhone ? ` · ${alloc.volunteerPhone}` : ''}
                      </p>
                    )}
                    {alloc.pickupDate && (
                      <p className="text-xs text-slate-700">
                        Schedule: <strong>{alloc.pickupDate}</strong> ({alloc.pickupTimeWindow}) ·{' '}
                        {alloc.scheduleStatus}
                      </p>
                    )}
                    {alloc.delayReason && (
                      <p className="text-xs font-semibold text-amber-800">
                        Delay Note: {alloc.delayReason}
                      </p>
                    )}
                    {alloc.requirementReviewFlag && alloc.requirementChangeNote && (
                      <p className="mt-1 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        Requirement Review Flag: {alloc.requirementChangeNote}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onViewTracking(alloc.donationId)}
                    className="font-winter-mono rounded-lg border border-[var(--wh-border-ice)] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#1d4ed8] hover:bg-blue-50"
                  >
                    Live Timeline
                  </button>
                </div>

                {/* Volunteer Claims Status Row (No direct non-claim assignment) */}
                {awaitClaims && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/80 bg-blue-50/75 p-2.5 text-xs">
                    <div className="flex items-center gap-2 text-blue-950">
                      <Users className="h-3.5 w-3.5 text-[#1d4ed8]" />
                      <span>
                        {alloc.assignmentStatus === 'REASSIGNMENT_REQUIRED'
                          ? 'Reopened for volunteer claims · '
                          : 'Awaiting volunteer claim approval · '}
                        <strong>{pendingClaimCount}</strong> pending claim
                        {pendingClaimCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    {onReviewClaims && (
                      <button
                        type="button"
                        onClick={() => onReviewClaims(alloc.allocationId)}
                        className="wh-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold"
                      >
                        Review Volunteer Claims
                      </button>
                    )}
                  </div>
                )}

                {alloc.cancellationRequestStatus === 'PENDING' && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-amber-950">
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                      Pending Volunteer Cancellation Request
                    </div>
                    <p className="text-amber-900">
                      <strong>{alloc.volunteerName || 'Assigned volunteer'}</strong> requested
                      pre-collection cancellation: &ldquo;
                      {alloc.cancellationRequestReason || 'Unable to complete pickup'}&rdquo;.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {onApproveCancelRequest && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onApproveCancelRequest(
                              alloc.allocationId,
                              alloc.cancellationRequestReason || 'Approved pre-collection cancellation',
                            )
                          }
                          className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                        >
                          Approve Cancellation &amp; Reopen Claims
                        </button>
                      )}
                      {onRejectCancelRequest && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onRejectCancelRequest(
                              alloc.allocationId,
                              'Please proceed with the confirmed pickup schedule.',
                            )
                          }
                          className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                        >
                          Decline Request
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {alloc.excessDecisionStatus === 'PENDING_INTERVENTION' && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-amber-950">
                      <AlertTriangle className="h-4 w-4 text-amber-700" />
                      Excess Inventory Decision Required ({alloc.excessQuantity || 0}{' '}
                      {alloc.donationUnit})
                    </div>
                    <p className="text-amber-900">
                      Your shelter requirement was reduced while{' '}
                      <strong>
                        {alloc.allocatedQty} {alloc.donationUnit}
                      </strong>{' '}
                      are already collected / in transit. Physical quantity remains unchanged.
                      Record how to handle the {alloc.excessQuantity || 0} excess items:
                    </p>
                    {onResolveExcess && (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <select
                          aria-label={`Excess inventory decision for ${alloc.donationTitle}`}
                          value={
                            excessDecisionById[alloc.allocationId] || 'REDIRECT_TO_SHELTER'
                          }
                          onChange={(e) =>
                            setExcessDecisionById((prev) => ({
                              ...prev,
                              [alloc.allocationId]: e.target.value,
                            }))
                          }
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                        >
                          <option value="REDIRECT_TO_SHELTER">
                            Redirect excess to partner shelter
                          </option>
                          <option value="RETAIN_AT_SHELTER">
                            Retain as emergency shelter buffer
                          </option>
                          <option value="RETURN_TO_DONOR_POOL">
                            Coordinate return to donor post-delivery
                          </option>
                        </select>
                        <input
                          type="text"
                          value={excessNotesById[alloc.allocationId] || ''}
                          onChange={(e) =>
                            setExcessNotesById((prev) => ({
                              ...prev,
                              [alloc.allocationId]: e.target.value,
                            }))
                          }
                          placeholder="Partner shelter or handling note..."
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onResolveExcess(alloc.allocationId, {
                              decision:
                                excessDecisionById[alloc.allocationId] ||
                                'REDIRECT_TO_SHELTER',
                              notes: excessNotesById[alloc.allocationId] || '',
                            })
                          }
                          className="wh-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                        >
                          Record Excess Decision
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {alloc.excessDecisionStatus === 'RESOLVED' && (
                  <p className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-900">
                    Excess Resolution ({alloc.excessResolutionDecision}):{' '}
                    {alloc.excessResolutionNotes || 'Recorded by shelter.'}
                  </p>
                )}

                {canReleaseVolunteer && onReleaseVolunteer && alloc.cancellationRequestStatus !== 'PENDING' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/75 p-2.5 text-xs">
                    <span className="text-slate-700">
                      Need a different volunteer before collection? Reopen task so active volunteers can claim.
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onReleaseVolunteer(alloc.allocationId)}
                      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60"
                    >
                      Reopen Task for Claims
                    </button>
                  </div>
                )}

                {/* Action Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  {canSchedule && (
                    <button
                      type="button"
                      onClick={() => {
                        setScheduleTarget(alloc.allocationId)
                        setPickupDate(alloc.pickupDate || '')
                        setPickupTimeWindow(alloc.pickupTimeWindow || '10:00 AM - 12:00 PM')
                        setPickupInstructions(alloc.pickupInstructions || '')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-100"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      {alloc.pickupDate ? 'Reschedule Pickup' : 'Schedule Pickup'}
                    </button>
                  )}

                  {canDelay && (
                    <button
                      type="button"
                      onClick={() => {
                        setDelayTarget(alloc.allocationId)
                        setDelayReason('')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Report Delay
                    </button>
                  )}

                  {alloc.status === 'DELIVERED' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onCompleteReceipt(alloc.allocationId)}
                      className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Confirm Shelter Receipt &amp; Complete
                    </button>
                  )}

                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => {
                        setCancelTarget(alloc.allocationId)
                        setCancelReason('')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Pickup
                    </button>
                  )}
                </div>

                {/* Inline Schedule Form */}
                {scheduleTarget === alloc.allocationId && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const ok = await onProposeSchedule(alloc.allocationId, {
                        pickupDate,
                        pickupTimeWindow,
                        pickupInstructions,
                      })
                      if (ok) setScheduleTarget('')
                    }}
                    className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-4"
                  >
                    <input
                      type="date"
                      required
                      value={pickupDate}
                      onChange={(e) => setPickupDate(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={pickupTimeWindow}
                      onChange={(e) => setPickupTimeWindow(e.target.value)}
                      placeholder="10:00 AM - 12:00 PM"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={pickupInstructions}
                      onChange={(e) => setPickupInstructions(e.target.value)}
                      placeholder="Instructions (gate code, call ahead)..."
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="wh-btn-primary rounded-lg px-3 py-1.5 text-xs font-semibold"
                      >
                        Propose
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleTarget('')}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}

                {/* Inline Delay Form */}
                {delayTarget === alloc.allocationId && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const ok = await onReportDelay(alloc.allocationId, delayReason)
                      if (ok) setDelayTarget('')
                    }}
                    className="flex flex-wrap gap-2 border-t border-slate-200 pt-3"
                  >
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={delayReason}
                      onChange={(e) => setDelayReason(e.target.value)}
                      placeholder="Reason for delay (traffic, volunteer reschedule)..."
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Save Delay
                    </button>
                    <button
                      type="button"
                      onClick={() => setDelayTarget('')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </form>
                )}

                {/* Inline Cancel Form */}
                {cancelTarget === alloc.allocationId && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const ok = await onCancelPickup(alloc.allocationId, cancelReason)
                      if (ok) setCancelTarget('')
                    }}
                    className="flex flex-wrap gap-2 border-t border-slate-200 pt-3"
                  >
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Reason for cancelling allocation / pickup..."
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Confirm Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => setCancelTarget('')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                    >
                      Back
                    </button>
                  </form>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
