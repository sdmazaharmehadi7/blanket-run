import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertCircle, ArrowRight, CheckCircle2, Info, Lock, Mail } from 'lucide-react'
import { FormField } from './FormField'
import { getRoleMeta } from '../../utils/roles'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function LoginForm({ selectedRole }) {
  const roleMeta = getRoleMeta(selectedRole)

  const [formData, setFormData] = useState({
    email: '',
    password: '',
    rememberMe: false,
  })
  const [errors, setErrors] = useState({})
  const [feedback, setFeedback] = useState(null)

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
    } else if (formData.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.'
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!validate()) {
      setFeedback({
        type: 'error',
        text: 'Please fix the highlighted fields before signing in.',
      })
      return
    }

    setFeedback({
      type: 'success',
      text: `Frontend validation passed for ${roleMeta.label} (${formData.email.trim()}). Backend authentication is not connected yet.`,
    })
  }

  const handleForgotPassword = () => {
    setFeedback({
      type: 'info',
      text: 'Password recovery will be available once backend authentication is connected.',
    })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
      {/* Feedback Banner */}
      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium ${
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
      )}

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
          onClick={handleForgotPassword}
          className="text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700"
        >
          Forgot password?
        </button>
      </div>

      <button
        type="submit"
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900/20 active:scale-[0.99]"
      >
        <span>Sign in as {roleMeta.label}</span>
        <ArrowRight className="h-4 w-4" />
      </button>

      <p className="pt-2 text-center text-xs text-slate-500">
        New to Blanket Run?{' '}
        <Link
          to="/signup"
          className="font-semibold text-blue-600 transition-colors hover:text-blue-700"
        >
          Create a {roleMeta.label} account
        </Link>
      </p>
    </form>
  )
}
