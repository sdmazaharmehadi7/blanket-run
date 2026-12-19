import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  HandHeart,
  Loader2,
  Package,
  Plus,
  Truck,
} from 'lucide-react'
import { fetchMyAllocations } from '../../api/allocationsApi'
import { fetchDonorDonations } from '../../api/donationsApi'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import { DonationForm } from '../../components/donations/DonationForm'
import { DonorLifecyclePanel } from '../../components/donations/DonorLifecyclePanel'

export function DonorDashboard() {
  const { profile } = useAuth()
  const [donations, setDonations] = useState([])
  const [allocations, setAllocations] = useState([])
  const [stats, setStats] = useState({
    total: 0,
    available: 0,
    allocated: 0,
    completed: 0,
  })
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [showCreate, setShowCreate] = useState(false)

  const refresh = async () => {
    setIsLoading(true)
    setError('')
    try {
      const [donData, allocData] = await Promise.all([
        fetchDonorDonations({ limit: 10 }),
        fetchMyAllocations().catch(() => ({ allocations: [] })),
      ])
      setDonations(donData.donations || [])
      if (donData.stats) setStats(donData.stats)
      setAllocations(allocData.allocations || [])
    } catch (err) {
      setError(err?.message || 'Unable to load donor overview.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([
      fetchDonorDonations({ limit: 10 }),
      fetchMyAllocations().catch(() => ({ allocations: [] })),
    ])
      .then(([donData, allocData]) => {
        if (!active) return
        setDonations(donData.donations || [])
        if (donData.stats) setStats(donData.stats)
        setAllocations(allocData.allocations || [])
        setError('')
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'Unable to load donor overview.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const statCards = [
    { label: 'Total Donations', value: stats.total, icon: Package },
    { label: 'Available', value: stats.available, icon: HandHeart },
    { label: 'Allocated', value: stats.allocated, icon: Truck },
    { label: 'Completed', value: stats.completed, icon: CheckCircle2 },
  ]

  return (
    <DashboardShell
      title={`Welcome, ${profile?.fullName || 'Donor'}`}
      subtitle="Manage your winter-essential donations and track their availability."
    >
      {/* Stats Overview */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon
          return (
            <div
              key={card.label}
              data-snow
              className="wh-glass-card rounded-2xl p-4 sm:p-5"
            >
              <div className="flex items-center justify-between">
                <span className="font-winter-mono text-[10.5px] font-semibold tracking-wider text-[var(--wh-ink-muted)] uppercase">
                  {card.label}
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#eff6ff] text-[#1d4ed8]">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="font-winter-display mt-2 text-2xl font-black text-[var(--wh-ink-primary)] sm:text-3xl">
                {isLoading ? '—' : card.value}
              </div>
            </div>
          )
        })}
      </div>

      {/* Actions */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="wh-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          {showCreate ? 'Close form' : 'Create donation'}
        </button>
        <Link
          to="/donor/donations"
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-4 py-2.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
        >
          <Package className="h-4 w-4 text-[#1d4ed8]" />
          View all donations
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </span>
          <button
            type="button"
            onClick={refresh}
            className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-900 ring-1 ring-rose-300 hover:bg-rose-100"
          >
            Retry
          </button>
        </div>
      )}

      {showCreate && (
        <div
          data-snow
          className="wh-glass-strong mb-6 rounded-2xl p-6"
        >
          <h2 className="font-winter-display mb-4 text-lg font-extrabold text-[var(--wh-ink-primary)]">
            Create Winter Donation
          </h2>
          <DonationForm
            profile={profile}
            onCancel={() => setShowCreate(false)}
            onSuccess={() => {
              setShowCreate(false)
              refresh()
            }}
          />
        </div>
      )}

      {/* Recent Donation Activity */}
      <div data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
            Recent Donation Activity
          </h2>
          <Link
            to="/donor/donations"
            className="font-winter-mono text-[11px] font-semibold text-[#1d4ed8] uppercase hover:underline"
          >
            Manage all
          </Link>
        </div>

        {isLoading ? (
          <div className="flex items-center gap-2 text-sm text-[var(--wh-ink-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
            <span>Loading recent activity...</span>
          </div>
        ) : donations.length === 0 ? (
          <p className="text-xs text-[var(--wh-ink-secondary)]">
            No donations recorded yet. Click &ldquo;Create donation&rdquo; to
            list winter essentials.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--wh-border-ice)]">
            {donations.map((item) => (
              <li
                key={item.donationId}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--wh-ink-primary)]">
                    {item.title}
                  </p>
                  <p className="text-[var(--wh-ink-secondary)]">
                    {item.category} · {item.quantity} {item.unit} · {item.city}
                  </p>
                </div>
                <span className="font-winter-mono rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-semibold text-[#1d4ed8] uppercase">
                  {item.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <DonorLifecyclePanel
        donations={donations}
        allocations={allocations}
        loading={isLoading}
        onChanged={refresh}
      />
    </DashboardShell>
  )
}
