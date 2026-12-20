import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { FormField } from '../../components/auth/FormField'
import { BrandMark } from '../../components/branding/MissionShowcase'
import { SnowControls } from '../../components/snow/SnowControls'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function AdminLogin() {
  const { login } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    const cleanEmail = email.trim().toLowerCase()
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setError('Enter a valid administrator email address.')
      return
    }
    if (!password) {
      setError('Password is required.')
      return
    }

    setIsSubmitting(true)
    setError('')
    try {
      const profile = await login({
        email: cleanEmail,
        password,
        expectedRole: 'ADMIN',
      })
      if (profile?.role === 'ADMIN' && profile?.status === 'ACTIVE') {
        navigate('/admin/dashboard', { replace: true })
      }
    } catch (err) {
      setError(
        err?.message || 'Unable to authenticate as administrator.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="relative z-10 flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-[1320px] flex-wrap items-center justify-between gap-2.5 px-3.5 pt-4 pb-2 sm:gap-4 sm:px-8">
        <Link to="/login" className="min-w-0">
          <BrandMark size="sm" />
        </Link>
        <SnowControls />
      </header>

      <main className="mx-auto flex w-full max-w-[460px] flex-1 items-center px-3.5 py-6 sm:px-5 sm:py-8">
        <div
          data-snow
          className="wh-glass-strong w-full rounded-2xl"
        >
          <div className="font-winter-mono flex items-center gap-2 rounded-t-2xl bg-[#0f1a3a] px-5 py-2.5 text-[11px] font-semibold tracking-wider text-white uppercase">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-300" />
            <span>Restricted Administrator Portal</span>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4 p-6">
            <div>
              <h1 className="font-winter-display text-2xl font-extrabold text-[var(--wh-ink-primary)]">
                Admin Sign In
              </h1>
              <p className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
                Authorized Blanket Run administrator access only. Public
                registration is disabled.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <FormField
              id="admin-email"
              name="email"
              type="email"
              label="Administrator email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (error) setError('')
              }}
              placeholder="admin@blanketrun.org"
              autoComplete="email"
              icon={Mail}
            />

            <FormField
              id="admin-password"
              name="password"
              type="password"
              label="Password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (error) setError('')
              }}
              placeholder="Enter administrator password"
              autoComplete="current-password"
              icon={Lock}
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="wh-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              <span>{isSubmitting ? 'Verifying...' : 'Sign in to Admin'}</span>
            </button>
          </form>
        </div>
      </main>
    </div>
  )
}
