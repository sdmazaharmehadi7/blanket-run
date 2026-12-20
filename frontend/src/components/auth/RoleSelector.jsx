import { Check } from 'lucide-react'
import { ROLES } from '../../utils/roles'

export function RoleSelector({ selectedRole, onSelectRole }) {
  return (
    <div className="mb-4">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-winter-mono text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase">
          Select your role
        </span>
        <span className="font-winter-mono text-[10px] tracking-wider text-[var(--wh-ink-muted)] uppercase">
          Required
        </span>
      </div>

      <div
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        role="radiogroup"
        aria-label="User role"
      >
        {ROLES.map((role) => {
          const Icon = role.icon
          const isActive = selectedRole === role.id

          return (
            <button
              key={role.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              onClick={() => onSelectRole(role.id)}
              className={`group relative flex flex-row items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all focus:outline-none focus:ring-2 focus:ring-blue-600/35 sm:flex-col sm:items-start sm:gap-1.5 ${
                isActive
                  ? 'border-[#2563eb] bg-white/95 shadow-sm ring-2 ring-[#2563eb]/20'
                  : 'border-[var(--wh-border-ice)] bg-white/60 hover:bg-white/85'
              }`}
            >
              <div className="flex shrink-0 items-center justify-between sm:w-full">
                <span
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    isActive
                      ? 'wh-btn-primary'
                      : 'bg-[#eff6ff] text-[#1d4ed8] group-hover:bg-[#dbeafe]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {isActive && (
                  <span className="hidden h-4 w-4 items-center justify-center rounded-full bg-[#1d4ed8] text-white sm:inline-flex">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--wh-ink-primary)] sm:text-[13px]">
                    {role.label}
                  </span>
                  {isActive && (
                    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#1d4ed8] text-white sm:hidden">
                      <Check className="h-2.5 w-2.5" strokeWidth={3} />
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[10.5px] leading-tight text-[var(--wh-ink-secondary)]">
                  {role.description}
                </p>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
