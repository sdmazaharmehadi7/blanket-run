import { useState } from 'react'
import {
  CheckCircle2,
  ClipboardList,
  Edit3,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  XCircle,
} from 'lucide-react'

const CATEGORIES = ['Blankets', 'Jackets', 'Sweaters', 'Winter Clothes', 'Other']
const CONDITIONS = ['New', 'Like New', 'Used - Good', 'Used - Fair']
const URGENCIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']

function urgencyStyle(u) {
  if (u === 'CRITICAL') return 'bg-rose-100 text-rose-800'
  if (u === 'HIGH') return 'bg-amber-100 text-amber-800'
  if (u === 'MEDIUM') return 'bg-blue-100 text-blue-800'
  return 'bg-slate-100 text-slate-700'
}

export function NgoRequirementsPanel({
  requirements = [],
  defaultCity = '',
  loading = false,
  busyId = '',
  onCreate,
  onUpdate,
  onCloseReq,
}) {
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState({
    category: 'Blankets',
    itemName: '',
    requiredQuantity: '10',
    minCondition: 'Used - Good',
    urgency: 'HIGH',
    requiredByDate: '',
    city: defaultCity || '',
    serviceRadiusKm: '25',
    pickupCapability: 'FULL_PICKUP',
    allowPartial: true,
    description: '',
  })

  const openCreate = () => {
    setEditingId('')
    setForm({
      category: 'Blankets',
      itemName: '',
      requiredQuantity: '10',
      minCondition: 'Used - Good',
      urgency: 'HIGH',
      requiredByDate: '',
      city: defaultCity || '',
      serviceRadiusKm: '25',
      pickupCapability: 'FULL_PICKUP',
      allowPartial: true,
      description: '',
    })
    setShowForm(true)
  }

  const openEdit = (req) => {
    setEditingId(req.requirementId)
    setForm({
      category: req.category || 'Blankets',
      itemName: req.itemName || '',
      requiredQuantity: String(req.requiredQuantity || 10),
      minCondition: req.minCondition || 'Used - Good',
      urgency: req.urgency || 'HIGH',
      requiredByDate: req.requiredByDate || '',
      city: req.city || defaultCity || '',
      serviceRadiusKm: String(req.serviceRadiusKm || 25),
      pickupCapability: req.pickupCapability || 'FULL_PICKUP',
      allowPartial: req.allowPartial !== false,
      description: req.description || '',
    })
    setShowForm(true)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const payload = {
      ...form,
      requiredQuantity: Number(form.requiredQuantity),
      serviceRadiusKm: Number(form.serviceRadiusKm),
    }
    const ok = editingId
      ? await onUpdate(editingId, payload)
      : await onCreate(payload)
    if (ok) {
      setShowForm(false)
      setEditingId('')
    }
  }

  return (
    <section data-snow className="wh-glass-strong rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-[#1d4ed8]" />
            <h2 className="font-winter-display text-base font-extrabold text-[var(--wh-ink-primary)]">
              My Shelter Requirements
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-[var(--wh-ink-secondary)]">
            Specify exact winter relief needs to guide intelligent donation matching and automatically track fulfillment.
          </p>
        </div>

        <button
          type="button"
          onClick={() => (showForm ? setShowForm(false) : openCreate())}
          className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          <Plus className="h-4 w-4" />
          {showForm ? 'Close Form' : 'New Requirement'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-blue-200 bg-white/95 p-4 sm:p-5 space-y-4"
        >
          <h3 className="font-winter-display text-sm font-extrabold text-[var(--wh-ink-primary)]">
            {editingId ? 'Edit Requirement' : 'Create Shelter Requirement'}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Category
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Item / Title
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={form.itemName}
                onChange={(e) => setForm({ ...form, itemName: e.target.value })}
                placeholder="e.g. Heavy wool blankets"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Required Quantity
              </label>
              <input
                type="number"
                min={1}
                max={50000}
                required
                value={form.requiredQuantity}
                onChange={(e) => setForm({ ...form, requiredQuantity: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Minimum Condition
              </label>
              <select
                value={form.minCondition}
                onChange={(e) => setForm({ ...form, minCondition: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Urgency Level
              </label>
              <select
                value={form.urgency}
                onChange={(e) => setForm({ ...form, urgency: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                {URGENCIES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                City
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                placeholder="Shelter city"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Needed By Date
              </label>
              <input
                type="date"
                value={form.requiredByDate}
                onChange={(e) => setForm({ ...form, requiredByDate: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Service Radius (km)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={form.serviceRadiusKm}
                onChange={(e) => setForm({ ...form, serviceRadiusKm: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
                Pickup Capability
              </label>
              <select
                value={form.pickupCapability}
                onChange={(e) => setForm({ ...form, pickupCapability: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="FULL_PICKUP">Full Pickup</option>
                <option value="LOCAL_ONLY">Local Pickup Only</option>
                <option value="FLEXIBLE">Flexible</option>
                <option value="DROP_OFF_ONLY">Drop-off Only</option>
              </select>
            </div>
            <label className="mt-5 flex items-center gap-2 text-xs font-medium text-[var(--wh-ink-primary)]">
              <input
                type="checkbox"
                checked={form.allowPartial}
                onChange={(e) => setForm({ ...form, allowPartial: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300"
              />
              Accept partial donation fulfillment
            </label>
          </div>

          <div>
            <label className="font-winter-mono mb-1 block text-[10px] font-bold uppercase text-slate-600">
              Notes for Matching &amp; Distribution
            </label>
            <textarea
              rows={2}
              maxLength={500}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional beneficiary details, sizes, or shelter storage notes..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busyId === 'req-form'}
              className="wh-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {busyId === 'req-form' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {editingId ? 'Save Requirement' : 'Publish Requirement'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-6 text-xs text-[var(--wh-ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1d4ed8]" />
          Loading requirements...
        </div>
      ) : requirements.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--wh-border-ice)] bg-white/70 p-6 text-center text-xs text-[var(--wh-ink-secondary)]">
          No shelter requirements added yet. Create your first requirement to boost matching accuracy and urgency scoring.
        </p>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-label="NGO shelter requirements list"
          className="wh-scrollable-list wh-thin-scrollbar grid grid-cols-1 gap-4 lg:grid-cols-2"
        >
          {requirements.map((req) => {
            const total = Math.max(1, Number(req.requiredQuantity || 1))
            const received = Number(req.fulfilledQuantity ?? req.receivedQuantity ?? 0)
            const remaining = Number(req.remainingQuantity ?? Math.max(0, total - received))
            const committed = Number(req.committedQuantity || 0)
            const pct =
              req.fulfillmentPercentage != null
                ? Math.min(100, Number(req.fulfillmentPercentage))
                : Math.min(100, Math.round((received / total) * 100))
            const isClosed = req.status === 'CLOSED'
            const isBusy = busyId === req.requirementId

            return (
              <div
                key={req.requirementId}
                className="rounded-2xl border border-[var(--wh-border-ice)] bg-white/90 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-winter-mono rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-[#1d4ed8] uppercase">
                        {req.category}
                      </span>
                      <span
                        className={`font-winter-mono rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${urgencyStyle(req.urgency)}`}
                      >
                        {req.urgency}
                      </span>
                      <span className="font-winter-mono rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {req.status}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-extrabold text-[var(--wh-ink-primary)]">
                      {req.itemName}
                    </h3>
                    <p className="text-xs text-[var(--wh-ink-secondary)]">
                      {req.city} ({req.serviceRadiusKm} km) · Min condition: {req.minCondition}
                      {req.requiredByDate ? ` · Needed by ${req.requiredByDate}` : ''}
                    </p>
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs font-semibold">
                    <span className="text-[var(--wh-ink-secondary)]">
                      Fulfilled: {received} / {total} ({remaining} remaining
                      {committed > 0 ? `, ${committed} in progress` : ''})
                    </span>
                    <span className="font-winter-mono text-[#1d4ed8]">{pct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#2563eb] to-emerald-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {req.description && (
                  <p className="text-xs text-slate-600">{req.description}</p>
                )}

                {!isClosed && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEdit(req)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    {req.status === 'ACTIVE' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdate(req.requirementId, { status: 'PAUSED' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        <PauseCircle className="h-3.5 w-3.5" />
                        Pause
                      </button>
                    )}
                    {req.status === 'PAUSED' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onUpdate(req.requirementId, { status: 'ACTIVE' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        Resume
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onCloseReq(req.requirementId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Close
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
