import { CheckCircle2, MapPin, Truck } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'

export function VolunteerDashboard() {
  const { profile } = useAuth()

  return (
    <DashboardShell
      title={`Welcome, ${profile?.fullName || 'Volunteer'}`}
      subtitle="Volunteer Workspace — Authentication & profile foundation active. Delivery assignments will be added in Phase 5."
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            label: 'Available Tasks',
            desc: 'Browse eligible pickup-to-shelter runs (Phase 5).',
            icon: MapPin,
          },
          {
            label: 'Active Assignments',
            desc: 'View pickup/drop-off addresses and update status (Phase 5–6).',
            icon: Truck,
          },
          {
            label: 'Completed Runs',
            desc: 'Track verified winter relief contributions (Phase 7).',
            icon: CheckCircle2,
          },
        ].map((card) => {
          const Icon = card.icon
          return (
            <div
              key={card.label}
              data-snow
              className="wh-glass-card rounded-2xl p-5"
            >
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#eff6ff] text-[#1d4ed8]">
                <Icon className="h-4 w-4" />
              </span>
              <h2 className="font-winter-display mt-3 text-base font-extrabold text-[var(--wh-ink-primary)]">
                {card.label}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--wh-ink-secondary)]">
                {card.desc}
              </p>
            </div>
          )
        })}
      </div>
    </DashboardShell>
  )
}
