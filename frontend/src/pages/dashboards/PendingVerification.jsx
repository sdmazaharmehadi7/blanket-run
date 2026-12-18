import { Link } from 'react-router-dom'
import { Clock, ShieldAlert, User } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'

export function PendingVerification() {
  const { profile, refreshProfile } = useAuth()
  const isReview = profile?.status === 'PENDING_REVIEW'

  return (
    <DashboardShell
      title={isReview ? 'Account Pending Review' : 'Verification Pending'}
      subtitle={
        isReview
          ? 'Your account role could not be verified automatically and is under administrator review.'
          : 'Your NGO / Shelter account is awaiting administrator verification.'
      }
    >
      <div
        data-snow
        className="wh-glass-card max-w-2xl rounded-2xl p-6"
      >
        <div className="flex items-start gap-4">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <ShieldAlert className="h-5 w-5" />
          </span>
          <div className="space-y-3">
            <h2 className="font-winter-display text-lg font-extrabold text-[var(--wh-ink-primary)]">
              {isReview ? 'Restricted access' : 'Access restricted until verified'}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--wh-ink-secondary)]">
              Your account (<strong>{profile?.email}</strong>) currently has
              status{' '}
              <span className="font-winter-mono rounded bg-amber-100 px-1.5 py-0.5 text-xs font-semibold text-amber-800">
                {profile?.status || 'PENDING_VERIFICATION'}
              </span>
              . {isReview
                ? 'No active workspace permissions are granted until an administrator assigns your role.'
                : 'To protect relief recipients and donors, NGO request features remain locked until an administrator verifies your organization.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={refreshProfile}
                className="wh-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Clock className="h-3.5 w-3.5" />
                Check verification status
              </button>
              <Link
                to="/profile"
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-4 py-2 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
              >
                <User className="h-3.5 w-3.5" />
                Update contact profile
              </Link>
            </div>
          </div>
        </div>
      </div>
    </DashboardShell>
  )
}
