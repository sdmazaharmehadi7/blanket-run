import { useQuery } from '@tanstack/react-query'
import { AlertCircle } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { fetchMyAllocations } from '../../api/allocationsApi'
import { fetchDonorDonations } from '../../api/donationsApi'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import { DonorLifecyclePanel } from '../../components/donations/DonorLifecyclePanel'
import { LoadingState } from '../../components/ui/UiPrimitives'
import { CACHE_POLICIES, queryKeys } from '../../query/queryClient'
import { useAuthCacheScope } from '../../query/useQueryScope'

export function DonorTrackingPage() {
  const { userId, enabled } = useAuthCacheScope()
  const [searchParams] = useSearchParams()
  const initialDonationId = searchParams.get('donationId') || ''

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
  const allocations = allocQuery.data?.allocations || []
  const isLoading = (donQuery.isPending && !donQuery.data) || (allocQuery.isPending && !allocQuery.data)
  const error = donQuery.error?.message || allocQuery.error?.message || ''

  const refresh = () => Promise.all([donQuery.refetch(), allocQuery.refetch()])

  return (
    <DashboardShell
      title="Donation Tracking & Handover"
      subtitle="Monitor NGO acceptances, assigned volunteers, pickup schedules, single-use OTPs, and delivery milestones."
    >
      {error && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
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

      {isLoading ? (
        <LoadingState message="Loading donation lifecycle status..." />
      ) : (
        <DonorLifecyclePanel
          key={initialDonationId || 'default'}
          donations={donations}
          allocations={allocations}
          loading={isLoading}
          initialDonationId={initialDonationId}
          onChanged={refresh}
        />
      )}
    </DashboardShell>
  )
}
