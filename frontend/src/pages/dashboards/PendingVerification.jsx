import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  ShieldAlert,
  User,
} from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'

export function PendingVerification() {
  const {
    profile,
    isLoading,
    sessionError,
    refreshProfile,
    logout,
    isLoggingOut,
  } = useAuth()
  const navigate = useNavigate()

  const [isChecking, setIsChecking] = useState(false)
  const [checkFeedback, setCheckFeedback] = useState(null)

  const isReview = profile?.status === 'PENDING_REVIEW'
  const isRejected = profile?.status === 'REJECTED'

  const handleCheckStatus = async () => {
    setIsChecking(true)
    setCheckFeedback(null)
    try {
      const updated = await refreshProfile()
      if (!updated) {
        setCheckFeedback({
          type: 'error',
          text: 'Could not retrieve your profile. Please try again.',
        })
        return
      }
      if (updated.role === 'NGO' && updated.status === 'ACTIVE') {
        navigate('/dashboard/ngo', { replace: true })
        return
      }
      setCheckFeedback({
        type: 'info',
        text: `Current status is still ${updated.status}. Administrator approval is required before accessing NGO features.`,
      })
    } catch (err) {
      setCheckFeedback({
        type: 'error',
        text: err?.message || 'Unable to check verification status right now.',
      })
    } finally {
      setIsChecking(false)
    }
  }

  const handleSignOut = async () => {
    const res = await logout()
    if (res?.ok !== false) {
      navigate('/login', { replace: true })
    }
  }

  if (isLoading && !profile) {
    return (
      <DashboardShell
        title="Loading Verification Status"
        subtitle="Fetching your organization profile..."
      >
        <div
          data-snow
          className="wh-glass-card flex max-w-2xl items-center gap-3 rounded-2xl p-6 text-sm text-[var(--wh-ink-secondary)]"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          <span>Loading organization verification status...</span>
        </div>
      </DashboardShell>
    )
  }

  if (!profile) {
    return (
      <DashboardShell
        title="Profile Unavailable"
        subtitle="We could not load your organization profile."
      >
        <div
          data-snow
          className="wh-glass-card max-w-2xl space-y-4 rounded-2xl p-6"
        >
          <div className="flex items-start gap-3 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>
              {sessionError ||
                'Your profile record is missing or temporarily unavailable.'}
            </span>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleCheckStatus}
              disabled={isChecking}
              className="wh-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {isChecking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Retry
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={isLoggingOut}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-4 py-2 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </DashboardShell>
    )
  }

  return (
    <DashboardShell
      title={
        isReview
          ? 'Account Pending Review'
          : isRejected
            ? 'NGO Verification Rejected'
            : 'NGO Verification Pending'
      }
      subtitle={
        isReview
          ? 'Your account role could not be verified automatically and is under administrator review.'
          : isRejected
            ? 'Your NGO / Shelter application was not approved.'
            : 'Your NGO / Shelter account is awaiting administrator verification.'
      }
    >
      <div
        data-snow
        className="wh-glass-card max-w-3xl space-y-5 rounded-2xl p-6"
      >
        <div className="flex items-start gap-4">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-winter-display text-lg font-extrabold text-[var(--wh-ink-primary)]">
                {isReview ? 'Restricted access' : 'Administrator approval required'}
              </h2>
              <span className="font-winter-mono rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 uppercase">
                {profile.status || 'PENDING_VERIFICATION'}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--wh-ink-secondary)]">
              {isReview
                ? 'No active workspace permissions are granted until an administrator reviews and assigns your role.'
                : isRejected
                  ? 'Your organization verification was rejected by an administrator. NGO request and matching features remain locked.'
                  : 'To protect relief recipients and donors, NGO request and match-approval features remain locked until an administrator verifies your organization and activates your account.'}
            </p>
            {isRejected && profile?.rejectionReason && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <strong>Reason:</strong> {profile.rejectionReason}
              </p>
            )}
          </div>
        </div>

        {/* Organization & Contact Details */}
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-3.5">
            <dt className="font-winter-mono flex items-center gap-1.5 text-[10px] font-semibold text-[var(--wh-ink-muted)] uppercase">
              <Building2 className="h-3.5 w-3.5 text-[#1d4ed8]" />
              Organization Name
            </dt>
            <dd className="mt-1 text-sm font-semibold text-[var(--wh-ink-primary)]">
              {profile.fullName || 'Not provided'}
            </dd>
          </div>

          <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-3.5">
            <dt className="font-winter-mono flex items-center gap-1.5 text-[10px] font-semibold text-[var(--wh-ink-muted)] uppercase">
              <User className="h-3.5 w-3.5 text-[#1d4ed8]" />
              Contact Person
            </dt>
            <dd className="mt-1 text-sm font-semibold text-[var(--wh-ink-primary)]">
              {profile.contactPerson || 'Not provided'}
            </dd>
          </div>

          <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-3.5">
            <dt className="font-winter-mono text-[10px] font-semibold text-[var(--wh-ink-muted)] uppercase">
              Official Email
            </dt>
            <dd className="mt-1 text-xs font-medium text-[var(--wh-ink-secondary)]">
              {profile.email}
            </dd>
          </div>

          <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-3.5">
            <dt className="font-winter-mono text-[10px] font-semibold text-[var(--wh-ink-muted)] uppercase">
              Verification Status
            </dt>
            <dd className="font-winter-mono mt-1 text-xs font-bold text-amber-800">
              {profile.status || 'PENDING_VERIFICATION'}
            </dd>
          </div>
        </dl>

        {checkFeedback && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium ${
              checkFeedback.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-sky-200 bg-sky-50 text-sky-900'
            }`}
          >
            {checkFeedback.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{checkFeedback.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={isChecking}
            onClick={handleCheckStatus}
            className="wh-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
          >
            {isChecking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
            {isChecking ? 'Checking status...' : 'Check verification status'}
          </button>

          <Link
            to="/profile"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-4 py-2 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
          >
            <User className="h-3.5 w-3.5" />
            Update contact profile
          </Link>

          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-4 py-2 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5 text-[#1d4ed8]" />
            {isLoggingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </div>
    </DashboardShell>
  )
}
