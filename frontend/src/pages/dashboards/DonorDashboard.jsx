import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  HandHeart,
  MapPin,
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
import {
  EmptyState,
  ErrorState,
  InformationCard,
  LoadingState,
  MetricStatCard,
  SectionHeader,
  StatusBadge,
} from '../../components/ui/UiPrimitives'
import { invalidateAfterDonationChange } from '../../query/cacheInvalidation'
import { CACHE_POLICIES, queryKeys } from '../../query/queryClient'
import { useAuthCacheScope } from '../../query/useQueryScope'

export function DonorDashboard() {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const { userId, enabled } = useAuthCacheScope()
  const [showCreate, setShowCreate] = useState(false)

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

  const donations = donQuery.data?.donations || []
  const stats = donQuery.data?.stats || {
    total: 0,
    available: 0,
    allocated: 0,
    completed: 0,
  }
  const allocations = allocQuery.data?.allocations || []
  const isLoading = (donQuery.isPending && !donQuery.data) || (allocQuery.isPending && !allocQuery.data)
  const error =
    donQuery.error?.message || allocQuery.error?.message || ''

  const refresh = () =>
    Promise.all([donQuery.refetch(), allocQuery.refetch()])

  const statCards = [
    {
      label: 'Total Donations',
      value: stats.total,
      icon: Package,
      helper: 'All submitted listings',
      valueClass: 'text-[var(--wh-ink-primary)]',
    },
    {
      label: 'Available',
      value: stats.available,
      icon: HandHeart,
      helper: 'Ready for NGO match',
      valueClass: 'text-[#1d4ed8]',
    },
    {
      label: 'Allocated',
      value: stats.allocated,
      icon: Truck,
      helper: 'Accepted & in progress',
      valueClass: 'text-amber-700',
    },
    {
      label: 'Completed',
      value: stats.completed,
      icon: CheckCircle2,
      helper: 'Confirmed shelter deliveries',
      valueClass: 'text-emerald-700',
    },
  ]

  return (
    <DashboardShell
      title={`Welcome, ${profile?.fullName || 'Donor'}`}
      subtitle="Manage your winter-essential donations and track their availability."
    >
      {/* Stats Overview */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {statCards.map((card) => (
          <MetricStatCard
            key={card.label}
            label={card.label}
            value={card.value}
            helper={card.helper}
            icon={card.icon}
            valueClassName={card.valueClass}
            loading={isLoading}
          />
        ))}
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
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-4 py-2.5 text-xs font-semibold text-[var(--wh-ink-primary)] hover:bg-white"
        >
          <Package className="h-4 w-4 text-[#1d4ed8]" />
          View all donations
        </Link>
        <Link
          to="/donor/tracking"
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-4 py-2.5 text-xs font-semibold text-[#1d4ed8] hover:bg-white"
        >
          <Truck className="h-4 w-4" />
          Live tracking
        </Link>
      </div>

      <div className="mb-5">
        <ErrorState message={error} onRetry={refresh} />
      </div>

      {showCreate && (
        <InformationCard className="mb-6">
          <SectionHeader
            icon={Plus}
            title="Create Winter Donation"
            subtitle="List winter essentials so verified shelters nearby can accept full or partial quantities."
          />
          <div className="mt-4">
            <DonationForm
              profile={profile}
              onCancel={() => setShowCreate(false)}
              onSuccess={() => {
                setShowCreate(false)
                invalidateAfterDonationChange(qc, userId)
              }}
            />
          </div>
        </InformationCard>
      )}

      {/* Recent Donation Activity */}
      <InformationCard className="space-y-4">
        <SectionHeader
          icon={Package}
          title="Recent Donation Activity"
          subtitle="Clear breakdown of donated, available, allocated, and delivered units per listing."
          action={
            <Link
              to="/donor/donations"
              className="font-winter-mono rounded-xl border border-[var(--wh-border-ice)] bg-white/90 px-3 py-1.5 text-[11px] font-semibold text-[#1d4ed8] uppercase hover:bg-white"
            >
              Manage all →
            </Link>
          }
        />

        {isLoading ? (
          <LoadingState message="Loading recent activity..." />
        ) : donations.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No donations recorded yet"
            description="Create a winter donation to connect supplies directly with verified shelters."
            action={
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                Create donation
              </button>
            }
          />
        ) : (
          <div
            tabIndex={0}
            role="region"
            aria-label="Recent donations list"
            className="wh-scrollable-list wh-thin-scrollbar space-y-3"
          >
            {donations.map((item) => (
              <div
                key={item.donationId}
                className="rounded-xl border border-[var(--wh-border-ice)] bg-white/90 p-4 transition-colors hover:bg-white"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                        {item.category}
                      </span>
                      <StatusBadge status={item.status} />
                    </div>
                    <h3 className="text-sm font-extrabold text-[var(--wh-ink-primary)]">
                      {item.title}
                    </h3>
                    <p className="flex flex-wrap items-center gap-2 text-xs text-[var(--wh-ink-secondary)]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-[#1d4ed8]" />
                        {item.city}
                      </span>
                      {item.createdAt && (
                        <span>· Listed {new Date(item.createdAt).toLocaleDateString()}</span>
                      )}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-center">
                    <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5">
                      <div className="font-winter-mono text-[9.5px] text-slate-500 uppercase">Donated</div>
                      <div className="text-xs font-bold text-[var(--wh-ink-primary)]">
                        {item.quantity} {item.unit}
                      </div>
                    </div>
                    <div className="rounded-lg border border-blue-200/70 bg-blue-50/70 px-2.5 py-1.5">
                      <div className="font-winter-mono text-[9.5px] text-[#1d4ed8] uppercase">Available</div>
                      <div className="text-xs font-bold text-[#1d4ed8]">
                        {item.quantityAvailable ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-200/70 bg-amber-50/70 px-2.5 py-1.5">
                      <div className="font-winter-mono text-[9.5px] text-amber-700 uppercase">Allocated</div>
                      <div className="text-xs font-bold text-amber-800">
                        {item.quantityAllocated ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/70 px-2.5 py-1.5">
                      <div className="font-winter-mono text-[9.5px] text-emerald-700 uppercase">Delivered</div>
                      <div className="text-xs font-bold text-emerald-800">
                        {item.quantityDelivered ?? 0}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </InformationCard>

      <DonorLifecyclePanel
        donations={donations}
        allocations={allocations}
        loading={isLoading}
        onChanged={refresh}
      />
    </DashboardShell>
  )
}
