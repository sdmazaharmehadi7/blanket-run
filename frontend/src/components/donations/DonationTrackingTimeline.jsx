import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react'

const MILESTONE_STEPS = [
  { step: 1, key: 'DONATION_SUBMITTED', label: '1. Donation submitted' },
  { step: 2, key: 'NGO_ACCEPTED', label: '2. NGO matched & accepted' },
  { step: 3, key: 'VOLUNTEER_ASSIGNED', label: '3. Volunteer assigned' },
  { step: 4, key: 'PICKUP_SCHEDULED', label: '4. Pickup scheduled' },
  { step: 5, key: 'VOLUNTEER_ARRIVED', label: '5. Volunteer arrived' },
  { step: 6, key: 'OTP_VERIFIED', label: '6. OTP verified' },
  { step: 7, key: 'DONOR_HANDOVER_CONFIRMED', label: '7. Donor handover confirmed' },
  { step: 8, key: 'ITEMS_COLLECTED', label: '8. Items collected' },
  { step: 9, key: 'DELIVERED_TO_NGO', label: '9. Delivered to NGO' },
  { step: 10, key: 'DONATION_COMPLETED', label: '10. Donation completed' },
]

export function DonationTrackingTimeline({ tracking }) {
  if (!tracking) return null
  const { donation, allocations = [], timeline = [] } = tracking

  const completedTypes = new Set(timeline.map((e) => e.eventType))
  const hasSchedule =
    completedTypes.has('PICKUP_SCHEDULED') ||
    completedTypes.has('PICKUP_RESCHEDULED') ||
    completedTypes.has('SCHEDULE_CONFIRMED')

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              {donation?.title}
            </h3>
            <p className="text-xs text-[var(--wh-ink-secondary)]">
              {donation?.category} · {donation?.quantity} {donation?.unit} ({donation?.quantityAvailable ?? 0} available, {donation?.quantityAllocated ?? 0} allocated) · {donation?.city}
            </p>
          </div>
          <span className="font-winter-mono rounded-full bg-blue-50 px-3 py-1 text-[10.5px] font-bold text-[#1d4ed8] uppercase">
            {donation?.status}
          </span>
        </div>

        {allocations.length > 0 && (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {allocations.map((a) => (
              <div
                key={a.allocationId}
                className="rounded-lg border border-blue-100 bg-blue-50/50 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2 font-semibold text-[var(--wh-ink-primary)]">
                  <span>{a.ngoName}</span>
                  <span className="font-winter-mono text-[10px] text-[#1d4ed8]">
                    {a.status}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">
                  Qty: {a.allocatedQty || a.requestedQty} {a.donationUnit}
                  {a.volunteerName ? ` · Volunteer: ${a.volunteerName}` : ''}
                  {a.pickupDate ? ` · ${a.pickupDate} (${a.pickupTimeWindow})` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 11-Stage Checklist */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {MILESTONE_STEPS.map((m) => {
          const done =
            m.key === 'PICKUP_SCHEDULED' ? hasSchedule : completedTypes.has(m.key)
          return (
            <div
              key={m.key}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                done
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                  : 'border-slate-200 bg-white/60 text-slate-500'
              }`}
            >
              {done ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              ) : (
                <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              <span>{m.label}</span>
            </div>
          )
        })}
      </div>

      {/* Chronological Activity Log */}
      <div className="space-y-2.5">
        <h4 className="font-winter-mono text-[11px] font-semibold tracking-wider text-[var(--wh-ink-muted)] uppercase">
          Chronological Lifecycle Events
        </h4>
        {timeline.length === 0 ? (
          <p className="text-xs text-[var(--wh-ink-secondary)]">No lifecycle events yet.</p>
        ) : (
          <ol className="space-y-2">
            {timeline.map((ev, idx) => {
              const isWarn = ev.eventType === 'PICKUP_DELAYED'
              const isCancel =
                ev.eventType === 'ALLOCATION_CANCELLED' ||
                ev.eventType === 'DONATION_CANCELLED' ||
                ev.eventType === 'NGO_REJECTED'
              return (
                <li
                  key={`${ev.eventType}-${ev.timestamp}-${idx}`}
                  className="flex items-start gap-3 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-3.5 py-2.5 text-xs"
                >
                  {isCancel ? (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  ) : isWarn ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1d4ed8]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--wh-ink-primary)]">
                        {ev.title}
                        {ev.ngoName ? ` · ${ev.ngoName}` : ''}
                      </span>
                      <span className="font-winter-mono text-[10px] text-slate-500">
                        {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : ''}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">
                      {ev.details}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </div>
  )
}
