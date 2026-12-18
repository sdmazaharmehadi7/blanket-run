import { HandHeart, Package, Truck } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'

export function DonorDashboard() {
  const { profile } = useAuth()

  return (
    <DashboardShell
      title={`Welcome, ${profile?.fullName || 'Donor'}`}
      subtitle="Donor Workspace — Authentication & profile foundation active. Donation management will be added in Phase 2."
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            label: 'Add Donation',
            desc: 'List blankets, jackets, and winter essentials (Phase 2).',
            icon: HandHeart,
          },
          {
            label: 'My Donations',
            desc: 'Track listed, allocated, and picked-up items (Phase 2).',
            icon: Package,
          },
          {
            label: 'Delivery Tracking',
            desc: 'Follow volunteer pickup and shelter drop-off (Phase 6).',
            icon: Truck,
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
