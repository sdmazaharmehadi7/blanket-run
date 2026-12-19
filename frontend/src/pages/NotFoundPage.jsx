import { Link } from 'react-router-dom'
import { ArrowLeft, Snowflake } from 'lucide-react'
import { useAuth } from '../auth/useAuth'
import { getDashboardPathForProfile } from '../utils/roles'

export function NotFoundPage() {
  const { isAuthenticated, profile } = useAuth()
  const target = isAuthenticated && profile ? getDashboardPathForProfile(profile) : '/login'

  return (
    <div className="relative z-10 flex min-h-screen items-center justify-center px-6 py-12">
      <div
        data-snow
        className="wh-glass-strong w-full max-w-md rounded-2xl p-8 text-center shadow-xl"
      >
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-100 text-[#1d4ed8]">
          <Snowflake className="h-6 w-6" />
        </div>
        <div className="font-winter-mono text-xs font-bold tracking-widest text-[#1d4ed8] uppercase">
          404 · Page Not Found
        </div>
        <h1 className="font-winter-display mt-2 text-2xl font-black text-[var(--wh-ink-primary)]">
          Route not available
        </h1>
        <p className="mt-2 text-xs text-[var(--wh-ink-secondary)]">
          The page you requested does not exist or may have moved to a role-specific workspace URL.
        </p>
        <Link
          to={target}
          className="wh-btn-primary mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold"
        >
          <ArrowLeft className="h-4 w-4" />
          {isAuthenticated && profile ? 'Return to Dashboard' : 'Back to Sign In'}
        </Link>
      </div>
    </div>
  )
}
