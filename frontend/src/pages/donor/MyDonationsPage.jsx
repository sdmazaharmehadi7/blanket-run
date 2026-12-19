import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Ban,
  Edit3,
  Eye,
  Loader2,
  MapPin,
  Package,
  Plus,
  X,
} from 'lucide-react'
import { fetchDonationTracking } from '../../api/allocationsApi'
import { cancelDonation, fetchDonorDonations } from '../../api/donationsApi'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import { DonationForm } from '../../components/donations/DonationForm'
import { DonationTrackingTimeline } from '../../components/donations/DonationTrackingTimeline'

function statusBadge(status) {
  if (status === 'AVAILABLE') return 'bg-emerald-100 text-emerald-800'
  if (status === 'ALLOCATED') return 'bg-sky-100 text-sky-800'
  if (status === 'COMPLETED') return 'bg-indigo-100 text-indigo-800'
  return 'bg-slate-200 text-slate-700'
}

export function MyDonationsPage({ initialCreate = false }) {
  const { profile } = useAuth()
  const [donations, setDonations] = useState([])
  const [nextToken, setNextToken] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')

  const [showCreate, setShowCreate] = useState(initialCreate)
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)
  const [trackingModal, setTrackingModal] = useState(null)
  const [trackingLoading, setTrackingLoading] = useState(false)

  const reload = async () => {
    setIsLoading(true)
    setError('')
    try {
      const data = await fetchDonorDonations({ limit: 10 })
      setDonations(data.donations || [])
      setNextToken(data.nextToken || null)
    } catch (err) {
      setError(err?.message || 'Unable to load donations.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchDonorDonations({ limit: 10 })
      .then((data) => {
        if (!active) return
        setDonations(data.donations || [])
        setNextToken(data.nextToken || null)
        setError('')
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'Unable to load donations.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleLoadMore = async () => {
    if (!nextToken || isLoadingMore) return
    setIsLoadingMore(true)
    try {
      const data = await fetchDonorDonations({ limit: 10, nextToken })
      setDonations((prev) => [...prev, ...(data.donations || [])])
      setNextToken(data.nextToken || null)
    } catch (err) {
      setError(err?.message || 'Unable to load more donations.')
    } finally {
      setIsLoadingMore(false)
    }
  }

  const handleCancelDonation = async (item) => {
    setBusyId(item.donationId)
    setError('')
    try {
      const updated = await cancelDonation(item.donationId)
      setDonations((prev) =>
        prev.map((d) => (d.donationId === updated.donationId ? updated : d)),
      )
      if (viewing?.donationId === updated.donationId) setViewing(updated)
    } catch (err) {
      setError(err?.message || 'Unable to cancel donation.')
    } finally {
      setBusyId('')
    }
  }

  return (
    <DashboardShell
      title="My Donations"
      subtitle="Create, inspect, edit, or cancel your winter-relief donations."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => {
            setEditing(null)
            setShowCreate((prev) => !prev)
          }}
          className="wh-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          {showCreate ? 'Close form' : 'New donation'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {(showCreate || editing) && (
        <div
          data-snow
          className="wh-glass-strong mb-6 rounded-2xl p-6"
        >
          <h2 className="font-winter-display mb-4 text-lg font-extrabold text-[var(--wh-ink-primary)]">
            {editing ? `Edit: ${editing.title}` : 'Create Winter Donation'}
          </h2>
          <DonationForm
            key={editing?.donationId || 'create'}
            initialDonation={editing}
            profile={profile}
            onCancel={() => {
              setShowCreate(false)
              setEditing(null)
            }}
            onSuccess={() => {
              setShowCreate(false)
              setEditing(null)
              reload()
            }}
          />
        </div>
      )}

      {isLoading ? (
        <div
          data-snow
          className="wh-glass-card flex items-center gap-3 rounded-2xl p-6 text-sm text-[var(--wh-ink-secondary)]"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          <span>Loading your donations...</span>
        </div>
      ) : donations.length === 0 ? (
        <div
          data-snow
          className="wh-glass-card rounded-2xl p-8 text-center"
        >
          <Package className="mx-auto h-8 w-8 text-[#1d4ed8]" />
          <h2 className="font-winter-display mt-3 text-base font-extrabold text-[var(--wh-ink-primary)]">
            No donations listed yet
          </h2>
          <p className="mt-1 text-xs text-[var(--wh-ink-secondary)]">
            Create your first blanket, jacket, or winter clothing donation to
            get started.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {donations.map((item) => {
            const isAvailable = item.status === 'AVAILABLE'
            const isBusy = busyId === item.donationId
            return (
              <div
                key={item.donationId}
                data-snow
                className="wh-glass-strong flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 sm:p-5"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-winter-mono rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1d4ed8] uppercase">
                      {item.category}
                    </span>
                    <span
                      className={`font-winter-mono rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${statusBadge(item.status)}`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <h3 className="font-winter-display truncate text-base font-extrabold text-[var(--wh-ink-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[var(--wh-ink-secondary)]">
                    {item.quantity} {item.unit} · {item.condition} ·{' '}
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-[#1d4ed8]" />
                      {item.city}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewing(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-3 py-1.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setTrackingLoading(true)
                      setTrackingModal({ loading: true })
                      try {
                        const data = await fetchDonationTracking(item.donationId)
                        setTrackingModal(data)
                      } catch (err) {
                        setError(err?.message || 'Unable to load tracking timeline.')
                        setTrackingModal(null)
                      } finally {
                        setTrackingLoading(false)
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/85 px-3 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-100"
                  >
                    Track
                  </button>
                  {isAvailable && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreate(false)
                          setEditing(item)
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/85 px-3 py-1.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleCancelDonation(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-60"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Ban className="h-3.5 w-3.5" />
                        )}
                        Cancel
                      </button>
                    </>
                  )}
                </div>
              </div>
            )
          })}

          {nextToken && (
            <div className="pt-2 text-center">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={handleLoadMore}
                className="wh-glass-card font-winter-mono inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs font-semibold text-[var(--wh-ink-primary)] uppercase hover:bg-white/80 disabled:opacity-60"
              >
                {isLoadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Load more
              </button>
            </div>
          )}
        </div>
      )}

      {/* Detail Modal */}
      {viewing && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="wh-glass-strong max-w-lg w-full rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-winter-mono text-[10px] font-semibold text-[#1d4ed8] uppercase">
                  {viewing.category} · {viewing.status}
                </span>
                <h2 className="font-winter-display mt-1 text-xl font-extrabold text-[var(--wh-ink-primary)]">
                  {viewing.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewing(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white/80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--wh-ink-secondary)]">
              {viewing.description}
            </p>
            {Array.isArray(viewing.photoUrls) && viewing.photoUrls.length > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {viewing.photoUrls.map((url, idx) => (
                  <img
                    key={`${viewing.donationId}-photo-${idx}`}
                    src={url}
                    alt={`${viewing.title} ${idx + 1}`}
                    className="h-20 w-full rounded-xl border border-[var(--wh-border-ice)] object-cover"
                  />
                ))}
              </div>
            )}
            <dl className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-2.5">
                <dt className="font-winter-mono text-[10px] text-[var(--wh-ink-muted)] uppercase">
                  Quantity
                </dt>
                <dd className="mt-0.5 font-semibold">
                  {viewing.quantity} {viewing.unit} (Available:{' '}
                  {viewing.quantityAvailable})
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-2.5">
                <dt className="font-winter-mono text-[10px] text-[var(--wh-ink-muted)] uppercase">
                  Condition
                </dt>
                <dd className="mt-0.5 font-semibold">{viewing.condition}</dd>
              </div>
              <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-2.5">
                <dt className="font-winter-mono text-[10px] text-[var(--wh-ink-muted)] uppercase">
                  Pickup Location
                </dt>
                <dd className="mt-0.5 font-semibold">
                  {viewing.pickupAddress}, {viewing.city}
                </dd>
              </div>
              <div className="rounded-xl border border-[var(--wh-border-ice)] bg-white/70 p-2.5">
                <dt className="font-winter-mono text-[10px] text-[var(--wh-ink-muted)] uppercase">
                  Availability
                </dt>
                <dd className="mt-0.5 font-semibold">
                  {viewing.pickupAvailability}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      )}
      {/* Tracking Modal */}
      {trackingModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-xs">
          <div className="wh-glass-strong max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-winter-display text-lg font-extrabold text-[var(--wh-ink-primary)]">
                Donation Lifecycle Tracking
              </h2>
              <button
                type="button"
                onClick={() => setTrackingModal(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-white/80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {trackingLoading ? (
              <div className="flex items-center gap-2 py-6 text-xs text-[var(--wh-ink-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
                Loading timeline...
              </div>
            ) : (
              <DonationTrackingTimeline tracking={trackingModal} />
            )}
          </div>
        </div>
      )}
    </DashboardShell>
  )
}
