import { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Check,
  HandHeart,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { getNavItemsForProfile } from '../../config/navigation'
import { useDashboardRefresh } from '../../query/useQueryScope'
import { getDashboardPathForProfile } from '../../utils/roles'
import { BrandMark } from '../branding/MissionShowcase'
import { NotificationBell } from '../notifications/NotificationBell'
import { SnowControls } from '../snow/SnowControls'

function SidebarNavContent({
  navItems,
  profile,
  collapsed,
  isLoggingOut,
  onLogout,
  onNavigate,
  onToggleCollapse,
  showCollapseToggle = false,
}) {
  const dashboardPath = getDashboardPathForProfile(profile)
  const displayName = profile?.fullName || profile?.email || 'Blanket Run User'

  return (
    <div className="flex h-full flex-col">
      <div
        className={`flex border-b border-white/60 ${
          collapsed
            ? 'flex-col items-center justify-center gap-2 px-2 py-3'
            : 'min-h-[60px] items-center justify-between gap-2 px-4 py-3'
        }`}
      >
        <Link
          to={dashboardPath}
          onClick={onNavigate}
          aria-label="Blanket Run Home"
          className="flex items-center overflow-hidden"
        >
          {collapsed ? (
            <span className="wh-btn-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs">
              <HandHeart className="h-5 w-5" />
            </span>
          ) : (
            <BrandMark size="sm" />
          )}
        </Link>
        {showCollapseToggle && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            className="hidden rounded-lg p-1.5 text-[var(--wh-ink-muted)] transition-colors hover:bg-blue-50 hover:text-[var(--wh-ink-primary)] lg:inline-flex"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        )}
      </div>

      {!collapsed && (
        <div className="border-b border-white/55 px-4 py-2.5">
          <span className="font-winter-mono inline-flex items-center rounded-md bg-white/65 px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#1d4ed8] uppercase">
            {profile?.role || 'USER'} WORKSPACE
          </span>
        </div>
      )}

      <nav
        aria-label="Role navigation"
        className={`flex-1 space-y-1 overflow-y-auto py-4 ${collapsed ? 'px-2' : 'px-3'}`}
      >
        {navItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.id}
              to={item.to}
              end={Boolean(item.end)}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              aria-label={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                `group flex items-center rounded-xl text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb] ${
                  isActive
                    ? 'bg-[#2563eb] text-white shadow-sm'
                    : 'text-[var(--wh-ink-secondary)] hover:bg-blue-50/80 hover:text-[var(--wh-ink-primary)]'
                } ${collapsed ? 'mx-auto h-10 w-10 justify-center p-0' : 'gap-3 px-3 py-2.5'}`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-white' : 'text-[#1d4ed8]'
                    }`}
                  />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="border-t border-white/60 p-3">
        {!collapsed && (
          <div className="mb-2.5 rounded-xl border border-white/75 bg-white/55 px-3 py-2 backdrop-blur-xs">
            <div className="truncate text-xs font-bold text-[var(--wh-ink-primary)]">
              {displayName}
            </div>
            <div className="font-winter-mono truncate text-[10px] text-[var(--wh-ink-muted)] uppercase">
              {profile?.role} · {profile?.status}
            </div>
          </div>
        )}
        <button
          type="button"
          disabled={isLoggingOut}
          onClick={onLogout}
          title={collapsed ? 'Sign out' : undefined}
          aria-label={collapsed ? 'Sign out' : undefined}
          className={`font-winter-mono flex items-center rounded-xl border border-white/80 bg-white/65 text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase transition-all hover:bg-white/95 disabled:opacity-60 ${
            collapsed ? 'mx-auto h-10 w-10 justify-center p-0' : 'w-full gap-2 px-3 py-2'
          }`}
        >
          {isLoggingOut ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1d4ed8]" />
          ) : (
            <LogOut className="h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
          )}
          {!collapsed && <span>{isLoggingOut ? 'Signing out...' : 'Sign out'}</span>}
        </button>
      </div>
    </div>
  )
}

export function DashboardShell({ title, subtitle, children }) {
  const { profile, logout, isLoggingOut } = useAuth()
  const {
    isManualRefreshing,
    lastRefreshedAt,
    refreshError,
    triggerManualRefresh,
  } = useDashboardRefresh()
  const [logoutError, setLogoutError] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const navigate = useNavigate()

  const isPendingNgo = profile?.role === 'NGO' && profile?.status !== 'ACTIVE'
  const navItems = getNavItemsForProfile(profile)

  useEffect(() => {
    if (!mobileOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [mobileOpen])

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
    <div className="relative z-10 flex min-h-screen w-full">
      {/* Desktop Sticky Collapsible Sidebar */}
      <aside
        aria-label="Primary sidebar"
        className={`hidden shrink-0 border-r border-white/70 bg-white/30 transition-all duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col ${
          collapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        <SidebarNavContent
          navItems={navItems}
          profile={profile}
          collapsed={collapsed}
          isLoggingOut={isLoggingOut}
          onLogout={handleLogout}
          onToggleCollapse={() => setCollapsed((c) => !c)}
          showCollapseToggle
        />
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <button
            type="button"
            aria-label="Close navigation drawer"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-white/75 bg-gradient-to-b from-[#cbe4fc]/95 via-[#e2f0ff]/95 to-[#f5f9ff]/95 shadow-2xl backdrop-blur-md">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close sidebar"
              className="absolute top-3.5 right-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarNavContent
              navItems={navItems}
              profile={profile}
              collapsed={false}
              isLoggingOut={isLoggingOut}
              onLogout={handleLogout}
              onNavigate={() => setMobileOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-20 flex min-h-[60px] flex-wrap items-center justify-between gap-2 border-b border-white/70 bg-white/30 px-3 py-2 sm:gap-3 sm:px-6 sm:py-2.5 lg:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex shrink-0 rounded-xl border border-[var(--wh-border-ice)] bg-white p-2 text-[var(--wh-ink-primary)] hover:bg-blue-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0 lg:hidden">
              <BrandMark size="sm" />
            </div>
            <div className="hidden items-center gap-2 lg:flex">
              <span className="font-winter-mono rounded-lg border border-dashed border-[var(--wh-border-ice)] bg-blue-50/75 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-[#1e3a8a] uppercase">
                {profile?.role || 'USER'} · {profile?.status || 'UNKNOWN'}
              </span>
              <span className="text-xs font-semibold text-[var(--wh-ink-secondary)]">
                {profile?.fullName || profile?.email}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            {profile?.status === 'ACTIVE' && (
              <button
                type="button"
                disabled={isManualRefreshing}
                onClick={triggerManualRefresh}
                aria-label="Refresh dashboard data"
                title={
                  lastRefreshedAt
                    ? `Last refreshed at ${lastRefreshedAt.toLocaleTimeString()}`
                    : 'Fetch latest dashboard data'
                }
                className="font-winter-mono inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--wh-border-ice)] bg-white/85 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white disabled:opacity-60 sm:gap-1.5 sm:px-3 sm:py-1.5 sm:text-[11px]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#1d4ed8] ${isManualRefreshing ? 'animate-spin' : ''}`}
                />
                <span>{isManualRefreshing ? 'Refreshing...' : 'Refresh'}</span>
                {lastRefreshedAt && !isManualRefreshing && (
                  <span className="hidden text-[10px] font-normal text-[var(--wh-ink-muted)] xl:inline">
                    · {lastRefreshedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                )}
              </button>
            )}
            {profile?.status === 'ACTIVE' && <NotificationBell />}
            <SnowControls />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
          {logoutError && (
            <div
              role="alert"
              className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{logoutError}</span>
            </div>
          )}

          {refreshError && (
            <div
              role="alert"
              className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                <span>{refreshError}</span>
              </span>
              <button
                type="button"
                disabled={isManualRefreshing}
                onClick={triggerManualRefresh}
                className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 ring-1 ring-amber-300 hover:bg-amber-100 disabled:opacity-60"
              >
                Retry refresh
              </button>
            </div>
          )}

          <div data-snow className="wh-glass-strong mb-5 rounded-2xl sm:mb-6">
            <div
              className={`font-winter-mono flex flex-wrap items-center justify-between gap-1.5 rounded-t-2xl px-3.5 py-2 text-[10.5px] font-semibold tracking-wider text-white uppercase sm:px-5 sm:text-[11px] ${
                isPendingNgo ? 'bg-amber-600' : 'bg-[var(--wh-success-bg)]'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {isPendingNgo ? (
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
                )}
                <span>
                  {isPendingNgo
                    ? 'NGO Account Pending Verification'
                    : `Authenticated ${profile?.role || 'User'} Session`}
                </span>
              </span>
              <span>STATUS · {profile?.status || 'UNKNOWN'}</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:gap-4 sm:p-6">
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="font-winter-mono rounded-lg border border-dashed border-[var(--wh-border-ice)] bg-blue-50/80 px-2.5 py-1 text-[10.5px] font-semibold tracking-wider text-[#1e3a8a] uppercase sm:text-[11px]">
                    ROLE · {profile?.role}
                  </span>
                  <span className="font-winter-mono max-w-full break-all rounded-lg border border-dashed border-[var(--wh-border-ice)] bg-white/75 px-2.5 py-1 text-[10.5px] text-[var(--wh-ink-secondary)] sm:break-normal sm:text-[11px]">
                    {profile?.email}
                  </span>
                </div>
                <h1 className="font-winter-display text-xl font-extrabold text-[var(--wh-ink-primary)] sm:text-2xl lg:text-3xl">
                  {title}
                </h1>
                <p className="mt-1 text-xs text-[var(--wh-ink-secondary)] sm:text-sm">
                  {subtitle}
                </p>
              </div>
            </div>
          </div>

          {children}
        </main>
      </div>
    </div>
  )
}
