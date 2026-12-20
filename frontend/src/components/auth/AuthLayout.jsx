import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { MissionShowcase } from '../branding/MissionShowcase'
import { TopNav } from '../layout/TopNav'
import { getRoleMeta } from '../../utils/roles'

export function AuthLayout({ mode, title, subtitle, selectedRole, children }) {
  const isLogin = mode === 'login'
  const roleMeta = getRoleMeta(selectedRole)

  return (
    <div
      className={`relative z-10 flex flex-col ${
        isLogin ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen'
      }`}
    >
      <TopNav />

      <div className="mx-auto grid w-full max-w-[1320px] flex-1 grid-cols-1 items-start gap-5 px-3.5 py-3 sm:px-8 lg:grid-cols-12 lg:items-center lg:gap-8 lg:py-4">
        {/* Left Side: Winter Hacks Light Icy-Sky Hero */}
        <div className="order-2 lg:order-1 lg:col-span-7">
          <MissionShowcase />
        </div>

        {/* Right Side: Frosted Glass Authentication Card */}
        <div className="order-1 lg:order-2 lg:col-span-5">
          <div
            data-snow
            className="wh-glass-strong relative mx-auto w-full max-w-[520px] rounded-2xl"
          >
            {/* Green Status Banner Strip (Winter Hacks style) */}
            <div className="font-winter-mono flex items-center gap-2 rounded-t-2xl bg-[var(--wh-success-bg)] px-5 py-2 text-[11px] font-semibold tracking-wider text-[var(--wh-success-text)] uppercase">
              <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
              <span>You can now coordinate relief</span>
            </div>

            <div className="p-4 sm:p-6">
              {/* Dashed Mono Tag + Mode Tabs */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span className="font-winter-mono inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--wh-border-ice)] bg-blue-50/80 px-2.5 py-1 text-[11px] font-semibold tracking-wider text-[#1e3a8a] uppercase">
                  ROLE · {roleMeta.label}
                </span>
                <span className="font-winter-mono text-[11px] tracking-wider text-[var(--wh-ink-muted)] uppercase">
                  WINTER 2026
                </span>
              </div>

              {/* Login / Signup Navigation Tabs */}
              <div
                className="mb-4 grid grid-cols-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/65 p-1"
                role="tablist"
                aria-label="Authentication mode"
              >
                <Link
                  to="/login"
                  role="tab"
                  aria-selected={isLogin}
                  className={`font-winter-mono rounded-lg py-2 text-center text-xs font-semibold tracking-wider uppercase transition-all ${
                    isLogin
                      ? 'wh-btn-primary'
                      : 'text-[var(--wh-ink-secondary)] hover:text-[var(--wh-ink-primary)]'
                  }`}
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  role="tab"
                  aria-selected={!isLogin}
                  className={`font-winter-mono rounded-lg py-2 text-center text-xs font-semibold tracking-wider uppercase transition-all ${
                    !isLogin
                      ? 'wh-btn-primary'
                      : 'text-[var(--wh-ink-secondary)] hover:text-[var(--wh-ink-primary)]'
                  }`}
                >
                  Create Account
                </Link>
              </div>

              {/* Heading */}
              <div className="mb-4">
                <h2 className="font-winter-display text-xl font-extrabold text-[var(--wh-ink-primary)] sm:text-2xl">
                  {title}
                </h2>
                <p className="mt-1 text-sm text-[var(--wh-ink-secondary)]">
                  {subtitle}
                </p>
              </div>

              {/* Active Form Content */}
              <div key={mode} className="animate-fade-slide">
                {children}
              </div>
            </div>
          </div>
        </div>
      </div>

      <footer className="font-winter-mono relative z-10 px-6 py-2.5 text-center text-[10.5px] tracking-wider text-[var(--wh-ink-muted)] uppercase">
        Blanket Run · Winter Relief Coordination Platform
      </footer>
    </div>
  )
}
