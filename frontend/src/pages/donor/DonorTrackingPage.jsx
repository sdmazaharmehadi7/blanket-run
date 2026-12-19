import { useEffect, useState } from 'react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { fetchMyAllocations } from '../../api/allocationsApi'
import { fetchDonorDonations } from '../../api/donationsApi'
import { DashboardShell } from '../../components/dashboard/DashboardShell'
import { DonorLifecyclePanel } from '../../components/donations/DonorLifecyclePanel'

export function DonorTrackingPage() {
  const [donations, setDonations] = useState([])
  const [allocations, setAllocations] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')

  const refresh = async () => {
    setIsLoading(true)
    setError('')
    try {
      const [donData, allocData] = await Promise.all([
        fetchDonorDonations({ limit: 20 }),
        fetchMyAllocations(),
      ])
      setDonations(donData.donations || [])
      setAllocations(allocData.allocations || [])
    } catch (err) {
      setError(err?.message || 'Unable to load donation tracking.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    Promise.all([fetchDonorDonations({ limit: 20 }), fetchMyAllocations()])
      .then(([donData, allocData]) => {
        if (!active) return
        setDonations(donData.donations || [])
        setAllocations(allocData.allocations || [])
      })
      .catch((err) => {
        if (!active) return
        setError(err?.message || 'Unable to load donation tracking.')
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <DashboardShell
      title="Donation Tracking & Handover"
      subtitle="Monitor NGO acceptances, assigned volunteers, pickup schedules, single-use OTPs, and delivery milestones."
    >
      {error && (
        <div
          role="alert"
          className="mb-5 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex items-center gap-2 py-8 text-xs text-[var(--wh-ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          Loading donation lifecycle status...
        </div>
      ) : (
        <DonorLifecyclePanel
          donations={donations}
          allocations={allocations}
          loading={isLoading}
          onChanged={refresh}
        />
      )}
    </DashboardShell>
  )
}
