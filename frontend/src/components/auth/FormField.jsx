import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export function FormField({
  id,
  name,
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  error,
  optional = false,
  autoComplete,
  icon: Icon,
  options,
}) {
  const [showPassword, setShowPassword] = useState(false)
  const isPassword = type === 'password'
  const inputType = isPassword && showPassword ? 'text' : type

  const baseInputClass = `w-full rounded-xl border bg-white/90 py-2.5 text-sm text-[var(--wh-ink-primary)] placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 ${
    Icon ? 'pl-10' : 'pl-3.5'
  } ${isPassword ? 'pr-10' : 'pr-3.5'} ${
    error
      ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/15'
      : 'border-[var(--wh-border-ice)] hover:border-blue-300 focus:border-[#2563eb] focus:ring-blue-600/20'
  }`

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label
          htmlFor={id}
          className="font-winter-mono text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase"
        >
          {label}
        </label>
        {optional && (
          <span className="font-winter-mono text-[10px] font-medium tracking-wider text-[var(--wh-ink-muted)] uppercase">
            Optional
          </span>
        )}
      </div>

      <div className="relative">
        {Icon && (
          <Icon className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
        )}

        {options ? (
          <select
            id={id}
            name={name}
            value={value}
            onChange={onChange}
            className={baseInputClass}
          >
            <option value="">{placeholder || `Select ${label.toLowerCase()}`}</option>
            {options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={id}
            name={name}
            type={inputType}
            value={value}
            onChange={onChange}
            placeholder={placeholder}
            autoComplete={autoComplete}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            className={baseInputClass}
          />
        )}

        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? `Hide ${label}` : `Show ${label}`}
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:text-slate-700"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  )
}
