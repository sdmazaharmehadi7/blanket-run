import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import { getDashboardPathForProfile } from '../../utils/roles'

export function ProtectedRoute({
  allowedRoles,
  allowPendingNgo = false,
  allowPendingReview = false,
  children,
}) {
  const { isLoading, isAuthenticated, profile } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="relative z-10 flex min-h-screen items-center justify-center px-6">
        <div
          data-snow
          className="wh-glass-strong font-winter-mono rounded-2xl px-6 py-4 text-xs font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase"
        >
          Verifying session...
        </div>
      </div>
    )
  }

  if (!isAuthenticated || !profile) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />
  }

  const userRole = String(profile.role || '').toUpperCase()
  const userStatus = String(profile.status || '').toUpperCase()

  if (
    (userRole === 'UNASSIGNED' || userStatus === 'PENDING_REVIEW') &&
    !allowPendingReview
  ) {
    return <Navigate to="/account/pending-review" replace />
  }

  if (userRole === 'NGO' && userStatus !== 'ACTIVE' && !allowPendingNgo) {
    return <Navigate to="/ngo/pending" replace />
  }

  if (allowedRoles && !allowedRoles.includes(userRole)) {
    return <Navigate to={getDashboardPathForProfile(profile)} replace />
  }

  if (userStatus !== 'ACTIVE' && !allowPendingNgo && !allowPendingReview) {
    return <Navigate to={getDashboardPathForProfile(profile)} replace />
  }

  return children
}
