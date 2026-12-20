import { useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  KeyRound,
  MapPin,
  Navigation,
  Package,
  PackageCheck,
  Truck,
  XCircle,
} from 'lucide-react'
import {
  DataField,
  EmptyState,
  InformationCard,
  LoadingState,
  SectionHeader,
  StatusBadge,
} from '../ui/UiPrimitives'

export function VolunteerAssignmentsPanel({
  tasks = [],
  loading = false,
  busyId = '',
  onMarkArriving,
  onMarkArrived,
  onRequestOtp,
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
    <InformationCard className="space-y-5">
      <SectionHeader
        icon={Truck}
        title="My Assignments"
        subtitle="Execute pickup arrival, single-use OTP verification, physical collection, transit updates, and NGO drop-off confirmation."
        badge={
          <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold text-[#1d4ed8]">
            {tasks.length} Assigned
          </span>
        }
      />

      {loading ? (
        <LoadingState message="Loading your assigned tasks..." />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No delivery tasks assigned yet"
          description="Browse Available Pickup Tasks to submit a claim request for open shelter deliveries."
        />
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="Assigned volunteer tasks list"
          className="wh-scrollable-list wh-thin-scrollbar space-y-4"
        >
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
            const canRequestOtp = [
              'VOLUNTEER_ASSIGNED',
              'PICKUP_SCHEDULED',
              'SCHEDULE_CONFIRMED',
              'ARRIVING',
              'VOLUNTEER_ARRIVED',
              'DELAYED',
            ].includes(task.status)
            const otpActive =
              Boolean(task.otpState?.issued) &&
              !task.otpState?.used &&
              !task.otpState?.expired &&
              Number(task.otpState?.attempts || 0) < Number(task.otpState?.maxAttempts || 5)
            const canVerifyOtp = canRequestOtp && otpActive
            const canCollect = task.status === 'OTP_VERIFIED'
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
                className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/95 p-4 sm:p-5 space-y-3.5 shadow-[0_2px_10px_rgba(15,26,58,0.03)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Truck className="h-4 w-4 text-[#1d4ed8]" />
                      <span className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
                        {task.donationTitle}
                      </span>
                      <StatusBadge status={task.status} />
                    </div>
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
                      className="font-winter-mono rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-1.5 text-[10.5px] font-semibold text-[#1d4ed8] hover:bg-blue-50"
                    >
                      Task Details
                    </button>
                  )}
                </div>

                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <DataField
                    icon={Package}
                    label="Assigned Quantity"
                    value={`${task.allocatedQty || task.requestedQty} ${task.donationUnit}`}
                    hint={
                      task.status === 'COMPLETED'
                        ? `Delivered: ${task.deliveredQty ?? task.allocatedQty} ${task.donationUnit}`
                        : ['COLLECTED', 'IN_TRANSIT', 'DELIVERED'].includes(task.status) &&
                            Number(task.collectedQty || task.allocatedQty || 0) > 0
                          ? `Collected: ${task.collectedQty || task.allocatedQty} ${task.donationUnit}`
                          : undefined
                    }
                  />
                  <DataField
                    icon={Calendar}
                    label="Pickup Schedule"
                    value={
                      task.pickupDate
                        ? `${task.pickupDate} (${task.pickupTimeWindow})`
                        : 'Awaiting NGO schedule'
                    }
                    hint={`Schedule status: ${task.scheduleStatus || 'NOT_SCHEDULED'}`}
                  />
                  <DataField
                    icon={MapPin}
                    label="Authorized Pickup Location"
                    value={`${task.donorName}${task.donorPhone ? ` · ${task.donorPhone}` : ''}`}
                    hint={`${task.pickupAddress || task.city}${task.pickupInstructions ? ` · Notes: ${task.pickupInstructions}` : ''}`}
                  />
                  <DataField
                    icon={PackageCheck}
                    label="Deliver To Shelter"
                    value={`${task.ngoName}${task.ngoPhone ? ` · ${task.ngoPhone}` : ''}`}
                    hint={task.ngoAddress || task.ngoCity}
                  />
                </dl>

                {canRequestOtp && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-indigo-950">
                        <KeyRound className="h-4 w-4 text-indigo-700" />
                        <span>
                          {otpActive
                            ? `Pickup OTP Sent to Donor (${task.otpState.attempts}/${task.otpState.maxAttempts} attempts · expires ${new Date(task.otpState.expiresAt).toLocaleTimeString()})`
                            : task.otpState?.expired
                              ? 'Previous OTP expired — request a new Pickup OTP'
                              : task.otpState?.attempts >= (task.otpState?.maxAttempts || 5)
                                ? 'OTP attempts exhausted — request a new Pickup OTP'
                                : 'Pickup Verification Required Before Collection'}
                        </span>
                      </div>

                      {onRequestOtp && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onRequestOtp(task.allocationId)}
                          className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-60"
                        >
                          {task.otpState?.issued ? 'Resend / Request New OTP' : 'Request Pickup OTP'}
                        </button>
                      )}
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
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          required
                          value={otpInputs[task.allocationId] || ''}
                          onChange={(e) =>
                            setOtpInputs((prev) => ({
                              ...prev,
                              [task.allocationId]: e.target.value.replace(/\D/g, '').slice(0, 6),
                            }))
                          }
                          placeholder="Enter 6-digit Donor OTP"
                          className="w-full rounded-lg border border-indigo-300 bg-white px-3 py-1.5 font-winter-mono text-xs sm:w-48"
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
                  </div>
                )}

                {task.status === 'OTP_VERIFIED' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                    Pickup OTP verified! Click <strong>Confirm Collection</strong> below to confirm you picked up the items before marking In Transit.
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
                      className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:min-w-[200px] sm:flex-1"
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
                      className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:min-w-[200px] sm:flex-1"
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
    </InformationCard>
  )
}
