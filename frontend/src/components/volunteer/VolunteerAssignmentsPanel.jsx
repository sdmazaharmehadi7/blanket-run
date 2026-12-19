import { useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  PackageCheck,
  Truck,
  XCircle,
} from 'lucide-react'

function statusBadge(status) {
  if (status === 'COMPLETED') return 'bg-emerald-100 text-emerald-800'
  if (status === 'CANCELLED') return 'bg-rose-100 text-rose-800'
  if (status === 'DELAYED') return 'bg-amber-100 text-amber-800'
  if (status === 'IN_TRANSIT' || status === 'COLLECTED') return 'bg-indigo-100 text-indigo-800'
  return 'bg-blue-100 text-blue-800'
}

export function VolunteerAssignmentsPanel({
  tasks = [],
  loading = false,
  busyId = '',
  onMarkArriving,
  onMarkArrived,
  onVerifyOtp,
  onMarkCollected,
  onMarkInTransit,
  onMarkDelivered,
  onReportDelay,
  onCancelAssignment,
  onInspectDetail,
}) {
  const [otpInputs, setOtpInputs] = useState({})
  const [delayTarget, setDelayTarget] = useState('')
  const [delayReason, setDelayReason] = useState('')
  const [cancelTarget, setCancelTarget] = useState('')
  const [cancelReason, setCancelReason] = useState('')

  return (
    <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
            My Assignments
          </h2>
          <p className="text-xs text-[var(--wh-ink-secondary)]">
            Execute pickup, single-use OTP verification, collection, transit updates, and NGO drop-off confirmation.
          </p>
        </div>
        <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#1d4ed8]">
          {tasks.length} Assigned
        </span>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-[var(--wh-ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          Loading your assigned tasks...
        </div>
      ) : tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/60 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
          No delivery tasks assigned to you yet. Browse Available Pickups to claim a delivery.
        </p>
      ) : (
        <div className="space-y-4">
          {tasks.map((task) => {
            const isBusy = busyId === task.allocationId
            const canArriving = ['PICKUP_SCHEDULED', 'SCHEDULE_CONFIRMED', 'DELAYED'].includes(
              task.status,
            )
            const canArrive = [
              'PICKUP_SCHEDULED',
              'SCHEDULE_CONFIRMED',
              'DELAYED',
              'ARRIVING',
            ].includes(task.status)
            const canVerifyOtp = ['SCHEDULE_CONFIRMED', 'ARRIVING', 'VOLUNTEER_ARRIVED'].includes(
              task.status,
            )
            const canCollect =
              task.status === 'OTP_VERIFIED' && Boolean(task.donorHandoverConfirmedAt)
            const canInTransit = task.status === 'COLLECTED'
            const canDeliver = task.status === 'COLLECTED' || task.status === 'IN_TRANSIT'
            const canDelay = [
              'PICKUP_SCHEDULED',
              'SCHEDULE_CONFIRMED',
              'ARRIVING',
              'VOLUNTEER_ARRIVED',
              'DELAYED',
            ].includes(task.status)
            const canCancel = [
              'VOLUNTEER_ASSIGNED',
              'PICKUP_SCHEDULED',
              'SCHEDULE_CONFIRMED',
              'DELAYED',
              'ARRIVING',
              'VOLUNTEER_ARRIVED',
            ].includes(task.status)

            return (
              <div
                key={task.allocationId}
                className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Truck className="h-4 w-4 text-[#1d4ed8]" />
                      <span className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                        {task.donationTitle} ({task.allocatedQty || task.requestedQty}{' '}
                        {task.donationUnit})
                      </span>
                      <span
                        className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadge(task.status)}`}
                      >
                        {task.status}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-700">
                      <Calendar className="h-3.5 w-3.5 text-[#1d4ed8]" />
                      {task.pickupDate
                        ? `${task.pickupDate} (${task.pickupTimeWindow}) · Schedule: ${task.scheduleStatus}`
                        : 'Awaiting NGO pickup schedule'}
                    </p>
                    {task.requirementReviewFlag && task.requirementChangeNote && (
                      <p className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        {task.requirementChangeNote}
                      </p>
                    )}
                    {task.excessDecisionStatus === 'RESOLVED' && task.excessResolutionNotes && (
                      <p className="mt-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900">
                        Shelter Delivery Instruction ({task.excessResolutionDecision}):{' '}
                        {task.excessResolutionNotes}
                      </p>
                    )}
                    {task.cancellationRequestStatus === 'PENDING' && (
                      <p className="mt-1 rounded-lg bg-amber-100/80 px-2.5 py-1 text-xs font-semibold text-amber-900">
                        Cancellation Request Pending NGO Approval
                        {task.cancellationRequestReason ? `: ${task.cancellationRequestReason}` : ''}
                      </p>
                    )}
                  </div>

                  {onInspectDetail && (
                    <button
                      type="button"
                      onClick={() => onInspectDetail(task.allocationId)}
                      className="font-winter-mono rounded-lg border border-[var(--wh-border-ice)] bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#1d4ed8] hover:bg-blue-50"
                    >
                      Task Details
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 text-xs">
                    <p className="font-winter-mono mb-1 flex items-center gap-1 text-[10.5px] font-bold text-slate-600 uppercase">
                      <MapPin className="h-3.5 w-3.5 text-[#1d4ed8]" />
                      Authorized Pickup Location
                    </p>
                    <p className="font-semibold text-[var(--wh-ink-primary)]">
                      Donor: {task.donorName}
                      {task.donorPhone ? ` · ${task.donorPhone}` : ''}
                    </p>
                    <p className="text-slate-700">
                      {task.pickupAddress || task.city}
                      {task.pickupInstructions ? ` · Notes: ${task.pickupInstructions}` : ''}
                    </p>
                  </div>

                  <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 text-xs">
                    <p className="font-winter-mono mb-1 flex items-center gap-1 text-[10.5px] font-bold text-slate-600 uppercase">
                      <PackageCheck className="h-3.5 w-3.5 text-emerald-700" />
                      Deliver To Shelter
                    </p>
                    <p className="font-semibold text-[var(--wh-ink-primary)]">
                      {task.ngoName}
                      {task.ngoPhone ? ` · ${task.ngoPhone}` : ''}
                    </p>
                    <p className="text-slate-700">{task.ngoAddress || task.ngoCity}</p>
                  </div>
                </div>

                {canVerifyOtp && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const ok = await onVerifyOtp(
                        task.allocationId,
                        otpInputs[task.allocationId] || '',
                      )
                      if (ok) {
                        setOtpInputs((prev) => ({ ...prev, [task.allocationId]: '' }))
                      }
                    }}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3"
                  >
                    <KeyRound className="h-4 w-4 text-indigo-700" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={otpInputs[task.allocationId] || ''}
                      onChange={(e) =>
                        setOtpInputs((prev) => ({
                          ...prev,
                          [task.allocationId]: e.target.value,
                        }))
                      }
                      placeholder="Enter 6-digit Donor OTP"
                      className="w-48 rounded-lg border border-indigo-300 bg-white px-3 py-1.5 font-winter-mono text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="wh-btn-primary rounded-lg px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
                    >
                      Verify Pickup OTP
                    </button>
                  </form>
                )}

                {task.status === 'OTP_VERIFIED' && !task.donorHandoverConfirmedAt && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                    OTP verified. Waiting for Donor to click <strong>Confirm Handover</strong> before marking items collected.
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {canArriving && onMarkArriving && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onMarkArriving(task.allocationId)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-100 disabled:opacity-60"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      On the Way
                    </button>
                  )}

                  {canArrive && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onMarkArrived(task.allocationId)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-100 disabled:opacity-60"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Mark Arrived
                    </button>
                  )}

                  {canCollect && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onMarkCollected(task.allocationId)}
                      className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                    >
                      <PackageCheck className="h-3.5 w-3.5" />
                      Confirm Collection
                    </button>
                  )}

                  {canInTransit && onMarkInTransit && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onMarkInTransit(task.allocationId)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-60"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      Mark In Transit
                    </button>
                  )}

                  {canDeliver && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onMarkDelivered(task.allocationId)}
                      className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm Delivered to NGO
                    </button>
                  )}

                  {canDelay && (
                    <button
                      type="button"
                      onClick={() => {
                        setDelayTarget(task.allocationId)
                        setDelayReason('')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Report Delay
                    </button>
                  )}

                  {canCancel && onCancelAssignment && task.cancellationRequestStatus !== 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => {
                        setCancelTarget(task.allocationId)
                        setCancelReason('')
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Request Cancellation
                    </button>
                  )}
                </div>

                {delayTarget === task.allocationId && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const ok = await onReportDelay(task.allocationId, delayReason)
                      if (ok) setDelayTarget('')
                    }}
                    className="flex flex-wrap gap-2 border-t border-slate-200 pt-2.5"
                  >
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={delayReason}
                      onChange={(e) => setDelayReason(e.target.value)}
                      placeholder="Delay reason (traffic, timing)..."
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Send Delay Notice
                    </button>
                    <button
                      type="button"
                      onClick={() => setDelayTarget('')}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
                    >
                      Back
                    </button>
                  </form>
                )}

                {cancelTarget === task.allocationId && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const ok = await onCancelAssignment(task.allocationId, cancelReason)
                      if (ok) setCancelTarget('')
                    }}
                    className="flex flex-wrap gap-2 border-t border-slate-200 pt-2.5"
                  >
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Reason for pre-collection cancellation request..."
                      className="min-w-[200px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Submit Cancellation Request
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
