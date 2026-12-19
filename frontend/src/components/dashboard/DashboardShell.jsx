import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, Check, Loader2, LogOut, ShieldAlert, User } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { getDashboardPathForProfile } from '../../utils/roles'
import { BrandMark } from '../branding/MissionShowcase'
import { SnowControls } from '../snow/SnowControls'

export function DashboardShell({ title, subtitle, children }) {
  const { profile, logout, isLoggingOut } = useAuth()
  const [logoutError, setLogoutError] = useState('')
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const isPendingNgo =
    profile?.role === 'NGO' && profile?.status !== 'ACTIVE'
  const dashboardPath = getDashboardPathForProfile(profile)

  const handleLogout = async () => {
    setLogoutError('')
    const res = await logout()
    if (res?.ok === false) {
      setLogoutError(res.error || 'Unable to sign out. Please try again.')
      return
    }
    navigate('/login', { replace: true })
  }

  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-4 px-5 pt-4 pb-2 sm:px-8">
        <div className="flex items-center gap-6">
          <Link to={dashboardPath}>
            <BrandMark size="sm" />
          </Link>
          <nav className="flex items-center gap-4">
            <Link
              to={dashboardPath}
              className={`font-winter-mono text-xs tracking-wider uppercase transition-colors ${
                pathname === dashboardPath
                  ? 'font-semibold text-[var(--wh-ink-primary)]'
                  : 'text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]'
              }`}
            >
              Overview
            </Link>
            {profile?.role === 'DONOR' && (
              <Link
                to="/donor/donations"
                className={`font-winter-mono text-xs tracking-wider uppercase transition-colors ${
                  pathname === '/donor/donations'
                    ? 'font-semibold text-[var(--wh-ink-primary)]'
                    : 'text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]'
                }`}
              >
                My Donations
              </Link>
            )}
            <Link
              to="/profile"
              className={`font-winter-mono inline-flex items-center gap-1.5 text-xs tracking-wider uppercase transition-colors ${
                pathname === '/profile'
                  ? 'font-semibold text-[var(--wh-ink-primary)]'
                  : 'text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Profile
            </Link>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SnowControls />
          <button
            type="button"
            disabled={isLoggingOut}
            onClick={handleLogout}
            className="font-winter-mono inline-flex items-center gap-1.5 rounded-full border border-[var(--wh-border-ice)] bg-white/85 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white disabled:opacity-60"
          >
            {isLoggingOut ? (
              <Loader2 className="h-3 w-3 animate-spin text-[#1d4ed8]" />
            ) : (
              <LogOut className="h-3 w-3 text-[#1d4ed8]" />
            )}
            {isLoggingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1320px] flex-1 px-5 py-6 sm:px-8">
        {logoutError && (
          <div
            role="alert"
            className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{logoutError}</span>
          </div>
        )}
        <div
          data-snow
          className="wh-glass-strong mb-6 rounded-2xl"
        >
          <div
            className={`font-winter-mono flex items-center justify-between gap-2 rounded-t-2xl px-5 py-2 text-[11px] font-semibold tracking-wider text-white uppercase ${
              isPendingNgo ? 'bg-amber-600' : 'bg-[var(--wh-success-bg)]'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              {isPendingNgo ? (
                <ShieldAlert className="h-3.5 w-3.5" />
              ) : (
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              )}
              <span>
                {isPendingNgo
                  ? 'NGO Account Pending Verification'
                  : `Authenticated ${profile?.role || 'User'} Session`}
              </span>
            </span>
            <span>STATUS · {profile?.status || 'UNKNOWN'}</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-winter-mono rounded-lg border border-dashed border-[var(--wh-border-ice)] bg-blue-50/80 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-[#1e3a8a] uppercase">
                  ROLE · {profile?.role}
                </span>
                <span className="font-winter-mono rounded-lg border border-dashed border-[var(--wh-border-ice)] bg-white/75 px-2.5 py-1 text-[11px] text-[var(--wh-ink-secondary)]">
                  {profile?.email}
                </span>
              </div>
              <h1 className="font-winter-display text-2xl font-extrabold text-[var(--wh-ink-primary)] sm:text-3xl">
                {title}
              </h1>
              <p className="mt-1 text-sm text-[var(--wh-ink-secondary)]">
                {subtitle}
              </p>
            </div>
          </div>
        </div>

        {children}
      </main>
    </div>
  )
}
