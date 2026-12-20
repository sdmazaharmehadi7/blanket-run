import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  Ban,
  Building2,
  Calendar,
  Edit3,
  Eye,
  Loader2,
  MapPin,
  Package,
  Plus,
  Truck,
  X,
} from 'lucide-react'
import { fetchMyAllocations } from '../../api/allocationsApi'
import { cancelDonation, fetchDonorDonations } from '../../api/donationsApi'
import { useAuth } from '../../auth/useAuth'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import { DonationForm } from '../../components/donations/DonationForm'
import {
  DataField,
  EmptyState,
  ErrorState,
  InformationCard,
  LoadingState,
  SectionHeader,
  StatusBadge,
} from '../../components/ui/UiPrimitives'
import { invalidateAfterDonationChange } from '../../query/cacheInvalidation'
import { CACHE_POLICIES, queryKeys } from '../../query/queryClient'
import { useAuthCacheScope } from '../../query/useQueryScope'

export function MyDonationsPage({ initialCreate = false }) {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const { userId, enabled } = useAuthCacheScope()

  const [extraDonations, setExtraDonations] = useState([])
  const [extraToken, setExtraToken] = useState(undefined)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [actionError, setActionError] = useState('')
  const [busyId, setBusyId] = useState('')

  const [showCreate, setShowCreate] = useState(initialCreate)
  const [editing, setEditing] = useState(null)
  const [viewing, setViewing] = useState(null)

  const donQuery = useQuery({
    queryKey: queryKeys.donorDonations(userId, { limit: 20 }),
    queryFn: () => fetchDonorDonations({ limit: 20 }),
    enabled,
    staleTime: CACHE_POLICIES.MEDIUM,
  })

  const allocQuery = useQuery({
    queryKey: queryKeys.donorAllocations(userId),
    queryFn: () => fetchMyAllocations(),
    enabled,
    staleTime: CACHE_POLICIES.OPERATIONAL,
  })

  const baseDonations = donQuery.data?.donations || []
  const donations = extraDonations.length > 0 ? [...baseDonations, ...extraDonations] : baseDonations
  const nextToken = extraToken !== undefined ? extraToken : (donQuery.data?.nextToken || null)
  const allocations = allocQuery.data?.allocations || []
  const isLoading = donQuery.isPending && !donQuery.data
  const error = actionError || (donQuery.error?.message || '')

  const reload = async () => {
    setActionError('')
    setExtraDonations([])
    setExtraToken(undefined)
    await Promise.all([donQuery.refetch(), allocQuery.refetch()])
  }

  const handleLoadMore = async () => {
    if (!nextToken || isLoadingMore) return
    setIsLoadingMore(true)
    try {
      const data = await fetchDonorDonations({ limit: 20, nextToken })
      setExtraDonations((prev) => [...prev, ...(data.donations || [])])
      setExtraToken(data.nextToken || null)
    } catch (err) {
      setActionError(err?.message || 'Unable to load more donations.')
    } finally {
      setIsLoadingMore(false)
    }
  }

  const handleCancelDonation = async (item) => {
    setBusyId(item.donationId)
    setActionError('')
    try {
      const updated = await cancelDonation(item.donationId)
      setExtraDonations((prev) =>
        prev.map((d) => (d.donationId === updated.donationId ? updated : d)),
      )
      if (viewing?.donationId === updated.donationId) setViewing(updated)
      await invalidateAfterDonationChange(qc, userId, item.donationId)
    } catch (err) {
      setActionError(err?.message || 'Unable to cancel donation.')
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

      <div className="mb-4">
        <ErrorState message={error} onRetry={reload} />
      </div>

      {(showCreate || editing) && (
        <InformationCard className="mb-6">
          <SectionHeader
            icon={editing ? Edit3 : Plus}
            title={editing ? `Edit: ${editing.title}` : 'Create Winter Donation'}
            subtitle="Provide clear quantities, condition, and pickup timing for nearby shelters."
          />
          <div className="mt-4">
            <DonationForm
              key={editing?.donationId || 'create'}
              initialDonation={editing}
              profile={profile}
              onCancel={() => {
                setShowCreate(false)
                setEditing(null)
              }}
              onSuccess={() => {
                const editedId = editing?.donationId || ''
                setShowCreate(false)
                setEditing(null)
                invalidateAfterDonationChange(qc, userId, editedId)
              }}
            />
          </div>
        </InformationCard>
      )}

      {isLoading ? (
        <LoadingState message="Loading your donations..." />
      ) : donations.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No donations listed yet"
          description="Create your first blanket, jacket, or winter clothing donation to get started."
          action={
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              New donation
            </button>
          }
        />
      ) : (
        <>
          <div
            tabIndex={0}
            role="region"
            aria-label="Donor donations list"
            className="wh-scrollable-list wh-thin-scrollbar space-y-4"
          >
            {donations.map((item) => {
              const isAvailable = item.status === 'AVAILABLE'
              const isBusy = busyId === item.donationId
              const itemAllocs = allocations.filter(
                (a) => a.donationId === item.donationId && a.status !== 'REJECTED',
              )
              const ngoNames = [...new Set(itemAllocs.map((a) => a.ngoName).filter(Boolean))]
              return (
                <div
                  key={item.donationId}
                  data-snow
                  className="wh-glass-strong rounded-2xl p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-winter-mono rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                          {item.category}
                        </span>
                        <StatusBadge status={item.status} />
                        <span className="font-winter-mono text-[10.5px] text-[var(--wh-ink-muted)]">
                          {item.condition}
                        </span>
                      </div>
                      <h3 className="font-winter-display truncate text-base font-extrabold text-[var(--wh-ink-primary)]">
                        {item.title}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewing(item)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3 py-1.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Details
                      </button>
                      <Link
                        to={`/donor/tracking?donationId=${encodeURIComponent(item.donationId)}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-100"
                      >
                        <Truck className="h-3.5 w-3.5" />
                        View Tracking
                      </Link>
                      {isAvailable && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setShowCreate(false)
                              setEditing(item)
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3 py-1.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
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

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewing(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3 py-1.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Details
                    </button>
                    <Link
                      to={`/donor/tracking?donationId=${encodeURIComponent(item.donationId)}#donation-tracking-timeline`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-100"
                    >
                      <Truck className="h-3.5 w-3.5" />
                      View Tracking
                    </Link>
                    {isAvailable && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setShowCreate(false)
                            setEditing(item)
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3 py-1.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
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
          </div>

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
        </>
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
                  Quantities
                </dt>
                <dd className="mt-0.5 font-semibold">
                  {viewing.quantity} {viewing.unit} donated · {viewing.quantityAvailable ?? 0}{' '}
                  available · {viewing.quantityAllocated ?? 0} allocated ·{' '}
                  {viewing.quantityDelivered ?? 0} delivered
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
    </DashboardShell>
  )
}
