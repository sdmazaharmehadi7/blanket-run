import { useEffect } from 'react'
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react'
import { registerGlobalLoading } from '../../query/loadingStore'

const TONE_CLASSES = {
  emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  blue: 'border-blue-200 bg-blue-50 text-[#1d4ed8]',
  indigo: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
  rose: 'border-rose-200 bg-rose-50 text-rose-800',
  slate: 'border-slate-200 bg-slate-100 text-slate-700',
}

function resolveStatusTone(status) {
  const key = String(status || '').toUpperCase()
  if (
    ['ACTIVE', 'COMPLETED', 'FULFILLED', 'APPROVED', 'AVAILABLE', 'RESOLVED'].includes(key)
  ) {
    return 'emerald'
  }
  if (
    ['COLLECTED', 'IN_TRANSIT', 'DELIVERED', 'OTP_VERIFIED', 'SCHEDULE_CONFIRMED'].includes(key)
  ) {
    return 'indigo'
  }
  if (
    [
      'ALLOCATED',
      'ACCEPTED',
      'VOLUNTEER_ASSIGNED',
      'PICKUP_SCHEDULED',
      'ARRIVING',
      'VOLUNTEER_ARRIVED',
      'PROPOSED',
      'CONFIRMED',
    ].includes(key)
  ) {
    return 'blue'
  }
  if (
    [
      'PENDING',
      'PENDING_VERIFICATION',
      'PENDING_INTERVENTION',
      'REASSIGNMENT_REQUIRED',
      'DELAYED',
      'PAUSED',
      'BUSY',
      'HIGH',
      'PENDING_REVIEW',
    ].includes(key)
  ) {
    return 'amber'
  }
  if (['REJECTED', 'CANCELLED', 'CRITICAL', 'UNAVAILABLE'].includes(key)) {
    return 'rose'
  }
  return 'slate'
}

export function StatusBadge({ status, label, tone, className = '' }) {
  const resolvedTone = tone || resolveStatusTone(status)
  const badgeColors = TONE_CLASSES[resolvedTone] || TONE_CLASSES.slate
  return (
    <span
      className={`font-winter-mono inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide uppercase ${badgeColors} ${className}`}
    >
      {label || status || 'UNKNOWN'}
    </span>
  )
}

export function SectionHeader({ icon: Icon, title, subtitle, badge, action }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--wh-border-ice)]/60 pb-4">
      <div className="flex items-start gap-3 min-w-0">
        {Icon && (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-[#eff6ff] text-[#1d4ed8]">
            <Icon className="h-4 w-4" />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-winter-display text-base font-extrabold tracking-tight text-[var(--wh-ink-primary)]">
              {title}
            </h2>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--wh-ink-secondary)]">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {action && (
        <div className="flex w-full max-w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
          {action}
        </div>
      )}
    </div>
  )
}

export function InformationCard({ children, className = '', snow = true }) {
  return (
    <section
      {...(snow ? { 'data-snow': '' } : {})}
      className={`wh-glass-strong rounded-2xl p-4 sm:p-6 ${className}`}
    >
      {children}
    </section>
  )
}

export function MetricStatCard({
  label,
  value,
  helper,
  icon: Icon,
  valueClassName = 'text-[var(--wh-ink-primary)]',
  loading = false,
  className = '',
}) {
  return (
    <div
      data-snow
      className={`wh-glass-card flex flex-col justify-between rounded-2xl p-3 sm:p-5 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-winter-mono text-[10px] font-semibold tracking-wider text-[var(--wh-ink-muted)] uppercase sm:text-[10.5px]">
          {label}
        </span>
        {Icon && (
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#eff6ff] text-[#1d4ed8] sm:h-8 sm:w-8">
            <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          </span>
        )}
      </div>
      <div className={`font-winter-display mt-2 text-xl font-black sm:text-2xl lg:text-3xl ${valueClassName}`}>
        {loading ? '—' : value}
      </div>
      {helper && (
        <div className="mt-1 text-xs text-[var(--wh-ink-secondary)]">{helper}</div>
      )}
    </div>
  )
}

export function DataField({ label, value, icon: Icon, hint, className = '', valueClassName = '' }) {
  return (
    <div
      className={`rounded-xl border border-[var(--wh-border-ice)]/70 bg-white/80 px-3 py-2.5 ${className}`}
    >
      <dt className="font-winter-mono flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[var(--wh-ink-muted)] uppercase">
        {Icon && <Icon className="h-3 w-3 shrink-0 text-[#1d4ed8]" />}
        <span>{label}</span>
      </dt>
      <dd
        className={`mt-1 text-xs font-semibold leading-snug text-[var(--wh-ink-primary)] break-words ${valueClassName}`}
      >
        {value ?? '—'}
      </dd>
      {hint && <p className="mt-0.5 text-[11px] text-[var(--wh-ink-secondary)]">{hint}</p>}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--wh-border-ice)] bg-white/65 px-5 py-8 text-center">
      {Icon && (
        <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-blue-100 bg-[#eff6ff] text-[#1d4ed8]">
          <Icon className="h-5 w-5" />
        </span>
      )}
      <h3 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
        {title}
      </h3>
      {description && (
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--wh-ink-secondary)]">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

export function LoadingState({ message = 'Loading data...' }) {
  useEffect(() => registerGlobalLoading(), [])
  return <div className="min-h-[56px]" aria-hidden="true" data-loading-message={message} />
}

export function ErrorState({ message, onRetry }) {
  if (!message) return null
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
    >
      <span className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{message}</span>
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg bg-white px-3 py-1.5 text-[11px] font-semibold text-rose-900 ring-1 ring-rose-300 hover:bg-rose-100"
        >
          Retry
        </button>
      )}
    </div>
  )
}

export function FeedbackBanner({ feedback }) {
  if (!feedback?.text) return null
  const isError = feedback.type === 'error'
  return (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
        isError
          ? 'border-rose-200 bg-rose-50 text-rose-800'
          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <span>{feedback.text}</span>
    </div>
  )
}

export function ResponsiveFilterPanel({ onSubmit, children, actions, className = '' }) {
  return (
    <form
      onSubmit={onSubmit}
      className={`rounded-xl border border-[var(--wh-border-ice)] bg-white/80 p-3.5 sm:p-4 space-y-3 ${className}`}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {children}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--wh-border-ice)]/60 pt-3">
          {actions}
        </div>
      )}
    </form>
  )
}

export function FilterField({ label, htmlFor, children, className = '' }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <label
        htmlFor={htmlFor}
        className="font-winter-mono mb-1 block text-[10px] font-bold tracking-wider text-slate-600 uppercase"
      >
        {label}
      </label>
      {children}
    </div>
  )
}

export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  onCancel,
  onConfirm,
  children,
}) {
  if (!open) return null
  const btnStyle =
    tone === 'danger'
      ? 'bg-rose-700 text-white hover:bg-rose-800'
      : 'wh-btn-primary'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="wh-glass-strong max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl p-4 shadow-2xl space-y-4 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="rounded-lg p-1 text-slate-500 hover:bg-white/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {description && (
          <p className="text-xs leading-relaxed text-[var(--wh-ink-secondary)]">{description}</p>
        )}
        {children}
        <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--wh-border-ice)]/60 pt-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60 ${btnStyle}`}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
