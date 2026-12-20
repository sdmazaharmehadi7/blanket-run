import { ShieldCheck } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { BrandMark } from '../branding/MissionShowcase'
import { SnowControls } from '../snow/SnowControls'

export function TopNav() {
  const { pathname } = useLocation()

  return (
    <header className="relative z-20 mx-auto flex w-full max-w-[1320px] items-center justify-between gap-4 px-5 pt-3 pb-1 sm:px-8">
      <div className="flex items-center gap-6">
        <Link to="/login" className="focus:outline-none">
          <BrandMark size="sm" />
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-5 md:flex"
        >
          <Link
            to="/login"
            className={`font-winter-mono text-xs tracking-wider uppercase transition-colors ${
              pathname === '/login'
                ? 'font-semibold text-[var(--wh-ink-primary)]'
                : 'text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]'
            }`}
          >
            Sign In
          </Link>
          <Link
            to="/signup"
            className={`font-winter-mono text-xs tracking-wider uppercase transition-colors ${
              pathname === '/signup'
                ? 'font-semibold text-[var(--wh-ink-primary)]'
                : 'text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]'
            }`}
          >
            Create Account
          </Link>
          <a
            href="#how-it-works"
            className="font-winter-mono text-xs tracking-wider text-[var(--wh-ink-muted)] uppercase transition-colors hover:text-[var(--wh-ink-primary)]"
          >
            How It Works
          </a>
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <SnowControls />
        <Link
          to="/admin/login"
          className="font-winter-mono inline-flex items-center gap-1.5 rounded-full border border-[var(--wh-border-ice)] bg-white/85 px-3 py-1.5 text-[11px] font-semibold tracking-wider text-[var(--wh-ink-primary)] uppercase shadow-xs transition-all hover:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/30"
        >
          <ShieldCheck className="h-3 w-3 text-[#1d4ed8]" />
          Admin Login
        </Link>
      </div>
    </header>
  )
}
