import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAuth } from '../lib/auth'
import {
  getTrip,
  addBill,
  CATEGORIES,
  SPLIT_OPTIONS,
  parseRupees,
  splitEqually,
  formatRupees,
} from '../lib/trips'
import { Page, Header, Main, PrimaryButton, Card, Avatar, Loading, Notice, Context, Footer, inputClass } from '../components/ui'

export default function AddBill() {
  const { tripId } = useParams()
  const { user } = useAuth()
  const [trip, setTrip] = useState(undefined)
  const [loadError, setLoadError] = useState(null)

  useEffect(() => {
    getTrip(tripId).then(setTrip).catch((e) => setLoadError(e.message))
  }, [tripId])

  if (loadError || trip === null) {
    return (
      <Page>
        <Header title="Add a bill" back={`/trips/${tripId}`} />
        <Main>
          <Notice title="Can't open this trip">{loadError ?? "It doesn't exist, or this phone isn't part of it."}</Notice>
        </Main>
      </Page>
    )
  }
  if (trip === undefined) {
    return (
      <Page>
        <Header title="Add a bill" back={`/trips/${tripId}`} />
        <Main>
          <Loading />
        </Main>
      </Page>
    )
  }
  if (trip.closed_at) {
    return (
      <Page>
        <Header title="Add a bill" back={`/trips/${tripId}`} />
        <Main>
          <Notice title="This trip is closed">Bills can't be added or changed after closing. Settling still works.</Notice>
        </Main>
      </Page>
    )
  }
  return <AddBillForm trip={trip} userId={user.id} />
}

