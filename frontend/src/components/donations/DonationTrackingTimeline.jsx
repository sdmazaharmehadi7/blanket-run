import { useState } from 'react'
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Info,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
  UserCheck,
  XCircle,
} from 'lucide-react'
import {
  computeTrackingProgress,
  TRACKING_STAGE_DEFS,
} from '../../utils/trackingStages'
import { DataField, StatusBadge } from '../ui/UiPrimitives'

function fmtDateTime(iso) {
  if (!iso) return ''
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return String(iso)
  }
}

function getActionGuidance(donation, activeAlloc) {
  if (!activeAlloc) {
    if (donation?.status === 'CANCELLED') {
      return {
        tone: 'rose',
        icon: XCircle,
        title: 'Donation listing cancelled',
        detail: 'Remaining unallocated donation availability was cancelled by the donor.',
      }
    }
    return {
      tone: 'blue',
      icon: Clock,
      title: 'Waiting for NGO match & acceptance',
      detail: `${donation?.quantityAvailable ?? 0} ${donation?.unit || 'pieces'} available for verified NGOs to accept.`,
    }
  }

  const st = String(activeAlloc.status || '').toUpperCase()
  const assignSt = String(activeAlloc.assignmentStatus || '').toUpperCase()
  const ngo = activeAlloc.ngoName || 'Partner NGO'
  const qty = `${activeAlloc.allocatedQty || activeAlloc.requestedQty || 0} ${activeAlloc.donationUnit || 'pieces'}`

  if (st === 'CANCELLED' || st === 'REJECTED') {
    return {
      tone: 'rose',
      icon: XCircle,
      title: st === 'CANCELLED' ? 'Allocation cancelled' : 'Allocation rejected',
      detail: activeAlloc.cancelReason || activeAlloc.rejectionReason || 'No further pickup actions apply.',
    }
  }
  if (assignSt === 'REASSIGNMENT_REQUIRED' || (!activeAlloc.volunteerId && st === 'ACCEPTED')) {
    return {
      tone: 'amber',
      icon: RefreshCw,
      title:
        assignSt === 'REASSIGNMENT_REQUIRED'
          ? 'Reopened for new volunteer claims'
          : 'Waiting for volunteer claim & NGO approval',
      detail: `${ngo} accepted ${qty}. Active volunteers can submit a pickup claim, and ${ngo} approves one assignee.`,
    }
  }
  if (st === 'VOLUNTEER_ASSIGNED' || st === 'SCHEDULE_CONFIRMED' || st === 'ARRIVING') {
    const sched = activeAlloc.pickupDate
      ? `${activeAlloc.pickupDate} (${activeAlloc.pickupTimeWindow}) · Schedule: ${activeAlloc.scheduleStatus}`
      : 'Pickup schedule pending proposal'
    return {
      tone: 'blue',
      icon: Truck,
      title: `Assigned to ${activeAlloc.volunteerName || 'Volunteer'}`,
      detail: `${sched}. Volunteer proceeds to pickup location and marks arrival when on site.`,
    }
  }
  if (st === 'PICKUP_SCHEDULED') {
    return {
      tone: 'blue',
      icon: Calendar,
      title: 'Pickup schedule proposed — awaiting donor confirmation',
      detail: `${activeAlloc.pickupDate || 'Scheduled date'} (${activeAlloc.pickupTimeWindow || 'Window TBD'}). Donor confirms schedule before pickup.`,
    }
  }
  if (st === 'DELAYED') {
    return {
      tone: 'amber',
      icon: AlertTriangle,
      title: 'Pickup delayed',
      detail: activeAlloc.delayReason || 'Participant reported a delay on this pickup.',
    }
  }
  if (st === 'VOLUNTEER_ARRIVED') {
    return {
      tone: 'indigo',
      icon: ShieldCheck,
      title: 'Volunteer arrived — OTP verification in progress',
      detail: activeAlloc.otpState?.requested
        ? 'Single-use 6-digit OTP issued to donor. Volunteer must enter the code provided in person by the donor.'
        : 'Volunteer clicks Request Pickup OTP on site; donor shares the generated 6-digit code in person.',
    }
  }
  if (st === 'OTP_VERIFIED') {
    return {
      tone: 'indigo',
      icon: Package,
      title: 'OTP verified — ready for collection confirmation',
      detail: `Volunteer confirms physical collection of ${qty} before moving into transit.`,
    }
  }
  if (st === 'COLLECTED' || st === 'IN_TRANSIT') {
    return {
      tone: 'indigo',
      icon: Truck,
      title: st === 'IN_TRANSIT' ? 'In transit to shelter' : 'Items collected — ready for transit',
      detail: `${activeAlloc.collectedQty || qty} in custody of ${activeAlloc.volunteerName || 'volunteer'} en route to ${ngo}.`,
    }
  }
  if (st === 'DELIVERED') {
    return {
      tone: 'indigo',
      icon: Building2,
      title: `Delivered to ${ngo} — awaiting NGO confirmation`,
      detail: `Volunteer dropped off ${qty}. ${ngo} clicks Confirm Shelter Receipt & Complete to close delivery and update shelter fulfillment.`,
    }
  }
  if (st === 'COMPLETED') {
    const delivered = `${activeAlloc.deliveredQty ?? activeAlloc.allocatedQty ?? 0} ${activeAlloc.donationUnit || 'pieces'}`
    return {
      tone: 'emerald',
      icon: CheckCircle2,
      title: 'Delivery completed & confirmed by shelter',
      detail: `${ngo} confirmed receipt of ${delivered}${activeAlloc.completedAt ? ` on ${fmtDateTime(activeAlloc.completedAt)}` : ''}.`,
    }
  }
  return {
    tone: 'blue',
    icon: Info,
    title: `Current status: ${st}`,
    detail: 'Tracking live lifecycle milestones from verified backend state.',
  }
}

