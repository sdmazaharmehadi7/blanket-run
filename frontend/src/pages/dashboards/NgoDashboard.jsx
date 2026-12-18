import { Building2, CheckCircle2, ClipboardList } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'

export function NgoDashboard() {
  const { profile } = useAuth()

  return (
    <DashboardShell
      title={`Welcome, ${profile?.fullName || 'NGO / Shelter'}`}
      subtitle="Verified NGO Workspace — Authentication & profile foundation active. Request management will be added in Phase 3."
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {[
          {
            label: 'Create Request',
            desc: 'Request winter essentials with urgency levels (Phase 3).',
            icon: ClipboardList,
          },
          {
            label: 'Match Suggestions',
            desc: 'Review and approve matched donations (Phase 4).',
            icon: Building2,
          },
          {
            label: 'Confirm Deliveries',
            desc: 'Track incoming deliveries and confirm receipt (Phase 6).',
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