function AddBillForm({ trip, userId }) {
  const navigate = useNavigate()
  const members = trip.members ?? []
  const me = members.find((m) => m.user_id === userId)

  const [title, setTitle] = useState('')
  const [amountText, setAmountText] = useState('')
  const [paidBy, setPaidBy] = useState(me?.id ?? members[0]?.id ?? '')
  const [cat, setCat] = useState(null)
  const [split, setSplit] = useState(trip.default_split)
  const [exempt, setExempt] = useState(() => new Set())
  const [manual, setManual] = useState(() => ({})) // memberId -> { in: bool, text: string }
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const total = parseRupees(amountText)
  const amountValid = total !== null && total > 0

  const equalMembers = members.filter((m) => !exempt.has(m.id))
  const equalShares = useMemo(
    () => (amountValid ? splitEqually(total, equalMembers.length) : []),
    [amountValid, total, equalMembers.length],
  )

  const manualRows = members
    .filter((m) => manual[m.id]?.in)
    .map((m) => ({ member: m, paise: parseRupees(manual[m.id]?.text || '0') }))
  const manualInvalid = manualRows.some((r) => r.paise === null)
  const manualSum = manualRows.reduce((s, r) => s + (r.paise ?? 0), 0)
  const manualLeft = amountValid ? total - manualSum : null

  let splitReady = false
  if (split === 'equal') splitReady = equalMembers.length > 0
  if (split === 'manual') splitReady = amountValid && manualRows.length > 0 && !manualInvalid && manualLeft === 0
  if (split === 'items') splitReady = true

  const canSave = title.trim() && amountValid && paidBy && cat && splitReady && !saving

  function toggleExempt(id) {
    setExempt((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function setManualRow(id, patch) {
    setManual((prev) => ({ ...prev, [id]: { in: false, text: '', ...prev[id], ...patch } }))
  }

  async function onSave(e) {
    e.preventDefault()
    if (!canSave) return
    let shares = []
    if (split === 'equal') shares = equalMembers.map((m) => ({ member_id: m.id }))
    if (split === 'manual') shares = manualRows.map((r) => ({ member_id: r.member.id, amount_paise: r.paise }))
    setSaving(true)
    setError(null)
    try {
      await addBill({
        tripId: trip.id,
        title: title.trim(),
        amountPaise: total,
        paidByMemberId: paidBy,
        category: cat,
        splitType: split,
        shares,
      })
      navigate(`/trips/${trip.id}`, { replace: true })
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  let saveHint = null
  if (!title.trim()) saveHint = 'Add what it was for.'
  else if (!amountValid) saveHint = 'Add the amount.'
  else if (!cat) saveHint = 'Pick a category.'
  else if (split === 'equal' && equalMembers.length === 0) saveHint = 'At least one person has to be in the split.'
  else if (split === 'manual' && manualRows.length === 0) saveHint = 'Tick who was in it.'
  else if (split === 'manual' && manualInvalid) saveHint = 'One of the amounts isn’t a number.'
  else if (split === 'manual' && manualLeft !== 0)
    saveHint = manualLeft > 0
      ? `${formatRupees(manualLeft)} still to assign before you can save.`
      : `${formatRupees(-manualLeft)} too much. Amounts must add up to the bill.`

  return (
    <Page>
      <Header title="Add a bill" back={`/trips/${trip.id}`} />
      <Main>
        <form onSubmit={onSave} className="flex flex-col gap-7">
          <Context>{trip.name} · open</Context>
          <div>
            <label htmlFor="bill-title" className="mb-2 block font-bold">
              What was it for?
            </label>
            <input
              id="bill-title"
              className={inputClass}
              placeholder="Dinner at the dhaba"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={60}
              autoComplete="off"
              required
            />
          </div>

          <div>
            <label htmlFor="bill-amount" className="mb-2 block font-bold">
              Amount
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[22px] font-bold">₹</span>
              <input
                id="bill-amount"
                className={`${inputClass} pl-10 text-[22px] font-bold`}
                placeholder="0"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                autoComplete="off"
                required
              />
            </div>
            {amountText && !amountValid && (
              <p className="mt-2 text-sm font-semibold">Type an amount like 1200 or 1200.50.</p>
            )}
          </div>

          <fieldset>
            <legend className="mb-3 font-bold">Who paid?</legend>
            <div className="flex flex-wrap gap-2">
              {members.map((m, i) => {
                const selected = paidBy === m.id
                return (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-full border-2 py-1.5 pr-4 pl-1.5 ${
                      selected ? 'border-charcoal bg-butter' : 'border-line bg-card'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paid-by"
                      className="sr-only"
                      checked={selected}
                      onChange={() => setPaidBy(m.id)}
                    />
                    <Avatar name={m.name} index={i} size="size-8" />
                    <span className="font-semibold">
                      {m.name}
                      {m.id === me?.id ? ' (you)' : ''}
                    </span>
                    {selected && <Check />}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-3 font-bold">Category</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const selected = cat === c.value
                return (
                  <label
                    key={c.value}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full border-2 px-4 py-2 font-semibold ${c.className} ${
                      selected ? 'border-charcoal' : 'border-transparent opacity-80'
                    }`}
                  >
                    <input
                      type="radio"
                      name="category"
                      className="sr-only"
                      checked={selected}
                      onChange={() => setCat(c.value)}
                    />
                    {selected && <Check />}
                    {c.label}
                  </label>
                )
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1 font-bold">Split</legend>
            <p className="mb-3 text-sm text-muted">Starts as the trip's default. Changes here apply to this bill only.</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup">
              {SPLIT_OPTIONS.map((opt) => {
                const selected = split === opt.value
                return (
                  <label
                    key={opt.value}
                    className={`flex min-h-14 cursor-pointer items-center justify-center rounded-2xl border-2 px-2 text-center text-[15px] leading-tight font-bold ${
                      selected ? 'border-charcoal bg-butter' : 'border-line bg-card'
                    }`}
                  >
                    <input
                      type="radio"
                      name="split"
                      className="sr-only"
                      checked={selected}
                      onChange={() => setSplit(opt.value)}
                    />
                    {opt.label}
                  </label>
                )
              })}
            </div>

            <div className="mt-4">
              {split === 'equal' && (
                <Card>
                  <ul>
                    {members.map((m, i) => {
                      const isIn = !exempt.has(m.id)
                      const idx = equalMembers.findIndex((x) => x.id === m.id)
                      return (
                        <li key={m.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                          <Avatar name={m.name} index={i} />
                          <div className="min-w-0 flex-1">
                            <p className={`truncate font-semibold ${isIn ? '' : 'text-muted line-through'}`}>{m.name}</p>
                            <p className="text-sm text-muted">
                              {isIn ? (amountValid ? formatRupees(equalShares[idx]) : 'In the split') : 'Exempt from this bill'}
                            </p>
                          </div>
                          <Switch
                            on={isIn}
                            onLabel="In"
                            offLabel="Exempt"
                            label={`${m.name} in this bill`}
                            onChange={() => toggleExempt(m.id)}
                          />
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )}

              {split === 'manual' && (
                <>
                  <Card>
                    <ul>
                      {members.map((m, i) => {
                        const row = manual[m.id] ?? { in: false, text: '' }
                        return (
                          <li key={m.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                              <input
                                type="checkbox"
                                className="size-5 shrink-0 accent-charcoal"
                                checked={row.in}
                                onChange={(e) => setManualRow(m.id, { in: e.target.checked })}
                              />
                              <Avatar name={m.name} index={i} />
                              <span className={`truncate font-semibold ${row.in ? '' : 'text-muted'}`}>{m.name}</span>
                            </label>
                            <div className="relative w-28 shrink-0">
                              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-bold text-muted">₹</span>
                              <input
                                aria-label={`${m.name}'s amount`}
                                className="h-12 w-full rounded-xl border-2 border-charcoal bg-card pr-3 pl-7 text-right text-[17px] font-semibold focus:outline-none disabled:border-line disabled:bg-cream disabled:text-muted"
                                inputMode="decimal"
                                placeholder="0"
                                value={row.text}
                                disabled={!row.in}
                                onChange={(e) => setManualRow(m.id, { text: e.target.value })}
                              />
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </Card>
                  <p role="status" className="mt-3 rounded-2xl bg-card px-4 py-3 font-semibold">
                    {!amountValid
                      ? 'Add the bill amount first.'
                      : manualLeft === 0
                        ? `Adds up: ${formatRupees(manualSum)} of ${formatRupees(total)}`
                        : manualLeft > 0
                          ? `${formatRupees(manualSum)} of ${formatRupees(total)} · ${formatRupees(manualLeft)} left`
                          : `${formatRupees(manualSum)} of ${formatRupees(total)} · ${formatRupees(-manualLeft)} too much`}
                  </p>
                </>
              )}

              {split === 'items' && (
                <Card className="p-5">
                  <p className="font-bold">This bill stays open</p>
                  <p className="mt-1 text-muted">
                    Each person ticks “I was part of this” on the trip page. It's split equally between everyone who
                    ticks.
                  </p>
                </Card>
              )}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-2xl bg-bubblegum px-4 py-3 font-semibold">
              Couldn't save the bill: {error}
            </p>
          )}

          <div>
            <PrimaryButton type="submit" disabled={!canSave}>
              {saving ? 'Saving…' : 'Save bill'}
            </PrimaryButton>
            {saveHint && !saving && <p className="mt-2 text-center text-sm text-muted">{saveHint}</p>}
          </div>
        </form>
      </Main>
      <Footer>Nothing is saved until you tap Save.</Footer>
    </Page>
  )
}

function Check() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// A switch that always says its state in words.
function Switch({ on, onLabel, offLabel, label, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="flex shrink-0 items-center gap-2 disabled:opacity-50"
    >
      <span className="w-14 text-right text-sm font-semibold">{on ? onLabel : offLabel}</span>
      <span className={`relative h-8 w-14 rounded-full transition ${on ? 'bg-charcoal' : 'bg-line'}`}>
        <span
          className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${on ? 'left-7' : 'left-1'}`}
        />
      </span>
    </button>
  )
}