export function DonationTrackingTimeline({ tracking }) {
  const allocations = tracking?.allocations || []
  const [selectedAllocId, setSelectedAllocId] = useState('')

  if (!tracking) return null
  const { donation, timeline = [] } = tracking

  const activeAlloc =
    allocations.find((a) => a.allocationId === selectedAllocId) ||
    allocations.find((a) => !['CANCELLED', 'REJECTED'].includes(a.status)) ||
    allocations[0] ||
    null

  const scopedEvents = activeAlloc
    ? timeline.filter(
        (e) => !e.allocationId || e.allocationId === activeAlloc.allocationId,
      )
    : timeline

  const stageInfo = computeTrackingProgress(donation, activeAlloc, scopedEvents)
  const guidance = getActionGuidance(donation, activeAlloc)
  const GuidanceIcon = guidance.icon

  const guidanceBoxColors = {
    emerald: 'border-emerald-200 bg-emerald-50/85 text-emerald-950',
    indigo: 'border-indigo-200 bg-indigo-50/85 text-indigo-950',
    blue: 'border-blue-200 bg-blue-50/85 text-blue-950',
    amber: 'border-amber-200 bg-amber-50/85 text-amber-950',
    rose: 'border-rose-200 bg-rose-50/85 text-rose-950',
  }[guidance.tone]

  const { progressPct } = stageInfo

  return (
    <div className="space-y-5">
      {/* A. Tracking Header */}
      <div className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 sm:p-5 shadow-[0_2px_12px_rgba(15,26,58,0.04)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-winter-mono rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                {donation?.category || 'Winter Essentials'}
              </span>
              <span className="font-winter-mono text-[10.5px] text-[var(--wh-ink-muted)]">
                ID: {donation?.donationId}
              </span>
            </div>
            <h3 className="font-winter-display text-lg font-extrabold text-[var(--wh-ink-primary)]">
              {donation?.title}
            </h3>
            <p className="text-xs text-[var(--wh-ink-secondary)]">
              {guidance.title} · {stageInfo.completedCount} of {TRACKING_STAGE_DEFS.length} stages completed ({progressPct}%)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeAlloc && activeAlloc.status !== donation?.status && (
              <StatusBadge
                status={activeAlloc.status}
                label={`Shipment · ${activeAlloc.status}`}
              />
            )}
            <StatusBadge
              status={donation?.status}
              label={`Donation · ${donation?.status}`}
            />
          </div>
        </div>

        {/* Donation vs Allocation Structured Quantities */}
        <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <DataField
            icon={Package}
            label="Donation Quantities"
            value={`${donation?.quantity ?? 0} ${donation?.unit || 'pieces'} donated`}
            hint={`${donation?.quantityAvailable ?? 0} available · ${donation?.quantityAllocated ?? 0} allocated · ${donation?.quantityDelivered ?? 0} delivered`}
          />
          <DataField
            icon={Building2}
            label={activeAlloc ? 'Selected NGO Allocation' : 'NGO Acceptance'}
            value={activeAlloc ? activeAlloc.ngoName : 'Pending NGO acceptance'}
            hint={
              activeAlloc
                ? `Accepted: ${activeAlloc.allocatedQty || activeAlloc.requestedQty} ${activeAlloc.donationUnit} · Delivered: ${activeAlloc.deliveredQty ?? 0}`
                : `City: ${donation?.city || '—'}`
            }
          />
          <DataField
            icon={UserCheck}
            label="Assigned Volunteer"
            value={
              activeAlloc?.volunteerId && activeAlloc?.assignmentStatus !== 'REASSIGNMENT_REQUIRED'
                ? activeAlloc.volunteerName
                : activeAlloc?.assignmentStatus === 'REASSIGNMENT_REQUIRED'
                  ? 'Reopened for Claims'
                  : 'Not assigned yet'
            }
            hint={
              activeAlloc?.volunteerId && activeAlloc?.assignmentStatus !== 'REASSIGNMENT_REQUIRED'
                ? [activeAlloc.volunteerVehicle, activeAlloc.volunteerPhone]
                    .filter(Boolean)
                    .join(' · ') || 'Approved volunteer'
                : 'Awaiting NGO claim approval'
            }
          />
          <DataField
            icon={Calendar}
            label="Pickup Schedule"
            value={
              activeAlloc?.pickupDate
                ? `${activeAlloc.pickupDate} (${activeAlloc.pickupTimeWindow || 'Window TBD'})`
                : 'Not scheduled yet'
            }
            hint={
              activeAlloc
                ? `Schedule status: ${activeAlloc.scheduleStatus || 'NOT_SCHEDULED'}`
                : donation?.pickupAvailability || 'Flexible'
            }
          />
        </dl>

        {/* Allocation Selector when a donation is split across multiple NGO acceptances */}
        {allocations.length > 1 && (
          <div className="border-t border-[var(--wh-border-ice)]/60 pt-3">
            <p className="font-winter-mono mb-2 text-[10px] font-bold tracking-wider text-[var(--wh-ink-muted)] uppercase">
              Split Allocations ({allocations.length}) — Select shipment to inspect
            </p>
            <div className="flex flex-wrap gap-2">
              {allocations.map((a) => {
                const isSelected = activeAlloc?.allocationId === a.allocationId
                return (
                  <button
                    key={a.allocationId}
                    type="button"
                    onClick={() => setSelectedAllocId(a.allocationId)}
                    className={`rounded-xl border px-3 py-1.5 text-left text-xs transition-all ${
                      isSelected
                        ? 'wh-btn-primary border-transparent'
                        : 'border-[var(--wh-border-ice)] bg-blue-50/50 text-[var(--wh-ink-primary)] hover:bg-white'
                    }`}
                  >
                    <span className="font-bold">{a.ngoName}</span> · {a.allocatedQty || a.requestedQty}{' '}
                    {a.donationUnit} ·{' '}
                    <span className="font-winter-mono text-[10px] uppercase">{a.status}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Desktop Compact Horizontal Shipment Strip */}
      <div className="hidden rounded-2xl border border-[var(--wh-border-ice)] bg-white/85 px-4 py-4 md:block">
        <div className="grid grid-cols-9 gap-1">
          {TRACKING_STAGE_DEFS.map((stage, idx) => {
            const done = stageInfo.doneFlags[stage.key]
            const isCurrent = stageInfo.currentStepKey === stage.key
            const prevDone = idx > 0 ? stageInfo.doneFlags[TRACKING_STAGE_DEFS[idx - 1].key] : false
            return (
              <div key={stage.key} className="relative flex flex-col items-center text-center">
                {idx > 0 && (
                  <span
                    className={`absolute top-3 right-1/2 left-0 h-0.5 -translate-x-1/2 w-full ${
                      done || prevDone ? 'bg-emerald-500' : 'bg-slate-200'
                    }`}
                  />
                )}
                <span
                  className={`relative z-10 flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold transition-all ${
                    done
                      ? 'bg-emerald-600 text-white'
                      : isCurrent
                        ? 'bg-[#1d4ed8] text-white ring-4 ring-blue-100'
                        : 'border border-slate-300 bg-white text-slate-400'
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : stage.step}
                </span>
                <span
                  className={`mt-1.5 text-[10px] leading-tight font-semibold ${
                    done
                      ? 'text-emerald-800'
                      : isCurrent
                        ? 'text-[#1d4ed8]'
                        : 'text-slate-400'
                  }`}
                >
                  {stage.shortLabel}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* B (Left) + C & D (Right): Flipkart-style Vertical Timeline + Current Action & Activity Log */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* B. Vertical Shipment Timeline */}
        <div className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 sm:p-5 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h4 className="font-winter-mono text-[11px] font-bold tracking-wider text-[var(--wh-ink-muted)] uppercase">
              Shipment Lifecycle Progress
            </h4>
            <span className="font-winter-mono rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[#1d4ed8]">
              {progressPct}% Complete
            </span>
          </div>

          <ol className="space-y-0">
            {TRACKING_STAGE_DEFS.map((stage, idx) => {
              const done = stageInfo.doneFlags[stage.key]
              const isCurrent = stageInfo.currentStepKey === stage.key
              const isLast = idx === TRACKING_STAGE_DEFS.length - 1
              const ts = stageInfo.timestamps[stage.key]
              const note = stageInfo.notes[stage.key]

              return (
                <li key={stage.key} className="relative flex gap-3.5 pb-4 last:pb-0">
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-7 bottom-0 left-[13px] w-0.5 ${
                        done ? 'bg-emerald-500' : 'bg-slate-200'
                      }`}
                    />
                  )}
                  <span
                    className={`relative z-10 mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      done
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : isCurrent
                          ? 'bg-[#1d4ed8] text-white ring-4 ring-blue-100'
                          : 'border border-slate-300 bg-white text-slate-400'
                    }`}
                  >
                    {done ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
                    ) : (
                      <span>{stage.step}</span>
                    )}
                  </span>

                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-bold ${
                          done
                            ? 'text-[var(--wh-ink-primary)]'
                            : isCurrent
                              ? 'text-[#1d4ed8]'
                              : 'text-slate-500'
                        }`}
                      >
                        {stage.label}
                      </span>
                      {done && ts ? (
                        <span className="font-winter-mono text-[10px] text-emerald-700">
                          {fmtDateTime(ts)}
                        </span>
                      ) : isCurrent ? (
                        <span className="font-winter-mono rounded-full bg-blue-50 px-2 py-0.5 text-[9.5px] font-bold text-[#1d4ed8] uppercase">
                          Current Stage
                        </span>
                      ) : (
                        <span className="font-winter-mono text-[10px] text-slate-400">
                          Upcoming
                        </span>
                      )}
                    </div>
                    {note && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--wh-ink-secondary)]">
                        {note}
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </div>

        {/* C & D. Current Action Guidance + Chronological Activity History */}
        <div className="space-y-4 lg:col-span-6">
          {/* C. Current Action Status Box */}
          <div className={`rounded-2xl border p-4 sm:p-5 ${guidanceBoxColors}`}>
            <div className="flex items-start gap-3">
              <GuidanceIcon className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="min-w-0 space-y-1">
                <p className="font-winter-mono text-[10px] font-bold tracking-wider uppercase opacity-80">
                  Current Lifecycle Stage
                </p>
                <h4 className="font-winter-display text-sm font-extrabold">{guidance.title}</h4>
                <p className="text-xs leading-relaxed opacity-90">{guidance.detail}</p>
              </div>
            </div>
          </div>

          {/* D. Detailed Event History (Bounded Dedicated Scrollbar) */}
          <div className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-winter-mono text-[11px] font-bold tracking-wider text-[var(--wh-ink-muted)] uppercase">
                Detailed Event History
              </h4>
              {scopedEvents.length > 0 && (
                <span className="font-winter-mono rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-[#1d4ed8]">
                  {scopedEvents.length} events
                </span>
              )}
            </div>

            {scopedEvents.length === 0 ? (
              <p className="text-xs text-[var(--wh-ink-secondary)]">No lifecycle events yet.</p>
            ) : (
              <div className="wh-thin-scrollbar max-h-80 overflow-y-auto rounded-xl border border-[var(--wh-border-ice)]/70 bg-slate-50/45 p-2 pr-1.5">
                <ol className="space-y-2">
                  {scopedEvents.map((ev, idx) => {
                    const isWarn =
                      ev.eventType === 'PICKUP_DELAYED' ||
                      ev.eventType === 'REASSIGNMENT_REQUIRED' ||
                      ev.eventType === 'VOLUNTEER_CANCELLATION_REQUESTED'
                    const isCancel =
                      ev.eventType === 'ALLOCATION_CANCELLED' ||
                      ev.eventType === 'PICKUP_CANCELLED' ||
                      ev.eventType === 'DONATION_CANCELLED' ||
                      ev.eventType === 'NGO_REJECTED'
                    const isDone = ev.eventType === 'DONATION_COMPLETED'
                    return (
                      <li
                        key={`${ev.eventType}-${ev.timestamp}-${idx}`}
                        className="flex items-start gap-3 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3.5 py-2.5 text-xs"
                      >
                        {isCancel ? (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                        ) : isWarn ? (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                        ) : isDone ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        ) : (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1d4ed8]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--wh-ink-primary)]">
                              {ev.title}
                            </span>
                            <span className="font-winter-mono text-[10px] text-slate-500">
                              {fmtDateTime(ev.timestamp)}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--wh-ink-secondary)]">
                            {ev.details}
                          </p>
                          {(ev.actorName || ev.ngoName) && (
                            <p className="font-winter-mono mt-1 text-[10px] text-slate-500">
                              Actor: {ev.actorName || ev.ngoName}
                              {ev.actorRole ? ` (${ev.actorRole})` : ''}
                            </p>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ol>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
