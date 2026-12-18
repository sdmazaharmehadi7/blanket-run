import { Check } from 'lucide-react'
import { ROLES } from '../../utils/roles'

export function RoleSelector({ selectedRole, onSelectRole }) {
  return (
    <div className="mb-4">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
          Select your role
        </span>
        <span className="text-xs text-slate-400">Required</span>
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
              className={`group relative flex flex-row items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all sm:flex-col sm:items-start sm:gap-1.5 ${
                isActive
                  ? role.activeClass
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <span
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    isActive
                      ? role.iconActiveClass
                      : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200/70'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {isActive && (
                  <span className="hidden h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-white sm:inline-flex">
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 sm:text-[13px]">
                  {role.label}
                </div>
                <p className="mt-0.5 text-[10.5px] leading-tight text-slate-500">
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
