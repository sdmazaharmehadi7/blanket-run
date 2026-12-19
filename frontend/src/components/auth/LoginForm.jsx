import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react'
import {
  getDashboardPathForProfile,
  toBackendRole,
} from '../../utils/roles'
import { AUTH_STATES, useAuth } from '../../auth/useAuth'
import { getRoleMeta } from '../../utils/roles'
import { FormField } from './FormField'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function mapLoginError(err) {
  const code = err?.name || err?.code || ''
  if (code === 'UserAlreadyAuthenticatedException') {
    return 'An active session was already found. Please sign out first or try signing in again.'
  }
  if (code === 'NotAuthorizedException') {
    return 'Incorrect email or password. Please try again.'
  }
  if (code === 'UserNotConfirmedException') {
    return 'Your email is not verified yet. Enter the verification code sent to your inbox.'
  }
  if (code === 'UserNotFoundException') {
    return 'No account found with this email address.'
  }
  if (code === 'CodeMismatchException') {
    return 'Invalid verification or reset code.'
  }
  if (code === 'ExpiredCodeException') {
    return 'That code has expired. Please request a new one.'
  }
  return err?.message || 'Unable to sign in right now.'
}

export function LoginForm({ selectedRole }) {
  const roleMeta = getRoleMeta(selectedRole)
  const {
    login,
    logout,
    authState,
    hasCognitoUser,
    isAuthenticated,
    isLoading,
    sessionError,
    refreshProfile,
    reloadSession,
    confirmEmail,
    resendCode,
    startPasswordReset,
    finishPasswordReset,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [formData, setFormData] = useState({
    email: location.state?.verifiedEmail || '',
    password: '',
    rememberMe: false,
  })
  const [errors, setErrors] = useState({})
  const [feedback, setFeedback] = useState(() =>
    location.state?.verifiedEmail
      ? {
          type: 'success',
          text: 'Email verified! Sign in with your password to continue.',
        }
      : null,
  )
  const [isSubmitting, setIsSubmitting] = useState(false)

  // View modes: 'login' | 'verify' | 'forgot' | 'resetConfirm'
  const [mode, setMode] = useState('login')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }))
    }
    if (feedback) setFeedback(null)
  }

  const validate = () => {
    const nextErrors = {}
    const email = formData.email.trim()

    if (!email) {
      nextErrors.email = 'Email address is required.'
    } else if (!EMAIL_REGEX.test(email)) {
      nextErrors.email = 'Enter a valid email address.'
    }

    if (!formData.password) {
      nextErrors.password = 'Password is required.'
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) {
      setFeedback({
        type: 'error',
        text: 'Please fix the highlighted fields before signing in.',
      })
      return
    }

    setIsSubmitting(true)
    setFeedback(null)
    try {
      const expectedRole = toBackendRole(selectedRole)
      const profile = await login({
        email: formData.email,
        password: formData.password,
        expectedRole,
      })
      if (!profile) {
        return
      }

      const destination = getDashboardPathForProfile(profile)
      navigate(destination, { replace: true })
    } catch (err) {
      if (
        err?.name === 'UserNotConfirmedException' ||
        err?.code === 'UserNotConfirmedException'
      ) {
        setMode('verify')
      }
      setFeedback({
        type: 'error',
        text: mapLoginError(err),
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleVerifySubmit = async (e) => {
    e.preventDefault()
    if (!code.trim()) {
      setFeedback({ type: 'error', text: 'Enter your verification code.' })
      return
    }
    setIsSubmitting(true)
    setFeedback(null)
    try {
      await confirmEmail({ email: formData.email, code })
      setMode('login')
      setCode('')
      setFeedback({
        type: 'success',
        text: 'Email verified! Click Sign in to access your account.',
      })
    } catch (err) {
      setFeedback({ type: 'error', text: mapLoginError(err) })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotSubmit = async (e) => {
    e.preventDefault()
    if (!EMAIL_REGEX.test(formData.email.trim())) {
      setFeedback({ type: 'error', text: 'Enter a valid email address first.' })
      return
    }
    setIsSubmitting(true)
    setFeedback(null)
    try {
      await startPasswordReset(formData.email)
      setMode('resetConfirm')
      setFeedback({
        type: 'success',
        text: `Reset code sent to ${formData.email.trim()}. Enter the code and your new password.`,
      })
    } catch (err) {
      setFeedback({ type: 'error', text: mapLoginError(err) })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResetConfirmSubmit = async (e) => {
    e.preventDefault()
    if (!code.trim() || newPassword.length < 8) {
      setFeedback({
        type: 'error',
        text: 'Enter the reset code and a new password (8+ characters).',
      })
      return
    }
    setIsSubmitting(true)
    setFeedback(null)
    try {
      await finishPasswordReset({
        email: formData.email,
        code,
        newPassword,
      })
      setMode('login')
      setCode('')
      setNewPassword('')
      setFeedback({
        type: 'success',
        text: 'Password updated! You can now sign in with your new password.',
      })
    } catch (err) {
      setFeedback({ type: 'error', text: mapLoginError(err) })
    } finally {
      setIsSubmitting(false)
    }
  }

  const feedbackBanner = feedback && (
    <div
      role="status"
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
        feedback.type === 'error'
          ? 'border-rose-200 bg-rose-50 text-rose-800'
          : feedback.type === 'success'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
            : 'border-sky-200 bg-sky-50 text-sky-800'
      }`}
    >
      {feedback.type === 'error' ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      ) : feedback.type === 'success' ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <span>{feedback.text}</span>
    </div>
  )

  if (mode === 'verify') {
    return (
      <form onSubmit={handleVerifySubmit} noValidate className="space-y-3.5">
        {feedbackBanner}
        <FormField
          id="login-verify-code"
          name="code"
          label="Email verification code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="6-digit code"
          icon={KeyRound}
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="wh-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Confirm Email</span>
        </button>
        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={async () => {
              try {
                await resendCode(formData.email)
                setFeedback({ type: 'success', text: 'Verification code resent.' })
              } catch (err) {
                setFeedback({ type: 'error', text: mapLoginError(err) })
              }
            }}
            className="inline-flex items-center gap-1 font-semibold text-[#1d4ed8]"
          >
            <RefreshCw className="h-3 w-3" />
            Resend code
          </button>
          <button
            type="button"
            onClick={() => setMode('login')}
            className="text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]"
          >
            Back to Sign In
          </button>
        </div>
      </form>
    )
  }

  if (mode === 'forgot') {
    return (
      <form onSubmit={handleForgotSubmit} noValidate className="space-y-3.5">
        {feedbackBanner}
        <FormField
          id="forgot-email"
          name="email"
          type="email"
          label="Account email address"
          value={formData.email}
          onChange={handleChange}
          placeholder="you@example.com"
          icon={Mail}
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="wh-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Send reset code</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('login')
            setFeedback(null)
          }}
          className="w-full text-center text-xs font-medium text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]"
        >
          Back to Sign In
        </button>
      </form>
    )
  }

  if (mode === 'resetConfirm') {
    return (
      <form onSubmit={handleResetConfirmSubmit} noValidate className="space-y-3.5">
        {feedbackBanner}
        <FormField
          id="reset-code"
          name="code"
          label="Reset code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Enter 6-digit code"
          icon={KeyRound}
        />
        <FormField
          id="reset-new-password"
          name="newPassword"
          type="password"
          label="New password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Min. 8 chars (Aa1!)"
          icon={Lock}
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="wh-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
        >
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Update password</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('login')}
          className="w-full text-center text-xs font-medium text-[var(--wh-ink-muted)] hover:text-[var(--wh-ink-primary)]"
        >
          Back to Sign In
        </button>
      </form>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
      {!isLoading &&
        !isSubmitting &&
        hasCognitoUser &&
        !isAuthenticated &&
        (authState === AUTH_STATES.PROFILE_MISSING ||
          authState === AUTH_STATES.PROFILE_ERROR) && (
        <div
          role="status"
          className={`space-y-2 rounded-xl border px-3.5 py-3 text-xs ${
            authState === AUTH_STATES.PROFILE_MISSING
              ? 'border-sky-200 bg-sky-50 text-sky-950'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <p className="font-semibold">
            {authState === AUTH_STATES.PROFILE_MISSING
              ? 'Account setup incomplete'
              : 'Temporary connection issue'}
          </p>
          <p className="leading-relaxed">
            {sessionError ||
              (authState === AUTH_STATES.PROFILE_MISSING
                ? 'Your Cognito account is verified, but your Blanket Run profile record has not been initialized yet.'
                : 'Your session is active, but we could not reach the profile service. Please retry.')}
          </p>
          <div className="flex flex-wrap gap-2 pt-0.5">
            <button
              type="button"
              onClick={
                authState === AUTH_STATES.PROFILE_MISSING
                  ? refreshProfile
                  : reloadSession
              }
              className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-900 ring-1 ring-slate-300 hover:bg-slate-50"
            >
              {authState === AUTH_STATES.PROFILE_MISSING
                ? 'Initialize profile'
                : 'Retry connection'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800"
            >
              Sign out &amp; switch account
            </button>
          </div>
        </div>
      )}
      {feedbackBanner}

      <FormField
        id="login-email"
        name="email"
        type="email"
        label={selectedRole === 'ngo' ? 'Official email address' : 'Email address'}
        value={formData.email}
        onChange={handleChange}
        placeholder={
          selectedRole === 'ngo' ? 'contact@shelter.org' : 'you@example.com'
        }
        autoComplete="email"
        icon={Mail}
        error={errors.email}
      />

      <FormField
        id="login-password"
        name="password"
        type="password"
        label="Password"
        value={formData.password}
        onChange={handleChange}
        placeholder="Enter your password"
        autoComplete="current-password"
        icon={Lock}
        error={errors.password}
      />

      <div className="flex items-center justify-between pt-0.5">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600 select-none">
          <input
            type="checkbox"
            name="rememberMe"
            checked={formData.rememberMe}
            onChange={handleChange}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          Remember me
        </label>

        <button
          type="button"
          onClick={() => {
            setFeedback(null)
            setMode('forgot')
          }}
          className="text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700"
        >
          Forgot password?
        </button>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="wh-btn-primary flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-blue-600/35 active:scale-[0.99] disabled:opacity-60"
      >
        {isSubmitting ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ArrowRight className="h-4 w-4" />
        )}
        <span>
          {isSubmitting ? 'Signing in...' : `Sign in as ${roleMeta.label}`}
        </span>
      </button>

      <p className="pt-1 text-center text-xs text-[var(--wh-ink-secondary)]">
        New to Blanket Run?{' '}
        <Link
          to="/signup"
          className="font-semibold text-[#1d4ed8] transition-colors hover:text-[#1e40af]"
        >
          Create a {roleMeta.label} account
        </Link>
      </p>
    </form>
  )
}
