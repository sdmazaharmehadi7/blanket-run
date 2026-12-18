import { Link } from 'react-router-dom'
import { Snowflake } from 'lucide-react'
import { BrandMark, MissionShowcase } from '../branding/MissionShowcase'

export function AuthLayout({ mode, title, subtitle, children }) {
  const isLogin = mode === 'login'

  return (
    <div className="min-h-screen w-full bg-[#F8F9FC] lg:grid lg:h-screen lg:grid-cols-12 lg:overflow-hidden">
      {/* Left Side: Hero Showcase */}
      <aside className="hidden lg:order-1 lg:col-span-6 lg:block lg:h-full xl:col-span-7">
        <div className="h-full">
          <MissionShowcase />
        </div>
      </aside>

      {/* Right Side: Authentication Panel */}
      <main
        className={`flex min-h-screen flex-col justify-between bg-white lg:order-2 lg:col-span-6 lg:h-full lg:min-h-0 xl:col-span-5 ${
          isLogin ? 'lg:overflow-hidden' : 'lg:overflow-y-auto'
        }`}
      >
        {/* Compact Mobile / Tablet Brand Header & Mission Banner */}
        <div
          className="px-5 py-5 text-[#F8F9FC] lg:hidden"
          style={{
            background:
              'linear-gradient(135deg, #101827 0%, #1B153B 60%, #2D1854 100%)',
          }}
        >
          <div className="mx-auto flex max-w-md items-center justify-between">
            <BrandMark size="sm" dark />
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#8057D6]/40 bg-[#8057D6]/20 px-2.5 py-1 text-[11px] font-medium text-[#F5B85B]">
              <Snowflake className="h-3 w-3" />
              Winter Relief
            </span>
          </div>
          <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-slate-200">
            One act of kindness.{' '}
            <span className="font-semibold text-[#F5B85B]">
              A warmer tomorrow.
            </span>{' '}
            From a donor&apos;s hands to a shelter&apos;s doorstep.
          </p>
        </div>

        {/* Form Container */}
        <div className="mx-auto flex w-full max-w-[560px] flex-1 flex-col justify-center px-5 py-6 sm:px-7 lg:py-5">
          {/* Desktop Brand Mark */}
          <div className="mb-4 hidden lg:block">
            <BrandMark />
          </div>

          {/* Login / Signup Navigation Tabs */}
          <div
            className="mb-4 grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100/80 p-1"
            role="tablist"
            aria-label="Authentication mode"
          >
            <Link
              to="/login"
              role="tab"
              aria-selected={isLogin}
              className={`rounded-lg py-2 text-center text-sm font-semibold transition-all ${
                isLogin
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </Link>
            <Link
              to="/signup"
              role="tab"
              aria-selected={!isLogin}
              className={`rounded-lg py-2 text-center text-sm font-semibold transition-all ${
                !isLogin
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </Link>
          </div>

          {/* Heading */}
          <div className="mb-4">
            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
          </div>

          {/* Active Form Content */}
          <div key={mode} className="animate-fade-slide">
            {children}
          </div>
        </div>

        {/* Subtle Footer */}
        <footer className="border-t border-slate-100 px-6 py-3 text-center text-xs text-slate-400">
          Blanket Run • Winter Relief Coordination Platform
        </footer>
      </main>
    </div>
  )
}
