import { useState } from 'react'
import { CheckCircle2, Loader2, PackageCheck, X } from 'lucide-react'

export function AcceptDonationModal({
  donation,
  matchedRequirementId = '',
  requirements = [],
  onClose,
  onSubmit,
  busy = false,
}) {
  const maxQty = Math.max(1, Number(donation?.quantityAvailable ?? 1))
  const [quantity, setQuantity] = useState(String(maxQty))
  const activeRequirements = requirements.filter(
    (r) => r.status === 'ACTIVE' && Number(r.remainingQuantity || 0) > 0,
  )
  const matchingReqs = activeRequirements.filter(
    (r) => !donation?.category || r.category === donation.category,
  )
  const suggestedReqId =
    matchedRequirementId ||
    (matchingReqs.length === 1 ? matchingReqs[0].requirementId : '')
  const [requirementId, setRequirementId] = useState(suggestedReqId)
  const [message, setMessage] = useState(
    'We will coordinate pickup promptly and distribute these supplies to families in our shelter.',
  )
  const [localError, setLocalError] = useState('')
  const [clientRequestId] = useState(
    () => `ngoacc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  )

  if (!donation) return null

  const selectedReq = activeRequirements.find((r) => r.requirementId === requirementId)

  const handleSubmit = async (e) => {
    e.preventDefault()
    const numQty = Number(quantity)
    if (!Number.isInteger(numQty) || numQty < 1 || numQty > maxQty) {
      setLocalError(`Enter a whole quantity between 1 and ${maxQty}.`)
      return
    }
    if (selectedReq && numQty > Number(selectedReq.remainingQuantity)) {
      setLocalError(
        `Linked requirement only needs ${selectedReq.remainingQuantity} more ${donation.unit || 'units'}. Reduce quantity or unlink the requirement.`,
      )
      return
    }
    if (message.trim().length < 3) {
      setLocalError('Please provide a short note (at least 3 characters).')
      return
    }
    setLocalError('')
    await onSubmit(donation.donationId, {
      requestedQuantity: numQty,
      requirementId,
      message: message.trim(),
      clientRequestId,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="accept-donation-title"
    >
      <div className="wh-glass-strong max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl p-4 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-[#1d4ed8]">
              <PackageCheck className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="accept-donation-title"
                className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]"
              >
                Accept Donation Atomically
              </h3>
              <p className="text-xs text-[var(--wh-ink-secondary)]">
                {donation.title} · {maxQty} {donation.unit || 'pieces'} available in {donation.city}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            aria-label="Close accept dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {localError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {localError}
            </div>
          )}

          <div>
            <label
              htmlFor="accept-qty"
              className="font-winter-mono mb-1 block text-[11px] font-semibold text-[var(--wh-ink-primary)] uppercase"
            >
              Quantity to Accept ({donation.unit || 'pieces'})
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="accept-qty"
                type="number"
                min={1}
                max={maxQty}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
                className="w-28 rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-sm font-semibold sm:w-32"
              />
              <button
                type="button"
                onClick={() => setQuantity(String(maxQty))}
                className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-[#1d4ed8] hover:bg-blue-100"
              >
                Full ({maxQty})
              </button>
              {maxQty > 1 && (
                <button
                  type="button"
                  onClick={() => setQuantity(String(Math.max(1, Math.floor(maxQty / 2))))}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Half ({Math.max(1, Math.floor(maxQty / 2))})
                </button>
              )}
            </div>
          </div>

          {activeRequirements.length > 0 && (
            <div>
              <label
                htmlFor="accept-req"
                className="font-winter-mono mb-1 block text-[11px] font-semibold text-[var(--wh-ink-primary)] uppercase"
              >
                Link to Active Requirement (Optional)
              </label>
              <select
                id="accept-req"
                value={requirementId}
                onChange={(e) => setRequirementId(e.target.value)}
                className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs text-[var(--wh-ink-primary)]"
              >
                <option value="">General shelter stock (no specific requirement)</option>
                {activeRequirements.map((r) => (
                  <option key={r.requirementId} value={r.requirementId}>
                    [{r.urgency}] {r.itemName} ({r.remainingQuantity} {donation.unit || 'units'} remaining)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="accept-note"
              className="font-winter-mono mb-1 block text-[11px] font-semibold text-[var(--wh-ink-primary)] uppercase"
            >
              Acceptance &amp; Distribution Note
            </label>
            <textarea
              id="accept-note"
              rows={2}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={500}
              required
              className="w-full rounded-xl border border-[var(--wh-border-ice)] bg-white px-3 py-2 text-xs text-[var(--wh-ink-primary)]"
            />
          </div>

          <p className="rounded-xl bg-emerald-50/80 px-3 py-2 text-[11px] text-emerald-900">
            Immediate atomic reservation: once accepted, the quantity is reserved for your shelter right away and donor pickup details become available in Accepted Donations.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              Confirm &amp; Accept Donation
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
